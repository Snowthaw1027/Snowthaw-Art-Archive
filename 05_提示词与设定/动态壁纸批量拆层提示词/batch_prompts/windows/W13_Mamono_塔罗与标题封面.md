请先完整阅读我随消息附带的 Skill 文档（`SKILL.md` 与 `01-layering-and-prompts.md`），严格遵循其中的工程规范与质检标准，对本窗口上传的 5 张 CG **按顺序逐张独立完成「自主看图拆层规划 + 预设动作设计 + Nano Banana 3 分批拆层补绘 + Python 质检打包」**，做完打包一张再开下一张：
1. `card_gemini_star.png` → 输出 `mamono_card_gemini_star_layers.zip`
2. `card_leen_solemn_pray.png` → 输出 `mamono_card_leen_solemn_pray_layers.zip`
3. `星蝶交织的暮色花野.png` → 输出 `mamono_cover_twilight_flowers_layers.zip`
4. `游戏标题页图片（当前版本）.png` → 输出 `mamono_cover_title_current_layers.zip`
5. `标题封面（临时.png` → 输出 `mamono_cover_temp_layers.zip`

【核心目标（不写死拆法，请你结合原图自主判断）】
1. **自主看图、尽可能往细里拆并精致补绘**：请仔细观察每张 CG 的构图、景深、角色占比、发丝、服饰层次、手持物、双人遮挡与前景氛围，**按画面实际需要自己决定拆哪些图层与命名**，不要套固定模板也不要偷懒合并——凡是动起来能显著提升 2.5D 立体感、风动层次或交互趣味的元素都尽量独立拆出，并把被遮挡的底层（背景、颈部颌下、肩膀衣领、脸颊额头等）无缝补绘完整。
2. **自主设计预设动作（写入 `motion_plan.md` 随包打包）**：结合每张图的氛围与构图，设计清晰的 Z-Order 层级、Idle 待机动态、鼠标视差/视线互动，以及贴合剧情的 1–2 个专属触发预设动作（需要微表情差分或大肢体骨骼预留时，由你自主决定一并拆出）。

【不可妥协的工程底线（来自 Skill）】
- **像素对齐与画风锁死**：全画幅图层与原图 100% 同比例同坐标，严禁缩放偏移或改色调光影；除纯背景(RGB)与深度图(灰度L)外，全部输出**真原生 RGBA 透明 PNG（Alpha=0）**，严禁假棋盘格或纯色底。
- **基准派生与防漂移分批**：深度图严格派生自纯背景；同一角色的眼部/表情层严格派生自同一张开眼基准头（头型肤色眉鼻像素锁死）；单图规划超过 ~14–16 层时，**必须自动拆成多个连续子批次**调用 Nano Banana 3 生成，防止上下文漂移。
- **Python 自动质检与扁平打包**：每完成一张 CG，用 Python 校验文件齐全、全画幅对齐尺寸、真 RGBA 且无假透明底（不合格单张立刻重绘覆盖），生成 `check_report.txt`，将全部 PNG + `check_report.txt` + `motion_plan.md` **扁平打包**到对应 `<slug>_layers.zip` 根目录提供下载。
