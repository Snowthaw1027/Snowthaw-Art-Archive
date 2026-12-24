# VN Agent Studio

一套将**日本轻小说（EPUB/TXT/MD）**半自动制作成**精致 Ren'Py 8.5 视觉小说游戏**的本地优先 AI Agent 工作流，完整沉淀自《魔物使いの娘 ～緑の瞳の少女～》第一卷与《冬至双卷》2.5D 动态壁纸的实战经验。

## 设计原则
1. **严格隔离老项目**：所有历史工程、提示词库、语音总仓与 GPT-SoVITS 保持只读，不向 Git 提交大体积二进制素材。
2. **灰测先于批产（Stage Gate）**：文本、音色、立绘母图、BG/CG 必须先小范围灰测并产出 `human_confirmed: true` 清单后才推进批量阶段。
3. **双通道低成本**：同时支持 Antigravity 内直跑 + 导出标准化批次包交 Gemini 网页端处理再回收。
4. **引擎解耦与可替换**：语音层支持 **本地 Irodori（新主力） / 本地 GPT-SoVITS（兼容 24 母本库） / Gemini 3.8 Flash TTS（试音抽样） / mock_tone（离线验证）**；生图层升级自工作台 `v2.2.1` 支持**前缀缓存预热 + 并发批跑**。

## 快速开始
```powershell
# 1. 环境体检
python -X utf8 -m vn_studio doctor

# 2. 初始化一个新视觉小说项目
python -X utf8 -m vn_studio init --dir D:\MyVN_Project --id my_vn --title "我的视觉小说"

# 3. 零额度端到端冒烟验证（含真实 Ren'Py 8.5.3 lint）
python -X utf8 -m vn_studio run-demo --out <VN_STUDIO_ROOT>\examples\mini_vn_demo\build
```

## 文档导航
- [00_WORKFLOW_OVERVIEW.md](docs/00_WORKFLOW_OVERVIEW.md) — Stage 0–6 总流程、协作架构与四件套交接
- [01_STAGE1_STORY_PROTOCOL.md](docs/01_STAGE1_STORY_PROTOCOL.md) — 第一轮剧情精读、连续性账本与网页端往返
- [02_ART_PROMPT_ENGINEERING.md](docs/02_ART_PROMPT_ENGINEERING.md) — 立绘/BG/CG 铁律、Style DNA 与并发批生图
- [03_VOICE_AND_BGM_GUIDE.md](docs/03_VOICE_AND_BGM_GUIDE.md) — Irodori / GPT-SoVITS / Gemini TTS / Lyria 4 BGM
- [04_DYNAMIC_25D_AND_TIERS.md](docs/04_DYNAMIC_25D_AND_TIERS.md) — 三档动态化分层与发层重叠根治方案
- [05_API_KEY_AND_IRODORI_SETUP.md](docs/05_API_KEY_AND_IRODORI_SETUP.md) — 配置 GPT API Key 与本地 Irodori 实测清单
- [STUDIO_PROGRESS.md](STUDIO_PROGRESS.md) — 实测状态总表与续接账本
