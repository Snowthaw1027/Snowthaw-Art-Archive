# -*- coding: utf-8 -*-
# Native Ren'Py voice statement binding + V-key narration voice mute toggle.

default persistent.vn_mute_narration_voice = False

init -10 python:
    def vn_toggle_narration_voice():
        persistent.vn_mute_narration_voice = not getattr(persistent, "vn_mute_narration_voice", False)
        renpy.save_persistent()
        if persistent.vn_mute_narration_voice:
            renpy.sound.stop(channel="voice")
            renpy.notify(_("旁白/独白配音已静音"))
        else:
            renpy.notify(_("旁白/独白配音已开启"))
        renpy.restart_interaction()

    def try_voice(line_id):
        if not line_id:
            if renpy.music.get_playing(channel="voice"):
                renpy.sound.stop(channel="voice")
            return None

        if getattr(persistent, "vn_mute_narration_voice", False):
            speaker = None
            if "VN_DIRECTION" in globals() and line_id in VN_DIRECTION:
                speaker = VN_DIRECTION[line_id].get("speaker_actor")
            if speaker == "narrator":
                if renpy.music.get_playing(channel="voice"):
                    renpy.sound.stop(channel="voice")
                return None

        for ext in (".ogg", ".wav", ".mp3"):
            vpath = "audio/voice/{}{}".format(line_id, ext)
            if renpy.loadable(vpath):
                if "voice" in globals():
                    voice(vpath)
                elif hasattr(store, "voice"):
                    store.voice(vpath)
                else:
                    renpy.sound.play(vpath, channel="voice")
                return vpath

        if renpy.music.get_playing(channel="voice"):
            renpy.sound.stop(channel="voice")
        return None
