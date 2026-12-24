# 00 工作流总览与 Agent 协作架构

## 一、Stage 0–6 闭环与强门禁（Stage Gates）

| 阶段 | 核心产出 | 自动化工具 | 强制人工灰测卡点 |
| :--- | :--- | :--- | :--- |
| **Stage 0 · 初始化** | 项目四件套骨架、环境体检、`style_dna.yaml` | `doctor`, `init` | 确认画风预设（默认二次元 vs 自定义参考图） |
| **Stage 1 · 剧情精读** | 双语台本、人设集、连续性账本、节奏诊断、BG/CG/BGM 候选 | `ingest-story`, `export-web-pack`, `import-web-patch`, `audit-pacing` | 序章/首章灰测确认翻译与删旁白尺度 |
| **Stage 2 · 语音管线** | 声线锁定表、全量 `.ogg`、25fps 口型包络 | `prep-voice-plan`, `build-voice-audition`, `verify-voice-lock`, `synth-voice`, `post-voice` | 盲听试音页定稿（每角色×情绪槽多选） |
| **Stage 3 · 立绘差分** | 主角母图、分级差分、去白边与入库 | `compile-prompts --pilot-ab`, `gen-images`, `qc-images`, `build-image-review` | 主角母图定稿 + A/B 提示词小批灰测 |
| **Stage 4 · BG / CG** | 分组 BG（原地昼夜差分）、合图 CG、质检报告 | `compile-prompts`, `gen-images`, `qc-images` | 每题材 2–3 张灰测；AI 自动修 2 轮止损进人工队列 |
| **Stage 5 · BGM / 2.5D** | `-16 LUFS` BGM、可选 2.5D 拆层与动态壁纸 | `plan-bgm`, `post-bgm`, `qc-25d` | BGM 试听定稿；2.5D 必查 `my=+0.75` 发顶无重影 |
| **Stage 6 · 装配验收** | 可运行 Ren'Py 8.5 工程、双门禁报告 | `build-renpy`, `run-gates` | Lint 0 错误 + 资产/声线强锁 100% PASS + 实机游玩 |

## 二、Agent 编排模式（三层最稳结构）
- **总控 Orchestrator（强规划模型）**：唯一持有 `00_STATE.json` 与阶段门禁审批权，按 `skills/vn-orchestrator/SKILL.md` 调度。
- **短上下文子代理**：只在总控冻结 `master_script.json` 与资产清单后并行启动（文本分批子代理 / 多模态盲审子代理 / 轻量浏览器子代理操作 AI Studio 生成 Lyria BGM）。
- **确定性 Python 工具链**：EPUB 清洗、并发缓存生图、FFmpeg 响度/口型、发层去重、Ren'Py 编译与 Lint 全部由代码承担（零幻觉、可复现）。

## 三、精简交接四件套 & Git 分工
- 每个项目固定维护：`00_STATE.json`（状态与 SHA256 哈希）、`01_BIBLE.md`（世界观/人设/译名/画风）、`02_MANIFESTS/`（全部结构化清单）、`03_REVIEW_QUEUE/`（待人工选图/试听/搁置精修项）。
- **Git 只管文本真相源**（代码/剧本 JSON/配置/交接文档）；大体积二进制素材走 `.gitignore` + `sha256` 清单追溯。
