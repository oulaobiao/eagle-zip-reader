# AGENTS.md

[简体中文](AGENTS.md) | [English](AGENTS.en.md)

本文件是 AI 编码助手在本仓库工作的入口。先读本文件，再按任务阅读相关文档，不必先通读全部长文。本文件只负责导航与提醒，不替代现有文档，也不定义新需求。

## 开始前读什么

- **所有改动：** [CONTRIBUTING.md](CONTRIBUTING.md) 的 “Code style and design constraints”“Security and privacy invariants”，以及本次任务相关的 README 章节。
- **行为、界面、快捷键、数据：** [docs/basic-functions.md](docs/basic-functions.md) 的相应小节和 [README.md](README.md)。它们与当前实现不一致时，先确认是缺陷还是文档过期，不要默默选一边。
- **测试与验证口径：** [docs/testing.md](docs/testing.md)。其中记录了测试环境、具体断言、已知限制和未覆盖项。
- **发版：** [CHANGELOG.md](CHANGELOG.md)、[scripts/package-release.mjs](scripts/package-release.mjs) 和 [.github/workflows/ci.yml](.github/workflows/ci.yml)。
- 当前版本以 [manifest.json](manifest.json) 与 [package.json](package.json) 为准。开始前查看 `git status`，保留维护者或其他人的未提交改动。

**文档语言：** 用户文档默认入口是简体中文的 [README.md](README.md)（GitHub 默认展示它）；[README.en.md](README.en.md) 是对应英文版本，两者顶部互相链接。界面文案只有简体中文。`docs/` 的产品基线与测试记录为中文，`CONTRIBUTING.md`、`SECURITY.md` 为英文。用户可见行为、安装、快捷键、限制或数据处理变化时，两份 README 要同步修改，并检查相关中文记录是否也要更新。本指南也有[中文版](AGENTS.md)和[英文版](AGENTS.en.md)，修改时请同步维护。

## 项目形态

- 这是 Eagle 的窗口插件：在 Eagle 中选中一个 ZIP 条目后打开独立阅读窗口。没有后端、没有账号体系、没有遥测。
- 当前 `main` 是唯一主线：除窗口入口外，还在右侧检查器增加 **打开阅读器** 按钮；它通过未公开的 Eagle 内部 IPC（`ipcRenderer.sendTo(parentID, 'open-plugin', id)`）复用现有窗口插件。该通道**不在官方 Plugin API 文档中，也没有被官方承认**，不是公开接口；只在 Windows 11 + Eagle 4.0.0 Build 23 实测，可能随 Eagle 升级失效或静默无窗口。详见 [docs/inspector-sidebar.md](docs/inspector-sidebar.md)。
- 浏览器端是无模块打包的经典脚本，运行时零第三方依赖；Node.js 20+ 只用于测试和打包。不要擅自引入打包器、转译器或运行时依赖。
- [index.html](index.html) 先按顺序加载六个纯逻辑模块，再加载 `js/app.js`。六个模块都用 IIFE 将接口挂到 `window.<Name>Kit`，同时在 Node 环境下 `module.exports`；`js/app.js` 是直接运行的 IIFE。新增模块时必须同时改：HTML 的 `<script>` 顺序、`tests/`、[package.json](package.json) 的 `test` 与 `lint:syntax`（两处都是手写文件清单，不是通配符）。
- [inspector.html](inspector.html) 只加载 `js/inspector-entry.js`。该脚本利用检查器环境注入的 `window.parentID` 与 Node 集成，通过 Eagle 内部 `open-plugin` 通道复用窗口插件，不应加载进 `index.html`，也不应成为阅读器依赖。
- [js/zip-thumbnail.js](js/zip-thumbnail.js) 是 Eagle 官方格式扩展 `preview.zip.thumbnail` 的 Node 入口（导出 `async ({ src, dest, item })`），不加载进 `index.html`。它复用 `zip-archive.js` 的页面识别 / 自然排序 / 安全读取和 `image-size.js` 的文件头宽高解析，取首图写入 Eagle 传入的 `dest` 并返回 `item`；只允许写 Eagle 指定的缩略图目标，不能写归档内容到其他路径。
- [js/app.js](js/app.js) 是最大的文件，负责状态、DOM、事件、图片解码、Blob URL 缓存、阅读进度和 Eagle API 胶水。它没有 DOM 级单元测试；改动前先读清同一流程的加载、取消与错误分支，改动后必须按“验证”一节说明实际验证范围。

| 文件 | 职责与主要入口 |
| --- | --- |
| [js/zip-archive.js](js/zip-archive.js) | 只读 ZIP 解析、条目过滤、自然排序、按需解压与 CRC 校验；主要入口 `ZipArchive`、`selectPages` |
| [js/image-size.js](js/image-size.js) | 从 PNG / JPEG / WebP 文件头读取宽高；不解码整图 |
| [js/spread-layout.js](js/spread-layout.js) | 双页配对、首页单开、组归属与双页几何；主要入口 `resolveSpread`、`spreadAt`、`computeSpreadGeometry` |
| [js/continuous-scroll.js](js/continuous-scroll.js) | 连续模式的偏移 / 当前页 / 可见范围与预加载计划 |
| [js/wheel-turn-gate.js](js/wheel-turn-gate.js) | 整页 / 双页的普通滚轮与触控板翻页判定；不读 DOM |
| [js/zoom-control.js](js/zoom-control.js) | Ctrl / Cmd + 滚轮与按钮的缩放倍率、步进和 10%–400% 边界 |
| [js/zip-thumbnail.js](js/zip-thumbnail.js) | Eagle `preview.zip.thumbnail` 入口：取阅读器页序首图，校验后写 `dest`、回填 `item.width/height` |
| [css/app.css](css/app.css) | 主题、三种阅读模式、占位与滚动几何；部分尺寸与 JavaScript 的测量和锚点算法耦合 |
| [inspector.html](inspector.html) | 当前主线新增：右侧检查器入口与提示（带 CSP） |
| [css/inspector.css](css/inspector.css) | 当前主线新增：右侧检查器入口样式 |
| [js/inspector-entry.js](js/inspector-entry.js) | 当前主线新增：检查器按钮、内部 IPC 打开请求与失败提示；`requestOpen` 可被 Node 测试直接 `require` |
| [tests/](tests/) | 六个阅读纯模块各有一个 `*.test.js`，另有 `inspector-entry.test.js` 与 `zip-thumbnail.test.js`；测试用 Node 内置测试运行器并通过 `require` 导入 |
| [docs/inspector-sidebar.md](docs/inspector-sidebar.md) | 当前主线检查器入口：实现、官方未承认的内部 IPC 风险、安装与本机实测 |
| [scripts/package-release.mjs](scripts/package-release.mjs) | 从已提交的 `HEAD` 生成 Release ZIP |

新增解析、配对、几何或状态判定逻辑时，放进 `js/` 下的纯模块并补对应测试；DOM、Eagle API、持久化和把多个模块接起来的流程留在 `js/app.js`。不要让纯模块直接访问 `document`、`window.eagle` 或真实文件系统。

## 容易改坏的行为约束

以下是现有实现的硬约束，不是可选优化。完整行为以 [docs/basic-functions.md](docs/basic-functions.md) 和对应测试为准。

### 模式与定位

- `state.fit` 的取值是内部标识：`'contain'` = UI 的「整页」，`'double'` =「双页」，`'width'` =「连续」。不要把它当成只控制图片适配方式的枚举；`'width'` 同时表示连续阅读，相关的 DOM、缓存与事件分支不同。
- 整页和连续模式的 `state.current` 是当前页的 0 基索引；双页模式的 `state.current` 必须是**组首页**。双页配对只通过 `resolveSpread` / `spreadAt` 计算，不在事件处理器里另写一套奇偶配对。跳页进入组内第二页时也要归一化到组首，进度同样记组首。
- 「首页单开」只影响双页：关闭为 `[1,2] [3,4] …`，开启为 `[1] [2,3] [4,5] …`；落单页 / 单页组居中显示，不拉伸。只有一页时开关禁用。左到右固定顺序、自动识别宽幅跨页、更多单开页、RTL 都不在范围内，不要顺手加入。
- `state.toggleAnchor` 是首页单开反复切换时的「当前定位页」。**切换首页单开本身不更新它**；进入双页、换组、跳页、Home / End、从头开始、换书或重新载入，以及再次点击当前「双页」时，按现有 `setFit` / `goToPage` 等路径更新。不要改成从 `state.current` 重新推算，否则 `[5,6] → [6] → [5,6]` 会漂移。
- 模式切换、切换首页单开、再次点击当前模式、刷新 / 重开按产品规则重置 100%；换页 / 换组、跳页、从头开始、窗口调整与全屏按原有规则保留缩放。模式、缩放和首页单开是窗口会话状态，不是阅读进度字段；重开插件恢复整页 / 100% / 首页单开关闭。修改这些行为前先对照产品基线和测试记录。

### 滚轮与缩放

- 普通滚轮翻页由 `handleStageWheel` 筛选后交给 `state.wheelGate`（[js/wheel-turn-gate.js](js/wheel-turn-gate.js)）；放大后的整页 / 双页必须先滚到边界，再允许翻页。`handleStageWheel` 里 Ctrl / Cmd 归缩放、`Shift` / `Alt`、横向手势和加载期间不翻页等排除规则不能删。导航与换模式时沿用现有路径重置 `wheelGate`；不要在 DOM 处理器中绕过门控直接加减页码。
- 缩放以 10%–400% 的倍率表示，100% 是**当前模式的适配基准**，不是图像像素 1:1。使用 `js/zoom-control.js` 与 `state.zoom`；整页、双页、连续各自有对应的布局和锚点路径，不能只改其中一种。
- 连续手势缩放必须保留最初的指针锚点（`state.zoomGesture` 有范围与超时判断）；不要每次 wheel 事件都从已取整的 `scrollTop` 重新捕获锚点，否则 1px 高精度步进会卡住。双页的 `captureSpreadZoomAnchor` / `applySpreadLayout` 以及 `.viewport` / `stage` 的尺寸规则共同保证锚点。手势只在现有逻辑认可的同视图、同指针、时限内复用；换组、切换模式 / 首页单开、按钮操作、普通滚轮、指针移动或超时应使其失效，改缩放路径时不要扩大这个范围。
- 双页放大后把阅读区的 padding 计入可滚动溢出，是为了让右侧 / 下方的指针锚点可达。部分缩放比例会因此出现约 6px 的额外滚动条，以及停顿后约 6px 的偏移（R1，见 [docs/testing.md](docs/testing.md)）。这是已记录边界，不要把它当成可随手“清理”的样式问题；改动几何后要重测缩放锚点。

### 异步加载、缓存与错误

- 打开另一本书、切换模式、换组 / 换页、连续模式重建时，旧图片读取和解码可能仍在途。沿用现有的 `loadSeq`、`session`、`displayToken`、`fitEpoch`、`cacheEpoch`、`feedEpoch`、`spreadEpoch` 检查，异步完成时确认仍属于当前书、模式和显示代次，再改 DOM、缓存或进度。只取消入口而不检查回调是不够的。
- 缓存由 `state.pageCache` / `state.pagePromises` 管理；页面 URL 是 Blob URL，淘汰时必须 `revokeObjectURL`，已复用的 URL 不能重复撤销。整页保留当前页及相邻页；双页只保留当前组和前后各一组（最多 6 页）；连续模式有独立的视口窗口和并发上限。不要无条件保留全书图片，也不要缩小这些窗口。
- 双页两页并发加载；一页失败时另一页继续显示，失败侧按成功页自然尺寸占位，**「重试这一页」只重读失败侧**，不出现整屏加载、不丢缩放与滚动锚点。整组失败保留整屏错误和「重试这两页」，同时仍允许翻组离开；整组重试才重置到组顶。这些是已修复过的回归点，不要为了复用代码把单侧重试并回整组加载。
- ZIP 与图片都按不可信输入处理。继续使用现有有界读取与校验，不把归档内文件名 / 内容当 HTML 或脚本，不打印私有路径、书名或页面内容。不要弱化 [index.html](index.html) 的 CSP，不要添加远程资源、网络请求、遥测或自动更新。

### 隐私与持久化

- 持久化仍只允许写 Eagle 用户数据目录下 `eagle-zip-reader/progress.json`（按 Eagle 条目记录页码；双页记组首）。不修改 ZIP，不改 Eagle 条目的名称、标签、注释或文件，不解压页面到磁盘或临时目录，不保存图像内容。**唯一例外是 Eagle 自己调用的缩略图挂钩：** `preview.zip.thumbnail` 的入口只把已校验的首图字节写到 Eagle 传入的 `dest`（资源库条目的标准缩略图缓存），并返回首图宽高，随后由 Eagle 压缩为 WebP 并更新条目的缩略图 / 宽高 / 色板；不要用归档内文件名构造写入路径，不要增加其他写文件或持久化方式。
- 进度通过 `initProgress` / `saveCurrentProgress` / `persistProgress` 的 dirty / writing 串行路径落盘，避免并发写覆盖。模式、缩放、首页单开不写入进度。重载同一本 / 换书、刷新与重开的状态保留范围见产品基线，改前先确认，不要凭感觉“顺便记住”。
- 安全上限保持有界：最多 50,000 个条目、64 MiB 中央目录、单页压缩 / 未压缩各 128 MiB；只支持 store / deflate，拒绝加密、分卷、越界偏移和坏 CRC。详见 [SECURITY.md](SECURITY.md) 与 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 验证与交付

1. 运行 `npm test` 和 `npm run lint:syntax`（Node.js 20+；不需要也不要擅自 `npm install`）。CI 在 Node 20 / 22 / 24 上重复这两项。行为变化要补确定性的离线测试；不要删改失败用例来让测试变绿。
2. 当前 63 项 Node 测试覆盖六个阅读纯模块、检查器入口的桥接 / 清单 / 打包接线，以及 ZIP 缩略图入口（页序选择、写入字节、失败路径与 manifest 接线），不覆盖真实 DOM、Eagle API、内部 IPC 或真实滚轮 / 缩放时序。仓库外的 Chrome CDP 测试台和 Eagle 手工验证记录在 [docs/testing.md](docs/testing.md)，测试台不在仓库里，CI 也不运行它。没有在 Eagle 中做过的事写“未实测”，不要说“Eagle 已验证”；只说执行过的测试和范围。
3. 涉及界面 / Eagle 流程的改动，在临时或自己的 Eagle 库中用允许使用的 ZIP 实测，并记录 Eagle 版本、系统与验证项。不要使用或上传私有漫画内容。产品 / 测试文档中的测试数量与断言数多处手写，新增或修改测试后要同步检查 README 两份、CONTRIBUTING 与测试记录，别让数字自相矛盾。
4. 用户可见变化要同步更新 [README.md](README.md)、[README.en.md](README.en.md)，并按需要更新 [CHANGELOG.md](CHANGELOG.md) 与测试记录。文档、注释、issue 模板和界面文案遵守原有语言与安全约束；界面目前只提供简体中文。对检查器入口、打包清单、版本 / 发布状态或 GitHub 说明的改动，必须保持 README 顶部及 [docs/inspector-sidebar.md](docs/inspector-sidebar.md) 中“未公开内部 IPC、官方文档未承认、尚未发版”的警告准确：当前版本号为 `0.6.0`，但没有为它创建标签或 GitHub Release；升级 Eagle 或发版前要重测按钮并确认 `P` 回退。
5. 版本号需在 `manifest.json` 与 `package.json` 中一致。除非维护者明确要求，不要升版本、提交、推送、打标签或发布。`npm run package` 只从**已提交且工作区干净**的 `HEAD` 用 `git archive` 生成 `dist/eagle-zip-reader-v<version>.zip`，且只包含清单、HTML、logo、CSS、JS、两份 README、许可证和 CHANGELOG；不要手改 `dist/`，不要把它当源码。普通的代码 / 文档改动不需要重新打包。

完成时向维护者说明：改了哪些文件、保留 / 破坏了哪些行为、实际跑过的测试、手工验证了什么、还有什么未验证。不要把“测试通过”扩写成超出其覆盖范围的结论。
