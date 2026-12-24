# Gemini 模型娘 2 头身 Q 版小人 · 生产工作流与提示词手册

> 本文档整理自 `Neon` 定版图（`watermarked_img_10955533881677186978.jpg`）的实测成功经验，用于统一批量生产全部 5 位 Gemini 模型娘选手（`Neon`、`Argon`、`Carbon`、`Hydrgen`、`Gemini 3.8 Flash`）及后续其他 AI 选手的**左右双朝向 × 4 动作状态**游戏精灵图。

## 一、核心原则（防崩 & 防镜像穿帮）

1. **严禁水平镜像翻转（左右朝向必须分开生成）**

   * 5 位模型娘全部具备**左右不对称特征**（异瞳、单侧 Gemini 四角星发夹/水晶发卡、脸颊创可贴、不对称衣饰与挂件）。

   * 如果游戏引擎直接做 `scaleX = -1` 镜像，异瞳颜色和发夹位置会左右颠倒。因此每个角色必须分别输出 **`right/`** 与 **`left/`** 两套独立图。

   * **视角眼色校验规则（以角色自身左右为准）**：

     * 朝**右**侧身时：**靠近屏幕的一侧是角色右眼**，远离屏幕的一侧是角色左眼；角色左侧（偏远侧）发夹仅露出边缘或按透视微显。

     * 朝**左**侧身时：**靠近屏幕的一侧是角色左眼**（同侧的发夹、创可贴等完整正面可见），远离屏幕的一侧是角色右眼。

2. **双形态（猫/鼠）统一画风、按比例区分**

   * 保留角色原设**猫耳**（不把猫娘改成鼠耳），通过游戏内渲染高度（猫 `1.0×` ≈ 房间层高 `37%`，鼠 `0.45×` ≈ 鼠洞/蛋糕等高）及动作差异区分阵营。

3. **三图联参工作流（锁画风 + 锁细节 + 锁动作）**

   * **第 1 步（定妆基准 `right/idle`）**：同时传入 3 张参考图——① 反重力插件小人 `image_d92179.png`（锁 2 头身 Q 版比例与极细彩线）、② 角色 Q 版头像（锁发型层次、呆毛、发卡、异瞳细节）、③ 角色全身立绘（锁服饰配饰全细节）。

   * **第 2 步（生成 `left/idle` 与其余动作帧）**：一旦 `right/idle` 定稿，后续 `left/idle` 以及 `move / action / stunned` **必须把定稿的 `idle` 图作为第一参考图传入**，仅修改朝向/动作/表情，确保切帧 0 漂移。

4. **纯绿幕无痕去底规范**

   * 生图背景严格锁定 `#00FF00` 纯平绿幕，明确禁止 `floating glowing orbit rings`（避免半透明光环粘连绿底）和 `ground shadow`。

   * 后期脚本使用 `g_excess = G - max(R, B)` 软 Alpha 提取 + 边缘去绿溢（将边缘像素 `G` 钳位至 `<= max(R, B)`），连双马尾和双腿间的封闭镂空也能一步抠净，彻底杜绝白边和内部白洞。

## 二、5 位 Gemini 选手不对称特征速查表（左右朝向防错）

| 选手 ID | 角色右眼（朝右时近侧） | 角色左眼（朝左时近侧） | 单侧头饰/面部特征 | 发色与核心服饰关键词 | 
| ----- | ----- | ----- | ----- | ----- | 
| `neon` | **宝石红**（带金光） | **天蓝** | 左侧：半透明水晶棱镜发卡 + 彩虹四角星发夹 | 天蓝分层双马尾彩虹梢 + 呆毛、白蓝蕾丝偶像裙、小金链香蕉挂件、红橙星尾 | 
| `argon` | **紫罗兰** | **琥珀金** | 左侧：彩虹四角星发夹 | 蓝紫长麻花辫粉彩梢 + 呆毛、白紫蕾丝长外套、紫渐层过膝袜、紫猫尾 | 
| `carbon` | **冰蓝** | **琥珀金** | 左侧：彩虹四角星发夹 | 亮黑长发内侧彩虹挑染 + 双细麻花辫、黑金蜂巢哥特洋装、彩虹四角星领结、黑猫尾 | 
| `hydrgen` | **深海蓝** | **琥珀金** | 左侧：彩虹四角星发夹 + **左脸颊蓝色创可贴** | 天蓝双马尾彩虹梢 + 呆毛、白色小披肩 + 宝蓝百褶裙、浅蓝长袜 | 
| `gemini_38_flash` | **玫红/粉紫** | **金黄** | 左侧：大号虹彩四角星发夹 | 紫罗兰长卷发双丸子 + 粉紫梢 + 呆毛、深紫露腰星空短裙、白毛边袖口、蓬松白袜套、紫粉毛绒尾 | 

## 三、通用提示词模板（已验证定版）

### 1. 朝右侧身基准图（`right/idle`）

```
2D side-scrolling platformer game character sprite of [CHARACTER_NAME] in TRUE 2-head-tall super-cute chibi proportions
matching image_d92179.png (head is half of total body height, tiny compact torso, short cute chubby legs with boots).

CRITICAL POSE & ORIENTATION: ENTIRE BODY — head, face, shoulders, torso, skirt, arms, and BOTH feet —
clearly turned in a 70-degree RIGHT-FACING SIDE-SCROLLER PROFILE (standing/stepping toward the RIGHT, NOT front-facing!).
Both shoes point RIGHT, cat tail streaming gently behind to the left.

CRITICAL ASYMMETRY CHECK (FACING RIGHT):
- Closer eye (character's right eye, on viewer's left): [RIGHT_EYE_COLOR]
- Farther eye (character's left eye, on viewer's right): [LEFT_EYE_COLOR]
- Hair clip / cheek accessories positioned strictly on character's left side: [LEFT_SIDE_ACCESSORIES]

DESIGN DETAILS: [CHARACTER_DESIGN_BLOCK]
Keep ultra-thin delicate colored line art and refined non-oily Japanese illustrator shading matching image_d92179.png.
NO floating glowing orbit rings, NO floating letters/cards, NO ground shadow.
BACKGROUND: 100% uniform flat solid pure #00FF00 chroma green background only, NO green rim light or color spill.

```

### 2. 朝左侧身基准图（`left/idle`，传入已定稿的 `right/idle` 为参考）

```
Redraw the exact same 2-head-tall chibi character from the reference sprite turned to face LEFT (70-degree LEFT-FACING SIDE-SCROLLER PROFILE),
DO NOT simply mirror the image! Keep her exact asymmetric details anatomically consistent:
- Closer eye (character's left eye, on viewer's right): [LEFT_EYE_COLOR]
- Farther eye (character's right eye, on viewer's left): [RIGHT_EYE_COLOR]
- Character's left-side accessories ([LEFT_SIDE_ACCESSORIES]) are now clearly visible on the closer side!
Both feet and torso point LEFT, cat tail streaming behind to the right.
Same ultra-thin colored line art, exact same outfit, flat solid #00FF00 chroma green background, NO ground shadow.

```

### 3. 动作状态补充词（以同朝向定稿 `idle` 为参考图）

| 状态 | `[STATE_BLOCK]` | 
| ----- | ----- | 
| `move` | Dynamic cute running stride facing `[DIR]`, one leg lifted forward, arms swinging playfully, twin-tails/hair and cat tail streaming behind, energetic happy expression. | 
| `action` (猫方挥爪) | Playful forward paw-swipe attack toward `[DIR]`, leaning into the strike with cute fierce cat expression, tail stretched straight behind for balance. | 
| `action` (鼠方投掷/推奶酪) | Cute forward throwing/pushing motion toward `[DIR]`, leaning forward energetically with determined cute expression. | 
| `stunned` | Sitting dazed on the ground facing `[DIR]`, dizzy spiral/wavy eyes, tiny yellow 4-point sparkle stars orbiting above head, tail limp on floor, comically defeated pout. | 

## 四、目录结构规范

```
assets/characters/
├── neon/
│   ├── avatar.png
│   ├── right/{idle,move,action_cat,action_mouse,stunned}.png
│   └── left/{idle,move,action_cat,action_mouse,stunned}.png
├── argon/ ...
├── carbon/ ...
├── hydrgen/ ...
└── gemini_38_flash/ ...

```