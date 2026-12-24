# 02 美术提示词工程、灰测门禁、并发缓存生图与双轨入库

## 一、分级角色出图与灰测先行标准（Stage 3–4 门禁）
所有决定第一印象的视觉资产必须遵循 **小范围灰测 → 人工拍板（`human_confirmed: true`）→ 批量放量** 的门禁节奏：

| 分级 | 适用对象 | 出图与灰测策略 |
| :--- | :--- | :--- |
| **Tier 1 主角群** | 女主 / 核心搭档 | 先出无背景透明母图 `*_neutral_a.png`；用 `--pilot-ab` 并行跑 **结构化 A 版** 与 **自然语言 B 版** 灰测候选，人工在审图台定稿母图后再以母图为固定【图1】批量扩展表情与动作差分（6–10 槽） |
| **Tier 2 重要配角** | 章节关键人物 | 先定 1 张母图灰测确认画风与瞳发锚点不串台，再扩 2–4 个核心高频表情槽 |
| **Tier 3 龙套 / 路人** | 单场次配角 | 单态立绘或剪影复用，不做冗余差分 |
| **BG 场景母图** | 全剧核心地点 | 按色温/建筑风格分主题组（≤10 张/组）纯文直出，先抽 2 张灰测锁定画风后再放量；昼夜/天气差分通过 `chain_from` 串行继承母图，原地改光影不漂几何 |
| **事件 CG** | 剧情核心高光 | 严禁直接乱塞多张风格参考图；必须走**两步构图法**并先灰测 1–2 张确认人物脸型与背景光影融合度 |

---

## 二、沉淀自第一卷的四大美术铁律（已编码进 `config/style_presets/anime_vn_default.yaml`）
1. **先锁定母图，再解放站姿**：立绘差分以定稿母图为固定【图1】，提示词明确要求自然重心偏移/微侧身与对应肢体动态，严禁写死僵硬证件照站姿。
2. **严禁参考图污染（编译器硬拦截）**：
   - CG 任务**绝不可**同时挂载「角色母图」+「背景画风参考 / 人物画风参考」（极易导致五官串台、画风撕裂）。
   - 标准两步构图法：先产出对应场景的无人空 BG，再以「空 BG + 角色母图」合图；或在单张已定稿 CG 上局部 Edit 微调表情/背景。
3. **BG 分组纯文直出 + `chain_from` 串行昼夜差分**：
   - 同主题 BG 保持相同 `shared_spec` 以最大化服务端前缀缓存命中；
   - `_dusk` / `_night` / `_rain` 等氛围差分通过 `chain_from` 指向上级白天母图，自动串行传递 `previous_response_id`，避免建筑透视漂移。
4. **高危字面词自动扫描与安全替代**：
   - `吐魂` → 易多画小幽灵，改为「眼神失焦、嘴角微张的脱力表情」；
   - `双手横剑` → 易抓剑刃或长出第三只手，改为「双手稳握剑柄、剑身斜指地面」；
   - `不拔刃` → 模型常忽略“不”字直接裸刃，改为「手按已入鞘的剑柄」；
   - `ω形/猫猫嘴` → 易画成诡异裂口，改为「俏皮微翘的得意浅笑」；
   - `立正/双脚并拢` → 极易僵硬纸片人，改为「重心落在单脚、自然放松的 3/4 微侧身站姿」。

---

## 三、并发前缀缓存架构（`vn_studio/art/batch_image_gen.py`）
完整承接并升级自 `GPT_Image_Workbench_v2.2.1/app.py` 的 `/v1/responses` 思路：
- 按 `(main_model, image_model, quality, size, background, complexity, shared_spec, ordered ref sha256)` 派生稳定的 `prompt_cache_key` 分桶；
- 支持从 `image_batch_job.json` 或单任务读取 `cache_mode`（`explicit` / `implicit`）与 `cache_ttl`（默认 `30m`），并对支持显式断点的模型正确放置 `prompt_cache_breakpoint`；
- 每桶**先同步发 1 个预热请求**（拿到 `comparison_response_id` 预热服务端前缀缓存），其余任务由 `ThreadPoolExecutor` 并发执行，内置 HTTP 429/5xx 指数退避重试；
- 本地 `local_cache/<sha256>.png` + 断点续传 + `logs/usage.jsonl` 账单日志（如实记录 `cached_tokens`、`cache_write_tokens` 与图像工具计费边界提示）；
- 若任务指定了 `review_cn_path`，出图或命中本地缓存时自动同步镜像中文审阅副本。

---

## 四、本地闭环多模态审图 + 2 轮止损路由 + 双轨入库
1. **确定性本地硬检（`qc-images`）**：自动拦截白边/半透明脏边、非透明立绘、空白/损坏图、宽高比错位；连续自动重试 **2 轮** 仍失败的资产自动移入 `03_REVIEW_QUEUE/manual_fix_queue/` 止损，避免死循环烧钱。
2. **本地多模态盲审（默认在本地 Agent / Antigravity 直接读图执行）**：
   - 核查清单：① 手指数量与关节自然度；② 瞳色/发饰/服装锚点与 `01_BIBLE.md` 一致；③ 多人 CG 无串台、无凭空多出不在场角色；④ 画面无乱码文字/水印；⑤ 透明立绘在棋盘格/黑底/白底下均无毛边。
   - 如需省额度，可将 `multimodal_qc_tasks.json` 打包丢给 Gemini 网页端作为备选。
3. **人工选型与双轨原子入库（`build-image-review` + `apply-assets`）**：
   - 在 `review_studio.html`（支持棋盘格/白/黑底切换与 **100% 放大灯箱检视**）或 Ren'Py 游戏内审图台选定最终版，导出带 `human_confirmed: true` 的 `asset_selection.json`；
   - 执行 `apply-assets` 一次性原子同步至三条目录，彻底杜绝运行态与中文审阅态脱节：
     - `04_ASSETS/runtime/{bg,cg,characters}/`（英文 ID 运行态）
     - `04_ASSETS/review_cn/{01_游戏背景_BG,02_游戏CG,03_角色立绘_Sprites}/` + `ASSET_INDEX_CN.json`（中文可读审阅副本）
     - `05_RENPY_GAME/game/images/`（Ren'Py 工程直读镜像）
