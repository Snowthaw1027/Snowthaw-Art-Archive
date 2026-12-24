# -*- coding: utf-8 -*-
# Native in-game visual candidate asset review with real thumbnails,
# backdrop toggle, human_confirmed export, and explicit transactional Apply.

default persistent.vn_candidate_choices = {}
default vn_review_message = ""
default vn_review_backdrop = "dark"

init -5 python:
    import json as _rev_json
    import os as _rev_os

    vn_review_rows = []
    vn_review_catalog_path = None
    vn_review_last_export = None

    def vn_review_reload():
        global vn_review_rows, vn_review_catalog_path
        cands = [
            _rev_os.path.join(config.gamedir, "candidates", "catalog.json"),
            _rev_os.path.join(config.basedir, "candidates", "catalog.json"),
            _rev_os.path.abspath(_rev_os.path.join(config.basedir, "..", "03_REVIEW_QUEUE", "image_candidates", "catalog.json")),
        ]
        vn_review_catalog_path = next((p for p in cands if _rev_os.path.isfile(p)), None)
        vn_review_rows = []
        if not vn_review_catalog_path:
            return
        try:
            with open(vn_review_catalog_path, "r", encoding="utf-8-sig") as f:
                data = _rev_json.load(f)
            vn_review_rows = data.get("candidates", [])
        except Exception as exc:
            store.vn_review_message = str(exc)

    def vn_review_thumb_displayable(row):
        if not vn_review_catalog_path:
            return None
        rel = str(row.get("path", "")).replace("\\", "/")
        abs_p = _rev_os.path.normpath(_rev_os.path.join(_rev_os.path.dirname(vn_review_catalog_path), rel))
        if not _rev_os.path.isfile(abs_p):
            return None
        try:
            with open(abs_p, "rb") as f:
                raw = f.read()
            return Transform(im.Data(raw, _rev_os.path.basename(abs_p)), xysize=(260, 176), fit="contain")
        except Exception:
            return None

    def vn_review_pick(slot, cid):
        choices = dict(persistent.vn_candidate_choices or {})
        choices[slot] = cid
        persistent.vn_candidate_choices = choices
        renpy.save_persistent()
        store.vn_review_message = "已选择 " + slot + " -> " + cid

    def vn_review_export_selection():
        global vn_review_last_export
        if not persistent.vn_candidate_choices:
            store.vn_review_message = "尚未选择任何候选图。"
            return None
        out_path = _rev_os.path.join(config.savedir, "asset_selection.json")
        payload = {
            "schema_version": 1,
            "human_confirmed": True,
            "catalog": vn_review_catalog_path or "",
            "selections": [{"slot": s, "candidate_id": c} for s, c in sorted(persistent.vn_candidate_choices.items())],
        }
        _rev_os.makedirs(_rev_os.path.dirname(out_path), exist_ok=True)
        with open(out_path, "w", encoding="utf-8") as f:
            _rev_json.dump(payload, f, ensure_ascii=False, indent=2)
        vn_review_last_export = out_path
        store.vn_review_message = "已导出确认清单: " + out_path
        return out_path

    def vn_review_apply_now():
        out_path = vn_review_export_selection()
        if not out_path:
            return
        fn = getattr(store, "vn_apply_selected_assets", None)
        if not fn:
            store.vn_review_message = "未找到 vn_apply_selected_assets 导入器。"
            return
        res = fn(out_path)
        if res.get("ok"):
            store.vn_review_message = "已事务导入 {} 张美术资产，请重启或重新加载查看。".format(res.get("applied", 0))
        else:
            store.vn_review_message = "导入失败: " + str(res.get("message", "unknown error"))

screen native_asset_review():
    tag menu
    on "show" action Function(vn_review_reload)
    $ _bd_color = "#f1f5f9" if vn_review_backdrop == "light" else "#0f172a"
    use game_menu(_("候选美术选图台"), scroll="viewport"):
        hbox:
            spacing 16
            textbutton _("刷新候选") style "filter_pill_button" action Function(vn_review_reload)
            textbutton _("深色底") style "filter_pill_button" action SetVariable("vn_review_backdrop", "dark") selected vn_review_backdrop == "dark"
            textbutton _("浅色底") style "filter_pill_button" action SetVariable("vn_review_backdrop", "light") selected vn_review_backdrop == "light"
            textbutton _("导出确认清单") style "filter_pill_button" action Function(vn_review_export_selection)
            textbutton _("应用到游戏") style "filter_pill_button" action Confirm(_("将把当前选中候选图事务写入 game/images/（自动备份旧文件），确定？"), Function(vn_review_apply_now))
        if vn_review_message:
            text vn_review_message size 22 color gui.accent_color substitute False
        if not vn_review_rows:
            text _("未发现候选目录。请将候选包放在 game/candidates/catalog.json 或 03_REVIEW_QUEUE/image_candidates/catalog.json 后点击刷新。") size 24 color "#cbd5e1"
        else:
            $ cols = 4
            $ rows = max(1, (len(vn_review_rows) + cols - 1) // cols)
            grid cols rows:
                spacing 16
                for row in vn_review_rows:
                    $ _slot = str(row.get("slot", ""))
                    $ _cid = str(row.get("id", ""))
                    $ _picked = ((persistent.vn_candidate_choices or {}).get(_slot) == _cid)
                    $ _thumb = vn_review_thumb_displayable(row)
                    button:
                        xsize 324
                        ysize 268
                        padding (12, 12)
                        background Solid("#1f4a37" if _picked else "#1e293b")
                        hover_background Solid("#2b6149" if _picked else "#334155")
                        action Function(vn_review_pick, _slot, _cid)
                        vbox:
                            spacing 6
                            xalign 0.5
                            frame:
                                xsize 296
                                ysize 180
                                padding (4, 2)
                                background Solid(_bd_color)
                                if _thumb is not None:
                                    add _thumb align (0.5, 0.5)
                                else:
                                    text _("无法预览") align (0.5, 0.5) size 20 color "#64748b"
                            text (_slot + " · " + _cid) size 18 color (gui.selected_color if _picked else "#e2e8f0") xalign 0.5 substitute False
                            text ("✓ 已选用" if _picked else str(row.get("label", ""))) size 17 color ("#7dffba" if _picked else "#94a3b8") xalign 0.5 substitute False
                for _pad in range(rows * cols - len(vn_review_rows)):
                    null width 324 height 268
