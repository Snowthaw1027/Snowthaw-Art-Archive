# -*- coding: utf-8 -*-
# Commercial-grade reusable ATL motion, lighting, mouse parallax, framing & transition screens.
# Generalized from Mamono_V01/game/05_effects_atl.rpy & zz_stage_framing_upgrade.rpy.
# Zero hardcoded character/project asset dependencies; respects persistent.vn_reduce_motion.

init -10 python:
    _vn_parallax_state = {}

    def _vn_make_parallax_fn(factor=30.0, key="default"):
        def _parallax_cb(trans, st, at):
            if getattr(persistent, "vn_reduce_motion", False):
                trans.xoffset = 0.0
                trans.yoffset = 0.0
                return 0.25
            mx, my = renpy.get_mouse_pos()
            sw = float(config.screen_width or 1920)
            sh = float(config.screen_height or 1080)
            nx = (mx / sw - 0.5) * 2.0
            ny = (my / sh - 0.5) * 2.0
            tx = -nx * float(factor)
            ty = -ny * float(factor) * 0.6
            cx, cy = _vn_parallax_state.get(key, (0.0, 0.0))
            cx += (tx - cx) * 0.12
            cy += (ty - cy) * 0.12
            _vn_parallax_state[key] = (cx, cy)
            trans.xoffset = cx
            trans.yoffset = cy
            return 1.0 / 30.0
        return _parallax_cb

# =====================================================================
# 1. Stage Framing & Smooth Speaker Focus (from zz_stage_framing_upgrade)
# =====================================================================

transform vn_left:
    subpixel True
    xalign 0.26
    yanchor 0.0
    ypos 108
    zoom 1.12

transform vn_right:
    subpixel True
    xalign 0.74
    yanchor 0.0
    ypos 108
    zoom 1.12

transform vn_center:
    subpixel True
    xalign 0.50
    yanchor 0.0
    ypos 108
    zoom 1.12

# Dynamic multi-cast slot transform: instant placement on show, smooth glide on cast change.
transform vn_stage_slot(xc=0.50, yp=1.0, z=1.0):
    subpixel True
    xanchor 0.5
    yalign yp
    on show:
        xpos xc
        zoom z
    on replace:
        easeout 0.22 xpos xc zoom z

transform vn_mascot_slot(xc=0.22, yp=0.98, z=0.45):
    subpixel True
    xanchor 0.5
    yalign yp
    on show:
        xpos xc
        zoom z
    on replace:
        easeout 0.22 xpos xc zoom z

# Active speaker: crisp brightness + subtle 4px presence lift; Non-speaker: gentle dim
transform vn_speaker_active:
    subpixel True
    zoom 1.0
    easein 0.18 matrixcolor (BrightnessMatrix(0.00) * SaturationMatrix(1.00)) yoffset -4

transform vn_speaker_dimmed:
    subpixel True
    zoom 1.0
    easein 0.18 matrixcolor (BrightnessMatrix(-0.14) * SaturationMatrix(0.88)) yoffset 0

# =====================================================================
# 2. Character Motions & Idle Animations
# =====================================================================

transform vn_motion_none:
    subpixel True
    xoffset 0 yoffset 0 zoom 1.0 alpha 1.0 rotate 0

transform vn_mascot_idle_bob:
    subpixel True
    block:
        ease 1.5 yoffset -6
        ease 1.5 yoffset 0
        repeat

transform vn_char_duo_breath:
    subpixel True
    block:
        easein_quad 2.2 yoffset -3
        easeout_quad 2.2 yoffset 0
        repeat

transform vn_char_mid_sway:
    subpixel True
    block:
        easein_quad 2.6 xoffset 4 yoffset -2
        easeout_quad 2.6 xoffset -4 yoffset 0
        repeat

transform slime_bounce:
    subpixel True
    ease 0.10 yoffset -18 yzoom 1.08 xzoom 0.94
    ease 0.12 yoffset 4 yzoom 0.90 xzoom 1.08
    ease 0.10 yoffset -8 yzoom 1.03 xzoom 0.98
    ease 0.12 yoffset 0 yzoom 1.0 xzoom 1.0

transform tsun_shake:
    subpixel True
    linear 0.04 xoffset -10
    linear 0.04 xoffset 10
    linear 0.04 xoffset -8
    linear 0.04 xoffset 8
    linear 0.04 xoffset -4
    linear 0.04 xoffset 0

transform vn_hop:
    subpixel True
    ease 0.12 yoffset -26
    ease 0.12 yoffset 0

transform vn_nod:
    subpixel True
    ease 0.12 yoffset 14
    ease 0.14 yoffset 0

transform vn_shiver:
    subpixel True
    linear 0.04 xoffset -8
    linear 0.04 xoffset 8
    linear 0.04 xoffset -6
    linear 0.04 xoffset 6
    linear 0.04 xoffset 0

transform vn_sigh:
    subpixel True
    ease 0.25 yoffset 10
    pause 0.15
    ease 0.35 yoffset 0

transform vn_fluster_jump:
    subpixel True
    ease 0.10 yoffset -20 xoffset -8
    ease 0.10 yoffset 0 xoffset 8
    ease 0.10 xoffset 0

transform vn_enter_left:
    subpixel True
    xoffset -160 alpha 0.0
    easeout 0.32 xoffset 0 alpha 1.0

transform vn_enter_right:
    subpixel True
    xoffset 160 alpha 0.0
    easeout 0.32 xoffset 0 alpha 1.0

transform vn_exit_left:
    subpixel True
    easein 0.28 xoffset -180 alpha 0.0

transform vn_exit_right:
    subpixel True
    easein 0.28 xoffset 180 alpha 0.0

# =====================================================================
# 3. Camera, Atmosphere, Impact & UI Entrance Transforms
# =====================================================================

transform vn_impact_shake:
    subpixel True
    linear 0.04 xoffset -14 yoffset 6
    linear 0.04 xoffset 14 yoffset -6
    linear 0.04 xoffset -8 yoffset 4
    linear 0.04 xoffset 6 yoffset -3
    linear 0.04 xoffset 0 yoffset 0

transform vn_flash_white:
    alpha 0.0
    linear 0.08 alpha 0.85
    linear 0.25 alpha 0.0

transform vn_heal_wave:
    subpixel True
    alpha 0.0 zoom 0.96
    easein 0.25 alpha 0.70 zoom 1.02
    easeout 0.45 alpha 0.0 zoom 1.08

transform vignette_dark:
    alpha 0.0
    easein 0.35 alpha 0.55

transform vn_mouse_parallax(factor=30.0, key="default"):
    subpixel True
    function _vn_make_parallax_fn(factor=factor, key=key)

transform vn_ken_burns_bg:
    subpixel True
    xalign 0.5 yalign 0.5 zoom 1.04
    block:
        ease 14.0 zoom 1.09 xoffset -16 yoffset -8
        ease 14.0 zoom 1.04 xoffset 12 yoffset 6
        repeat

transform vn_ui_textbox_in:
    subpixel True
    yoffset 14 alpha 0.0
    easeout 0.20 yoffset 0 alpha 1.0

transform vn_ui_namebox_pop:
    subpixel True
    xoffset -10 alpha 0.0
    easeout 0.16 xoffset 0 alpha 1.0

transform vn_ui_avatar_in:
    subpixel True
    yoffset 10 alpha 0.0
    easeout 0.18 yoffset 0 alpha 1.0

transform vn_ui_menu_stagger(delay_t=0.0):
    subpixel True
    xoffset -24 alpha 0.0
    pause delay_t
    easeout 0.28 xoffset 0 alpha 1.0

transform vn_chapter_line_expand:
    subpixel True
    xzoom 0.0 alpha 0.0
    easeout 0.45 xzoom 1.0 alpha 1.0

transform vn_chapter_text_kinetic(delay_t=0.12):
    subpixel True
    yoffset 18 alpha 0.0
    pause delay_t
    easeout 0.36 yoffset 0 alpha 1.0

transform vn_hud_slide:
    subpixel True
    xoffset -36 alpha 0.0
    easeout 0.26 xoffset 0 alpha 1.0

# Animated click-to-continue diamond indicator (pure text glyph, zero PNG deps)
image vn_ctc_indicator:
    Text("◆", size=24, color="#f4d17a")
    subpixel True
    block:
        ease 0.55 yoffset -5 alpha 1.0
        ease 0.55 yoffset 2 alpha 0.55
        repeat

# =====================================================================
# 4. Presentation Screens (Chapter Card, Location HUD, Eyecatch, Splash)
# =====================================================================

screen vn_chapter_card(ep_tag="CHAPTER", title_text="", sub_text=""):
    zorder 90
    frame:
        xfill True
        yfill True
        background Solid("#0c1420ee")
        vbox:
            align (0.5, 0.5)
            spacing 18
            text ep_tag size 24 color "#e6c875" xalign 0.5 at vn_chapter_text_kinetic(0.0)
            frame:
                xsize 360
                ysize 2
                xalign 0.5
                padding (0, 0)
                background Solid("#e6c875cc")
                at vn_chapter_line_expand
            text title_text size 56 color "#ffffff" xalign 0.5 at vn_chapter_text_kinetic(0.10)
            if sub_text:
                text sub_text size 28 color "#cbd5e1" xalign 0.5 at vn_chapter_text_kinetic(0.20)
    timer 2.4 action Hide("vn_chapter_card")

screen vn_location_hud(loc_text=""):
    zorder 40
    if loc_text:
        frame:
            xpos 36
            ypos 28
            padding (22, 10)
            background Solid("#0f172ad8")
            at vn_hud_slide
            text ("◆ " + loc_text) size 24 color "#f4d17a"
    timer 3.0 action Hide("vn_location_hud")

screen vn_eyecatch(img=None, ep_tag="INTERMISSION", title_text="", sub_text=""):
    zorder 95
    frame:
        xfill True
        yfill True
        background Solid("#090d14")
        if img and renpy.loadable(img):
            add img fit "cover" xalign 0.5 yalign 0.5
            add Solid("#090d1455")
        vbox:
            align (0.5, 0.84)
            spacing 10
            text ep_tag size 24 color "#e6c875" xalign 0.5 at vn_chapter_text_kinetic(0.05)
            if title_text:
                text title_text size 44 color "#ffffff" xalign 0.5 at vn_chapter_text_kinetic(0.14)
            if sub_text:
                text sub_text size 24 color "#cbd5e1" xalign 0.5 at vn_chapter_text_kinetic(0.22)
    timer 2.4 action Hide("vn_eyecatch")

screen vn_opening_splash(auto_close=True):
    zorder 200
    modal True
    add Solid("#090f1a")
    vbox:
        align (0.5, 0.5)
        spacing 16
        text "VN AGENT STUDIO" size 22 color "#94a3b8" xalign 0.5 at vn_chapter_text_kinetic(0.05)
        text config.name size 62 color "#f6d88a" xalign 0.5 at vn_chapter_text_kinetic(0.16)
        frame:
            xsize 280
            ysize 2
            xalign 0.5
            padding (0, 0)
            background Solid("#f6d88acc")
            at vn_chapter_line_expand
    button:
        xfill True
        yfill True
        background None
        action Return()
    if auto_close:
        timer 2.2 action Return()
