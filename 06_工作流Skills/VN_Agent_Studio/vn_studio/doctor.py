"""Environment doctor: checks local tools, read-only legacy libraries, API keys, and Irodori port."""

from __future__ import annotations

import importlib
import os
import shutil
import socket
import subprocess
import sys
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from .utils import load_studio_config, local_now_iso


def _probe_cmd(name: str, version_args: list[str]) -> dict[str, Any]:
    path = shutil.which(name)
    if not path:
        return {"name": name, "status": "MISSING", "path": None, "version": None}
    version = None
    try:
        res = subprocess.run([path, *version_args], capture_output=True, text=True, timeout=10, encoding="utf-8", errors="replace")
        raw = (res.stdout or res.stderr or "").strip().splitlines()
        version = raw[0] if raw else "unknown"
    except Exception as exc:
        version = f"probe_error: {exc}"
    return {"name": name, "status": "READY", "path": path, "version": version}


def _probe_python_pkg(mod_name: str) -> dict[str, Any]:
    try:
        mod = importlib.import_module(mod_name)
        ver = getattr(mod, "__version__", "installed")
        return {"name": f"python:{mod_name}", "status": "READY", "version": str(ver)}
    except ImportError:
        return {"name": f"python:{mod_name}", "status": "MISSING", "version": None}


def _probe_tcp(url: str, timeout_s: float = 0.8) -> tuple[bool, str]:
    parsed = urlparse(url)
    host = parsed.hostname or "127.0.0.1"
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        with socket.create_connection((host, port), timeout=timeout_s):
            return True, f"{host}:{port} reachable"
    except OSError:
        return False, f"{host}:{port} not listening"


def run_doctor(config_path: str | Path | None = None) -> dict[str, Any]:
    cfg = load_studio_config(config_path)
    paths = cfg.get("paths", {})
    voice_cfg = cfg.get("voice", {})
    image_cfg = cfg.get("image_api", {})

    checks: list[dict[str, Any]] = []

    # Core CLI tools
    checks.append({"name": "python", "status": "READY", "path": sys.executable, "version": sys.version.split()[0]})
    checks.append(_probe_cmd("git", ["--version"]))
    checks.append(_probe_cmd("node", ["--version"]))
    checks.append(_probe_cmd("ffmpeg", ["-version"]))

    # Python dependencies (all confirmed without cv2/ebooklib/aiohttp)
    for mod in ("PIL", "numpy", "scipy", "yaml", "bs4", "requests"):
        checks.append(_probe_python_pkg(mod))

    # Ren'Py 8.5.3 SDK
    renpy_sdk = Path(paths.get("renpy_sdk", ""))
    renpy_py = renpy_sdk / "lib" / "py3-windows-x86_64" / "python.exe"
    renpy_script = renpy_sdk / "renpy.py"
    renpy_ok = renpy_py.is_file() and renpy_script.is_file()
    checks.append({
        "name": "renpy_sdk",
        "status": "READY" if renpy_ok else "MISSING",
        "path": str(renpy_sdk),
        "detail": f"python={renpy_py.is_file()}, renpy.py={renpy_script.is_file()}",
    })

    # Read-only legacy voice assets
    sovit_root = Path(paths.get("gpt_sovits_root", ""))
    sovit_py = sovit_root / "runtime" / "python.exe"
    checks.append({
        "name": "gpt_sovits_readonly",
        "status": "READY" if sovit_root.is_dir() else "PENDING_OPTIONAL_SETUP",
        "path": str(sovit_root),
        "detail": f"runtime_python={sovit_py.is_file()}",
    })

    vlib = Path(paths.get("voice_master_library", ""))
    checks.append({
        "name": "voice_master_library_readonly",
        "status": "READY" if vlib.is_dir() else "PENDING_OPTIONAL_SETUP",
        "path": str(vlib),
    })

    prompt_lib = Path(paths.get("legacy_prompt_library", ""))
    checks.append({
        "name": "legacy_prompt_library_readonly",
        "status": "READY" if prompt_lib.is_dir() else "PENDING_OPTIONAL_SETUP",
        "path": str(prompt_lib),
    })

    # Optional local TTS endpoints
    irodori_url = voice_cfg.get("irodori_local", {}).get("base_url", "http://127.0.0.1:8000")
    iro_ok, iro_detail = _probe_tcp(irodori_url)
    checks.append({
        "name": "irodori_local_server",
        "status": "READY" if iro_ok else "PENDING_OPTIONAL_SETUP",
        "path": irodori_url,
        "detail": iro_detail if iro_ok else f"{iro_detail} (deploy later; mock_tone/dry-run ready now)",
    })

    gsv_url = voice_cfg.get("gpt_sovits_local", {}).get("base_url", "http://127.0.0.1:9880")
    gsv_ok, gsv_detail = _probe_tcp(gsv_url)
    checks.append({
        "name": "gpt_sovits_api_server",
        "status": "READY" if gsv_ok else "PENDING_OPTIONAL_SETUP",
        "path": gsv_url,
        "detail": gsv_detail if gsv_ok else f"{gsv_detail} (start api_v2.py only when using GPT-SoVITS)",
    })

    # API Keys (never reveal values!)
    openai_env = image_cfg.get("api_key_env", "OPENAI_API_KEY")
    openai_set = bool(os.environ.get(openai_env, "").strip())
    checks.append({
        "name": f"env:{openai_env}",
        "status": "READY" if openai_set else "PENDING_OPTIONAL_SETUP",
        "detail": "configured" if openai_set else "not set (required only for live GPT Image API calls)",
    })

    gemini_env = voice_cfg.get("gemini_tts", {}).get("api_key_env", "GEMINI_API_KEY")
    gemini_set = bool(os.environ.get(gemini_env, "").strip())
    checks.append({
        "name": f"env:{gemini_env}",
        "status": "READY" if gemini_set else "PENDING_OPTIONAL_SETUP",
        "detail": "configured" if gemini_set else "not set (optional; Gemini Web pack works without key)",
    })

    missing_required = [c["name"] for c in checks if c["status"] == "MISSING"]
    pending_optional = [c["name"] for c in checks if c["status"] == "PENDING_OPTIONAL_SETUP"]
    return {
        "checked_at": local_now_iso(),
        "ok_for_offline_workflow": len(missing_required) == 0,
        "missing_required": missing_required,
        "pending_optional_setup": pending_optional,
        "checks": checks,
    }


def format_doctor_report(report: dict[str, Any]) -> str:
    lines = [
        "=== VN Agent Studio Environment Doctor ===",
        f"Checked at: {report['checked_at']}",
        f"Offline workflow ready: {'YES' if report['ok_for_offline_workflow'] else 'NO'}",
        "",
    ]
    for c in report["checks"]:
        badge = {"READY": "[READY]", "MISSING": "[MISS ]", "PENDING_OPTIONAL_SETUP": "[PEND ]"}.get(c["status"], c["status"])
        extra = c.get("version") or c.get("detail") or c.get("path") or ""
        lines.append(f"  {badge} {c['name']:32s} {extra}")
    if report["pending_optional_setup"]:
        lines.append("")
        lines.append("Pending optional setup (see docs/05_API_KEY_AND_IRODORI_SETUP.md):")
        for name in report["pending_optional_setup"]:
            lines.append(f"  - {name}")
    return "\n".join(lines)
