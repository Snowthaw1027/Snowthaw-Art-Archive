# 03 语音引擎解耦架构、角色参数隔离与 BGM 盲测管线

## 一、多引擎语音适配器（`vn_studio/voice/providers/`）
主流程与具体 TTS 引擎彻底解耦，所有引擎均遵循统一的 `VoiceProvider` 接口与 `voice_cast_lock.json` 声线锁契约：

| Provider | 定位 | 关键能力与切换方式 |
| :--- | :--- | :--- |
| `irodori_local` | **新项目主力（本地部署）** | HTTP 零样本合成，支持 `ref_audio_path` + `ref_text` + `style_prompt`，端口在 `config/studio_defaults.yaml` 配置 |
| `gpt_sovits_local` | **历史兼容（v2Pro）** | 对接 `api_v2.py`（权重热切换 + 角色级采样参数隔离），兼容现有 24 音色母本库 |
| `gemini_tts` | **可选试音抽样** | 用 `gemini-3.8-flash-tts` 按角色画像快速抽多版候选参考音（需 `GEMINI_API_KEY`） |
| `mock_tone` | **离线全链路验证** | 零 GPU / 零 API 合成带音节包络的谐波音频，供冒烟测试与 25fps 口型同步验证 |

---

## 二、24 通用角色音色母本库只读使用规范
- 历史母本库 `<USER_HOME>\Desktop\语音资源2\02_通用角色音色母本库` 全程**严格只读**，严禁在原目录增删改重命名。
- 选角试听时只读取其索引与参考 WAV，定稿后将选中的参考音路径、参考文本与 **SHA256 校验值** 写入本项目 `02_MANIFESTS/voice_cast_lock.json`。
- `verify-voice-lock` 在批量合成前强制校验：
  1. 参考 WAV 文件存在、RIFF/WAVE 头合法且 SHA256 与锁定表完全一致；
  2. Fail-Fast 路由拦截：剧本中出现未知 `speaker_actor`、空 speaker 或未通过 `PASS` 状态的槽位时直接报错中止，**绝不隐式回退到其他角色音色**。

---

## 三、克制情绪档位与角色级推理参数隔离（沉淀自第一卷实战）
- **情绪槽克制收敛**：语音主槽位收敛至 **4–6 个日常稳定槽**（`neutral`, `warm`, `playful`, `flustered`, `serious`, `sad`），避免第一卷 9 个夸张情绪槽导致的爆音、电音与音色漂移。
- **角色级推理参数隔离（`inference_params`）**：
  - 严禁全剧所有角色硬套同一组采样参数！不同音色底模对随机性与切分策略敏感度差异极大，必须在 `voice_cast_lock.json` 的每个角色节点下独立锁定 `inference_params`：
    - 稳定基准角色示例：`top_k=5, top_p=1.0, temperature=1.0, text_split_method="cut0", speed_factor=1.0`
    - 高表现力/易卡顿角色示例（如第一卷实测的 `kirara` 档）：`top_k=15, top_p=0.85, text_split_method="cut5"`
  - 试音灰测阶段若某角色出现吞字、尾音拉长或炸音，先调该角色的独立 `inference_params`，不影响已锁定的其他角色。
- **响度与口型统一后处理（`post-voice`）**：
  - 标准对白 RMS `0.084`，独白/旁白气声 RMS `0.046`，峰值限幅 `0.89125`；
  - 自动经 FFmpeg 转为 `.ogg` 并提取 **25fps 口型包络 `dialogue_voice_levels.json`**（直连 `dialogue_rigs.rpy` 的侧边立绘口型动画）。
- **人工盲听门禁**：用 `build-voice-audition` 生成 `audition.html`，人工逐角色、逐情绪槽听完确认并导出带 `human_confirmed: true` 的锁定表后，才允许放量批量合成。

---

## 四、Lyria 4 BGM 规划与分组盲测选曲台（Stage 5）
1. `plan-bgm` 根据剧本 `bgm_mood` 分布生成 `bgm_briefs.json`（每情绪 3 个变体提示词）及 `lyria_browser_tasks.md`（可委派轻量浏览器子代理在 Google AI Studio 批量生成纯音乐伴奏）。
2. `post-bgm` 调用 FFmpeg `loudnorm` 将候选曲目统一响度至 **`-16 LUFS`（TP `-1.5 dB`）** 并转为 `.ogg`。
3. `build_bgm_audition_html` 生成**分组盲测选曲台 `bgm_audition.html`**：
   - 按情绪槽自动分组，提供统一试听音量滑块且播放互斥（切歌自动暂停上一首）；
   - 人工点击卡片定稿每个情绪槽的最终曲目，导出带 `human_confirmed: true` 的 `bgm_selection.json` 作为 Stage 5 门禁凭证。
