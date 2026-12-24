# Live2D 自动建模参考仓库备忘

本目录用于存放与动态 CG / Live2D 角色自动建模相关的外部参考项目，与 `wallpaper\` 和 `projects\` 相互隔离。

## 1. Live2D-AutoRig（InariNGT-Ofiicial）
- **GitHub 仓库**：https://github.com/InariNGT-Ofiicial/Live2D-AutoRig
- **核心链路**：`Nano Banana 3 拆层补绘 → PSD 拼装校验 → PSD2Live 绑骨与导出运行包`（内置 Agent Skill：`nb3-cubism-pipeline`）
- **核心亮点**：
  - 支持 4 种分级头部运动模式：`planar`（正面眨眼/口型/歪头）、`parallax`（XY 视差）、`cylindrical-x`（水平转头）、`spherical-xy`（带自适应眼睑和重力锁的 XY 球面网格），也支持九宫格参考图光流拟合（`flow.json`）。
  - 自带离线自检（`preview.py`）与 28 秒连续压力测试（`stress.py` / `compare_stress.py`），可自动抓取急停帧对比穿帮与警告。
- **使用限制**：
  - 不导出 Live2D Cubism Editor 原生 `.cmo3` 工程文件；最终导出依赖外部 `PSD2Live` 可执行文件（`PSD2LIVE_EXE`）。
  - 更适合正面中性半身立绘 / VTuber 皮套，不直接套多人或大场景动态 CG。

### 本地一键拉取命令（PowerShell）
在本地终端（已安装 Git）或交给 Antigravity 执行：

```powershell
git clone --depth 1 https://github.com/InariNGT-Ofiicial/Live2D-AutoRig "<WALLPAPER_WORKSPACE>\references\Live2D-AutoRig"
```

如果只安装它的 Agent Skill（Claude Code / 兼容 Agent）：

```powershell
npx -y skills add InariNGT-Ofiicial/Live2D-AutoRig --skill nb3-cubism-pipeline
```

---

## 2. EasyVtuberLive2D（yuyuyzl）
- **演示视频与说明页**：https://m.youtube.com/watch?v=wjQdJ6lF8Uc
- **核心思路**：Nano Banana 3 4K 拆层补绘 + THA4 离线动作蒸馏，直接导出 4K 分层 PSD 与原生 `.moc3` 运行包，同样封装为 Agent Skill（并引用了 `Live2D-AutoRig` 的头部绑骨连续运动测试）。
- **协议注意**：THA4 官方预训练权重采用 `CC BY-NC 4.0`（非商用）协议，商用前需核对相关运行时许可。

---

## 本地安装状态（2026-12-19）

- `references\Live2D-AutoRig`：已通过 `git clone --depth 1` 拉取（main @ `6d2d0bb`，MIT，约 23 MB）。
- `references\EasyVtuberLive2D`：已拉取（main @ `15f6035`，约 2.1 MB；根目录即 `SKILL.md`）。
- `Live2D-AutoRig\.venv`：用本机 Python 3.13 建好的隔离环境，已装齐 `requirements.txt`（numpy 2.2.6 / opencv 4.13.0.92 / Pillow 12.1.1 / psd-tools 1.14.2 / scipy 1.15.3），`autorig.py --help` 可正常运行。注意：README 推荐 3.12，本机为 3.13 实测可用。
- 尚未配置：`PSD2LIVE_EXE`（完整导出需要 PSD2Live 3.6.7 便携包）、`PLANNER_*` / `NB3_*` 联网密钥。
