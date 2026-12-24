# 视觉小说批量出图最终提示词导读

本目录汇总了《魔物使いの娘 ～緑の瞳の少女～》第一卷（Mamono V01）批量出图期间沉淀下来的最终提示词与规范，并与 [VN_Agent_Studio 美术提示词工程文档](../../06_工作流Skills/VN_Agent_Studio/docs/02_ART_PROMPT_ENGINEERING.md) 及 [默认画风预设 anime_vn_default.yaml](../../06_工作流Skills/VN_Agent_Studio/config/style_presets/anime_vn_default.yaml) 互为印证。

## 核心文件索引

| 文件 | 阶段/用途 | 说明 |
| :--- | :--- | :--- |
| `角色立绘提示词.md` | 角色立绘母图与差分 | 主要角色的固定锚点、表情与服装描述 |
| `V3 琳恩【版本 A：结构化精准提示词】与【版本 B：一般自然语言提示词】.md` | Tier-1 灰测 A/B 对比 | 同角色结构化 vs 自然语言提示词效果对照 |
| `mamono_all_72_bg_gpt_structured_textonly_v3_1.md` | 72 张场景 BG 终版 | 纯文直出 + 同主题 `shared_spec` 分组缓存规范 |
| `游戏CG最终提示词.md` | 剧情事件 CG 终版 | 核心高光 CG 提示词 |
| `mamono_full_bg_cg_npc_monster_prompts.md` | 全量汇总版 | BG / CG / NPC / 魔物完整清单（最新汇总） |
| `bg_cg_npc_monster_prompts.md` | 早期整合版 | 留档备查 |
| `v01_master_execution_framework.md` | 第一卷总执行框架 | 三线协作与阶段验收 |
| `《魔物使いの娘》轻百合中幅改编方法论手册...（永久存档版 · 校准终版）.md` | 改编方法论终版 | 剧本、美术、配音三线总任务清单 |
| `HANDOFF_README.md` | Antigravity 交接包说明 | 清洗后 49 张 NPC/魔物立绘交接备注 |

## 沉淀到 `VN_Agent_Studio` 的四条最终铁律

1. **Tier 1–3 分级与灰测先行**：主角先出无背景母图做 A/B 灰测（`human_confirmed: true`），再以母图为固定【图1】扩表情与动作差分。
2. **BG 分组纯文直出 + `chain_from` 串行昼夜差分**：同主题共享 `shared_spec` 提高服务端前缀缓存命中；黄昏/夜晚/雨雪差分串行继承母图，防止建筑透视漂移。
3. **CG 两步构图法（防参考图污染）**：严禁把角色母图与背景/人物画风参考同时塞进同一次 CG 生图；先出无人空 BG，再以「空 BG + 角色母图」合图或局部 Edit。
4. **高危字面词替换**：避免「吐魂」（多出小幽灵）、「双手横剑」（抓剑刃/三只手）、「不拔刃」（忽略否定词）、「ω形/猫猫嘴」（裂口）、「立正/双脚并拢」（证件照僵硬站姿）。
