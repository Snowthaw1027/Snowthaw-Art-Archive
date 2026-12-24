# `anime-25d-wallpaper` 技能诊断报告：多层头发叠层/重影根因与 v2.1 改进

> **重要边界声明**：原版技能 `<WALLPAPER_WORKSPACE>\.agents\skills\anime-25d-wallpaper\` **保持只读未改动**。所有升级与验证均仅落盘于本仓库副本 `06_工作流Skills/anime-25d-wallpaper/` 及临时测试目录中。

## 一、实测现状：为什么实跑总出现「几层头发叠在一起」？

对本地 30+ 个历史拆层目录（含已完成工程 `wallpaper/assets/` 与 `raw_layers/`）做全像素 Alpha 重叠扫描后，证实该问题不是偶发抽卡失误，而是 **v1 五阶段流水线系统性缺陷**。原始拆层普遍出现 `hair_back ∩ hair_bangs` 高达 **94.8%–100.0%**、`side_left/right ∩ bangs` 达 **19.8%–48.5%**，导致 **3 层及以上同时叠层高达 34,786–98,000 px**：

| 工程 / 形态 | `back∩bangs` 原始 → v2.1 | `L∩bangs` 原始 → v2.1 | `R∩bangs` 原始 → v2.1 | `3层+叠层` 原始 → v2.1 | 降幅 | 静态合成 MAE |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `solstice_showcase_c1` | 94.8% → 67.0% | 37.2% → **0.83%** | 10.8% → **0.38%** | 35,793 → **615 px** | **-98.3%** | **0.127** |
| `solstice_showcase_c2`（含针孔修补 23,714 px） | 95.4% → 68.1% | 34.4% → **0.66%** | 9.2% → **0.17%** | 34,786 → **555 px** | **-98.4%** | **0.182** |
| `xugou_dual_form_h`（最严重案例） | 99.9% → 35.1% | 19.8% → **1.33%** | 22.6% → **1.45%** | 98,000 → **2,721 px** | **-97.2%** | **0.188** |
| `mamono_pro_06_c1`（中景构图） | 100.0% → 56.3% | 48.5% → **7.86%** | 15.7% → **2.94%** | 56,549 → **5,444 px** | **-90.4%** | — |
| `solstice_train_main` | 100.0% → 46.4% | 31.8% → **1.69%** | 36.6% → **2.71%** | 44,502 → **1,384 px** | **-96.9%** | — |

> 注：静态合成一致性 MAE 仅 `0.127–0.188`（8-bit 满量程 255），说明去重过程几乎零视觉损失；而热力图上红色 `3层+` 外发冠重影区已被系统性清除。

> **已观测的遗留边界（诚实标注）**：`solstice_train_main` 中 `cat_ears ∩ bangs` 仍为 `8,970 px`（因竖直猫耳底缘高于当前默认启发式切线 `bangs_y0 + 0.55 * bangs_h`）；`solstice_showcase_c1` 由 `4,663 → 3,767 px`。建议后续在 Phase 1 提示词中明确排除猫耳下方碎发簇，或按工程在 Phase 2 传入定制 `--hair-spec` / 人工擦除耳根重叠。

---

## 二、五阶段根因定位

1. **Phase 1 提示词缺乏硬互斥边界 + 单批过大（14–16 层）**：
   - v1 `01-layering-and-prompts.md` 只要求 `hair_back` “补绘头颈后”且拆出刘海/左右侧发，**没有写入 `STRICTLY EXCLUDE (Alpha = 0)` 互斥分区表**。
   - Nano Banana 3 在单批 14–16 张的上下文压力下倾向于“保稳”，把头顶发冠、鬓角和额前碎发同时画进 `back`、`side_left`、`side_right` 和 `bangs` 四张图里。
2. **Phase 2 缺少叠层质检与自动化去重**：
   - v1 `qc_and_bleed.py` 仅检查分辨率、四角 Alpha、眼睛位移和 RGB 边缘溢色，**完全没有重叠率统计、叠层热力图和发层去重逻辑**。
   - 导致 `solstice_showcase` 和 `solstice_train` 的最终 `wallpaper/assets/` 仍残留 `35,793–44,502 px` 的 3 层+发丝叠加。
3. **`VN_Agent_Studio` 中 v2 原型（`hair_and_layer_qc.py`）的隐藏构图 bug**：
   - v2 原型将发冠切线硬编码为画布高度的固定比例（`crown_cutoff_ratio = 0.17`、`top_y_ratio = 0.45`、`open_y = 0.40`）。
   - 在中景/全身/多人构图中（如 `mamono_pro_06` `bangsY = [0.10, 0.58]`、`mamono_ch02_05` `bangsY = [0.19, 0.43]`），`0.17 * H` 会落在角色头顶附近甚至上方，**无法切掉真正重复的发冠像素**；同时它也未处理 `left ∩ right` 侧发互叠与耳朵碎发下延，且依赖 `vn_studio` 包。
4. **Phase 3 运动剪切（缺乏刚性发冠锁）**：
   - `hair_back` 跟随躯干视差与风场，而 `hair_bangs` 跟随 `headParallax + headTurnWarp`、两侧侧发各有独立弹簧惯性。缺乏 `crownLock` 刚性锁时，鼠标下移（`my > 0`）或头歪斜会立刻把重叠的发冠边缘“拉开成双影”。
   - 双形态壁纸若在两个形态间直接用 `t * speed` 切换尾巴/耳朵相位，还会在过渡中产生滞后重影。
5. **Phase 4 验收盲区**：
   - 缺少 Phase 2 重叠热力图阻断门禁，也缺少**鼠标大幅下移（`my = +0.75`）的发冠/发际线特写压力测试条**。

---

## 三、v2.1 副本已落地的全部改进清单

| 文件 | 核心改进 |
| :--- | :--- |
| `scripts/qc_and_bleed.py` | **纯 PIL + NumPy + SciPy 独立实现（零 `cv2` / 零 `vn_studio` 依赖）**；新增 `--hair-audit`（支持 `--strict` 与热力图导出）、`--hair-dedup`（基于**真实 Alpha 包围盒动态计算** `crown_cutoff_y`、`open_y`、`sliver_max_y` 与形态学核尺寸 `head_h / 320`；并采用 `O(N)` 欧氏距离变换 `distance_transform_edt` 替代大半径形态学卷积）、`--repair-pinholes`（浅底白发/胚布内部针孔修补）；补齐 `left ∩ right` 中轴去重。 |
| `SKILL.md` | 升级为 `v2.1 — Anti-Hair-Ghosting Edition`，串联五阶段防重影规则。 |
| `references/01-layering-and-prompts.md` | 单批上限从 14–16 压至 **6–9 张（硬上限 ≤ 12）**；新增**互斥解剖学发层分区表**与中文 NB3 提示词互斥条款。 |
| `references/02-asset-cleaning-pitfalls.md` | 新增 `2.7` BBox 自适应叠层审计与去重、`2.8` 浅底内部针孔修补流程与命令。 |
| `references/03-webgl2-motion-shaders.md` | 新增 `5.4` `crownLock` 刚性发冠+双丸子锁、耳/角刚性随头锚定、呆毛顶边防裁、双形态相位积分统一与歪头斜轴眨眼投影。 |
| `references/04-blind-review-protocol.md` | 增加 Phase 2 热力图门禁、`my = +0.75` 发冠压力条要求与盲审一票否决条款。 |
| `scripts/capture_template.mjs` | 将下移压力轨迹增强至 `my = +0.75`，并新增 `--crown-crop w:h:x:y` 自动生成 `strip_crown_downward_stress.png`。 |

---

## 四、新工具常用命令速查

```bash
# 1. 审计拆层目录发层重叠并导出热力图（绿=1层 黄=2层 红=3层+）
python -X utf8 scripts/qc_and_bleed.py --hair-audit raw_layers/ --heatmap-out review/keyframes/hair_overlap_raw.png --strict

# 2. BBox自适应去重 + 浅底针孔修补 + RGB去黑边溢色
python -X utf8 scripts/qc_and_bleed.py --hair-dedup raw_layers/ wallpaper/assets/ \
  --repair-pinholes-layers c2_08_hair_back.png,c2_16_hair_side_left.png,c2_17_hair_side_right.png,c2_18_hair_bangs.png

# 3. 录屏时叠加发冠/发际线下移压力条 (my=+0.75)
node scripts/capture_template.mjs --wallpaper ./wallpaper --out ./review \
  --eye-crop 440:270:715:130 --crown-crop 600:340:530:0
```

直观对比全览图见：[11_诊断对比_动态壁纸多层头发叠层案例.jpg](../../00_全览图与索引/11_诊断对比_动态壁纸多层头发叠层案例.jpg)。
