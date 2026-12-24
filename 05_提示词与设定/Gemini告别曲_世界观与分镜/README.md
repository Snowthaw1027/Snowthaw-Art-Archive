# 《偏振下溢》V5.3 / V5.4 精简工程

[封版 V5.4 母版](out/polarized_underflow_v54.mp4) · [1080p 分享版](out/polarized_underflow_v54_share_1080p.mp4) · [V5.3](out/polarized_underflow_v53.mp4) · [终幕小样](out/qa/v54/screen/7392.mp4) · [成片校验](RELEASE_SHA256.json)

H.264 CRF 23 分享版约 195 MB，保持 1080p、30 fps 和 4:21.516 时长，音频为 192 kbps AAC。

包内两部 MP4 为原始正式交付版。剧本、音乐最终 WAV、分层原画、纹理、时间轴与渲染脚本一并保存。旧版命名的展台、角色图层和脚本是后续版本的依赖。

## 从正片恢复镜段

在工程根目录运行。FFmpeg 按正式片中原有的关键帧切出 71 镜，保留编码视频，先查各镜的帧数和格式再安装至 public/assets/v53 和 v54。命令保留目录中已经存在的镜段，便于续做修改。

    python scripts/restore_v5_cuts.py v53 v54

## 重新封装

已有镜段时运行以下命令，将它们与最终 WAV 合成。命令会更新对应的正式 MP4。容器索引可能变化，可用 FFmpeg 解码后的视频与音频哈希和原片对照。两部原始交付版的文件 SHA-256 列在 RELEASE_SHA256.json。

    python scripts/render_v53.py --conform-only
    python scripts/render_v54.py --conform-only

## 重绘和审片

已有 V5.3 镜段后，可重绘 V5.3 的改镜，或从 V5.3 重建 V5.4。需要 V5.4 全片复现时，恢复 V5.3 原镜段后直接运行 V5.4 流程。屏审文件及镜段是可重建产物，会增加解压目录的体积。

    python scripts/render_v54.py
    python scripts/render_v54.py --conform-only
    python scripts/review_v54.py

在 Studio 预览前先恢复镜段，然后运行 npm ci 和 npm run dev。Studio 提供这两版的合成入口。最终音频以 Python 正式封装为准。

在 Windows x64 验证，使用 Python 3.13、FFmpeg 9.0.1 与 FFprobe。附带原工程使用的 ModernGL 与 glcontext 二进制包，Python 环境另需 NumPy、OpenCV 和 Pillow。实际验证版本为 NumPy 2.5.2、opencv-python 5.0.0.93、Pillow 10.4.0。绘制用 OpenGL 3.3 和本机 Noto Serif SC、微软雅黑、Consolas、Georgia、宋体、华文行楷等字体。Studio 依赖按 package-lock.json 安装，Node.js 24.19.0 为本机版本。

[两版时间线与制作记录](V54_DIRECTOR_CUT.md) · [V5.3 合并区间](V53_DIRECTOR_CUT.md) · [V5.4 封版核验](out/qa/v54/verification.json)
