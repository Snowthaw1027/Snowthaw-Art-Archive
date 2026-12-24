# 04 动态化三档分层与 2.5D 发层重叠根治

## 默认三档分层策略
1. **Tier 1（默认正文立绘）**：高精 2D 静态差分 + Ren'Py ATL 动作（高亮/压暗/弹跳/颤抖/呼吸）。
2. **Tier 2（可选增强）**：`dialogue_rigs.rpy` 侧边分层口型与弹性抖动（自动消费 `dialogue_voice_levels.json`）。
3. **Tier 3（仅限标题页与少量核心高光 CG）**：走升级版 `skills/anime-25d-wallpaper-v2/` 动态壁纸管线。

## 为什么之前 2.5D 总出现“好几层头发叠在一起”？
参考 `xugou_reverie_dual_form` 与 `solstice_showcase` 的成品源码后定位到两个根因：
1. **拆层提示词缺少“空间互斥分区”**：Nano Banana 3 把发顶与额角同时画进了 `hair_back`、`hair_side_left`、`hair_side_right` 和 `hair_bangs`。
2. **后处理缺少去重与发顶刚性锁**：
   - `vn_studio/dynamic25d/hair_and_layer_qc.py` 已移植**纯 SciPy/NumPy 版**（无 OpenCV 依赖）的 `deduplicate_hair_layers()` 与 `repair_interior_pinholes()`，并输出前后重叠热力对比图 `hair_overlap_before_after.png`；
   - `engine.js` 的 `deformBackHair` 必须启用 `crownLock` 刚性头部绑定（`mix(..., hRot, crownLock * 0.97)`），并在录屏脚本中强制抽检鼠标大幅下移 **`my = +0.75`** 的发顶特写。
