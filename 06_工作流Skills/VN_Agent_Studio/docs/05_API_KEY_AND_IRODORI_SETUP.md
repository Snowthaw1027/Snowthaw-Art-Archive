# 05 接入 GPT API Key 与本地 Irodori 实测指南

当前工作流已在**零 API Key / 零本地 Irodori 服务**条件下跑通全部离线单测、双轨资产同步、端到端微型 Demo 及真实 Ren'Py 8.5.3 Lint。后续配齐 Key 或启动本地 TTS 服务时，按以下步骤逐项点亮实测即可。

## 一、环境变量模板（Windows PowerShell）
项目已提供标准模板 `config/env.template.ps1`（**严禁将填有真实 Key 的文件提交进 Git**）。直接在当前 PowerShell 会话粘贴或 dot-source 加载：
```powershell
$env:OPENAI_API_KEY = "sk-proj-你的真实Key"
# 若走兼容中转网关，再设置 Base URL；官方直连可省略：
# $env:OPENAI_BASE_URL = "https://你的域名/v1"

# 可选：Gemini 3.8 Flash TTS 抽样试音
# $env:GEMINI_API_KEY = "AIza-你的真实Key"

# 立即运行体检确认状态变为 [READY]
python -X utf8 -m vn_studio doctor
```

## 二、点亮 GPT Image 批量生图（强烈建议先跑 2 张灰测）
1. **0 花费离线干跑**：校验分桶 `prompt_cache_key`、图像尺寸、参考图 SHA256 以及 `cache_mode` / `cache_ttl` 配置：
   ```powershell
   python -X utf8 -m vn_studio gen-images --jobs 02_MANIFESTS\image_batch_job.json --work-dir 04_ASSETS\work_img --dry-run
   ```
2. **2 张小样本实测**：放开 2 张同前缀任务，验证预热请求拿到 `comparison_response_id` 后第二张的缓存命中与耗时：
   ```powershell
   python -X utf8 -m vn_studio gen-images --jobs 02_MANIFESTS\pilot_2jobs.json --work-dir 04_ASSETS\work_img --workers 2
   ```
3. **核对账单日志**：检查 `04_ASSETS\work_img\logs\usage.jsonl` 中的 `cached_tokens`、`cache_write_tokens` 与 `summary`（注：Responses API 的 `cached_tokens` 反映外层文本/输入前缀缓存，图像工具计费以平台实际账单为准）。
4. **审图与双轨入库**：
   ```powershell
   python -X utf8 -m vn_studio qc-images --jobs 02_MANIFESTS\image_batch_job.json --manual-queue 03_REVIEW_QUEUE\manual_fix_queue --out 02_MANIFESTS\image_qc_report.json
   python -X utf8 -m vn_studio build-image-review --catalog 03_REVIEW_QUEUE\image_candidates\catalog.json --out 03_REVIEW_QUEUE\image_candidates\review_studio.html
   # 在审图台选图并导出 asset_selection.json (human_confirmed: true) 后，原子同步至 runtime/ + review_cn/ + Ren'Py：
   python -X utf8 -m vn_studio apply-assets --project <项目目录> --selection 03_REVIEW_QUEUE\image_candidates\asset_selection.json
   ```

## 三、点亮本地 Irodori TTS（建议先跑 3 句试音）
1. 启动本地 Irodori HTTP 服务，默认监听 `http://127.0.0.1:8000`（如端口或接口路径不同，修改 `config/studio_defaults.yaml` 中的 `voice.irodori_local.base_url` 与 `endpoint`）。
2. 运行 `python -X utf8 -m vn_studio doctor`，确认 `irodori_local_server` 从 `[PEND ]` 变为 `[READY]`。
3. 执行 3 句试合成并检验声线锁：
   ```powershell
   python -X utf8 -m vn_studio verify-voice-lock --lock 02_MANIFESTS\voice_cast_lock.json
   python -X utf8 -m vn_studio synth-voice --plan 02_MANIFESTS\voice_plan_pilot.json --lock 02_MANIFESTS\voice_cast_lock.json --out-dir 04_ASSETS\raw_voice_wav --provider irodori_local
   ```
   *若 Irodori 实际版本的 JSON 字段名（如 `speaker_wav` vs `ref_audio_b64`）与默认适配器略有差异，仅需微调 `vn_studio/voice/providers/irodori_local.py` 的 `build_payload()` 一个方法，其余上下游流程无需任何改动。*

## 四、按需切换回本地 GPT-SoVITS（兼容 24 通用母本库）
启动 `<USER_HOME>\Desktop\GPT-SoVITS-v2pro-20250604-nvidia50\api_v2.py`（默认 `http://127.0.0.1:9880`），命令加上 `--provider gpt_sovits_local` 即可无缝切换，且自动沿用 `voice_cast_lock.json` 中每个角色的独立 `inference_params`。

## 五、本地闭环 vs 网页端备选说明
- 长文精读（Stage 1）与多模态审图（Stage 3–4）默认直接在本地 Agent / Antigravity 内闭环完成；
- 仅在希望节省额度时，才使用 `export-web-pack` 或 `multimodal_qc_tasks.json` 丢给 Gemini 网页端。
