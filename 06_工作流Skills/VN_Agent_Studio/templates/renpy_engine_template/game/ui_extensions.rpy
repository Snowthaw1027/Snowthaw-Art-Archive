# -*- coding: utf-8 -*-
# Data-driven 4-Column CG Gallery, Chapter-Filtered Source Locator, and Reading Accessibility toggles.
# Generalized from Mamono_V01/game/ui_extensions.rpy.

default persistent.vn_seen_cgs = {}
default persistent.vn_unlock_all_cg = False
default persistent.vn_debug_source_id = ""
default persistent.vn_large_text = False
default persistent.vn_high_contrast = False
default persistent.vn_reduce_motion = False
default persistent.vn_show_side_avatar = True
default persistent.vn_side_live_portrait = True
default persistent.vn_show_bilingual_jp = True

init -4 python:
    import json as _ui_json

    def _vn_load_cg_entries():
        try:
            with renpy.file("cg_manifest.json") as f:
                data = _ui_json.loads(f.read().decode("utf-8-sig"))
            out = []
            for item in data.get("cgs", []):
                cid = item["id"]
                out.append({
                    "id": cid,
                    "title": item.get("title", cid),
                    "category": item.get("category", "cards" if cid.startswith("card_") else "story"),
                })
            return out
        except Exception:
            return []

    VN_CG_ENTRIES = _vn_load_cg_entries()
    VN_CG_TITLES = [(e["id"], e["title"]) for e in VN_CG_ENTRIES]

    def vn_ui_cg_path(stem):
        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            rel = "images/cg/" + stem + ext
            if renpy.loadable(rel):
                return rel
        return None

    def vn_mark_cg_seen(stem):
        if vn_ui_cg_path(stem):
            seen = dict(persistent.vn_seen_cgs or {})
            seen[stem] = True
            persistent.vn_seen_cgs = seen
            renpy.save_persistent()

    def vn_ui_cg_status(stem):
        if not vn_ui_cg_path(stem):
            return "未就绪"
        if getattr(persistent, "vn_unlock_all_cg", False):
            return "可回看"
        return "可回看" if (persistent.vn_seen_cgs or {}).get(stem) else "未解锁"

    def vn_ui_cg_stats():
        total = len(VN_CG_ENTRIES)
        unlocked = sum(1 for e in VN_CG_ENTRIES if vn_ui_cg_status(e["id"]) == "可回看")
        return unlocked, total

    def vn_ui_cg_categories():
        seen = []
        for e in VN_CG_ENTRIES:
            c = e["category"]
            if c not in seen:
                seen.append(c)
        return seen

    def vn_reset_cg_gallery():
        persistent.vn_seen_cgs = {}
        persistent.vn_unlock_all_cg = False
        renpy.save_persistent()
        renpy.restart_interaction()

    def vn_ui_source_chapters():
        items = VN_SOURCE_INDEX if "VN_SOURCE_INDEX" in globals() else []
        chs = []
        for r in items:
            c = str(r.get("chapter", ""))
            if c and c not in chs:
                chs.append(c)
        return chs

    def vn_ui_find_sources(query, chapter="all"):
        q = str(query or "").strip().lower()
        items = VN_SOURCE_INDEX if "VN_SOURCE_INDEX" in globals() else []
        res = [
            r for r in items
            if (chapter == "all" or str(r.get("chapter", "")) == chapter)
            and (not q or q in (str(r.get("id", "")) + " " + str(r.get("speaker", "")) + " " + str(r.get("cn_text", ""))).lower())
        ]
        return res[:80], len(res)

    def vn_ui_jump_source(source_id):
        if not renpy.has_label("vn_read_from_source"):
            renpy.notify(_("当前构建没有源段定位入口。"))
            return
        persistent.vn_debug_source_id = source_id
        renpy.save_persistent()
        renpy.run(Start("vn_read_from_source"))

style filter_pill_button is button:
    padding (18, 8)
    background Solid("#1e293be6")
    hover_background Solid("#334155f5")
    selected_background Solid("#2f7d57")

style filter_pill_button_text is button_text:
    size 21
    idle_color "#cbd5e1"
    hover_color "#ffffff"
    selected_color "#ffffff"

screen cg_gallery():
    tag menu
    default cg_filter = "all"
    $ unlocked_cnt, total_cnt = vn_ui_cg_stats()
    $ categories = vn_ui_cg_categories()
    $ filtered = [e for e in VN_CG_ENTRIES if cg_filter == "all" or e["category"] == cg_filter]

    use game_menu(_("事件图鉴"), scroll="viewport"):
        if not VN_CG_ENTRIES:
            text _("当前项目尚未登记事件 CG（在 cg_manifest.json 中配置）。") size 26 color "#cbd5e1"
        else:
            hbox:
                spacing 24
                yalign 0.5
                vbox:
                    spacing 6
                    text ("◆ 已收集 [unlocked_cnt] / [total_cnt]") size 25 color gui.accent_color
                    bar value StaticValue(unlocked_cnt, max(1, total_cnt)) xsize 340 ysize 10
                textbutton (_("全解锁预览:开") if persistent.vn_unlock_all_cg else _("全解锁预览:关")):
                    style "filter_pill_button"
                    action ToggleField(persistent, "vn_unlock_all_cg")
                textbutton _("重置进度"):
                    style "filter_pill_button"
                    action Confirm(_("确定要重置全部事件 CG 的收集进度吗？"), Function(vn_reset_cg_gallery))

            if len(categories) > 1:
                hbox:
                    spacing 12
                    textbutton _("全部") style "filter_pill_button" action SetScreenVariable("cg_filter", "all") selected cg_filter == "all"
                    for cat in categories:
                        textbutton cat style "filter_pill_button" action SetScreenVariable("cg_filter", cat) selected cg_filter == cat

            $ cols = 4
            $ rows = max(1, (len(filtered) + cols - 1) // cols)
            grid cols rows:
                spacing 18
                for entry in filtered:
                    $ stem = entry["id"]
                    $ title = entry["title"]
                    $ p = vn_ui_cg_path(stem)
                    $ status = vn_ui_cg_status(stem)
                    $ unlocked = (status == "可回看" and bool(p))
                    button:
                        xsize 322
                        ysize 226
                        padding (12, 12)
                        background Solid("#1e293b")
                        hover_background Solid("#334155")
                        sensitive unlocked
                        action Show("vn_cg_full", stem=stem, title=title)
                        vbox:
                            align (0.5, 0.5)
                            spacing 8
                            if unlocked:
                                add Transform(p, xysize=(296, 164), fit=("contain" if stem.startswith("card_") else "cover")) xalign 0.5
                            else:
                                frame:
                                    xsize 296
                                    ysize 164
                                    background Solid("#0f172a")
                                    text status align (0.5, 0.5) size 22 color "#64748b"
                            text title size 19 color ("#f8fafc" if unlocked else "#64748b") xsize 296 xmaximum 296 text_align 0.5 xalign 0.5
                for _pad in range(rows * cols - len(filtered)):
                    null width 322 height 226

screen vn_cg_full(stem, title):
    modal True
    zorder 210
    $ p = vn_ui_cg_path(stem)
    add Solid("#050a10f5")
    if p:
        button:
            xfill True
            yfill True
            background None
            padding (0, 0)
            action Hide("vn_cg_full")
            add Transform(p, xysize=(1840, 1020), fit="contain") align (0.5, 0.5)
    frame:
        xpos 36
        ypos 28
        padding (22, 12)
        background Solid("#091926d8")
        hbox:
            spacing 20
            yalign 0.5
            text ("◆ " + title) size 24 color gui.accent_color
            textbutton _("点击任意处或按 Esc 返回") text_size 20 action Hide("vn_cg_full")
    key "game_menu" action Hide("vn_cg_full")

screen source_locator():
    tag menu
    default query = ""
    default chapter = "all"
    $ chapters = vn_ui_source_chapters()
    use game_menu(_("剧情段落定位"), scroll="viewport"):
        frame:
            background Solid("#0f172a")
            padding (16, 10)
            xsize 1200
            input value ScreenVariableInputValue("query") length 80 size 26
        if chapters:
            hbox:
                spacing 10
                textbutton _("全部") style "filter_pill_button" action SetScreenVariable("chapter", "all") selected chapter == "all"
                for ch in chapters:
                    textbutton ch style "filter_pill_button" action SetScreenVariable("chapter", ch) selected chapter == ch
        $ matched, total = vn_ui_find_sources(query, chapter)
        text _("匹配 [total] 段（最多显示 80 段）") size 22 color gui.accent_color
        for row in matched:
            textbutton (str(row.get("id", "")) + " · " + str(row.get("speaker", "")) + " : " + str(row.get("cn_text", ""))[:72]).replace("{", "{{"):
                substitute False
                text_size 22
                action Confirm(_("建议先保存当前进度。确定从此源段开始阅读？"), Function(vn_ui_jump_source, row["id"]))
