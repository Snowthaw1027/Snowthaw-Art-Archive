# VN Agent Studio — 进度与验证总账 (STUDIO_PROGRESS)

- **仓库路径**: `<VN_STUDIO_ROOT>`
- **更新日期**: 2026-12-23
- **总状态**: **离线全链路与真实 Ren'Py 8.5.3 Lint 全部实测通过 ✅**

## 一、已实测跑通（Verified）
- `python -X utf8 -m vn_studio doctor` — 本机工具链就绪（Python 3.13 / Git / Node 24 / FFmpeg 9.0.1 / Ren'Py 8.5.3 SDK / `PIL` / `numpy` / `scipy` / `yaml` / `bs4` / `requests` / 只读老资产目录 / `GEMINI_API_KEY` 已检测）。
- `python -X utf8 -m unittest discover -s <VN_STUDIO_ROOT>\tests -t <VN_STUDIO_ROOT> -v` — **11 / 11 PASS**：
  - Stage 1：EPUB `<ruby><rt><rp>` 清洗、网页端批次导出与只增不覆补丁回收（纯中文改写不触发 `needs_revoice`，日文改写触发）、连续旁白/缺说话人/不在场穿帮/禁用词审计。
  - Stage 3–4：CG 参考图防串台硬拦截、高危字面词扫描、BG ≤10 分组与 A/B 提示词编译；本地 Mock HTTP 服务验证 `/v1/responses` 前缀缓存预热顺序、`prompt_cache_breakpoint`、`comparison_response_id`、HTTP 429 指数退避重试、本地 SHA256 缓存复用与 `usage.jsonl`；图片 QC 2 轮止损进人工队列与 HTML 选图审阅台。
  - Stage 2 & 5：拟声词过滤、多引擎载荷构建（`irodori_local` / `gpt_sovits_local` / `gemini_tts`）、声线锁与 Fail-Fast 路由、FFmpeg 响度统一与 `.ogg` 转码、25fps 口型包络 JSON、盲听 HTML、Lyria 4 BGM 任务包与 `-16 LUFS` 归一化。
  - 2.5D 动态壁纸 QC（纯 `PIL + numpy + scipy.ndimage`，无 `cv2` 依赖）：浅底内部针孔修补 100%、发层重叠去重与诊断热力图输出。
- `python -X utf8 -m vn_studio run-demo --out <VN_STUDIO_ROOT>\examples\mini_vn_demo\build` — **ALL GATES PASS**：
  - Ren'Py 8.5.3 `lint`：exit 0，24 screens，6 dialogue blocks，0 errors
  - 视觉资产完整性：BG=1, CG=1, Sprite=3, missing=0
  - 语音覆盖率：2/2 dialogue lines
  - 声线锁校验：2/2 PASS，Fail-Fast routing OK
  - 三套本地 HTML 工具生成：`review_studio.html` / `audition.html` / `bgm_audition.html`

## 二、待接 API Key / 本地 Irodori 实测（Pending）
- `env:OPENAI_API_KEY`：配好后按 `docs/05_API_KEY_AND_IRODORI_SETUP.md` 跑 2 张 GPT Image 真实灰测并核对服务端 `cached_tokens`。
- `irodori_local_server`（`127.0.0.1:8000`）：本地部署启动后按 `docs/05_API_KEY_AND_IRODORI_SETUP.md` 跑 3 句试音并核对请求 JSON 字段。
- `gpt_sovits_api_server`（`127.0.0.1:9880`）：仅在需要使用旧版 GPT-SoVITS 24 母本库时按需启动 `api_v2.py`。
- Lyria 4 BGM 真实网页生成：可将 `bgm_briefs/lyria_browser_tasks.md` 交由轻量模型浏览器子代理执行。
