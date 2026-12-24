# -*- coding: utf-8 -*-
# Optional layered side-portrait rig with keyframe motion, parent-child joints,
# and smooth 25fps voice lip-sync consuming dialogue_voice_levels.json.
# Generalized from Mamono_V01/game/dialogue_rigs.rpy.

init -39 python:
    import bisect as _vn_rig_bisect
    import base64 as _vn_rig_base64
    import json as _vn_rig_json
    import math as _vn_rig_math

    def _vn_rig_load(path, fallback):
        try:
            with renpy.file(path) as f:
                return _vn_rig_json.loads(f.read().decode("utf-8-sig"))
        except Exception:
            return fallback

    VN_DIALOGUE_RIGS = _vn_rig_load("dialogue_rigs.json", {})
    VN_DIALOGUE_VOICE_LEVELS = _vn_rig_load("dialogue_voice_levels.json", {})
    VN_RIG_REST = (0.0, 0.0, 1.0, 1.0, 0.0, 1.0)

    class VNDialoguePartMotion:
        def __init__(self, keyframes, loop=True, tail=None):
            self.keyframes = tuple(tuple(frame) if len(frame) == 7 else tuple(frame) + (1.0,) for frame in keyframes)
            self.times = tuple(frame[0] for frame in keyframes)
            self.loop = loop
            self.tail = tail

        def sample(self, st):
            duration = self.times[-1]
            if self.tail is not None and st >= duration:
                return self.tail.sample(st - duration)
            t = st % duration if self.loop else min(st, duration)
            index = min(_vn_rig_bisect.bisect_right(self.times, t), len(self.times) - 1)
            left, right = self.keyframes[index - 1], self.keyframes[index]
            span = max(1e-6, right[0] - left[0])
            phase = (t - left[0]) / span
            ease = phase * phase * (3.0 - 2.0 * phase)
            values = tuple(a + (b - a) * ease for a, b in zip(left[1:], right[1:]))
            return values, self.loop or st < duration

        def __call__(self, trans, st, at):
            (x, y, sx, sy, angle, alpha), playing = self.sample(st)
            trans.xoffset = x
            trans.yoffset = y
            trans.xzoom = sx
            trans.yzoom = sy
            trans.rotate = angle
            trans.alpha = alpha
            return 1.0 / 30.0 if playing else None

    class VNDialogueJointMotion:
        """Place a registered part by following its parent joint chain."""

        def __init__(self, pivot, parents, local):
            self.pivot = pivot
            self.parents = parents
            self.local = local

        def __call__(self, trans, st, at):
            (x, y, sx, sy, angle, alpha), playing = self.local.sample(st) if self.local else (VN_RIG_REST, False)
            origin_x, origin_y = self.pivot
            px, py = origin_x + x, origin_y + y
            for (jx, jy), motion in self.parents:
                (dx, dy, _, _, turn, _), moving = motion.sample(st)
                c = _vn_rig_math.cos(_vn_rig_math.radians(turn))
                s = _vn_rig_math.sin(_vn_rig_math.radians(turn))
                vx, vy = px - jx, py - jy
                px, py = jx + c * vx - s * vy + dx, jy + s * vx + c * vy + dy
                angle += turn
                playing = playing or moving
            trans.xoffset, trans.yoffset = px - origin_x, py - origin_y
            trans.xzoom, trans.yzoom = sx, sy
            trans.rotate, trans.alpha = angle, alpha
            return 1.0 / 30.0 if playing else None

    class VNDialogueSpeechMotion(VNDialoguePartMotion):
        def __init__(self, fallback, expected, values, fps, elastic=False):
            self.fallback = fallback
            self.expected = expected
            self.values = values
            self.fps = fps
            self.elastic = elastic

        def sample(self, st):
            if renpy.music.get_playing(channel="voice") != self.expected:
                values = self.fallback.sample(st)[0] if self.fallback else VN_RIG_REST
                return values, True
            seconds = renpy.music.get_pos(channel="voice")
            if seconds is None or seconds < 0:
                return VN_RIG_REST, True
            t = seconds * self.fps
            index = int(t)
            if index >= len(self.values):
                return VN_RIG_REST, True
            nxt = min(index + 1, len(self.values) - 1)
            level = (self.values[index] + (t - index) * (self.values[nxt] - self.values[index])) / 255.0
            if self.elastic:
                return (0.0, 1.3 * level, 1.0 - 0.095 * level, 1.0 + 0.61 * level, 0.0, 1.0), True
            return (0.0, 0.35 * level, 1.0 - 0.04 * level, 1.0 + 0.27 * level, 0.0, 1.0), True

    def vn_dialogue_layered_rig(character, emotion, cue=None, line_id=None):
        data = VN_DIALOGUE_RIGS.get("characters", {}).get(character)
        if not data:
            return None
        pose_name = data.get("aliases", {}).get(emotion, emotion)
        pose = data.get("poses", {}).get(pose_name)
        if not pose:
            return None
        clips = VN_DIALOGUE_RIGS.get("clips", {})
        width, height = pose.get("canvas", data.get("canvas", [512, 512]))
        joints = pose.get("joints", {})
        joint_motions = {
            name: VNDialoguePartMotion(clips[j["clip"]], loop=False)
            for name, j in joints.items()
            if j.get("clip") in clips
        }
        voice = VN_DIALOGUE_VOICE_LEVELS.get("lines", {}).get(line_id) if line_id else None
        is_mascot = character in getattr(store, "VN_MASCOT_ACTORS", set())
        children = []
        for part in pose.get("parts", []):
            p = "images/dialogue_rigs/" + part["image"]
            if not renpy.loadable(p):
                return None
            x, y = part.get("position", (0, 0))
            ax, ay = part.get("pivot", (0.5, 0.5))
            iw, ih = part.get("size", (width, height))
            child = Image(p)
            clip = clips.get(part.get("clip"))
            motion = VNDialoguePartMotion(clip, loop=not part.get("once", False)) if clip else None
            if part.get("speech") and voice:
                ext, b64 = voice
                motion = VNDialogueSpeechMotion(
                    motion,
                    "audio/voice/" + str(line_id) + ext,
                    _vn_rig_base64.b64decode(b64),
                    VN_DIALOGUE_VOICE_LEVELS.get("fps", 25),
                    elastic=is_mascot,
                )
            pivot = (round(x + ax * iw), round(y + ay * ih))
            joint = part.get("joint")
            if joint and joint in joint_motions:
                chain = []
                while joint and joint in joint_motions:
                    chain.append((joints[joint]["pivot"], joint_motions[joint]))
                    joint = joints[joint].get("parent")
                motion = VNDialogueJointMotion(pivot, chain, motion)
            children.append(Transform(
                child,
                subpixel=True,
                rotate_pad=False,
                pos=pivot,
                anchor=(ax, ay),
                transform_anchor=True,
                function=motion,
            ))
        body = Fixed(*children, xysize=(width, height))
        gesture = clips.get(pose.get("cues", {}).get(cue, pose.get("intro")))
        idle = clips.get(pose.get("idle"))
        root_motion = None
        if gesture:
            tail = VNDialoguePartMotion(idle) if idle else None
            root_motion = VNDialoguePartMotion(gesture, loop=False, tail=tail)
        elif idle:
            root_motion = VNDialoguePartMotion(idle)
        if root_motion:
            puppet = Transform(body, subpixel=True, pos=(0.5, 0.9), anchor=(0.5, 0.9), transform_anchor=True, function=root_motion)
            body = Fixed(puppet, xysize=(width, height))
        return Transform(body, zoom=min(210.0 / width, 240.0 / height))
