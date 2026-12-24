"""Headless concurrent GPT Image batch runner with prefix-cache warm-up, retries, and resume.

Upgrades the core request builder from GPT_Image_Workbench_v2.2.1/app.py:
- Keeps byte-stable base64 ref encoding & explicit prompt_cache_breakpoint placement.
- Buckets jobs by derived prompt_cache_key; executes 1 warm-up call synchronously per bucket
  to capture comparison_response_id & prime server cache, then runs remaining bucket jobs
  concurrently via ThreadPoolExecutor with exponential backoff on HTTP 429/5xx.
- Executes chain_from dependencies strictly after their parent finishes.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import threading
import time
import urllib.error
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from io import BytesIO
from pathlib import Path
from typing import Any

from PIL import Image

from ..utils import local_now_iso, read_json

DEFAULT_BASE = "https://api.openai.com/v1"
DEFAULT_MAIN_MODEL = "gpt-6-luna"
DEFAULT_IMAGE_MODEL = "gpt-image-2.5-sunburst"
MAX_REFS = 16
MAX_SINGLE_REF_BYTES = 15 * 1024 * 1024
MAX_TOTAL_REF_BYTES = 50 * 1024 * 1024
CACHE_DOCUMENTED_IMAGE_MODELS = {
    "gpt-image-2.5-sunburst",
    "gpt-image-2.5-flare",
    "gpt-image-2",
    "gpt-image-1.5",
}
RETRYABLE_HTTP_CODES = {429, 500, 502, 503, 504}

_ENCODED_REF_MEMCACHE: dict[str, str] = {}
_MEMCACHE_LOCK = threading.Lock()
_LOG_LOCK = threading.Lock()


def supports_complexity(model: str) -> bool:
    return model.strip().startswith("gpt-image-2.6")


def supports_custom_size(model: str) -> bool:
    return model.strip().startswith(("gpt-image-2.6", "gpt-image-2.5", "gpt-image-2"))


def supports_explicit_breakpoint(main_model: str) -> bool:
    return main_model.strip().startswith(("gpt-5.6", "gpt-6"))


def validate_size_for_model(size_str: str, model: str) -> str:
    s = size_str.strip().lower()
    if s == "auto":
        return "auto"
    standard_sizes = {"1024x1024", "1536x1024", "1024x1536"}
    if not supports_custom_size(model):
        if s not in standard_sizes:
            raise ValueError(f"Model {model} only supports standard sizes, not {size_str}.")
        return s
    if "x" not in s:
        raise ValueError(f"Invalid size format (expected WxH): {size_str}")
    w_str, h_str = s.split("x", 1)
    if not (w_str.isdigit() and h_str.isdigit()):
        raise ValueError(f"Size must be positive integers WxH: {size_str}")
    w, h = int(w_str), int(h_str)
    if w < 256 or h < 256 or w > 3840 or h > 3840 or w * h > 3840 * 2160:
        raise ValueError(f"Size out of range (256..3840, max 3840x2160): {w}x{h}")
    if w % 16 != 0 or h % 16 != 0:
        raise ValueError(f"Custom size must be multiples of 16: {w}x{h}")
    ratio = w / h
    if ratio < 1 / 3 or ratio > 3.0:
        raise ValueError(f"Aspect ratio must be in [1:3, 3:1]: {w}x{h}")
    return f"{w}x{h}"


def get_stable_data_url(path: str, sha256_hex: str = "") -> str:
    cache_id = f"{path}:{sha256_hex}" if sha256_hex else path
    with _MEMCACHE_LOCK:
        if sha256_hex and cache_id in _ENCODED_REF_MEMCACHE:
            return _ENCODED_REF_MEMCACHE[cache_id]
    ext = Path(path).suffix.lower()
    mime = "image/png" if ext == ".png" else "image/webp" if ext == ".webp" else "image/jpeg"
    encoded = base64.b64encode(Path(path).read_bytes()).decode("ascii")
    url = f"data:{mime};base64,{encoded}"
    if sha256_hex:
        with _MEMCACHE_LOCK:
            _ENCODED_REF_MEMCACHE[cache_id] = url
    return url


def compute_ref_hashes(refs: list[dict[str, Any]]) -> list[dict[str, str]]:
    if len(refs) > MAX_REFS:
        raise ValueError(f"Reference count {len(refs)} exceeds limit {MAX_REFS}.")
    hashes: list[dict[str, str]] = []
    total = 0
    for item in refs:
        p = Path(item["path"])
        if not p.is_file():
            raise FileNotFoundError(f"Reference image not found: {p}")
        sz = p.stat().st_size
        if sz > MAX_SINGLE_REF_BYTES:
            raise ValueError(f"Reference {p.name} exceeds 15 MB limit.")
        total += sz
        h = hashlib.sha256()
        with p.open("rb") as f:
            for chunk in iter(lambda: f.read(1024 * 1024), b""):
                h.update(chunk)
        digest = h.hexdigest()
        get_stable_data_url(str(p), digest)
        hashes.append({"category": item.get("category", "其他参考图"), "sha256": digest, "name": p.name})
    if total > MAX_TOTAL_REF_BYTES:
        raise ValueError("Total reference size exceeds 50 MB limit.")
    return hashes


def derive_stable_prompt_cache_key(
    main_model: str,
    image_model: str,
    quality: str,
    size: str,
    background: str,
    complexity: str,
    shared_spec: str,
    ref_hashes: list[dict[str, str]],
) -> str:
    prefix_material = {
        "main_model": main_model,
        "image_model": image_model,
        "quality": quality,
        "size": size,
        "background": background,
        "complexity": complexity if supports_complexity(image_model) else "auto",
        "shared_spec": shared_spec,
        "refs": [{"category": r["category"], "sha256": r["sha256"]} for r in ref_hashes],
    }
    raw = json.dumps(prefix_material, ensure_ascii=False, sort_keys=True).encode("utf-8")
    return "cg-ref-" + hashlib.sha256(raw).hexdigest()[:16]


def compute_local_cache_key(params: dict[str, Any]) -> str:
    raw = json.dumps(params, ensure_ascii=False, sort_keys=True).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def build_responses_api_request(
    base: str,
    main_model: str,
    image_model: str,
    shared_spec: str,
    scene_prompt: str,
    quality: str,
    size: str,
    background: str,
    complexity: str,
    refs: list[dict[str, Any]],
    ref_hashes: list[dict[str, str]],
    previous_id: str | None = None,
    cache_mode: str = "implicit",
    cache_ttl: str = "30m",
    custom_cache_key: str = "",
    baseline_id: str | None = None,
) -> tuple[str, dict[str, Any], str]:
    endpoint = f"{base.rstrip('/')}/responses"
    tool: dict[str, Any] = {
        "type": "image_generation",
        "model": image_model,
        "quality": quality,
        "size": size,
        "output_format": "png",
    }
    if background != "auto":
        tool["background"] = background
    if supports_complexity(image_model) and complexity != "auto":
        tool["complexity"] = complexity

    use_explicit_bp = supports_explicit_breakpoint(main_model)
    bp_obj = {"mode": "explicit", "ttl": cache_ttl}
    input_items: list[dict[str, Any]] = []
    has_bp = False

    if previous_id:
        input_items.append({"role": "user", "content": [{"type": "input_text", "text": scene_prompt}]})
    else:
        if shared_spec:
            dev_block: dict[str, Any] = {"type": "input_text", "text": shared_spec}
            if use_explicit_bp and not refs:
                dev_block["prompt_cache_breakpoint"] = bp_obj
                has_bp = True
            input_items.append({"role": "developer", "content": [dev_block]})
        if refs:
            ref_content: list[dict[str, Any]] = []
            slot_labels: list[str] = []
            for idx, item in enumerate(refs):
                sha = ref_hashes[idx]["sha256"] if idx < len(ref_hashes) else ""
                ref_content.append({
                    "type": "input_image",
                    "image_url": get_stable_data_url(item["path"], sha),
                    "detail": "high",
                })
                slot_labels.append(f"图{idx + 1}[{item.get('category', '参考图')}]")
            anchor_block: dict[str, Any] = {
                "type": "input_text",
                "text": "固定参考素材槽位顺序：" + "、".join(slot_labels) + "。请严格保持上述参考图的角色特征与画风一致。",
            }
            if use_explicit_bp:
                anchor_block["prompt_cache_breakpoint"] = bp_obj
                has_bp = True
            ref_content.append(anchor_block)
            input_items.append({"role": "user", "content": ref_content})
        input_items.append({"role": "user", "content": [{"type": "input_text", "text": scene_prompt}]})

    effective_key = custom_cache_key.strip() or derive_stable_prompt_cache_key(
        main_model, image_model, quality, size, background, complexity, shared_spec, ref_hashes
    )
    payload: dict[str, Any] = {
        "model": main_model,
        "input": input_items,
        "tools": [tool],
        "tool_choice": {"type": "image_generation"},
        "store": True,
        "prompt_cache_key": effective_key,
    }
    if use_explicit_bp:
        eff_mode = cache_mode if (cache_mode == "implicit" or has_bp) else "implicit"
        opts: dict[str, Any] = {"mode": eff_mode, "ttl": cache_ttl}
        if baseline_id and not previous_id:
            opts["comparison_response_id"] = baseline_id
        payload["prompt_cache_options"] = opts
    if previous_id:
        payload["previous_response_id"] = previous_id

    return endpoint, payload, effective_key


def build_images_api_request(
    base: str,
    image_model: str,
    prompt_text: str,
    quality: str,
    size: str,
    background: str,
    complexity: str,
    refs: list[dict[str, Any]],
    ref_hashes: list[dict[str, str]],
) -> tuple[str, dict[str, Any]]:
    base = base.rstrip("/")
    payload: dict[str, Any] = {
        "model": image_model,
        "prompt": prompt_text,
        "quality": quality,
        "size": size,
        "output_format": "png",
    }
    if background != "auto":
        payload["background"] = background
    if supports_complexity(image_model) and complexity != "auto":
        payload["complexity"] = complexity
    if refs:
        endpoint = f"{base}/images/edits"
        payload["images"] = [
            {"image_url": get_stable_data_url(r["path"], ref_hashes[i]["sha256"] if i < len(ref_hashes) else "")}
            for i, r in enumerate(refs)
        ]
    else:
        endpoint = f"{base}/images/generations"
    return endpoint, payload


def format_usage_summary(
    api_mode: str, main_model: str, image_model: str, dims: str, quality: str, elapsed: float, usage: dict[str, Any]
) -> str:
    in_tok = usage.get("input_tokens")
    out_tok = usage.get("output_tokens")
    detail = usage.get("input_tokens_details") or {}
    cached_tok = detail.get("cached_tokens")
    cache_write_tok = detail.get("cache_write_tokens") or usage.get("cache_write_tokens")
    if api_mode == "images":
        return (
            f"Images API | {image_model} | {dims} | {quality} | {elapsed:.1f}s | "
            f"in={in_tok}, out={out_tok}"
        )
    warn = ""
    if image_model not in CACHE_DOCUMENTED_IMAGE_MODELS:
        warn = " | WARN: model cache billing unverified in docs"
    cw_part = f", cache_write={cache_write_tok}" if cache_write_tok is not None else ""
    img_note = " (note: Responses API cached_tokens reflects text/input prefix; image tool billing verified separately)"
    return (
        f"Responses API | {image_model} (outer {main_model}) | {dims} | {quality} | {elapsed:.1f}s | "
        f"in={in_tok}, cached={cached_tok}{cw_part}, out={out_tok}{warn}{img_note}"
    )


def _post_json_with_retry(
    endpoint: str,
    payload: dict[str, Any],
    api_key: str,
    timeout_s: int,
    max_retries: int,
    base_backoff_s: float,
) -> dict[str, Any]:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
    last_exc: Exception | None = None
    for attempt in range(max_retries + 1):
        try:
            req = urllib.request.Request(endpoint, data=body, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=timeout_s) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code in RETRYABLE_HTTP_CODES and attempt < max_retries:
                time.sleep(base_backoff_s * (2 ** attempt))
                continue
            raw = exc.read().decode("utf-8", "replace")
            raise RuntimeError(f"HTTP {exc.code}: {raw}") from exc
        except Exception as exc:
            last_exc = exc
            if attempt < max_retries:
                time.sleep(base_backoff_s * (2 ** attempt))
                continue
            raise
    raise RuntimeError(f"Request failed after retries: {last_exc}")


def run_batch_jobs(
    jobs_path: str | Path,
    work_dir: str | Path,
    base_url: str | None = None,
    api_key_env: str = "OPENAI_API_KEY",
    max_workers: int = 3,
    max_retries: int = 3,
    timeout_s: int = 300,
    base_backoff_s: float = 0.5,
    dry_run: bool = False,
    skip_existing: bool = True,
) -> dict[str, Any]:
    manifest = read_json(jobs_path)
    jobs: list[dict[str, Any]] = manifest.get("jobs", [])
    api_mode = manifest.get("api_mode", "responses")
    main_model = manifest.get("main_model", DEFAULT_MAIN_MODEL)
    image_model = manifest.get("image_model", DEFAULT_IMAGE_MODEL)
    manifest_cache_mode = str(manifest.get("cache_mode") or ("explicit" if supports_explicit_breakpoint(main_model) else "implicit"))
    manifest_cache_ttl = str(manifest.get("cache_ttl") or "30m")
    base = (base_url or os.environ.get("OPENAI_BASE_URL") or DEFAULT_BASE).rstrip("/")
    api_key = os.environ.get(api_key_env, "").strip()

    if not dry_run and not api_key:
        raise RuntimeError(
            f"Missing API key env var '{api_key_env}'. Run with --dry-run to validate offline, "
            "or see docs/05_API_KEY_AND_IRODORI_SETUP.md to configure your key."
        )

    wdir = Path(work_dir)
    cache_dir = wdir / "local_cache"
    log_dir = wdir / "logs"
    cache_dir.mkdir(parents=True, exist_ok=True)
    log_dir.mkdir(parents=True, exist_ok=True)
    log_path = log_dir / "usage.jsonl"

    # Pre-validate sizes and refs, split root jobs vs chained dependent jobs
    prepared: dict[str, dict[str, Any]] = {}
    root_buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    chained_jobs: list[dict[str, Any]] = []

    for job in jobs:
        jid = job["job_id"]
        size = validate_size_for_model(job["size"], image_model)
        refs = job.get("refs", [])
        ref_hashes = compute_ref_hashes(refs) if refs else []
        cache_key = derive_stable_prompt_cache_key(
            main_model, image_model, job["quality"], size, job["background"],
            job.get("complexity", "auto"), job["shared_spec"], ref_hashes,
        )
        rec = dict(job)
        rec["_size"] = size
        rec["_ref_hashes"] = ref_hashes
        rec["_prompt_cache_key"] = cache_key
        prepared[jid] = rec
        if job.get("chain_from"):
            chained_jobs.append(rec)
        else:
            root_buckets[cache_key].append(rec)

    if dry_run:
        return {
            "dry_run": True,
            "api_mode": api_mode,
            "base_url": base,
            "main_model": main_model,
            "image_model": image_model,
            "cache_mode": manifest_cache_mode,
            "cache_ttl": manifest_cache_ttl,
            "total_jobs": len(jobs),
            "bucket_count": len(root_buckets),
            "chained_count": len(chained_jobs),
            "buckets": {k: [j["job_id"] for j in v] for k, v in root_buckets.items()},
            "failed": 0,
        }

    baseline_by_bucket: dict[str, str] = {}
    response_id_by_job: dict[str, str] = {}
    results: list[dict[str, Any]] = []
    results_lock = threading.Lock()

    def _mirror_review_cn(job: dict[str, Any], img_bytes: bytes) -> str | None:
        raw_cn = str(job.get("review_cn_path") or "").strip()
        if not raw_cn:
            return None
        cn_path = Path(raw_cn)
        cn_path.parent.mkdir(parents=True, exist_ok=True)
        cn_path.write_bytes(img_bytes)
        return str(cn_path)

    def execute_one(job: dict[str, Any], baseline_id: str | None = None, previous_id: str | None = None) -> dict[str, Any]:
        jid = job["job_id"]
        out_path = Path(job["output_path"])
        if skip_existing and out_path.is_file() and out_path.stat().st_size > 0:
            raw_cn = str(job.get("review_cn_path") or "").strip()
            if raw_cn and not Path(raw_cn).is_file():
                _mirror_review_cn(job, out_path.read_bytes())
            return {"job_id": jid, "status": "skipped_existing", "output_path": str(out_path)}

        local_material = {
            "api_mode": api_mode,
            "main_model": main_model if api_mode == "responses" else "",
            "image_model": image_model,
            "quality": job["quality"],
            "size": job["_size"],
            "background": job["background"],
            "complexity": job.get("complexity", "auto") if supports_complexity(image_model) else "auto",
            "shared": job["shared_spec"],
            "scene": job["scene_prompt"],
            "refs": job["_ref_hashes"],
            "previous_id": previous_id or "",
        }
        local_key = compute_local_cache_key(local_material)
        cached_png = cache_dir / f"{local_key}.png"
        cached_meta = cache_dir / f"{local_key}.json"
        if cached_png.is_file():
            img_bytes = cached_png.read_bytes()
            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(img_bytes)
            _mirror_review_cn(job, img_bytes)
            meta = read_json(cached_meta) if cached_meta.is_file() else {}
            rid = meta.get("response_id")
            if rid:
                response_id_by_job[jid] = rid
            return {"job_id": jid, "status": "local_cache_hit", "output_path": str(out_path), "response_id": rid}

        started = time.time()
        try:
            job_cache_mode = str(job.get("cache_mode") or manifest_cache_mode)
            job_cache_ttl = str(job.get("cache_ttl") or manifest_cache_ttl)
            if api_mode == "images":
                combined = f"{job['shared_spec']}\n\n{job['scene_prompt']}".strip()
                endpoint, payload = build_images_api_request(
                    base, image_model, combined, job["quality"], job["_size"],
                    job["background"], job.get("complexity", "auto"), job.get("refs", []), job["_ref_hashes"],
                )
            else:
                endpoint, payload, _ = build_responses_api_request(
                    base, main_model, image_model, job["shared_spec"], job["scene_prompt"],
                    job["quality"], job["_size"], job["background"], job.get("complexity", "auto"),
                    job.get("refs", []), job["_ref_hashes"], previous_id=previous_id,
                    cache_mode=job_cache_mode, cache_ttl=job_cache_ttl,
                    custom_cache_key=job["_prompt_cache_key"], baseline_id=baseline_id,
                )

            data = _post_json_with_retry(endpoint, payload, api_key, timeout_s, max_retries, base_backoff_s)
            usage = data.get("usage") or {}
            resp_id = None
            img_b64 = None
            if api_mode == "images":
                items = data.get("data") or []
                if items and items[0].get("b64_json"):
                    img_b64 = items[0]["b64_json"]
            else:
                resp_id = data.get("id")
                for out_item in data.get("output", []):
                    if out_item.get("type") == "image_generation_call" and out_item.get("result"):
                        img_b64 = out_item["result"]
                        break
            if not img_b64:
                raise RuntimeError("API response missing image data.")

            img_bytes = base64.b64decode(img_b64)
            elapsed = time.time() - started
            try:
                with Image.open(BytesIO(img_bytes)) as im:
                    dims = f"{im.width}x{im.height}"
            except Exception:
                dims = job["_size"]

            out_path.parent.mkdir(parents=True, exist_ok=True)
            out_path.write_bytes(img_bytes)
            cached_png.write_bytes(img_bytes)
            mirrored_cn = _mirror_review_cn(job, img_bytes)

            meta = {
                "time": local_now_iso(),
                "job_id": jid,
                "api_mode": api_mode,
                "endpoint": endpoint,
                "response_id": resp_id,
                "prompt_cache_key": job["_prompt_cache_key"],
                "cache_mode": job_cache_mode,
                "cache_ttl": job_cache_ttl,
                "review_cn_path": mirrored_cn,
                "comparison_response_id": baseline_id,
                "previous_response_id": previous_id,
                "main_model": main_model if api_mode == "responses" else None,
                "image_model": image_model,
                "quality": job["quality"],
                "dimensions": dims,
                "usage": usage,
                "elapsed_seconds": round(elapsed, 2),
                "summary": format_usage_summary(api_mode, main_model, image_model, dims, job["quality"], elapsed, usage),
                "cache_key_sha256": local_key,
            }
            cached_meta.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
            with _LOG_LOCK:
                with log_path.open("a", encoding="utf-8") as lf:
                    lf.write(json.dumps(meta, ensure_ascii=False) + "\n")
            if resp_id:
                response_id_by_job[jid] = resp_id
            return {"job_id": jid, "status": "ok", "output_path": str(out_path), "response_id": resp_id, "usage": usage}
        except Exception as exc:
            return {"job_id": jid, "status": "failed", "error": str(exc)}

    # Phase 1: Prefix-bucketed execution (1 warm-up per bucket -> concurrent tail)
    for bucket_key, bucket_jobs in root_buckets.items():
        warmup = bucket_jobs[0]
        wres = execute_one(warmup, baseline_id=None)
        with results_lock:
            results.append(wres)
        if wres.get("response_id"):
            baseline_by_bucket[bucket_key] = wres["response_id"]

        tail = bucket_jobs[1:]
        if not tail:
            continue
        b_id = baseline_by_bucket.get(bucket_key)
        workers = max(1, min(max_workers, len(tail)))
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futs = {pool.submit(execute_one, j, b_id, None): j for j in tail}
            for fut in as_completed(futs):
                with results_lock:
                    results.append(fut.result())

    # Phase 2: Sequential chained dependencies (e.g. _dusk/_night from parent BG)
    pending = list(chained_jobs)
    for _ in range(len(pending) + 1):
        if not pending:
            break
        next_pending: list[dict[str, Any]] = []
        progressed = False
        for job in pending:
            parent = job["chain_from"]
            if parent in response_id_by_job or (parent in prepared and Path(prepared[parent]["output_path"]).is_file()):
                prev_id = response_id_by_job.get(parent) if api_mode == "responses" else None
                res = execute_one(job, baseline_id=None, previous_id=prev_id)
                results.append(res)
                progressed = True
            else:
                next_pending.append(job)
        pending = next_pending
        if not progressed:
            break

    for job in pending:
        results.append({"job_id": job["job_id"], "status": "failed", "error": f"Unresolved chain_from parent: {job['chain_from']}"})

    failed = sum(1 for r in results if r["status"] == "failed")
    return {
        "dry_run": False,
        "total_jobs": len(jobs),
        "succeeded": sum(1 for r in results if r["status"] == "ok"),
        "local_cache_hits": sum(1 for r in results if r["status"] == "local_cache_hit"),
        "skipped_existing": sum(1 for r in results if r["status"] == "skipped_existing"),
        "failed": failed,
        "usage_log": str(log_path),
        "results": results,
    }
