# -*- coding: utf-8 -*-
# Native asset import, SHA256-verified sprite crop, optional Live2D,
# and unified side-portrait dispatcher (Live2D -> layered rig -> cropped bust portrait).
# Generalized from Mamono_V01/game/runtime_assets.rpy.

init -40 python:
    import hashlib as _vn_hashlib
    import json as _vn_json
    from functools import lru_cache as _vn_lru_cache
    from pathlib import Path as _VnPath

    try:
        from vn_assets import plan_selection as _vn_plan_selection, apply_plan as _vn_apply_plan
    except Exception:
        _vn_plan_selection = None
        _vn_apply_plan = None

    VN_RUNTIME_ASSET_STATUS = {"layout": "not_loaded", "live2d": {}, "warnings": []}
    _vn_asset_hash_cache = {}

    def vn_read_game_json(path, fallback):
        try:
            if renpy.loadable(path):
                with renpy.file(path) as f:
                    return _vn_json.loads(f.read().decode("utf-8-sig"))
        except Exception as exc:
            VN_RUNTIME_ASSET_STATUS["warnings"].append(path + ": " + str(exc))
        return fallback

    VN_IMPORTED_LAYOUT = vn_read_game_json("sprite_layout.json", {"images": {}})
    VN_LIVE2D_CONFIG = vn_read_game_json("live2d_config.json", {"characters": {}})
    VN_RUNTIME_ASSET_STATUS["layout"] = "loaded" if VN_IMPORTED_LAYOUT.get("images") else "whole_image_safe_fallback"

    def vn_asset_digest(path):
        if path not in _vn_asset_hash_cache:
            with renpy.file(path) as stream:
                digest = _vn_hashlib.sha256()
                while True:
                    block = stream.read(1024 * 1024)
                    if not block:
                        break
                    digest.update(block)
            _vn_asset_hash_cache[path] = digest.hexdigest()
        return _vn_asset_hash_cache[path]

    def vn_verified_sprite_crop(path):
        """Apply sprite_layout.json crop only if image size & SHA256 match."""
        entry = VN_IMPORTED_LAYOUT.get("images", {}).get(path)
        if not entry:
            return None
        try:
            if tuple(entry["size"]) != tuple(renpy.image_size(path)) or entry["sha256"] != vn_asset_digest(path):
                return None
            x, y, w, h = [int(n) for n in entry["crop"]]
            iw, ih = entry["size"]
            if x >= 0 and y >= 0 and w > 0 and h > 0 and x + w <= iw and y + h <= ih:
                return (x, y, w, h)
        except Exception as exc:
            VN_RUNTIME_ASSET_STATUS["warnings"].append("Ignored stale layout for " + path + ": " + str(exc))
        return None

    def vn_inspect_native_image(path):
        import ctypes
        import sys
        p = _VnPath(path)
        surface = im.Data(p.read_bytes(), p.name).load()
        width, height = surface.get_size()
        masks = surface.get_masks()
        if masks[3]:
            bpp = surface.get_bytesize()
            pitch = surface.get_pitch()
            surface.lock()
            try:
                pixels = ctypes.string_at(surface._pixels_address, pitch * height)
            finally:
                surface.unlock()
            shift = surface.get_shifts()[3] // 8
            offset = shift if sys.byteorder == "little" else bpp - shift - 1
            low, high = 255, 0
            for row in range(height):
                alpha = pixels[row * pitch + offset : row * pitch + width * bpp : bpp]
                low, high = min(low, min(alpha)), max(high, max(alpha))
        else:
            low, high = 255, 255
        box = surface.get_bounding_rect(min_alpha=2)
        return {
            "width": width,
            "height": height,
            "has_alpha": bool(masks[3]),
            "alpha_extrema": [low, high],
            "bbox": [box.x, box.y, box.right, box.bottom] if box.width and box.height else None,
        }

    def vn_apply_selected_assets(selection_path):
        """Called only by the review screen's explicit Apply button."""
        if not _vn_plan_selection or not _vn_apply_plan:
            return {"ok": False, "applied": 0, "message": "vn_assets package unavailable"}
        try:
            plan = _vn_plan_selection(selection_path, config.basedir, inspector=vn_inspect_native_image)
            return _vn_apply_plan(plan)
        except Exception as exc:
            return {"ok": False, "applied": 0, "backup_dir": None, "message": str(exc)}

    def vn_live2d_for(character, emotion, side=False, cue=None):
        entry = VN_LIVE2D_CONFIG.get("characters", {}).get(character, {})
        if not entry:
            return None
        status_key = ("dialogue:" + character) if side else character
        if side:
            side_entry = entry.get("side", {})
            entry = dict(entry, **side_entry)
            entry["enabled"] = side_entry.get("enabled", False)
        if not entry.get("enabled", False):
            VN_RUNTIME_ASSET_STATUS["live2d"][status_key] = "disabled_static_sprite"
            return None
        model = entry.get("model", "")
        if not isinstance(model, str) or not model.startswith("live2d/") or ".." in model.split("/") or "\\" in model:
            return None
        if not renpy.loadable(model) or not renpy.has_live2d():
            return None
        try:
            top = float(entry.get("top", 0.0))
            base = float(entry.get("base", 1.0))
            probe = Live2D(model, top=top, base=base, default_fade=0.15)
            idle = entry.get("default_motion", "still")
            motion = (entry.get("cues", {}).get(cue) if side else None) or entry.get("motions", {}).get(emotion, idle)
            expression = entry.get("expressions", {}).get(emotion, "null")
            seq = [motion, idle] if side and motion != idle else [motion]
            height = 1.0
            if side:
                w, fh = probe.common.model.get_size()
                slot_h = min(240.0, 210.0 * (base - top) * fh / max(w, 1))
                height = slot_h / float(config.screen_height or 1080)
            res = Live2D(model, top=top, base=base, height=height, loop=True, motions=seq, expression=expression, default_fade=0.15)
            VN_RUNTIME_ASSET_STATUS["live2d"][status_key] = "loaded_genuine_model"
            return res
        except Exception as exc:
            VN_RUNTIME_ASSET_STATUS["live2d"][status_key] = "fallback: " + str(exc)
            return None

    @_vn_lru_cache(maxsize=256)
    def vn_dialogue_portrait(character, emotion, cue=None, reduced_motion=False, line_id=None, live_enabled=True):
        """Return side portrait for say screen: Live2D -> layered lip-sync rig -> auto-cropped bust sprite."""
        if not character or character == "narrator":
            return None
        if live_enabled and not reduced_motion:
            model = vn_live2d_for(character, emotion, side=True, cue=cue)
            if model is not None:
                return model
            rig_fn = getattr(store, "vn_dialogue_layered_rig", None)
            if rig_fn:
                rig = rig_fn(character, emotion, cue, line_id)
                if rig is not None:
                    return rig

        path_fn = getattr(store, "vn_character_path", None)
        path = path_fn(character, emotion) if path_fn else None
        if not path and path_fn and emotion != "neutral":
            path = path_fn(character, "neutral")
        if not path:
            return None
        try:
            crop = vn_verified_sprite_crop(path)
            if crop is None:
                crop = (0, 0) + tuple(renpy.image_size(path))
            x, y, w, h = crop
            is_mascot = character in getattr(store, "VN_MASCOT_ACTORS", set())
            if not is_mascot:
                h = max(1, int(round(h * 0.62)))
            portrait = Transform(Crop((x, y, w, h), Image(path)), xysize=(210, 240), fit="contain")
        except Exception as exc:
            VN_RUNTIME_ASSET_STATUS["warnings"].append("Portrait error " + path + ": " + str(exc))
            return None

        if reduced_motion:
            return portrait
        if cue == "slime_bounce" or is_mascot:
            return vn_mascot_idle_bob(portrait)
        if cue == "tsun_shake" or emotion in ("flustered", "angry"):
            return vn_fluster_jump(portrait)
        if emotion in ("sad", "serious"):
            return vn_sigh(portrait)
        if emotion in ("warm", "playful", "happy"):
            return vn_nod(portrait)
        return vn_char_duo_breath(portrait)
