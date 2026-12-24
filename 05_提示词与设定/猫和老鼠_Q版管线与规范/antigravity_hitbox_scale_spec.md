# 猫和老鼠 AI 对战模拟器：角色体型、视觉缩放与碰撞箱判定规范（Antigravity 交接补充）

> 适用范围：本地 1v4 轻量级猫鼠 AI 对战模拟器（Python Headless 物理引擎 + Web TS/Canvas 渲染层）。
> 素材基准：全部 16 位 AI 选手（5 位 Gemini + 11 位其他 AI）均采用 **512×512 透明 RGBA、脚底居中（底边距 16 px）** 规范帧；单房间官方背景尺寸参见 `room_platforms.json`（如客厅 `bg_living_room.png` 为 `2213×1268`，主地板顶边归一化高度 `y = 0.838`）。

---

## 1. 官方手游判定机制参考（用于对齐核心手感）

网易官方未公开《猫和老鼠》手游底层的精确像素级碰撞箱坐标表，结合官方公告、Wiki 与玩家逐帧复盘，核心判定机制如下：

1. **四套判定框解耦（角色间无刚体阻挡）**：猫与鼠同屏移动互不卡死，仅对**地形平台/墙体**做物理落地与阻挡；对**投掷物、技能、捕鼠夹**做受击框（Hurtbox）检测；对**奶酪、鼠洞、火箭、管道**做交互框检测；老鼠在通风管道内移动时，猫攻击管道口仍可命中管道内的老鼠（[Tom and Jerry Chase 机制梳理](https://tvtropes.org/pmwiki/pmwiki.php/VideoGame/TomAndJerryChase)）。
2. **视觉立绘与攻击/受击范围分离**：不同角色拥有独立的攻击范围数值（如[汤姆](https://tom-and-jerry-chase.fandom.com/wiki/Tom)、[侍卫汤姆](https://tom-and-jerry-chase.fandom.com/wiki/Guard_Tom)、[追风汤姆](https://tom-and-jerry-chase.fandom.com/wiki/Wind_Chaser_Tom)的 `Attack Range` 各自独立）与体型定位（如[泰菲](https://tom.163.com/2019/02/20/28636_800314.html)以娇小体型和高机动见长）；皮肤装饰、尾巴、裙摆、长发和武器尖端仅作视觉表现，不撑大受击箱。
3. **猫方起手判定 vs 鼠方后段判定**：玩家逐帧复盘显示，猫方普通爪刀通常在**起手瞬间**（人工批注：我测起来是0.2秒出伤）
即出伤害判定（手持苍蝇拍等道具时判定距离会拉长），而鼠方攻击/控制技能多为**先播动作、到中后段才触发伤害与眩晕**（[猫鼠判定机制逐帧分析](https://www.youtube.com/watch?v=HvnvhS-PyfE)）。
4. **投掷物碰撞分层过滤**：常规道具（盘子、冰块、酒瓶等）会与平台、其他道具及敌方受击箱发生碰撞碎裂；部分技能投掷物在官方平衡调整中被设为**穿透大部分道具与平台**，仅对敌方受击箱生效（[2023 年官方平衡性调整公告](http://tom.163.com/news/official/20250709/28786_1118018.html)）。

---

## 2. 同屏实测基准与归一化比例

基于《猫和老鼠》手游实际对局截图（杂物间地板，`1024×576`）实测：

- **地板基准线**：`y ≈ 0.805 × viewport_H`（约 `464 px`）
- **汤姆（猫方）**：高约 `173 px`（**`0.300 × viewport_H`**），宽约 `142 px`（宽高比 `0.82`）
- **杰瑞（鼠方）**：高约 `72 px`（**`0.125 × viewport_H`**），宽约 `71 px`
- **鼠洞洞口**：高约 `62 px`（**`0.108 × viewport_H`**），宽约 `59 px`
- **猫鼠身高比**：实测约 **`2.4 : 1`**

> **Q 版素材接入建议**：我们的 16 位 Q 版选手 `idle/move` 原生外接框平均宽高比为 `0.78`，与汤姆（`0.82`）高度一致。猫方直接按 **1.0× 汤姆高度**渲染即可；鼠方若严格按 `1.0×` 杰瑞高度渲染会导致头饰偏小，建议**视觉高度放大至 `1.20×–1.25×` 杰瑞高度（`~0.155 × viewport_H`）**，同时**物理碰撞箱与受击箱严格锁死在杰瑞原版比例**。

---

## 3. 引擎四框解耦规范（以视口高度 `H` 为基准）

所有实体坐标 `(x, y)` 统一定义为**脚底中心点（`anchor = (0.5, 1.0)`）**，矩形向上和向左右展开。假设标准视口高度 `H = 576`（若引擎采用其他世界单位，直接按比例系数乘以 `H` 即可）：

| 判定框类型 | 猫方比例（`W × H`，占 `viewport_H`） | 猫方参考像素（`H=576`） | 鼠方比例（`W × H`，占 `viewport_H`） | 鼠方参考像素（`H=576`） | 碰撞层与触发规则 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. 地形物理框** (`physics_box`) | `0.111 H × 0.257 H` | `64 × 148 px` | `0.066 H × 0.104 H` | `38 × 60 px` | 仅与地板、墙体、单向平台碰撞；**猫鼠实体之间关闭刚体阻挡** |
| **2. 受击框** (`hurtbox`) | `0.132 H × 0.274 H` | `76 × 158 px` | `0.076 H × 0.111 H` | `44 × 64 px` | 略小于视觉轮廓，忽略头发/尾巴/武器尖端；接收爪刀、投掷物、技能与捕鼠夹伤害 |
| **3. 爪刀攻击框** (`claw_hitbox`) | 前伸 `0.210 H × 0.191 H` | `120 × 110 px` | —（鼠方以投掷物/技能为主） | — | 贴在猫面朝方向前方（距中心 `x_offset = ±0.03 H` 起前伸），**起手第 1–2 帧即激活**，持续 `100–150 ms` |
| **4. 交互触发框** (`interact_box`) | `0.174 H × 0.208 H` | `100 × 120 px` | `0.122 H × 0.122 H` | `70 × 70 px` | 略宽于身体，用于拾取道具、推奶酪、绑/救火箭、进出鼠洞与钻管道 |

### 关键时序与分层约束（你先看自己之前系统里有没有相关整理好的设定）

- **猫方普攻（`action_cat`）**：`startup = 1–2 ticks`（起手即出 `claw_hitbox`），`active = 120 ms`，`recovery = 350–450 ms`；若持苍蝇拍类道具，`claw_hitbox.width` 可乘以 `1.25`。
- **鼠方互动/推奶酪/投掷（`action_mouse`）**：投掷物生成于鼠方胸前高度（`y - 0.065 H`），常规投掷物开启 `WORLD_SOLID | PROPS | ENEMY_HURTBOX` 碰撞掩码，技能穿透弹仅开启 `ENEMY_HURTBOX`。
- **受击眩晕（`stunned`）**：进入硬直状态期间保留 `physics_box` 重力落地与 `hurtbox`，禁用移动与主动交互，切至 `{dir}/stunned.png`。

---

## 4. 视觉渲染锚点与 16 角色 `visualScale` 补偿表

全部规范帧（`assets/characters/<id>/{right,left}/*.png`）均为 `512×512`、有效内容最大高度 `468 px`、底边距 `16 px`。
由于 `grok`（巨斧）、`gpt`（龙翼/龙尾）、`mistral`（宽裙/猫尾）等角色在 `512×512` 画布内包含较大外轮廓配件，直接等比缩放会导致其人体略小于紧凑型角色（如 `minimax`）。

建议 Web TS/Canvas 渲染公式：

```ts
// 阵营基础视觉高度（相对当前视口高度 viewportH）
const BASE_VISUAL_HEIGHT_RATIO = {
  cat: 0.300,   // 1.0x 汤姆高度
  mouse: 0.155, // 1.24x 杰瑞高度（兼顾 Q 版辨识度与鼠洞比例）
};

// 512x512 规范帧中脚底距画布底边固定有 16px 留白（16 / 512 = 0.03125）
const FOOT_PADDING_RATIO = 16 / 512;

function getDrawRect(entity: FighterEntity, viewportH: number) {
  const baseH = viewportH * BASE_VISUAL_HEIGHT_RATIO[entity.role];
  const drawSize = baseH * (entity.visualScale ?? 1.0) / (468 / 512);
  const drawX = entity.x - drawSize * 0.5;
  const drawY = entity.y - drawSize * (1 - FOOT_PADDING_RATIO);
  return { x: drawX, y: drawY, w: drawSize, h: drawSize };
}
```

### 建议直接写入配置的 `visualScale` 补偿值（16 位选手）

```json
{
  "visualScale": {
    "neon": 1.00,
    "argon": 1.00,
    "carbon": 1.05,
    "hydrgen": 1.00,
    "gemini_38_flash": 1.00,
    "gpt": 1.15,
    "claude": 1.05,
    "deepseek": 1.08,
    "glm": 1.06,
    "grok": 1.16,
    "kimi": 1.05,
    "llama": 1.04,
    "mimo": 1.06,
    "minimax": 0.96,
    "mistral": 1.12,
    "qwen": 1.04
  }
}
```

> 调试提示：在 Web Viewer 里增加一个 `DEBUG_DRAW_BOXES` 开关，同时用绿/蓝/红/黄线框画出 `physics_box`、`hurtbox`、`claw_hitbox`、`interact_box` 和 `(x, y)` 脚底红点，确认所有 16 位角色脚底紧贴地板线且头身视觉高度齐平即可定版。
