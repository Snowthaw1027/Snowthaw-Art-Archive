# 01 第一轮剧情精读与改编协议（Stage 1）

## 执行方式定位（本地闭环优先）
- **默认主路径**：直接在本地 Agent / Antigravity 内闭环完成长文精读、说话人核对、双语润色与埋点标注（上下文连贯、设定记忆完整、产出质量最稳）。
- **省额度备选路径**：仅在需要节省本地模型额度时，使用 `export-web-pack` 导出每批 ≤200 句的批次包交给 Gemini 网页端，再用 `import-web-patch` 非破坏性回收。

---

## 启动前前置门禁：锁定《改编宪法》（`02_MANIFESTS/adaptation_constitution.json`）
在开始精读正文之前，必须先与制作人确认本项目的改编模式并写入 `02_MANIFESTS/adaptation_constitution.json`：

1. **模式选择（`mode`）**
   - `faithful`（忠实搬运）：保留原作人设、性别、关系与叙事节奏，重点做说话人核对、视觉小说化去冗余旁白、中日双语对齐与演出埋点。
   - `heavy_rewrite`（大幅度改编）：支持主角替换（如将原作男主改写为特定原创/二创角色、转向轻百合或特定关系基调）。
2. **整段立意再创作铁律（`whole_segment_ideation: true`）**
   - `heavy_rewrite` 模式下**严禁逐句机械替换名字或代词**（会产生严重的翻译腔与性别/逻辑割裂），必须以场景/段落为单位重新立意，让角色行动动机、反应节奏与内心独白自然贴合新设定。
3. **角色性格三态配比（`three_state_balance`）**
   - 防止改编后角色沦为单调的梗机器或说教工具，需在宪法中锁定三态参考占比（如温情日常 40% / 轻度吐槽与反差萌 35% / 关键情感高光 25%），确保高光戏份收得住、日常戏份不腻味。
4. **称呼分层与残余词清零**
   - 明确记录角色间在不同关系阶段的称呼与自称规则（同步至 `02_MANIFESTS/glossary.json` 的 `honorific_rules`）。
   - `heavy_rewrite` 模式下将原主角姓名、旧代词、废弃称号填入 `forbidden_legacy_terms`，由 `audit-pacing` 自动扫描并报 **Error** 拦截。
5. **严禁元台词与改稿黑话入戏（`banned_meta_words`）**
   - 严禁“中幅改编”“原著”“原作”“人设”“旁白君”“轻百合基调”等幕后工作词漏进正文台词或旁白，`audit-pacing` 自动告警拦截。

---

## Stage 1 必产出的 5 份结构化信息
1. **逐句说话人 + 中日双语对齐**（`speaker`, `speaker_actor`, `cn_text`, `jp_text`），保持不可变 `pid`（`V01-CH01-P0001`）。
2. **在场人员与时空连续性账本**（`present_cast`, `location`, `time_of_day`），杜绝“剧情里不在场却被画进 CG”或切场景漏配 `bg_id` 的穿帮。
3. **专有名词与称呼分层表**（`02_MANIFESTS/glossary.json` 的 `canonical_terms`、`forbidden_terms` 与 `honorific_rules`）。
4. **节奏密度诊断**：`audit-pacing` 自动标记连续 ≥5 句纯旁白/心理描写段，建议 `[TO_VISUAL]/[MARK_DELETE]`（删减已有画面承载的冗余景物描写）或 `[TO_DIALOGUE]`（拆分为角色互动对白）。
5. **全量资产候选埋点 + 克制双层情绪字段**：
   - `bg_id`, `cg_id`, `bgm_mood`, `ambient`, `sfx_cue`, `motion`
   - 粗粒度配音情绪槽 `emotion_slot`（收敛至 **4–6 个核心稳定槽**，避免配音炸音）
   - 细粒度立绘表情差分 `sprite_variant`（与 `emotion_slot` 解耦）

---

## 五条防跑偏红线（沉淀自第一卷实战）
1. **中文终稿为剧情基准**：实质改动 `jp_text`（剔除纯标点后有变化）自动标记 `needs_revoice: true` 触发局部重配。
2. **纯中文微调零重配**：仅调整中文润色、标点或排版时，`needs_revoice` 保持 `false`，不浪费配音算力。
3. **情绪槽与表情差分分离**：`emotion_slot` 管语音稳定度，`sprite_variant` 管视觉演出丰富度。
4. **演出重排保持记录完整**：删改/合并段落时保留 `pid` 追溯关系与在场账本一致性。
5. **只增不覆**：`import-web-patch` 强制禁止原地覆盖原始底稿，永远输出带新版本号的台本。

---

## 命令速查
```powershell
# 1. 原文入库（自动清洗 EPUB <rt>/<rp> 注音）
python -X utf8 -m vn_studio ingest-story --input raw.epub --out 02_MANIFESTS\raw_segments.json --volume V01

# 2. 本地精读并产出 master_script.json 后，执行全量节奏/连续性/译名/改编宪法审计
python -X utf8 -m vn_studio audit-pacing --script 02_MANIFESTS\master_script.json --glossary 02_MANIFESTS\glossary.json --constitution 02_MANIFESTS\adaptation_constitution.json --out-dir 02_MANIFESTS

# 3. [可选·省额度备选] 导出 Gemini 网页端批次包与非破坏性回收
python -X utf8 -m vn_studio export-web-pack --script 02_MANIFESTS\raw_segments.json --bible 01_BIBLE.md --glossary 02_MANIFESTS\glossary.json --constitution 02_MANIFESTS\adaptation_constitution.json --out-dir 03_REVIEW_QUEUE\web_packs --batch-size 200
python -X utf8 -m vn_studio import-web-patch --script 02_MANIFESTS\raw_segments.json --patch 03_REVIEW_QUEUE\web_packs\patch_001.json --out 02_MANIFESTS\master_script_v2.json
```
