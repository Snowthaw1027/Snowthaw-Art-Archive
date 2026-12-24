# -*- coding: utf-8 -*-
# Dynamic character registry & sprite lookup loaded from characters_config.json.

init -15 python:
    import json as _char_json

    def _vn_load_json_safe(path, fallback):
        try:
            with renpy.file(path) as f:
                return _char_json.loads(f.read().decode("utf-8-sig"))
        except Exception:
            return fallback

    VN_CHARACTERS_CFG = _vn_load_json_safe("characters_config.json", {"characters": {}, "mascot_actors": []})
    VN_MASCOT_ACTORS = set(VN_CHARACTERS_CFG.get("mascot_actors", []))

    for _cid, _cinfo in VN_CHARACTERS_CFG.get("characters", {}).items():
        if _cid == "narrator":
            continue
        _disp_name = _cinfo.get("display_name", _cid)
        _color = _cinfo.get("color", "#f4d17a")
        setattr(store, _cid, Character(_disp_name, who_color=_color))

    def vn_character_path(character, emotion):
        for folder in (character, "npc"):
            for ext in (".png", ".webp"):
                rel = "images/characters/{}/{}_{}{}".format(folder, character, emotion, ext)
                if renpy.loadable(rel):
                    return rel
        return None
