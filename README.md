# Snowthaw Art Archive

> Curated anime visual novel art assets, 14 reproducible WebGL2 2.5D interactive live wallpapers, Live2D Cubism models, batch image-generation prompt playbooks, and upgraded AI workflow skills (`anime-25d-wallpaper` v2.1 & `VN_Agent_Studio`).

本项目是一个公开归档库，集中整理了多款二次元视觉小说项目、Q 版同人企划、**14 套可直接导入 Steam Wallpaper Engine 的 WebGL2 2.5D 动态壁纸工程**、Live2D 模型工程、批量出图终版提示词以及两套可复用 AI 工作流 Skills。

- **零成本、零 LFS 架构**：Git 主仓仅提交轻量文本、代码、提示词、壁纸工程源码以及下方 **12 张总览图**（全部走普通 Git，确保 GitHub 首页直出渲染且不消耗 LFS 流量）；全部大体积二进制资产（合计 **4,060.49 MB / 21 个独立 ZIP 分包**）按模块拆分托管在 **4 个 GitHub Releases** 下，按需单包下载即可。
- **核心亮点**：
  - 完整沉淀《终焉魔女的幸福》《魔物使之女》《廉洁微电影》《噪点审查官》、猫和老鼠 × 16 位 AI 模型娘 Q 版、Gemini 拟人企划与告别曲等美术资产；
  - 收录 `anime-25d-wallpaper` **v2.1 防多层头发重影升级版**（BBox 自适应去重、浅底内部针孔修补、`crownLock` 刚性发冠锁与下移压力测试条）及实测诊断报告；
  - 收录 `VN_Agent_Studio` 半自动视觉小说开发工作流与终版批量出图提示词手册。

---

## 全览图展示（Overview Gallery）

### 一、动态壁纸成品与 Skill 诊断对比

![动态壁纸成品合集（14套可复现WebGL2 2.5D交互工程）](00_全览图与索引/10_总览_动态壁纸成品合集.jpg)

![动态壁纸Skill诊断对比（多层头发叠层/重影根治验证 v2.1）](00_全览图与索引/11_诊断对比_动态壁纸多层头发叠层案例.jpg)

---

### 二、角色立绘与 Q 版精灵

![角色立绘全览 · 魔物使之女 (Mamono V01)](00_全览图与索引/01_总览_角色立绘_魔物使之女.jpg)

![角色立绘全览 · 终焉魔女 / 廉洁微电影 / 噪点审查官](00_全览图与索引/02_总览_角色立绘_终焉魔女与短篇视觉小说.jpg)

![Q版角色精灵全览 · 猫和老鼠 × 16位 AI 模型娘选手](00_全览图与索引/03_总览_角色立绘_猫和老鼠16位AI模型娘Q版.jpg)

![角色立绘全览 · Gemini 与 AI 拟人企划](00_全览图与索引/04_总览_角色立绘_Gemini与AI拟人企划.jpg)

---

### 三、游戏背景 BG 与场景道具

![游戏背景 BG 全览 · 魔物使之女 (Mamono V01)](00_全览图与索引/05_总览_游戏BG_魔物使之女.jpg)

![游戏背景 BG 全览 · 终焉魔女的幸福（上）](00_全览图与索引/06_总览_游戏BG_终焉魔女的幸福_上.jpg)

![游戏背景 BG 全览 · 终焉魔女的幸福（下）](00_全览图与索引/06_总览_游戏BG_终焉魔女的幸福_下.jpg)

![游戏背景 BG 与道具全览 · 廉洁微电影 / 噪点审查官 / 告别曲](00_全览图与索引/07_总览_游戏BG_短篇项目与告别曲场景.jpg)

---

### 四、游戏 CG 与主视觉插画

![游戏 CG 与插画全览 · 魔物使之女 (Mamono V01)](00_全览图与索引/08_总览_游戏CG_魔物使之女.jpg)

![游戏 CG 与主视觉全览 · 终焉魔女 / 短篇项目 / 动态壁纸母版 / 告别曲精选](00_全览图与索引/09_总览_游戏CG_终焉魔女与短篇与告别曲精选.jpg)

---

## GitHub Releases 分包下载对照表

所有压缩包解压到仓库根目录后都会自动落回对应的中文分类路径；每个 Release 标签下均附带 `SHA256SUMS.txt` 校验文件。

### 1. [`v1.0-characters`](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/tag/v1.0-characters) — 角色立绘与差分资产包

| ZIP 包名 | 文件数 | 包体积 (MB) | 内容说明 | 下载 |
| :--- | ---: | ---: | :--- | :--- |
| `01_sprites_mamono_v01_main.zip` | 891 | 217.65 | 《魔物使之女》正式立绘 + 对话差分组件 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-characters/01_sprites_mamono_v01_main.zip) |
| `01_sprites_mamono_v01_npc_monsters.zip` | 49 | 58.48 | 《魔物使之女》清洗后 NPC 与魔物立绘（49 张） | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-characters/01_sprites_mamono_v01_npc_monsters.zip) |
| `01_sprites_snowthaw02_endwitch.zip` | 88 | 114.52 | 《终焉魔女的幸福》角色立绘与 NPC/魔物 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-characters/01_sprites_snowthaw02_endwitch.zip) |
| `01_sprites_short_vn_1439_glitch.zip` | 47 | 41.04 | 《廉洁微电影》与《噪点审查官》角色立绘/头像 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-characters/01_sprites_short_vn_1439_glitch.zip) |
| `01_sprites_tom_jerry_16_ai_chibi.zip` | 596 | 292.21 | 猫和老鼠 × 16 位 AI 模型娘 Q 版选手精灵（含五选手全动作） | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-characters/01_sprites_tom_jerry_16_ai_chibi.zip) |
| `01_sprites_gemini_hallucination_pv.zip` | 34 | 187.29 | 《Gemini 认为你出现了幻觉》PV 高清透明立绘（32 张） | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-characters/01_sprites_gemini_hallucination_pv.zip) |
| `01_sprites_gemini_family_and_farewell.zip` | 74 | 167.92 | Gemini 五姐妹/其他 AI 头像与 Q 版 + 告别曲立绘与客串 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-characters/01_sprites_gemini_family_and_farewell.zip) |

### 2. [`v1.0-backgrounds`](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/tag/v1.0-backgrounds) — 游戏背景 BG 与场景道具包

| ZIP 包名 | 文件数 | 包体积 (MB) | 内容说明 | 下载 |
| :--- | ---: | ---: | :--- | :--- |
| `02_bg_mamono_v01.zip` | 75 | 212.70 | 《魔物使之女》正式背景 BG 与地图 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-backgrounds/02_bg_mamono_v01.zip) |
| `02_bg_snowthaw02_endwitch.zip` | 180 | 420.12 | 《终焉魔女的幸福》全量背景 BG（180 张） | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-backgrounds/02_bg_snowthaw02_endwitch.zip) |
| `02_bg_short_vn_and_farewell.zip` | 47 | 60.05 | 廉洁微电影 / 噪点审查官 / 告别曲场景与道具 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-backgrounds/02_bg_short_vn_and_farewell.zip) |

### 3. [`v1.0-cg-illustrations`](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/tag/v1.0-cg-illustrations) — 游戏 CG、主视觉与插画包

| ZIP 包名 | 文件数 | 包体积 (MB) | 内容说明 | 下载 |
| :--- | ---: | ---: | :--- | :--- |
| `03_cg_mamono_v01.zip` | 59 | 136.42 | 《魔物使之女》剧情 CG 与过场图 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-cg-illustrations/03_cg_mamono_v01.zip) |
| `03_cg_snowthaw02_and_short_vn.zip` | 78 | 102.74 | 《终焉魔女的幸福》/ 廉洁微电影 / 噪点审查官 CG | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-cg-illustrations/03_cg_snowthaw02_and_short_vn.zip) |
| `03_cg_farewell_mv_keyart.zip` | 227 | 391.87 | Gemini 3.8 Flash 告别曲封面、精选 CG 与关键帧主视觉 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-cg-illustrations/03_cg_farewell_mv_keyart.zip) |
| `03_cg_wallpaper_masters_and_comics.zip` | 17 | 33.82 | 动态壁纸原画母版 + AI 社区漫画与 GIF | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-cg-illustrations/03_cg_wallpaper_masters_and_comics.zip) |

### 4. [`v1.0-wallpapers-live2d`](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/tag/v1.0-wallpapers-live2d) — 动态壁纸成品工程、分层素材库与 Live2D 模型包

| ZIP 包名 | 文件数 | 包体积 (MB) | 内容说明 | 下载 |
| :--- | ---: | ---: | :--- | :--- |
| `04_wallpaper_solstice_dual_vol1_vol2.zip` | 261 | 184.69 | 冬至双卷（`solstice_showcase` + `solstice_train`）完整工程与录像 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-wallpapers-live2d/04_wallpaper_solstice_dual_vol1_vol2.zip) |
| `04_wallpaper_xugou_dual_form_v1_v2.zip` | 190 | 138.30 | 虚构双形态 v1/v2（`xugou_dual_form` + `xugou_reverie_dual_form`）完整工程 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-wallpapers-live2d/04_wallpaper_xugou_dual_form_v1_v2.zip) |
| `04_wallpaper_mamono_and_blessing.zip` | 230 | 138.32 | 魔女与祝福系列 4 套 WebGL2 壁纸（`a01`/`ch01_02`/`ch02_04`/`ch02_11`） | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-wallpapers-live2d/04_wallpaper_mamono_and_blessing.zip) |
| `04_wallpaper_snowthaw02_and_glitch.zip` | 341 | 264.64 | 终焉魔女与故障少女 6 套 WebGL2 壁纸工程 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-wallpapers-live2d/04_wallpaper_snowthaw02_and_glitch.zip) |
| `04_rawlayers_mamono_38_scenes.zip` | 962 | 377.87 | 《魔女与星骸之猫》38 组待制作拆层素材库 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-wallpapers-live2d/04_rawlayers_mamono_38_scenes.zip) |
| `04_rawlayers_snowthaw02_27_scenes.zip` | 495 | 412.72 | 《终焉魔女的幸福》27 组待制作拆层素材库 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-wallpapers-live2d/04_rawlayers_snowthaw02_27_scenes.zip) |
| `04_live2d_snowthaw02_and_themes.zip` | 688 | 107.14 | 《终焉魔女的幸福》Live2D Cubism 模型工程 + Antigravity 主题皮肤 | [下载](https://github.com/Snowthaw1027/Snowthaw-Art-Archive/releases/download/v1.0-wallpapers-live2d/04_live2d_snowthaw02_and_themes.zip) |

---

## 仓库目录结构

```text
Snowthaw-Art-Archive/
├── 00_全览图与索引/                          # [Git] 12 张普通 Git 总览图、ASSET_CATALOG.csv、整理说明与生成脚本
├── 01_角色立绘与差分/                        # [Release v1.0-characters] 各视觉小说立绘、猫鼠16位AI Q版、幻觉PV高清立绘
├── 02_游戏BG/                               # [Release v1.0-backgrounds] 各项目场景背景与道具
├── 03_游戏CG与插画/                          # [Release v1.0-cg-illustrations] 剧情 CG、壁纸母版、告别曲主视觉与社区漫画
├── 04_动态壁纸与Live2D/
│   ├── WebGL2_已完成可复现工程/              # [Git 代码 + Release 贴图/录像] 14 套可导入 Steam WE 的交互壁纸
│   ├── 待制作分层素材库/                     # [Release v1.0-wallpapers-live2d] 65 组待绑骨原始拆层
│   ├── Live2D模型工程/                       # [Git 说明 + Release 模型] 《终焉魔女的幸福》Live2D Cubism 模型
│   └── Antigravity主题皮肤/                  # [Release v1.0-wallpapers-live2d] 主题皮肤资源
├── 05_提示词与设定/                          # [Git] 视觉小说批量出图终版提示词、壁纸拆层提示词、Q版管线、项目概览
└── 06_工作流Skills/                          # [Git] anime-25d-wallpaper (v2.1 升级版) + VN_Agent_Studio 工作流
```

更多细节请参阅 [整理说明与排除清单.md](00_全览图与索引/整理说明与排除清单.md) 与 [ASSET_CATALOG.csv](00_全览图与索引/ASSET_CATALOG.csv)。

---

## 快速使用

### 1. 复现任意 WebGL2 2.5D 动态壁纸
从 `v1.0-wallpapers-live2d` 下载对应压缩包并解压到仓库根目录后，任选 `<项目名>/wallpaper/`：
- **Steam Wallpaper Engine**：在软件中选择「从文件打开」→ 指向该目录下的 `project.json`。
- **本地浏览器预览**：
  ```powershell
  python -m http.server 8080 --directory "04_动态壁纸与Live2D/WebGL2_已完成可复现工程/solstice_showcase/wallpaper"
  ```
  浏览器打开 `http://127.0.0.1:8080/` 即可体验。

### 2. 使用 `anime-25d-wallpaper` v2.1 升级版 Skill（防多层头发叠层重影）
详见 [SKILL.md](06_工作流Skills/anime-25d-wallpaper/SKILL.md) 与 [SKILL_DIAGNOSIS_多层头发叠层根因与改进.md](06_工作流Skills/anime-25d-wallpaper/SKILL_DIAGNOSIS_多层头发叠层根因与改进.md)：
```powershell
# 1. 审计原始拆层叠层率并导出热力图（绿=1层 黄=2层 红=3层+）
python -X utf8 "06_工作流Skills/anime-25d-wallpaper/scripts/qc_and_bleed.py" --hair-audit <raw_layers> --heatmap-out overlap.png --strict

# 2. BBox 自适应去重 + 可选浅底针孔修补 + RGB 去黑边溢色
python -X utf8 "06_工作流Skills/anime-25d-wallpaper/scripts/qc_and_bleed.py" --hair-dedup <raw_layers> <out_assets>
```

### 3. 使用 `VN_Agent_Studio` 视觉小说半自动工作流
详见 [06_工作流Skills/VN_Agent_Studio/README.md](06_工作流Skills/VN_Agent_Studio/README.md) 与 [视觉小说批量出图最终提示词导读](05_提示词与设定/视觉小说批量出图提示词_魔物使之女/README_批量出图最终提示词导读.md)。

---

## 版权与署名说明

- 本仓库包含大量基于 AI 辅助生成、重绘与程序合成的视觉素材及工程代码，仅供学习、研究与个人创作参考；**请勿用于未经授权的商业用途**。
- 《Gemini 认为你出现了幻觉》PV 立绘素材包基于公开二创企划（Music：风霜秋雨；人设参考：ZipZipPipe）以 AI 重绘生成，**不包含**原作者人设原图或歌曲音频；各文件具体来源说明请见对应 ZIP 内 `说明.md`。
- 本仓库已主动排除原作轻小说商业插画扫描件、历史废案、签名密钥与个人隐私资料。
