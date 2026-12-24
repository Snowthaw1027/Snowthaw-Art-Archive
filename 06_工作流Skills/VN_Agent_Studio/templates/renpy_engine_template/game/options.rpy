# -*- coding: utf-8 -*-
# Parameterized Ren'Py 8.5 options. Reads project_config.json at init -100.

define gui.show_name = True
define gui.about = _("Built with VN Agent Studio (Ren'Py 8.5.3 template).")
define config.has_sound = True
define config.has_music = True
define config.has_voice = True
define config.autosave_frequency = 200
define config.rollback_enabled = True
define config.hard_rollback_limit = 256

init -100 python:
    import json as _opt_json
    _vn_proj_cfg = {
        "project_id": "vn_template",
        "title": "VN Agent Studio Project",
        "version": "0.1.0",
        "save_directory": "vn_agent_studio_template",
    }
    try:
        with renpy.file("project_config.json") as _f:
            _vn_proj_cfg.update(_opt_json.loads(_f.read().decode("utf-8-sig")))
    except Exception:
        pass
    config.name = _vn_proj_cfg["title"]
    config.version = _vn_proj_cfg["version"]
    config.save_directory = _vn_proj_cfg["save_directory"]
