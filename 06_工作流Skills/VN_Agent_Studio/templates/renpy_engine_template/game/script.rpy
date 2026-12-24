# -*- coding: utf-8 -*-
# Entry script. Compiled chapter calls live in compiled_chapters.rpy.

default vn_source_id = ""
default vn_jp_text = ""
default vn_debug_tail = []
default vn_debug_id = ""
default vn_debug_target = ""
default vn_debug_next = ""

label start:
    if renpy.has_label("vn_compiled_entry"):
        call vn_compiled_entry
    else:
        "No compiled chapters found. Run `vn-studio build-renpy` first."
    return

label vn_read_from_source:
    $ vn_debug_id = getattr(persistent, "vn_debug_source_id", "")
    if vn_debug_id not in VN_SOURCE_LOOKUP:
        $ renpy.notify(_("源段 ID 无效；已返回菜单。"))
        return
    $ vn_debug_target = VN_SOURCE_LOOKUP[vn_debug_id]["source_label"]
    $ vn_debug_tail = list(VN_SOURCE_LOOKUP[vn_debug_id].get("continuation", []))
    $ renpy.checkpoint()
    $ renpy.block_rollback()
    call expression vn_debug_target from _call_vn_src_entry
    while vn_debug_tail:
        $ vn_debug_next = vn_debug_tail.pop(0)
        call expression vn_debug_next from _call_vn_src_tail
    return
