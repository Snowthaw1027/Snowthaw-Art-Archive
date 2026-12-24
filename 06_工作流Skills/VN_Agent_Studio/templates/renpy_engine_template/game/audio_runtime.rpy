# -*- coding: utf-8 -*-
# Data-driven 3-channel audio runtime: BGM phases, BG-linked ambient loops, and one-shot SFX.

default vn_audio_music = None
default vn_audio_ambient = None
default vn_audio_pending = None
default vn_audio_last_sfx = None
default vn_audio_in_menu = False

init -4 python:
    import json as _audio_json
    renpy.music.register_channel("vn_ambient", mixer="sfx", loop=True, stop_on_mute=True)
    renpy.music.register_channel("vn_story_sfx", mixer="sfx", loop=False, stop_on_mute=True)

    def _vn_load_audio_plan():
        try:
            with renpy.file("audio_plan.json") as f:
                return _audio_json.loads(f.read().decode("utf-8-sig"))
        except Exception:
            return {"bgm_by_mood": {}, "ambient_by_bg": {}, "sfx_by_pid": {}, "title_bgm": None}

    VN_AUDIO_PLAN = _vn_load_audio_plan()

    def vn_audio_apply(music_mood, ambient_name):
        global vn_audio_music, vn_audio_ambient
        bgm_map = VN_AUDIO_PLAN.get("bgm_by_mood", {})
        music_path = bgm_map.get(music_mood) if music_mood else None
        ambient_path = ("audio/sfx/vn_ambient_" + ambient_name + ".ogg") if ambient_name else None

        if music_path != vn_audio_music:
            if music_path and renpy.loadable(music_path):
                renpy.music.play(music_path, channel="music", loop=True, fadeout=1.4, fadein=1.8, relative_volume=0.55, if_changed=True)
            else:
                renpy.music.stop(channel="music", fadeout=1.0)
            vn_audio_music = music_path

        if ambient_path != vn_audio_ambient:
            if ambient_path and renpy.loadable(ambient_path):
                renpy.music.play(ambient_path, channel="vn_ambient", loop=True, fadeout=1.0, fadein=1.4, relative_volume=0.50, if_changed=True)
            else:
                renpy.music.stop(channel="vn_ambient", fadeout=1.0)
            vn_audio_ambient = ambient_path

    def vn_audio_for_scene(line_id, bg, cg=None):
        global vn_audio_pending, vn_audio_last_sfx, vn_audio_in_menu
        vn_audio_in_menu = False
        state = VN_DIRECTION.get(line_id, {}) if "VN_DIRECTION" in globals() else {}
        mood = state.get("bgm_mood")
        ambient = state.get("ambient") or VN_AUDIO_PLAN.get("ambient_by_bg", {}).get(bg)
        if renpy.is_skipping():
            vn_audio_pending = (mood, ambient)
            return
        vn_audio_pending = None
        if mood or ambient is not None:
            vn_audio_apply(mood, ambient)
        sfx_cue = state.get("sfx_cue") or VN_AUDIO_PLAN.get("sfx_by_pid", {}).get(line_id)
        if sfx_cue and line_id != vn_audio_last_sfx:
            spath = "audio/sfx/" + sfx_cue + ".ogg"
            if renpy.loadable(spath):
                renpy.music.play(spath, channel="vn_story_sfx", loop=False, relative_volume=0.45)
            vn_audio_last_sfx = line_id

    def vn_audio_interact():
        global vn_audio_pending, vn_audio_in_menu, vn_audio_music
        if getattr(store, "main_menu", False):
            vn_audio_pending = None
            if not vn_audio_in_menu:
                vn_audio_music = None
            vn_audio_in_menu = True
            title_mood = VN_AUDIO_PLAN.get("title_mood", "title")
            vn_audio_apply(title_mood, None)
        elif vn_audio_pending is not None and not renpy.is_skipping():
            mood, ambient = vn_audio_pending
            vn_audio_pending = None
            vn_audio_apply(mood, ambient)

    config.interact_callbacks.append(vn_audio_interact)
