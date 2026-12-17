# 原创演示漫画：The Quiet Lighthouse / 安静灯塔

![《安静灯塔》六页总览预览：01 封面、02 月亮守夜、03 守灯的人、04 慢慢回家（长图）、05 鲸鱼之歌、06 早安，小灯](preview/contact-sheet.jpg)

这是 **eagle-zip-reader** 附带的原创演示漫画，一本只有六页的几何绘本：一座安静的小灯塔、守灯的人、路过的鲸鱼，以及一个慢慢回家的夜晚。它是为试用 ZIP 漫画阅读器而创作的虚构作品，**不是真实资源库、真实漫画条目或任何第三方作品**。

- 可直接导入 Eagle 的 ZIP：[`eagle-zip-reader-demo.zip`](eagle-zip-reader-demo.zip)（约 2.57 MiB）
- 可复现的 Pillow 绘制脚本：[`make_demo.py`](make_demo.py)
- 页面总览图：[`preview/contact-sheet.jpg`](preview/contact-sheet.jpg)（1800×900，即上方图片）

## 内容与原创声明

这本小书共 **6 页**：5 页 900×1350 的竖版页面，加上第 4 页一张 **900×2300 的长图**，用来体验「连续」模式的整本拼接滚动，以及放大后查看长图细节。每页的构图、配色和场景都不同：

| # | ZIP 内文件名 | 标题 | 尺寸 | 格式 | 画面 |
| --- | --- | --- | --- | --- | --- |
| 01 | `01_cover.png` | The Quiet Lighthouse / 安静灯塔 | 900×1350 | PNG | 封面：深蓝月夜、灯塔光束、守灯人的小屋、亮着灯的小帆船 |
| 02 | `02_the_moon_keeps_watch.jpg` | The Moon Keeps Watch / 月亮守夜 | 900×1350 | JPEG | 暖纸上的拱形夜景：满月、倒影、礁石上的小灯塔与归舟 |
| 03 | `03_the_keepers_light.webp` | The Keeper's Light / 守灯的人 | 900×1350 | WebP | 守灯人的房间：圆窗外是夜海，窗台上睡着一只猫，还有台灯、书桌、地毯与盆栽 |
| 04 | `04_the_long_way_home.webp` | The Long Way Home / 慢慢回家 | **900×2300** | WebP | 长图：从星空、灯塔、海面一路下沉到水下的鲸鱼与海底的星光；连续滚动与放大演示页 |
| 05 | `05_the_whales_song.jpg` | The Whale's Song / 鲸鱼之歌 | 900×1350 | JPEG | 暮色海面：鲸鱼喷出的水柱化成星与音符，小船上亮着一盏灯 |
| 06 | `06_good_morning_little_light.webp` | Good Morning, Little Light / 早安，小灯 | 900×1350 | WebP | 日出终章：太阳、归航的帆船、灯塔、挥别的鲸尾与 THE END |

- **原创与内容安全**：故事、角色与画面均为本项目原创，全部由 `make_demo.py` 用几何图元（圆、弧、多边形、渐变、柔光等）直接绘制；没有使用任何网络图片、图库素材、照片、真实动漫/漫画角色、商标、Logo 或成人内容。灯塔、月亮、鲸鱼、帆船、猫、星星都是通用母题，如有雷同纯属巧合。本目录没有包含或访问任何 Eagle 用户资源库、私人收藏或真实漫画。
- **格式混合**：01 为无损 PNG，02/05 为 JPEG，03/04/06 为 WebP（JPEG/WebP 均为质量 94），用来实际覆盖阅读器支持的 JPG / PNG / WebP 三种图片类型。四边均为不透明 RGB 图像，无 Alpha 通道，带轻微纸张颗粒与 2× 超采样抗锯齿。
- **版式**：每页都留有安全边距，脚本内置文字越界断言；页面包含小页码（`01 / 06` … `06 / 06`）、书眉、英文标题和中文副题或短句。中文使用系统宋体类字体（本次为 Noto Serif SC），英文主标题使用 Georgia / Georgia Italic，小号字眉使用 Bahnschrift。

## 在 Eagle 中试用

先按仓库根目录的 [安装说明](../README.md#安装) 安装并启用插件；然后用这份 ZIP 试读：

1. 在 Eagle 主窗口里，把 `samples/eagle-zip-reader-demo.zip` **作为普通 ZIP 资源导入**（例如直接拖入 Eagle 窗口，或使用 Eagle 的导入文件功能）。**不要解压**，也不要把这个 ZIP 放进 Eagle 的 `Plugins` 目录——那里放的是插件本身。
2. 在 Eagle 中**选中这个 ZIP 条目**，按 `P` 打开插件面板，点击 **ZIP 漫画阅读器**。
3. 阅读器只接受「当前选中的单个 ZIP 条目」作为入口，没有独立的文件选择器；未选中、选了多个或选中的不是 ZIP 时会给出提示。
4. 首次打开显示第 1 页；之后再次打开会回到上次的页码；想从头看，点工具栏的 **从头开始**。在 Eagle 里改选其他条目不会自动切换已打开的漫画，可点阅读器左上角的刷新按钮或重新打开插件。

### 推荐演示路线

- **整页**：用 `←` / `→`、`PageUp` / `PageDown`、`空格` 或工具栏按钮逐页看完 01–06；`Home` / `End` 跳到首末页；`F` 进入 / 退出全屏（`Esc` 退出全屏，不关闭窗口）。也可以在页脚输入页码后按 `Enter` 跳转。
- **双页与首页单开（v0.5.0 及更新版本）**：点击工具栏的 **双页**，默认一次并排显示 `[1,2] [3,4] [5,6]`；「上一组 / 下一组」、方向键、PageUp / PageDown、Home / End、页码跳转与「从头开始」按组移动，页脚显示起始页与 `–结束页` 以及两页路径。再点 **首页单开** 可切换为 `[1] [2,3] [4,5] [6]`，让第 1 页单独占满一屏；反复切换会保留当前定位页，例如停止在第 6 页时，关闭首页单开后显示 `[5,6]`、再开启仍回到 `[6]`。输入 4 或 5 都会跳到包含它的 `[4,5]`，并归一到组首。
- **连续滚动（v0.4.0 及更新版本）**：点击工具栏的 **连续**。六页会按窗口宽度无缝拼接成一条长卷，滚轮 / 触控板 / 滚动条都是原生滚动；快速滑动时前后页面会提前加载，当前页随视口顶部更新。页脚的上一页 / 下一页、方向键、PageUp / PageDown、Home / End、页码跳转与「从头开始」会跳到目标页顶部；滚轮本身不会翻页。想重看封面时点「从头开始」。
- **放大 / 缩小（v0.3.0 及更新版本；v0.5.0 支持双页；v0.6.0 可缩到 10%）**：在整页、双页或连续模式中按住 `Ctrl` 向上滚轮放大，再向下滚轮缩小，范围 10%–400%。指针在页面上时缩放以指针位置为锚点；工具栏的百分比会实时更新，旁边的 − / + 按钮可步进，点击高亮的百分比恢复 100%。整页与双页模式下，不按 Ctrl 的滚轮先纵向滚动当前页 / 组，到边界后再翻页 / 组；连续模式下不按 Ctrl 的滚轮始终是原生滚动整条长卷。双页模式中两页连同 6px 中缝一起缩放；可以在连续模式放大第 4 页长图，再用横向滚动条查看左右部分。完整的缩放与滚动规则见根目录 README 的「缩放」与「滚轮滚动与翻页」。
- **Eagle 列表缩略图（v0.6.0 及更新版本）**：导入这个演示 ZIP 后，Eagle 会通过 `preview.zip.thumbnail` 把第 1 页作为 ZIP 条目的缩略图；如果条目在安装 0.6.0 前就已导入，对它在 Eagle 中执行一次「刷新缩略图」。
- **旧版本的边界翻页**：v0.2.0–v0.3.0 的「适合宽度」是在当前长页内滚到底后再翻到下一页；v0.4.0 起「宽度」已改为上下页拼接的「连续」模式，滚到底就是最后一页，不再逐页翻页。
- 不在 Eagle 里也可以先看效果：总览见 [`preview/contact-sheet.jpg`](preview/contact-sheet.jpg)；运行脚本后，`samples/pages/` 里有六张单页原图。

## ZIP 内容与校验

`samples/eagle-zip-reader-demo.zip` 只包含上表的六张页面图，全部位于 **ZIP 根目录**，按自然顺序 `01 → 06` 排列；没有子目录、`__MACOSX`、`.DS_Store`、缩略图、说明文件或其他无用条目。PNG 条目使用 deflate，JPEG / WebP 条目使用 store（不再重复压缩）。

| 项目 | 实测值（本次交付构建） |
| --- | --- |
| 页数 | 6 |
| 尺寸 | 5 × 900×1350 + 1 × 900×2300（第 4 页） |
| ZIP 大小 | **2,691,455 字节**（约 **2.57 MiB** / 2.69 MB） |
| ZIP SHA-256 | `333a87959323cbaf43a306a1ebd4ee598d91afc2b220ebb4a61962b14d50f6e0` |
| 总览图 | `preview/contact-sheet.jpg`，1800×900，344,781 字节 |

生成脚本每次都会自动校验并在结束时打印结果：

- 逐页用 Pillow 重新打开并 `verify()` + `load()`：格式、尺寸、RGB 模式与图片签名（PNG / JPEG / RIFF-WEBP）全部正确。
- 用 `zipfile.ZipFile.testzip()` 检查全部条目的 CRC；确认 ZIP 中恰好 6 个条目、都在根目录、按自然顺序排列、没有目录或垃圾条目。
- 逐个读取 ZIP 条目，确认与 `samples/pages/` 中对应的预览原图**逐字节一致**，且图片可解码、尺寸正确。
- 打印每页大小、ZIP 大小与 SHA-256；ZIP 不在 2–4 MiB 区间时会给出提示。

本次交付还做了两层额外核对：

1. **阅读器核心兼容性**：直接用仓库的 `js/zip-archive.js`（`ZipArchive.open` → `selectPages` → `readPage`）读取这个 ZIP。结果为 6 页、自然顺序 `01_cover.png → 02_the_moon_keeps_watch.jpg → 03_the_keepers_light.webp → 04_the_long_way_home.webp → 05_the_whales_song.jpg → 06_good_morning_little_light.webp`，MIME 分别为 `image/png` / `image/jpeg` / `image/webp`，读出的字节与页面文件完全一致。
2. **人工目视检查**：六页成图和总览图都实际逐张查看过，确认文字没有溢出、标题与画面没有互相遮挡、六页内容各不相同；长图全长 2300 px 的起承转合（标题 → 灯塔 → 海面与船 → 鲸鱼 → 海底星光与结语）完整可读。

## 重新生成

只需要 **Python 3.10+** 与带 WebP 支持的 **Pillow**（本次交付用 Python 3.12 / Pillow 11.2.1 完整生成）；无其他第三方依赖，不访问网络。

在仓库根目录运行：

```powershell
python samples/make_demo.py
```

或者进入 `samples/` 再运行（脚本按自身位置解析路径，两种方式等价）：

```powershell
cd samples
python make_demo.py
```

运行后会：

1. 用 2× 超采样在 Pillow 中绘制六页，降采样后加上轻微的确定性纸张颗粒；
2. 将六张单页原图写入 `samples/pages/`（仓库的 `.gitignore` 忽略了该目录，运行脚本即可重新生成，方便本地检查或截图）；
3. 生成 `samples/preview/contact-sheet.jpg`（1800×900 的总览拼版，随仓库提交）；
4. 重新打包 `samples/eagle-zip-reader-demo.zip`，并打印上文的校验摘要（含 SHA-256）。

其他开关：

```powershell
python samples/make_demo.py --preview 4      # 只快速重画指定页（不重建 ZIP 与总览图）
python samples/make_demo.py --no-zip         # 重画页面与总览图，保留现有 ZIP 不动
python samples/make_demo.py --verify         # 不绘制，只校验现有的 pages/ 与 ZIP
```

### 可复现性说明

- 六页使用各自固定的随机种子，ZIP 内条目的时间戳固定为 2026-12-16 00:00:00，文件名固定；同一环境重复运行会得到相同的画面与 ZIP 内容（可用 `--verify` 比对 SHA-256）。本次已重新运行完整构建核对：ZIP 的 SHA-256 保持一致。
- 不同操作系统、Pillow 版本或图像编码器版本下，PNG / JPEG / WebP 的压缩字节可能有细微差异；`samples/` 中随仓库提交的 ZIP 是**基准版本**，其 SHA-256 见上表。版式、颜色和文字不变。本次除默认环境（Python 3.12.0 / Pillow 11.2.1）外，也在 Python 3.12.14 / Pillow 12.3.0 的独立目录中重建通过：六页尺寸与画面一致，仅两张 JPEG 各相差几十字节，因而 ZIP 摘要不同。
- **字体来自系统，不随仓库分发**，也没有被打包进 ZIP；页面里的文字已经栅格化，不包含字体文件。脚本会按以下顺序查找系统字体：
  - 英文标题：Georgia / Georgia Italic → Liberation Serif / Times New Roman / DejaVu Serif → Pillow 默认字体；
  - 字眉小字：Bahnschrift → Segoe UI / Arial / Helvetica → DejaVu Sans → Pillow 默认字体；
  - 中文：Noto Serif SC（可变字重）→ Noto Serif CJK / Source Han Serif / STSong / SimSun / 微软雅黑 / Noto Sans SC 等。
  - 若系统**完全没有中文字体**，脚本会跳过中文标题与中文短句，英文版式保持不变（不会出现缺字方框）；若更换了英文字体，字形会略有不同。要得到与仓库 ZIP 逐字节一致的画面，建议在装有 Georgia、Bahnschrift 与 Noto Serif SC 的 Windows 上重建，或直接使用已提交的 ZIP。

## 许可

- 本项目整体以 [MIT License](../LICENSE) 发布（Copyright © 2026 galby）。`samples/` 中的原创演示漫画也采用**同一 MIT 许可证**：包括 `make_demo.py`、`eagle-zip-reader-demo.zip`、`samples/pages/` 中由脚本生成的页面、`preview/contact-sheet.jpg` 及本说明文档。你可以复制、修改、再分发或商用，条件是保留版权声明与 MIT 许可声明。
- 再次说明：这是一份为测试与演示而原创的虚构小绘本，不是真实漫画或用户素材；没有第三方漫画、受版权保护的角色、商标、网络图片或成人内容。字体文件（若有）不在许可范围内，也没有随本项目再分发；脚本仅通过系统字体接口把文字栅格化到页面里。

## English at a glance

*The Quiet Lighthouse* is an original six-page geometric picture book made for this project: five 900×1350 pages and one tall 900×2300 page (#04, made for trying continuous scrolling and zooming in the ZIP reader). Everything is drawn offline by `make_demo.py` using only Pillow primitives and system fonts; no stock images, third-party art, real manga/anime characters, trademarks, or network assets are used. The bundled `eagle-zip-reader-demo.zip` contains exactly the six pages at its root in natural `01`–`06` order (PNG, JPEG and WebP; ≈2.57 MiB; SHA-256 `333a87959323cbaf43a306a1ebd4ee598d91afc2b220ebb4a61962b14d50f6e0`). Import the ZIP into Eagle as a regular item, select it, press `P`, and open **ZIP 漫画阅读器**. The demo artwork and generator are released under the repository's MIT License. See the Chinese sections above for page-by-page details, rebuild instructions and font notes.
