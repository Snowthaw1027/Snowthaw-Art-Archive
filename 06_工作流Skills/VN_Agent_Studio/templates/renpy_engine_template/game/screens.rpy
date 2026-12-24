# -*- coding: utf-8 -*-
# Commercial Ren'Py 8.5 screens (zero missing external PNG deps):
# - Wired side-portrait & 25fps lip-sync rig in say screen
# - Accessibility toggles (large text, high contrast, reduce motion, bilingual JP, side avatar)
# - Parallax title menu with automatic BG discovery
# - Paginated Save/Load with real screenshots

init -3 python:
    def vn_resolve_main_menu_bg():
        for stem in ("bg_title", "title_bg"):
            for ext in (".png", ".webp", ".jpg", ".jpeg"):
                rel = "images/bg/" + stem + ext
                if renpy.loadable(rel):
                    return rel
        try:
            for fn in sorted(renpy.list_files()):
                if fn.startswith("images/bg/") and fn.lower().endswith((".png", ".webp", ".jpg", ".jpeg")):
                    return fn
        except Exception:
            pass
        return None

screen say(who, what):
    style_prefix "say"
    $ _say_hc = getattr(persistent, "vn_high_contrast", False)
    $ _say_large = getattr(persistent, "vn_large_text", False)
    $ _say_reduce = getattr(persistent, "vn_reduce_motion", False)
    $ _say_show_av = getattr(persistent, "vn_show_side_avatar", True)
    $ _say_live = getattr(persistent, "vn_side_live_portrait", True)
    $ _say_show_jp = getattr(persistent, "vn_show_bilingual_jp", True)
    $ _say_actor = getattr(store, "vn_current_speaker_actor", None)
    $ _say_emo = getattr(store, "vn_current_speaker_emotion", "neutral")
    $ _say_cue = getattr(store, "vn_current_motion", None)
    $ _say_pid = getattr(store, "vn_current_line_id", "")
    $ _say_portrait = vn_dialogue_portrait(_say_actor, _say_emo, _say_cue, _say_reduce, _say_pid, _say_live) if (_say_show_av and _say_actor and hasattr(store, "vn_dialogue_portrait")) else None
    $ _tb_bg = VN_THEME["textbox_bg_hc"] if _say_hc else VN_THEME["textbox_bg"]
    $ _txt_sz = (gui.text_size + 6) if _say_large else gui.text_size
    $ _jp_sz = 25 if _say_large else 21

    window:
        id "window"
        xfill True
        yalign 1.0
        ysize (gui.textbox_height + 28 if _say_large else gui.textbox_height)
        background Solid(_tb_bg)
        padding (44, 20)

        if who is not None:
            frame:
                id "namebox"
                xpos (280 if _say_portrait is not None else 56)
                ypos -56
                padding (24, 8)
                background Solid(VN_THEME["namebox_bg"])
                text who id "who" size gui.name_text_size color gui.name_text_color

        hbox:
            spacing 26
            xfill True
            yfill True
            if _say_portrait is not None:
                frame:
                    xsize 220
                    ysize 236
                    background Solid("#0f172a55")
                    padding (4, 0)
                    add _say_portrait xalign 0.5 yalign 1.0
            vbox:
                spacing 10
                xfill True
                text what id "what" size _txt_sz color gui.text_color line_spacing 6 ctc "vn_ctc_indicator" ctc_position "nestled"
                if _say_show_jp and getattr(store, "vn_jp_text", ""):
                    text store.vn_jp_text size _jp_sz color ("#d8e2f0" if _say_hc else "#a8b6cc") substitute False

    if not renpy.variant("small"):
        use quick_menu

screen quick_menu():
    zorder 100
    if quick_menu:
        hbox:
            xalign 0.5
            yalign 0.992
            spacing 18
            textbutton _("回退") action Rollback() text_size 20
            textbutton _("历史") action ShowMenu('history') text_size 20
            textbutton _("快进") action Skip() alternate Skip(fast=True, confirm=True) text_size 20
            textbutton _("自动") action Preference("auto-forward", "toggle") text_size 20
            textbutton _("存档") action ShowMenu('save') text_size 20
            textbutton _("读档") action ShowMenu('load') text_size 20
            textbutton (_("日文:开") if getattr(persistent, "vn_show_bilingual_jp", True) else _("日文:关")) action ToggleField(persistent, "vn_show_bilingual_jp") text_size 20
            textbutton (_("旁白静音:开") if getattr(persistent, "vn_mute_narration_voice", False) else _("旁白静音:关")) action Function(vn_toggle_narration_voice) text_size 20
            textbutton _("设置") action ShowMenu('preferences') text_size 20
        key "v" action Function(vn_toggle_narration_voice)
        key "V" action Function(vn_toggle_narration_voice)

screen main_menu():
    tag menu
    $ _mm_bg = vn_resolve_main_menu_bg()
    add Solid("#0b1220")
    if _mm_bg:
        add Transform(_mm_bg, xysize=(1984, 1116), fit="cover") align (0.5, 0.5) at vn_mouse_parallax(factor=22.0, key="main_menu")
        add Solid("#080e1a99")
    frame:
        xpos 96
        yalign 0.5
        padding (44, 40)
        background Solid("#0b1322cc")
        vbox:
            spacing 20
            text config.name size gui.title_text_size color gui.accent_color at vn_ui_menu_stagger(0.00)
            text "VN Agent Studio · Ren'Py 8.5 Runtime" size 24 color "#94a3b8" at vn_ui_menu_stagger(0.06)
            frame:
                xsize 420
                ysize 2
                padding (0, 0)
                background Solid("#e6c87599")
            null height 8
            textbutton _("开始阅读") action Start() text_size 34 at vn_ui_menu_stagger(0.10)
            textbutton _("读取存档") action ShowMenu("load") text_size 34 at vn_ui_menu_stagger(0.15)
            textbutton _("事件图鉴") action ShowMenu("cg_gallery") text_size 34 at vn_ui_menu_stagger(0.20)
            textbutton _("剧情定位") action ShowMenu("source_locator") text_size 34 at vn_ui_menu_stagger(0.25)
            textbutton _("候选选图") action ShowMenu("native_asset_review") text_size 34 at vn_ui_menu_stagger(0.30)
            textbutton _("系统设置") action ShowMenu("preferences") text_size 34 at vn_ui_menu_stagger(0.35)
            if renpy.variant("pc"):
                textbutton _("退出") action Quit(confirm=not main_menu) text_size 34 at vn_ui_menu_stagger(0.40)

screen navigation():
    vbox:
        xpos 60
        ypos 140
        spacing 14
        textbutton _("返回") action Return() text_size 28
        textbutton _("保存") action ShowMenu("save") text_size 28
        textbutton _("读取") action ShowMenu("load") text_size 28
        textbutton _("设置") action ShowMenu("preferences") text_size 28
        textbutton _("历史") action ShowMenu("history") text_size 28
        textbutton _("事件图鉴") action ShowMenu("cg_gallery") text_size 28
        textbutton _("剧情定位") action ShowMenu("source_locator") text_size 28
        textbutton _("候选选图") action ShowMenu("native_asset_review") text_size 28
        textbutton _("主菜单") action MainMenu() text_size 28

screen game_menu(title, scroll=None, yinitial=0.0):
    style_prefix "game_menu"
    frame:
        xfill True
        yfill True
        background Solid(VN_THEME["menu_bg"])
        padding (40, 36)
        text title size 44 color gui.accent_color xpos 60 ypos 36
        use navigation
        frame:
            xpos 340
            ypos 124
            xsize 1500
            ysize 896
            background Solid(VN_THEME["panel_bg"])
            padding (28, 24)
            if scroll == "viewport":
                viewport:
                    yinitial yinitial
                    scrollbars "vertical"
                    mousewheel True
                    draggable True
                    vbox:
                        spacing 14
                        transclude
            else:
                vbox:
                    spacing 14
                    transclude

screen save():
    tag menu
    use file_slots(_("保存进度"))

screen load():
    tag menu
    use file_slots(_("读取进度"))

screen file_slots(title):
    default page_name_value = FilePageNameInputValue(pattern=_("第 {} 页"), auto=_("自动存档"), quick=_("快速存档"))
    use game_menu(title):
        hbox:
            spacing 14
            textbutton _("上一页") action FilePagePrevious() text_size 22
            textbutton _("自动") action FilePage("auto") text_size 22
            textbutton _("快速") action FilePage("quick") text_size 22
            for p in range(1, 6):
                textbutton str(p) action FilePage(p) text_size 22
            textbutton _("下一页") action FilePageNext() text_size 22
        grid gui.file_slot_cols gui.file_slot_rows:
            spacing 22
            for i in range(1, gui.file_slot_cols * gui.file_slot_rows + 1):
                button:
                    xsize 456
                    ysize 318
                    padding (14, 14)
                    background Solid("#1f2b40")
                    hover_background Solid("#2a3a56")
                    action FileAction(i)
                    vbox:
                        spacing 8
                        xalign 0.5
                        frame:
                            xsize 384
                            ysize 216
                            padding (0, 0)
                            background Solid("#0f172a")
                            xalign 0.5
                            add FileScreenshot(i) xalign 0.5 yalign 0.5
                        text FileTime(i, format=_("{#file_time}%Y-%m-%d %H:%M"), empty=_("空存档槽")) size 20 color "#cbd5e1" xalign 0.5
                        text FileSaveName(i) size 18 color gui.accent_color xalign 0.5

screen preferences():
    tag menu
    use game_menu(_("系统设置"), scroll="viewport"):
        hbox:
            spacing 44
            vbox:
                spacing 12
                text _("显示模式") size 28 color gui.accent_color
                textbutton _("窗口") action Preference("display", "window")
                textbutton _("全屏") action Preference("display", "fullscreen")
                null height 10
                text _("快进与文字") size 28 color gui.accent_color
                text _("文字显示速度") size 22
                bar value Preference("text speed") xsize 320 ysize 18
                text _("自动前进延迟") size 22
                bar value Preference("auto-forward time") xsize 320 ysize 18
            vbox:
                spacing 12
                text _("音频音量") size 28 color gui.accent_color
                text _("音乐 BGM") size 22
                bar value Preference("music volume") xsize 360 ysize 18
                text _("音效 / 环境音") size 22
                bar value Preference("sound volume") xsize 360 ysize 18
                text _("角色语音") size 22
                bar value Preference("voice volume") xsize 360 ysize 18
            vbox:
                spacing 12
                text _("阅读辅助与演出") size 28 color gui.accent_color
                textbutton (_("双语日文对照：开") if persistent.vn_show_bilingual_jp else _("双语日文对照：关")) action ToggleField(persistent, "vn_show_bilingual_jp")
                textbutton (_("大字号阅读：开") if persistent.vn_large_text else _("大字号阅读：关")) action ToggleField(persistent, "vn_large_text")
                textbutton (_("高对比文本框：开") if persistent.vn_high_contrast else _("高对比文本框：关")) action ToggleField(persistent, "vn_high_contrast")
                textbutton (_("减弱动态特效：开") if persistent.vn_reduce_motion else _("减弱动态特效：关")) action ToggleField(persistent, "vn_reduce_motion")
                textbutton (_("侧边立绘头像：开") if persistent.vn_show_side_avatar else _("侧边立绘头像：关")) action ToggleField(persistent, "vn_show_side_avatar")
                textbutton (_("侧边动态口型：开") if persistent.vn_side_live_portrait else _("侧边动态口型：关")) action ToggleField(persistent, "vn_side_live_portrait")
                textbutton (_("旁白静音：开") if persistent.vn_mute_narration_voice else _("旁白静音：关")) action Function(vn_toggle_narration_voice)

screen history():
    tag menu
    use game_menu(_("对话历史"), scroll="viewport", yinitial=1.0):
        for h in _history_list:
            vbox:
                spacing 4
                if h.who:
                    text h.who size 24 color gui.accent_color
                text h.what size 24 color "#e2e8f0" substitute False

screen help():
    tag menu
    use game_menu(_("操作说明")):
        text _("Enter / 左键：继续阅读 · V：切换旁白/独白配音静音 · Ctrl：快进 · Esc：打开菜单") size 26

screen choice(items):
    vbox:
        align (0.5, 0.5)
        spacing 16
        for i in items:
            textbutton i.caption:
                xsize 820
                padding (28, 16)
                background Solid("#1e293be6")
                hover_background Solid("#334155f5")
                action i.action

screen confirm(message, yes_action, no_action):
    modal True
    zorder 200
    add Solid("#000000aa")
    frame:
        align (0.5, 0.5)
        padding (48, 36)
        background Solid("#1a2436")
        vbox:
            spacing 24
            text message size 28 color "#f8fafc" xalign 0.5
            hbox:
                spacing 36
                xalign 0.5
                textbutton _("确认") action yes_action text_size 28
                textbutton _("取消") action no_action text_size 28

screen notify(message):
    zorder 150
    frame:
        xalign 0.5
        ypos 40
        padding (24, 10)
        background Solid("#0f172ae0")
        text "[message!tq]" size 22 color gui.accent_color
    timer 2.4 action Hide('notify')

screen skip_indicator():
    zorder 120
    frame:
        xpos 32
        ypos 32
        padding (16, 8)
        background Solid("#0f172ad0")
        text _("快进中…") size 22 color gui.accent_color

screen input(prompt):
    vbox:
        align (0.5, 0.5)
        spacing 18
        text prompt size 28
        input id "input" size 30

screen nvl(dialogue, items=None):
    window:
        xfill True
        yfill True
        background Solid("#0c1320d8")
        padding (120, 80)
        vbox:
            spacing 16
            for d in dialogue:
                text d.what size 28
