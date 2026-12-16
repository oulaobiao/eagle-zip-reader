# Eagle ZIP 漫画阅读器

[简体中文](README.md) | [English](README.en.md)

[![版本](https://img.shields.io/badge/version-v0.3.0-blue.svg)](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.3.0)
[![许可证: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Eagle 4.0+](https://img.shields.io/badge/Eagle-4.0%2B-4a90d9.svg)](#安装)
[![Windows 实测](https://img.shields.io/badge/tested%20on-Windows%20%C2%B7%20Eagle%204.0.0%20Build%2023-0078d4.svg)](#安装)
[![CI](https://github.com/oulaobiao/eagle-zip-reader/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/oulaobiao/eagle-zip-reader/actions/workflows/ci.yml)

在 Eagle 中选中一个 `.zip` 漫画，从插件面板打开独立阅读窗口，直接按页阅读——无需手动解压，也不会把图片逐张导入 Eagle。一切都在本机完成：只读、离线、不发起网络请求。

当前版本：**v0.3.0**（2026-12-16），采用 [MIT 许可证](LICENSE)。项目基于 [Eagle Plugin API](https://developer.eagle.cool/plugin-api/) 构建，已在 **Eagle 4.0.0 Build 23（Windows）** 实际验证；macOS 与其他 Eagle 版本尚未验证。插件在 Eagle 插件面板中显示为 **ZIP 漫画阅读器**。

![ZIP 漫画阅读器：适合整页模式阅读原创演示漫画《安静灯塔》](docs/screenshots/fit-page.png)

## v0.3.0 更新

v0.3.0 在滚轮翻页的基础上加入 **Ctrl + 滚轮缩放**，并保留 v0.2.0 的全部阅读功能：

- **放大与缩小**：按住 `Ctrl` 向上滚放大、向下滚缩小，范围 **50%–400%**。指针在页面上时以指针位置为锚点；在工具栏或页脚上滚动时以阅读区中心为锚点。
- **只缩放漫画页面**：工具栏、文字和窗口布局不会跟着变大；工具栏显示当前百分比，并提供 **− / 100% / +** 控件。点击缩放后的百分比可恢复 100%。
- **与适合方式配合**：100% 表示适配当前的「适合整页」或「适合宽度」。放大后，不按 Ctrl 的滚轮会先在当前页内滚动，到边界后再翻页；缩放会在同一本漫画的翻页之间保留，切换适合方式、刷新或重新打开漫画时回到 100%。
- **触控板与步进**：高精度滚动设备按滚动量平滑缩放；一次事件最多按 10% 的相对步进变化。两种适合方式都可缩放。

完整规则见[缩放](#缩放)与[滚轮滑动翻页](#滚轮滑动翻页)。

## 功能

- 读取 Eagle 当前选中的单个 `.zip` 资源，在独立窗口中阅读。
- 递归识别各级文件夹里的 JPG / JPEG / PNG / WebP 图片，按相对路径自然排序；忽略 `__MACOSX/`、`._*`、目录和非图片文件。支持 UTF-8 与旧式 GBK 文件名。
- 单页阅读：**适合整页** / **适合宽度**、上一页 / 下一页、输入页码跳转、全屏。
- **滚轮与触控板翻页**（v0.2.0 新增），两种显示比例均可用。
- **Ctrl + 滚轮缩放**（v0.3.0 新增）：50%–400%，以指针为锚点，支持放大后页内滚动与边界翻页；工具栏提供 − / 百分比 / + 控件。
- 自动记住每本 ZIP 的当前页，再次从 Eagle 打开时续读；**从头开始**可重置当前漫画的进度。
- 只读、离线：不修改 ZIP 或 Eagle 条目，不把图片解压到磁盘，不发起网络请求。
- 按页读取和解压，内存中只保留当前页及相邻页的图片资源；支持普通 ZIP 与 ZIP64、store(0) / deflate(8) 压缩。
- 针对未选择、多选、非 ZIP、文件缺失、ZIP 损坏、加密、分卷、没有支持的图片等情形给出对应提示。单页损坏时显示失败占位与重试入口，其他页面仍可浏览。
- 有明确的资源上限：ZIP 最多 50,000 个条目，中央目录最多 64 MB，单页压缩前后均不超过 128 MB；超限时停止读取并说明原因。

## 安装

**环境要求：** Eagle 4.0 或更新版本（插件系统自 [Eagle 4.0](https://cn.eagle.cool/support/article/how-to-use-the-eagle-40-plugin-system) 引入）；已在 Eagle 中导入一个 `.zip` 漫画资源。当前仅验证了 Windows 上的 Eagle 4.0.0 Build 23，其他 Eagle 版本与平台尚未实测。

1. 从 GitHub Release 下载 [`eagle-zip-reader-v0.3.0.zip`](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.3.0)（也可以查看[全部 Release](https://github.com/oulaobiao/eagle-zip-reader/releases)）。
2. 解压后应得到一个 `eagle-zip-reader` 文件夹，`manifest.json` 直接位于其中。
3. 完全退出 Eagle（包括托盘 / 菜单栏图标）。
4. 把 `eagle-zip-reader` 文件夹放进 Eagle 的 Plugins 目录：
   - **Windows：** `%APPDATA%\Eagle\Plugins\`，等价于 `C:\Users\<用户名>\AppData\Roaming\Eagle\Plugins\`。最终结构为 `%APPDATA%\Eagle\Plugins\eagle-zip-reader\manifest.json`。
   - **macOS：** `~/Library/Application Support/Eagle/Plugins/`，最终结构为 `~/Library/Application Support/Eagle/Plugins/eagle-zip-reader/manifest.json`。该路径来自 Eagle 官方文档，本项目尚未在 macOS 上实测。
5. 重新启动 Eagle。
6. 在 Eagle 中选中一个 `.zip` 漫画条目，按 `P` 打开插件面板，点击 **ZIP 漫画阅读器**。首次打开显示第 1 页，之后会恢复到上次阅读的页面。

Plugins 目录位置来自 Eagle 官方支持文章 [Where Are Eagle Plugins Installed on My Computer?](https://cn.eagle.cool/support/article/where-are-eagle-plugins-installed-on-my-computer)（2026-12-16 查阅）。Eagle 的 [How to install plugins?](https://cn.eagle.cool/support/article/how-to-install-plugins) 介绍的是通过内置插件中心安装；本项目以 GitHub Release 的 ZIP 手动安装，不在 Eagle 插件中心分发。

**更新：** 完全退出 Eagle，用新版本中的 `eagle-zip-reader` 文件夹替换 Plugins 目录里的旧文件夹，再启动 Eagle。

**按 `P` 后没有看到插件？** 请确认 `manifest.json` 直接位于 `Plugins\eagle-zip-reader\` 中，而不是多套了一层文件夹；然后完全退出 Eagle 并重新启动。

## 使用

打开阅读器后，可以在工具栏切换 **适合整页** / **适合宽度**、用 **从头开始** 重置当前漫画，或进入 / 退出全屏；在页脚输入页码跳转。在 Eagle 中改选其他条目不会自动切换已打开的漫画：点击阅读器左上角的刷新按钮，或关闭阅读器后重新打开插件。

上一页 / 下一页——无论是按钮、键盘还是滚轮——都不会循环：第 1 页没有上一页，末页没有下一页。

### 缩放

在阅读窗口中按住 `Ctrl` 并滚动鼠标滚轮（代码同样接受 `Meta` / macOS 的 `⌘`，但仅在 Windows 上用 Ctrl 做了交互验证）：

- **向上滚放大，向下滚缩小**，范围 **50%–400%**。鼠标滚轮一格约相当于 10% 的相对步进（单次事件最多 10%）；高精度触控板滚轮按滚动量平滑变化。
- **以指针为锚点**：指针在页面上时，尽量让指针下的页面位置在缩放后保持不动；指针在工具栏、页脚等页面外区域时，以阅读区中心为锚点。放大后，如果页面在某个方向仍能完整放下，它会在该方向居中。
- **100% 是适合基准**：它表示刚好适配当前「适合整页」或「适合宽度」，不是图片原始像素的 1:1 显示。适合方式不同，同一百分比的实际显示大小也不同。
- **只缩放页面**：Ctrl + 滚轮不会放大工具栏、文字或窗口，Electron 自带的原生页面缩放会被拦截。
- 工具栏的 **− / 百分比 / +** 按钮与滚轮等效（步进式）。缩放后百分比按钮会高亮，点击可恢复 100%；达到 50% 或 400% 后继续滚动不会越界，对应的 − 或 + 按钮也会禁用。
- 缩放会在同一本漫画的翻页、跳页和「从头开始」之间保留；**切换适合整页 / 适合宽度、刷新当前漫画或重新打开插件**会回到 100%。
- **放大后的滚轮**：不按 Ctrl 的滚轮会先纵向滚动当前页（适合整页与适合宽度相同）；到达边界后翻页。到底部继续向下滚，翻到下一页顶部；到顶部继续向上滚，翻到上一页并定位其底部。首末页仍不会循环。页面能完整放下时（例如缩小后）滚轮直接翻页。触控板横向滚动或滚动条可用来查看左右部分。
- 调整窗口大小或进入 / 退出全屏时，会按新尺寸重新适配并保留当前缩放比例。

![Ctrl + 滚轮放大查看页面细节，工具栏显示当前缩放比例](docs/screenshots/zoom.png)

### 滚轮滑动翻页

**适合整页（默认）**

- 鼠标滚轮向下一格翻到下一页，向上一格翻到上一页。
- 触控板一次连续手势最多翻一页；同一手势的惯性事件会被忽略，必须先停下来再开始下一次手势，才不会连翻多页。
- 页面被放大后，滚轮先纵向滚动当前页，到边界后再翻页；规则见[缩放](#缩放)。

**适合宽度**

- 当前页高于阅读区时，滚轮先原生滚动这一页。
- 滚到底部后继续向下滚，翻到下一页，新页从顶部开始显示。
- 滚到顶部后继续向上滚，翻到上一页，前一页定位在底部，方便直接继续向上回读。
- 当前页完全放得下时，与适合整页一样直接翻页。
- 第 1 页向上、末页向下时停在边界，不循环。

![适合宽度模式：长图先滚动当前页，滚到底部继续滚轮翻到下一页](docs/screenshots/fit-width.png)

**以下情况不会触发翻页**

- 按住 `Shift` 或 `Alt` 滚动；`Ctrl` / `Meta` + 滚轮用于缩放，不翻页。
- 指针位于顶部工具栏或底部页脚上。
- 横向为主的手势。
- 新页还在读取、解码或定位时的翻页滚轮（通常只持续很短时间）；加载完成后恢复。Ctrl + 滚轮缩放不受此限制。

触控板手势与鼠标滚轮会被区分：触控板一次手势只翻一页，鼠标滚轮可以逐格翻页；快速连续滚动之间有短暂保护间隔，避免一次误滚越过太多页面。

### 快捷键

| 按键 | 作用 |
| --- | --- |
| `←` / `PageUp` | 上一页 |
| `→` / `PageDown` / `空格` | 下一页 |
| `Home` / `End` | 第 1 页 / 最后一页 |
| `F` | 进入 / 退出全屏 |
| `Esc` | 退出全屏（不关闭窗口） |

在页脚页码框输入页码后按 `Enter` 或点击 **跳转**。页码框获得焦点时，键盘快捷键不触发翻页。`Esc` 只退出全屏；要离开阅读器请关闭窗口。

缩放可通过 `Ctrl` + 滚轮或工具栏的 − / 百分比 / + 按钮操作；目前没有单独的键盘缩放快捷键。

## 演示漫画

不想先准备自己的 ZIP，可以导入项目附带的原创演示漫画：

- [`samples/eagle-zip-reader-demo.zip`](samples/eagle-zip-reader-demo.zip)：导入 Eagle 作为普通资源，选中后打开 **ZIP 漫画阅读器**。共 6 页，包含一页长图，用来体验适合宽度滚动与滚轮翻页。
- [`samples/README.md`](samples/README.md)：演示内容、导入方法与许可说明。
- [`samples/make_demo.py`](samples/make_demo.py)：生成演示漫画的 Pillow 脚本，可复现全部页面。

演示漫画《The Quiet Lighthouse / 安静灯塔》是为本项目创作的原创内容，不是真实资源库或第三方漫画，随项目以 MIT 许可证提供。

## 隐私与数据

### 本机进度

- 阅读进度只保存在本机 Eagle 用户数据目录下的 `eagle-zip-reader\progress.json`（Windows 路径为 `%APPDATA%\Eagle\eagle-zip-reader\progress.json`）。
- 进度按 Eagle 条目分别记录。再次打开同一个 ZIP 会恢复到上次页码；如果 ZIP 的页数变少，进度会调整到有效范围并给出提示。
- **从头开始** 会把当前漫画的进度重置到第 1 页。删除 `progress.json` 可清空阅读器的全部续读记录，不影响 ZIP 文件或 Eagle 资源库。
- 进度不会写入 ZIP，也不会写入 Eagle 条目的名称、标签、注释或其他元数据。

### 只读、离线、无遥测

- 阅读器是只读的：不修改 ZIP 或 Eagle 条目，也不会把图片或其他压缩包内容解压到磁盘或临时目录。
- 页面在内存中按需读取和解压，只保留当前页及相邻页；解码前会校验记录的长度和 CRC-32。
- 插件不发起网络请求、不发送遥测数据，所有界面资源随插件提供；`index.html` 中的 Content-Security-Policy 限制加载远程内容。
- 压缩包内容不会作为 HTML 渲染或脚本执行；只有被识别为页面的图片条目才会作为图片解码。
- 运行时不依赖第三方 npm 包：ZIP 解析、解压、CRC 校验、自然排序、图片类型识别和界面均在本仓库内实现。

## 已知限制

- **平台：** 只在 Windows 的 Eagle 4.0.0 Build 23 上验证过。`manifest.json` 的平台字段为 `all`，但 macOS 与其他 Eagle 版本尚未实测；macOS 的 Plugins 路径来自官方文档，不是实测结果。
- **入口：** 只支持从 Eagle 当前选中的单个 `.zip` 条目打开；没有独立的文件选择器或拖入未导入 ZIP 的入口，也不支持在 Eagle 中双击 ZIP 直接预览。未选择、选中多个或选中非 ZIP 时，阅读器会说明应该选择什么。
- **压缩格式：** 仅支持 `.zip`（扩展名判断不区分大小写）；不支持 `.cbz`、RAR、CBR、7Z、PDF、EPUB。加密 ZIP 与分卷 ZIP 会被拒绝；只支持 store(0) 和 deflate(8) 两种压缩方式。
- **图片格式：** 仅支持 JPG、JPEG、PNG、WebP；GIF、AVIF、HEIC 等不会被当作页面，非图片文件会被忽略。
- **阅读方式：** 单页模式；支持 Ctrl + 滚轮缩放、适合整页 / 适合宽度和滚轮翻页。没有跨页连续的纵向滚动、双页、从右到左阅读、拖拽平移、双击复位、旋转或书签；放大后可通过滚轮、触控板滚动或滚动条查看页面。适合宽度可以在当前长页内滚动，并在到达边界后翻页，详见上文。
- **进度：** 只保存在本机，每个 Eagle 条目记录一个页码；没有多书签、阅读历史列表或跨设备同步。
- **健壮性：** 损坏的 ZIP 或页面会被报告并可以重试，但阅读器不会修复或重建 ZIP。超出安全上限的 ZIP 或页面会被拒绝。上限为：最多 50,000 个条目、中央目录 64 MB、单页压缩前后各 128 MB。
- **界面语言：** 阅读器界面目前只有简体中文；README 提供中文与英文两个版本。

## 开发与测试

### 自动化测试

需要 Node.js 20 或更新版本（本机使用 Node.js 24.11.1 验证；CI 覆盖 20、22、24）。项目没有运行时依赖，也没有构建步骤。

```powershell
npm test
```

该命令运行 `node --test tests/zip-archive.test.js tests/wheel-turn-gate.test.js tests/zoom-control.test.js`，共 25 项：ZIP 核心 5 项，滚轮翻页判定 12 项，缩放计算 8 项。

- **ZIP 核心**（`tests/zip-archive.test.js`）：自然排序；嵌套目录与系统元数据过滤；store / deflate；数据描述符；UTF-8 与 GBK 文件名；ZIP64；无效 ZIP；加密条目；CRC 损坏。
- **滚轮判定**（`tests/wheel-turn-gate.test.js`）：像素 / 行 / 页滚动量归一化；一格翻一页；触控板一次手势只翻一页与惯性抑制；冷却；方向反转；原生滚动旁路；状态重置。
- **缩放计算**（`tests/zoom-control.test.js`）：50%–400% 范围与边界；滚轮方向；每格 10% 相对步进；高精度小步长累计；行 / 页 `deltaMode` 与单次上限；按钮步进；无效输入；百分比格式化。

其他开发命令：

```powershell
npm run lint:syntax   # 检查四个前端脚本的语法
npm run package       # 先提交，再从 HEAD 生成 dist/eagle-zip-reader-v<版本>.zip
```

### 手动与交互验证

本轮在 Windows / Eagle 4.0.0 Build 23 的隔离测试配置与临时资源库（原创演示 ZIP）中，用工具栏按钮、鼠标点击、键盘与全屏操作验证了：缩放 100% → 110% → 161% → 400%、50% 下限、按钮禁用与重置；工具栏保持原尺寸、图像按比例放大；适合整页 / 适合宽度切换与刷新会重置缩放；翻页与全屏 / 退出全屏后缩放保持；适合宽度长图可以用滚动条在页内滚动。同一版本还在无头 Chrome 测试台（模拟 Eagle API，加载同一份 `js/app.js`、CSS 与 HTML）中用 Chromium 的真实 Ctrl + 滚轮事件验证了 Ctrl + 滚轮放大缩小、指针锚定、`preventDefault` 拦截原生缩放、放大后先滚动再翻页、首末页边界、缩放中加载与窗口 resize 的滚动几何。由于本轮测试机前台被其他应用占用，未能在 Eagle 中稳定发送带 Ctrl 的真实滚轮，因此没有把 Eagle 原生 Ctrl + 滚轮列为已验证项；详见 [`docs/testing.md`](docs/testing.md)。v0.2.0 在 Eagle 中的真实滚轮翻页记录仍作为回归基线；本轮还回归了键盘翻页、按钮翻页、刷新与全屏开关。

详细的测试环境、步骤与未覆盖项见 [`docs/testing.md`](docs/testing.md)。未单独实测：Eagle 内真实 Ctrl + 滚轮、实体触控板 / 真实捏合、全屏下的滚轮，以及 macOS 与其他 Eagle 版本。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| [`manifest.json`](manifest.json) | Eagle 窗口插件清单 |
| [`index.html`](index.html) | 阅读窗口结构、图标与 Content-Security-Policy |
| [`css/app.css`](css/app.css) | 深色 / 浅色界面样式 |
| [`js/app.js`](js/app.js) | 窗口交互、翻页、缩放、显示比例、全屏、进度保存 |
| [`js/zip-archive.js`](js/zip-archive.js) | 只读 ZIP 解析与按页解压核心 |
| [`js/wheel-turn-gate.js`](js/wheel-turn-gate.js) | 滚轮 / 触控板翻页判定状态机 |
| [`js/zoom-control.js`](js/zoom-control.js) | Ctrl + 滚轮缩放倍率计算与边界 |
| [`tests/zip-archive.test.js`](tests/zip-archive.test.js) | ZIP 核心测试 |
| [`tests/wheel-turn-gate.test.js`](tests/wheel-turn-gate.test.js) | 滚轮判定测试 |
| [`tests/zoom-control.test.js`](tests/zoom-control.test.js) | 缩放计算测试 |
| [`docs/basic-functions.md`](docs/basic-functions.md) | 产品需求与验收基线（中文） |
| [`docs/testing.md`](docs/testing.md) | 测试环境、用例与未覆盖项 |
| [`docs/screenshots/`](docs/screenshots/) | 使用原创演示漫画截取的界面截图 |
| [`samples/`](samples/README.md) | 原创演示漫画、生成脚本与说明 |
| [`scripts/package-release.mjs`](scripts/package-release.mjs) | 从已提交的 HEAD 构建 Release ZIP |
| [`CHANGELOG.md`](CHANGELOG.md) | 版本变更记录 |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | 开发、测试、代码风格与贡献指南 |
| [`SECURITY.md`](SECURITY.md) | 安全策略与威胁模型 |
| [`.github/`](.github/) | CI 工作流、Issue 表单与 PR 模板 |
| [`README.en.md`](README.en.md) | English documentation |
| [`LICENSE`](LICENSE) | MIT 许可证 |

## 贡献与安全

欢迎参与贡献——开发环境、测试、代码风格、提交与 PR 规范以及隐私 / 素材要求见 [CONTRIBUTING.md](CONTRIBUTING.md)。Bug 与功能建议请使用 Issue 表单。

请不要在公开 Issue 中报告安全漏洞；私有报告方式与阅读器的威胁模型见 [SECURITY.md](SECURITY.md)。

## 许可证

本项目以 [MIT License](LICENSE) 发布；`samples/` 中的原创演示漫画也采用同一许可证。
