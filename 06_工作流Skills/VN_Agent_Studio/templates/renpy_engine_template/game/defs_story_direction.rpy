# -*- coding: utf-8 -*-
# Data-driven stage director generalized from Mamono_V01.
# Drives BG/CG transitions, spec_bg_sequence, 1-5+ actor auto-layout, inner/center Z-order,
# mascot Z-protection, speaker dimming, text hotfixes, and side-portrait state tracking.

default vn_last_human_speaker = None
default vn_stage_key = None
default vn_stage_cast = {}
default vn_current_line_id = ""
default vn_current_speaker_actor = None
default vn_current_speaker_emotion = "neutral"
default vn_current_motion = None
default persistent.vn_direction_mode = "source"

init -5 python:
    import json as vn_story_json

    def vn_load_story_json(path, fallback=None):
        try:
            with renpy.file(path) as stream:
                return vn_story_json.loads(stream.read().decode("utf-8-sig"))
        except Exception:
            return {} if fallback is None else fallback

    VN_DIRECTION = vn_load_story_json("story_direction.json", {})
    VN_SOURCE_INDEX = vn_load_story_json("source_index.json", [])
    VN_SOURCE_LOOKUP = {row["id"]: row for row in VN_SOURCE_INDEX if isinstance(row, dict) and "id" in row}
    VN_TEXT_CORRECTIONS = vn_load_story_json("text_corrections.json", {}).get("corrections", {})

    VN_STAGE_LAYOUTS = {
        1: ([0.50], 1.00),
        2: ([0.32, 0.68], 0.96),
        3: ([0.22, 0.50, 0.78], 0.92),
        4: ([0.16, 0.39, 0.61, 0.84], 0.88),
        5: ([0.12, 0.31, 0.50, 0.69, 0.88], 0.84),
    }

    def vn_cg_has_art(stem):
        return any(renpy.loadable("images/cg/" + stem + ext) for ext in (".png", ".webp", ".jpg", ".jpeg"))

    def vn_apply_text_correction(line_id, text):
        if line_id in VN_TEXT_CORRECTIONS:
            return VN_TEXT_CORRECTIONS[line_id]
        return text

    def vn_direct(line_id):
        global vn_stage_key, vn_stage_cast, vn_last_human_speaker
        if line_id not in VN_DIRECTION:
            store.vn_current_line_id = line_id
            store.vn_current_speaker_actor = None
            store.vn_current_speaker_emotion = "neutral"
            store.vn_current_motion = None
            return
        state = VN_DIRECTION[line_id]
        mode = "spec" if persistent.vn_direction_mode == "spec" else "source"
        bg = state.get(mode + "_bg") or state.get("source_bg")
        cg = state.get(mode + "_cg") if mode == "spec" else state.get("source_cg")
        if cg and not vn_cg_has_art(cg):
            cg = None
        cold = (mode == "source" and state.get("cold_tint", False))
        key = (mode, "cg" if cg else "bg", cg or bg, cold)
        changed = (key != vn_stage_key)

        if changed:
            if mode == "spec":
                for intermediate_bg in state.get("spec_bg_sequence", [])[:-1]:
                    renpy.scene()
                    renpy.show("bg " + intermediate_bg)
                    renpy.with_statement(dissolve)
            renpy.scene()
            if cg:
                renpy.show("cg " + cg)
                marker = getattr(store, "vn_mark_cg_seen", None)
                if marker:
                    marker(cg)
            elif bg:
                transforms = [Transform(matrixcolor=SaturationMatrix(0.36) * TintMatrix("#b2c5d7"))] if cold else []
                renpy.show("bg " + bg, at_list=transforms)
            vn_stage_cast = {}
            vn_stage_key = key
            vn_last_human_speaker = None

        speaker = state.get("speaker_actor")
        speaker_emo = (state.get("emotions") or {}).get(speaker, "neutral") if speaker else "neutral"
        speaker_motion = state.get("motion")

        if not cg:
            cast = state.get("cast", [])
            for old_actor in list(vn_stage_cast):
                if old_actor not in cast:
                    renpy.hide(old_actor)

            humans = [a for a in cast if a not in VN_MASCOT_ACTORS]
            hc = len(humans)
            if hc in VN_STAGE_LAYOUTS:
                xcenters, slot_zoom = VN_STAGE_LAYOUTS[hc]
            elif hc > 5:
                step = 0.78 / float(hc - 1)
                xcenters = [round(0.11 + i * step, 3) for i in range(hc)]
                slot_zoom = 0.80
            else:
                xcenters, slot_zoom = [], 1.0

            multi = len(cast) >= 2
            if speaker in humans:
                vn_last_human_speaker = speaker
            elif vn_last_human_speaker not in humans:
                vn_last_human_speaker = None

            current = {}
            for actor in cast:
                emotion = (state.get("emotions") or {}).get(actor, "neutral")
                motion = speaker_motion if actor == speaker else None
                is_active = (actor == speaker) if (multi and speaker in cast) else None
                is_mascot = actor in VN_MASCOT_ACTORS

                if is_mascot:
                    actor_z = 20 if is_active is True else 18
                    pose_tr = vn_mascot_slot(xc=0.20, yp=0.98, z=0.45)
                else:
                    idx = humans.index(actor)
                    if is_active is True:
                        actor_z = 15
                    elif is_active is None and actor == vn_last_human_speaker:
                        actor_z = 13
                    else:
                        mid = (hc - 1) / 2.0
                        actor_z = 11 if (hc >= 3 and abs(idx - mid) < 0.6) else 10
                    pose_tr = vn_stage_slot(xc=xcenters[idx], yp=1.0, z=slot_zoom)

                sig = (emotion, actor_z, motion, is_active)
                if vn_stage_cast.get(actor) != sig:
                    # Constant 3-layer transform stack (pose -> speaker_focus -> motion/idle)
                    trs = [pose_tr]
                    if is_active is False:
                        trs.append(vn_speaker_dimmed)
                    else:
                        trs.append(vn_speaker_active)
                    if motion and hasattr(store, motion):
                        trs.append(getattr(store, motion))
                    elif is_mascot:
                        trs.append(vn_mascot_idle_bob)
                    else:
                        trs.append(vn_motion_none)
                    renpy.show(actor + " " + emotion, at_list=trs, zorder=actor_z)
                current[actor] = sig
            vn_stage_cast = current

        if changed:
            renpy.with_statement(dissolve)

        store.vn_current_line_id = line_id
        store.vn_current_speaker_actor = speaker if (speaker and speaker != "narrator") else None
        store.vn_current_speaker_emotion = speaker_emo
        store.vn_current_motion = speaker_motion

        audio_hook = getattr(store, "vn_audio_for_scene", None)
        if audio_hook:
            audio_hook(line_id, bg, cg)
