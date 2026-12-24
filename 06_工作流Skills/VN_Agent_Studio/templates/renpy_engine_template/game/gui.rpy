# -*- coding: utf-8 -*-
# Commercial 1920x1080 GUI config with automatic CJK font resolution,
# optional ui_theme.json palette customization, slim auto-hiding scrollbars,
# and zero missing external PNG dependencies.

init offset = -2

init python:
    import json as _gui_json
    import os as _gui_os

    gui.init(1920, 1080)

    def _vn_resolve_cjk_font():
        for rel in (
            "fonts/NotoSansCJKSC-Regular.otf",
            "fonts/NotoSansSC-Regular.otf",
            "fonts/NotoSansSC-Regular.ttf",
            "fonts/SourceHanSansSC-Regular.otf",
        ):
            if renpy.loadable(rel):
                return rel
        # Scan any user-supplied font inside game/fonts/
        try:
            for fn in renpy.list_files():
                if fn.startswith("fonts/") and fn.lower().endswith((".otf", ".ttf", ".ttc")):
                    return fn
        except Exception:
            pass
        # Windows system CJK fallback so Chinese/Japanese never renders as tofu boxes
        for win_font in (
            "C:/Windows/Fonts/msyh.ttc",
            "C:/Windows/Fonts/msyhbd.ttc",
            "C:/Windows/Fonts/simhei.ttf",
            "C:/Windows/Fonts/meiryo.ttc",
        ):
            if _gui_os.path.isfile(win_font):
                return win_font
        return "DejaVuSans.ttf"

    def _vn_load_ui_theme():
        defaults = {
            "accent_color": "#e6c875",
            "idle_color": "#d2dce0",
            "hover_color": "#fff2c2",
            "selected_color": "#7dffba",
            "insensitive_color": "#637480",
            "text_color": "#f3f5f8",
            "interface_text_color": "#e6eeed",
            "name_text_color": "#f4d17a",
            "textbox_bg": "#0c1320d9",
            "textbox_bg_hc": "#05080ff2",
            "namebox_bg": "#1a2638ee",
            "menu_bg": "#0e1522",
            "panel_bg": "#151f30d6",
        }
        try:
            if renpy.loadable("ui_theme.json"):
                with renpy.file("ui_theme.json") as f:
                    defaults.update(_gui_json.loads(f.read().decode("utf-8-sig")))
        except Exception:
            pass
        return defaults

    VN_THEME = _vn_load_ui_theme()
    VN_CJK_FONT = _vn_resolve_cjk_font()

define gui.accent_color = VN_THEME["accent_color"]
define gui.idle_color = VN_THEME["idle_color"]
define gui.idle_small_color = "#b8c8ce"
define gui.hover_color = VN_THEME["hover_color"]
define gui.selected_color = VN_THEME["selected_color"]
define gui.insensitive_color = VN_THEME["insensitive_color"]
define gui.muted_color = "#435869"
define gui.hover_muted_color = "#7a95a8"
define gui.text_color = VN_THEME["text_color"]
define gui.interface_text_color = VN_THEME["interface_text_color"]
define gui.name_text_color = VN_THEME["name_text_color"]

define gui.text_font = VN_CJK_FONT
define gui.name_text_font = VN_CJK_FONT
define gui.interface_text_font = VN_CJK_FONT

define gui.text_size = 33
define gui.name_text_size = 34
define gui.interface_text_size = 27
define gui.label_text_size = 36
define gui.title_text_size = 74
define gui.notify_text_size = 24

define gui.textbox_height = 272
define gui.textbox_yalign = 1.0
define gui.name_xpos = 280
define gui.name_ypos = -48
define gui.dialogue_xpos = 280
define gui.dialogue_ypos = 36
define gui.dialogue_width = 1480

define gui.slot_cols = 3
define gui.slot_rows = 2
define gui.slot_spacing = 24
define gui.file_slot_cols = 3
define gui.file_slot_rows = 2
define config.thumbnail_width = 384
define config.thumbnail_height = 216

define gui.scrollbar_size = 8
define gui.slider_size = 18
define gui.bar_size = 12
define gui.unscrollable = "hide"
define gui.history_length = 250
define config.developer = True

style default:
    font gui.text_font
    size gui.text_size
    color gui.text_color
    language "unicode"
    line_spacing 6

style text:
    outlines [(1, "#050d1688", 0, 1)]

style input:
    font gui.interface_text_font
    size 28
    color gui.text_color

style hyperlink_text:
    color gui.accent_color
    hover_color gui.hover_color
    hover_underline True

style button:
    padding (18, 10)
    background None
    hover_background Solid("#e6c8751f")

style button_text:
    font gui.interface_text_font
    size 27
    idle_color gui.idle_color
    hover_color gui.hover_color
    selected_color gui.selected_color
    insensitive_color gui.insensitive_color
    outlines []

style label_text:
    font gui.interface_text_font
    size 32
    color gui.accent_color
    outlines [(1, "#040a12aa", 0, 1)]

style bar:
    ysize 12
    left_bar Solid("#52e096")
    right_bar Solid("#1e3444")
    thumb None
    thumb_shadow None

style slider:
    ysize 18
    left_bar Solid("#e6c875")
    right_bar Solid("#233a4a")
    thumb Solid("#fff4cc", xsize=14, ysize=28)
    thumb_offset 7
    thumb_shadow None

style vslider:
    xsize 18
    top_bar Solid("#233a4a")
    bottom_bar Solid("#e6c875")
    thumb Solid("#fff4cc", xsize=28, ysize=14)
    thumb_offset 7

style scrollbar:
    ysize 8
    unscrollable "hide"
    base_bar Solid("#172a3866")
    thumb Solid("#e6c875aa")

style vscrollbar:
    xsize 8
    unscrollable "hide"
    base_bar Solid("#172a3866")
    thumb Solid("#e6c875aa")

style frame:
    padding (24, 22)
    background Solid(VN_THEME["panel_bg"])
