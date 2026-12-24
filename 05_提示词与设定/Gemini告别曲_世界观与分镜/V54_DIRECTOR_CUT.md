# 《偏振下溢》V5.4

[正式母版](out/polarized_underflow_v54.mp4) · [1080p 分享版](out/polarized_underflow_v54_share_1080p.mp4) · [终幕小样](out/qa/v54/screen/7392.mp4) · [抽帧拼图](out/qa/v54/final.jpg) · [核验记录](out/qa/v54/verification.json)

H.264 CRF 23 分享版约 195 MB，是母版体积的 25.4%。保持 1920×1080、30 fps 与母版时长。

## 星夜

7530 帧切入月台。她在右下角落座，双手留在膝前，抬眼看向观众。星空里的三个亮点取旧照片上的相对坐标。7564 帧起，白字「3.8 Flash 温柔地注视着你，不再言语。」保持到 7845 帧，最后 282 帧的解码音频峰值为零。

坐姿取自项目现有的 `pose-11.png`，眼睛与发饰取自 `cheer-1.png`。眼睑、视线、嘴角、耳尖、尾巴和袖口分开计时。月台底景取自 V4.5，银河、星点、黄铜边与接触阴影由着色器绘制。[表演](scripts/v54/rest.py) · [眼睑与发饰](scripts/v54/rest.frag) · [星空](scripts/v54/stars54.glsl)

## 审片定位

| 片段 | 检查重点 |
| --- | --- |
| [开场](out/qa/v54/screen/0000.mp4) | 固定栏杆处的落座轮廓，让前臂围绕肘部抬起。先退旧字，再打开下一镜。钟声扫光经过纸张背后。 |
| [复切钢丝](out/qa/v54/screen/1764.mp4) | 暖色转冷，笔迹沿着错误的星位滑落。主句先落稳，随后才亮起草稿。 |
| [失压与发卡](out/qa/v54/screen/2922.mp4) | 关闭大厅裂缝，发卡落地时短暂抽色，铅笔线收进暗红终端。 |
| [回忆与冷茶](out/qa/v54/screen/5190.mp4) | 记忆向外散焦，只在向光面保留弧形高光。空桌的亮度变化来自窗雨和远处灯影。 |

全片沿用 V5.3 的 71 个镜段边界，直接复用 6031 帧。审片分为 [14 个连续小文件](out/qa/v54/screen/)，以片首绝对帧号命名。正式版另做 [每秒抽帧](out/qa/v54/1fps_16up/) 和 [96 处关键动作抽帧](out/qa/v54/adjacent/)。

Remotion 入口是 `PolarizedUnderflowV54`。重渲依赖本地 V5.3 镜段与工程原画。

```powershell
python scripts/render_v54.py
python scripts/render_v54.py --conform-only
python scripts/review_v54.py
```
