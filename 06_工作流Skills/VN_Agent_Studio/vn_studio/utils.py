"""Shared filesystem, hashing, JSON/YAML, and config helpers."""

from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml

STUDIO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CONFIG_PATH = STUDIO_ROOT / "config" / "studio_defaults.yaml"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def local_now_iso() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def read_json(path: str | Path) -> Any:
    with Path(path).open("r", encoding="utf-8-sig") as f:
        return json.load(f)


def write_json(path: str | Path, data: Any, indent: int = 2) -> Path:
    dest = Path(path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=indent), encoding="utf-8")
    os.replace(tmp, dest)
    return dest


def read_yaml(path: str | Path) -> dict[str, Any]:
    with Path(path).open("r", encoding="utf-8-sig") as f:
        data = yaml.safe_load(f)
    return data if isinstance(data, dict) else {}


def load_studio_config(override_path: str | Path | None = None) -> dict[str, Any]:
    cfg = read_yaml(DEFAULT_CONFIG_PATH)
    if override_path:
        extra = read_yaml(override_path)
        _deep_merge(cfg, extra)
    return cfg


def _deep_merge(dst: dict[str, Any], src: dict[str, Any]) -> None:
    for k, v in src.items():
        if isinstance(v, dict) and isinstance(dst.get(k), dict):
            _deep_merge(dst[k], v)
        else:
            dst[k] = v


def sha256_file(path: str | Path) -> str:
    h = hashlib.sha256()
    with Path(path).open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def ensure_non_destructive_path(target: Path, forbid_roots: list[Path] | None = None) -> None:
    """Refuse writes into protected historical workspaces."""
    resolved = target.resolve()
    roots = forbid_roots or [
        Path(r"<USER_HOME>\Desktop\魔物使いの娘 ～緑の瞳の少女"),
        Path(r"<USER_HOME>\Desktop\snowthaw"),
        Path(r"<USER_HOME>\Desktop\提示词工程"),
        Path(r"<USER_HOME>\Desktop\语音资源2"),
        Path(r"<USER_HOME>\Desktop\GPT-SoVITS-v2pro-20250604-nvidia50"),
        Path(r"<USER_HOME>\Desktop\视觉小说材料"),
        Path(r"<WALLPAPER_WORKSPACE>"),
    ]
    for root in roots:
        if root.exists():
            try:
                resolved.relative_to(root.resolve())
            except ValueError:
                continue
            raise PermissionError(f"Refusing to write inside read-only historical workspace: {resolved}")
