# Phase 1: Scene-Adaptive Layering & Async Prompt Templates

## 1. Designing the Layer Inventory Per Scene

Start from the illustration's anatomy and depth planes rather than forcing a rigid template:

### Core Required Layers (Per Scene)
- `01_bg_clean.png` (RGB): Background completely stripped of characters, foreground particles, and screen-space FX, seamlessly inpainted behind silhouettes.
- `02_bg_depth.png` (Grayscale `L`): Smooth depth map derived strictly from `01_bg_clean.png` (bright = near camera, dark = far horizon/sky).

### Per-Character Layers (Prefix `c1_`, `c2_` when >1 character)
1. **Back Hair** (`hair_back.png`): Hair falling behind neck/shoulders; inpaint behind torso/head so parallax never reveals holes.
2. **Body / Torso** (`body_torso.png`): Neck + upper/full torso; **extend the neck stump upward by ~40–60% of neck width (or ~8–12% of head height)** beneath the chin (e.g., `~60–100 px` on a 1080p half-body bust) so head roll/parallax never creates a neck seam.
3. **Independent Secondary Garments** (as needed):
   - Bust/Half-body: front bow/ribbon/tie (`ribbon_front.png`), scarf tails, jacket flaps.
   - Full-body: split `skirt_front.png` / `cape_back.png` / `sleeve_left.png` / `sleeve_right.png` anchored at waist/shoulder pivots so legs and torso stay rigid while fabric flows.
4. **Adaptive Head & Eye Chain** (choose depth by **character face proportion in the frame**—do not force 5 layers on every shot):
   - **Full 5-Layer Pixel-Locked Eye Chain** (recommended for close-ups / busts / half-body where face height is `>= ~15%` of canvas height and iris gaze is clearly readable; strictly derived from `head_open.png` in sequence):
     - `head_open.png`: Full head/face with bangs/side-hair removed and forehead/cheeks cleanly inpainted; **neck below chin cleanly removed or trimmed consistently in post-prep**.
     - `head_sclera.png`: Exact pixel copy of `head_open` with ONLY iris/pupil replaced by shaded sclera.
     - `eyes_iris.png`: Same canvas & coordinates; ONLY the irises/pupils on transparent alpha, with top ~15% curved rim completed so downward gaze never clips flat.
     - `head_blink_half.png`: Exact pixel copy of `head_open` with upper eyelids lowered ~50%.
     - `head_blink_closed.png`: Exact pixel copy of `head_open` with peaceful natural closed lashes.
   - **Lightweight 2-State Blink** (recommended for full-body, long-shot, small-face `< ~12–15%` of canvas height, or heavily shadowed/profile eyes):
     - Generate only `head_open.png` + `head_blink_closed.png` (skip `head_sclera`, `eyes_iris`, `head_blink_half`, and optical-flow UV warp; drive a clean eased 2-state blink or keep eyes static if distant).
5. **Front Hair** (`hair_bangs.png`, `hair_side_left.png`, `hair_side_right.png`): Separated so side locks can swing behind bangs crown and cast dynamic hair-on-face shadows.

### Adaptation Rules for Complex Scenes
- **Dual / Multi-Character & Multi-Batch Splitting**:
  - Use explicit Z-order (`bg` → `c2_back` → `c2_body` → `c2_head` → `c1_back` → `c1_body` → `c1_head` → `fg_fx`).
  - If hands/arms/hair cross between characters, keep the overlapping limb or lock on its own top layer above the occluded character.
  - Give each character slightly different breathing periods (e.g. `4.6s` vs `5.2s`) and independent blink timers.
  - **Batch-size guardrail (Anti-Hallucination & Anti-Stacking)**: Keep every Nano Banana 3 batch to **6–9 layers (hard ceiling `<= 12`, never 14–18)**. Oversized batches cause context drift and make NB3 "play it safe" by copying crown/temple hair into multiple layers. Split into independent async batches (e.g., Batch A: `01_bg_clean` + `02_bg_depth` + FX sheets; Batch B: `c1_` body/back hair/ears; Batch C: `c1_` head/eye chain + front hair), each referencing the exact same `<SOURCE_CG_FILENAME>` master and outputting its own `<PROJECT>_batchX.zip`.

### Exclusive Anatomical Hair Partition Table (Mandatory in Every Hair Batch)

Without explicit `STRICTLY EXCLUDE (Alpha = 0)` clauses, Nano Banana 3 paints the crown, temples, and upper-cheek locks into `hair_back`, `hair_side_left`, `hair_side_right`, AND `hair_bangs` simultaneously—creating 35,000–98,000 px of stacked duplicate hair that shears apart during parallax. Copy this table verbatim into every hair batch prompt:

| Layer | STRICTLY INCLUDE | STRICTLY EXCLUDE (`Alpha = 0`) |
| :--- | :--- | :--- |
| `hair_bangs.png` | Forehead bangs, top crown parting, central ahoge (add ~24–32 px top padding if ahoge touches `y=0`) | Ears, twin buns behind head, cheek/shoulder side locks, hairpins/horns, back hair |
| `hair_side_left.png` | Forward cheek/shoulder locks hanging **in front of** the left ear/shoulder | Top crown hair, forehead bangs, right side locks, back hair behind neck/shoulders, hairpins |
| `hair_side_right.png` | Forward cheek/shoulder locks hanging **in front of** the right ear/shoulder | Top crown hair, forehead bangs, left side locks, back hair behind neck/shoulders, hairpins |
| `hair_back.png` | Hair falling **behind** neck/shoulders/torso + rear twin buns (only soft seam margin behind head/neck—do **not** repaint bangs/crown silhouette) | Forehead bangs, ahoge, front cheek locks, cat/demon ears, tail, hairpins/horns |
| `cat_ears.png` / `demon_ears.png` | Ear pinnae and inner ear fur strictly **above** the hairline attachment | Lower hair tufts, bangs, crown hair, cheek locks |
| `head_open.png` | Clean face/jaw/forehead skin with eyes, brows, nose, mouth | Forehead bangs, side locks, ears (unless permanently fused and unrigged), neck below chin |
| `star_hairpins.png` / `horns.png` | Rigid head ornaments only | All hair strands |
- **Large Outdoor / Water Reflection Scenes**:
  - Option A (Pure WebGL2): Keep sky/distant scenery in `01_bg_clean.png`, output a water-zone mask (`bg_water_mask.png`) or separate `bg_water_surface.png` so the fragment shader applies directional dual-octave UV ripples, Fresnel grazing sheen, and dynamic character reflection distortion.
  - Option B (Hybrid Video BG): Generate `01_bg_clean.png` first, then run a looping static-camera video generation pass for the `BackgroundSource` slot.

---

## 2. Gemini Web Task Mode (Nano Banana 3) Batch Prompt Skeleton

Copy and customize the bracketed sections per artwork when handing off to the user (split into multiple prompts if total layers exceed ~14–16):

```markdown
请使用 Nano Banana 3，以我上传的原图 `<SOURCE_CG_FILENAME>` 为唯一视觉母版，按顺序批量拆解并生成以下用于高端 2.5D / 类 Live2D 动态壁纸的专业图层素材，全部自检无误后打包为单个压缩包 `<PROJECT>_layers.zip` 供我下载。

### 全局强制铁律（每一张都必须严格遵守）
1. **严格像素对齐与构图锁死**：所有场景/角色图层必须保持与原图**完全一致的画面比例、镜头裁切范围、人物缩放比例与屏幕坐标位置**，严禁重新构图、缩放、平移、扩边或改变画风/色调/光影方向。所有全画幅图层的像素宽高必须与原图一致（或统一无裁切 Lanczos 对齐到同一分辨率）。
2. **真原生 RGBA 透明背景**：除纯背景（RGB）与深度图（灰度 L）外，其余图层必须输出为**原生带 Alpha 透明通道的 RGBA PNG**（主体以外 Alpha=0 完全透明）。**严禁**绘制灰白棋盘格假透明、严禁白底/黑底/绿幕纯色底！必须保留发丝、逆光泛光与半透明衣纱的柔和渐变 Alpha 边缘。
3. **彻底剥离前景特效**：除专门的 FX 精灵表外，所有人物与背景图层必须**完全清除**原图中漂浮的花瓣/光尘/雨雪/故障条纹/光斑（若有独立前遮挡物如前景花枝则单独拆层），并对被遮挡的底层画面自然无缝补绘。
4. **严格基准派生链（防止眨眼与视线错位）**：
   - 先生成 `01_bg_clean.png`，再**严格基于 `01_bg_clean.png`** 生成 `02_bg_depth.png`。
   - 每个角色的脸部必须先生成 `<prefix>head_open.png`，再**严格基于同一张 `<prefix>head_open.png`** 依次局部编辑派生其余眼部/眨眼态（特写/半身大脸采用 5 层链：`head_sclera`、`eyes_iris`、`head_blink_half`、`head_blink_closed`；远景/全身小脸可精简为 2 态：仅派生 `head_blink_closed`）。头型轮廓、肤色阴影、眉毛、鼻子、嘴巴位置必须 100% 像素锁死不变，仅改变眼部状态。

5. **互斥解剖学发层分区（严禁多层头发重复绘入同一区域，杜绝叠层重影）**：
   - `hair_bangs.png`：**仅保留**额前刘海、头顶发缝、中央呆毛（若呆毛贴顶请自然保留顶部余量）；**严禁**包含猫耳/角、后发髻、脸颊两侧垂发、发饰（这些区域必须 `Alpha=0`）。
   - `hair_side_left.png` / `hair_side_right.png`：**仅保留**各自一侧垂在耳前/肩前的鬓发与侧发束；**严禁**包含头顶发冠、额前刘海、另一侧侧发、颈后长发与发饰（`Alpha=0`）。
   - `hair_back.png`：**仅保留**落在颈后/肩后/躯干后的长发与后部双丸子/发髻（仅需在头颈后留少量无缝衔接边，**严禁**完整重绘额前刘海与头顶外轮廓发丝）。
   - `cat_ears.png` / `demon_ears.png`：**仅保留**耳朵本体与耳内绒毛；**严禁**带入下方延伸到额头/鬓角的碎发簇（`Alpha=0`）。
   - `star_hairpins.png` / `horns.png`：**仅保留**硬质发饰/双角本体，**严禁**带入发丝。

### 逐张生成任务清单
[在此按当前作品实际复杂度填入逐张说明（**单批建议 6–9 张，硬上限 ≤ 12 张**，超量请拆分为背景+FX批、躯干/后发批、头部眼部+前发批）：]
- `01_bg_clean.png` (RGB) ...
- `02_bg_depth.png` (Grayscale, derived from `01_bg_clean.png`: white=near, black=far, smooth gradient) ...
- [各角色分层：后发 / 躯干(颈部向上多延约半个颈宽以便垫在颌下) / 独立飘动衣摆或丝带 / head_open + 按脸部占比选择 5 层眼部链或轻量 2 态闭眼 / 刘海与前侧发]
- [FX 精灵表：`fx_<type>_sheet.png`，2x4 或 4x2 网格，透明背景，相互独立留足透明边距，保留清晰柔边而非过度模糊]

### 最终自动化质检与打包要求（必做）
完成全部图像后，请用 Python 脚本执行以下检查并打包：
1. 校验所有精确文件名存在且齐全。
2. 统一所有全画幅图层的分辨率与 `01_bg_clean.png` 一致（如有细微偏差使用 Lanczos 无裁切缩放）。
3. 校验所有透明图层均为真 `RGBA` 且背景存在真实 `alpha == 0` 像素；若出现实心底色或假棋盘格，立刻重生成该张直至合格。
4. 生成 `check_report.txt`（记录每张的尺寸、模式、A==0 占比、半透明占比、四角 Alpha）。
5. 将所有 PNG 与 `check_report.txt` 扁平打包到单个 `<PROJECT>_layers.zip` 根目录（不套子文件夹）。
```

---

## 3. Optional Seamless Looping Background Video Prompt (Hybrid Pipeline)

Use **only** when the background contains complex organic fluid motion (ocean waves, flowing river reflections, swaying forest canopy, billowing curtains) that cannot be represented cleanly with depth displacement + shader mist. **Never pass character layers into video generation.**

- **Input**: `01_bg_clean.png` (both First Frame and Last Frame if the video model supports start/end frame lock).
- **Prompt Rules**:
  - Camera strictly tripod-locked static (zero pan, tilt, zoom, or focal shift).
  - Preserve exact cool/warm color grading, exposure, and brushwork of `01_bg_clean.png`.
  - Animate only subtle seamless ambient motion (e.g., gentle sunlit water ripples, soft drifting mist, slow-swaying translucent window curtains, subtle foliage breeze) that loops cleanly back to the start frame over 5–6 seconds.
  - Export 1080p/reference-res MP4 or WebM (H.264/VP9), place in `wallpaper/assets/bg_loop.mp4`, and enable `RIG.backgroundVideo` in `rig.js`.
