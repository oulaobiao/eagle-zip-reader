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
- [index.html](index.html) 先按顺序加载七个纯逻辑模块，再加载 `js/app.js`。七个模块都用 IIFE 将接口挂到 `window.<Name>Kit`，同时在 Node 环境下 `module.exports`；`js/app.js` 是直接运行的 IIFE。新增模块时必须同时改：HTML 的 `<script>` 顺序、`tests/`、[package.json](package.json) 的 `test` 与 `lint:syntax`（两处都是手写文件清单，不是通配符）。
- [inspector.html](inspector.html) 只加载 `js/inspector-entry.js`。该脚本利用检查器环境注入的 `window.parentID` 与 Node 集成，通过 Eagle 内部 `open-plugin` 通道复用窗口插件，不应加载进 `index.html`，也不应成为阅读器依赖。
- [js/zip-thumbnail.js](js/zip-thumbnail.js) 是 Eagle 官方格式扩展 `preview.zip.thumbnail` 的 Node 入口（导出 `async ({ src, dest, item })`），不加载进 `index.html`。它复用 `zip-archive.js` 的页面识别 / 自然排序 / 安全读取和 `image-size.js` 的文件头宽高解析，取首图写入 Eagle 传入的 `dest` 并返回 `item`；只允许写 Eagle 指定的缩略图目标，不能写归档内容到其他路径。
- [js/app.js](js/app.js) 是最大的文件，负责状态、DOM、事件、后台全书读取与准备、画质策略应用（大图压缩预览生成、原图按需切换与释放）、Blob URL 会话缓存、阅读进度和 Eagle API 胶水。它没有 DOM 级单元测试；改动前先读清同一流程的加载、取消与错误分支，改动后必须按“验证”一节说明实际验证范围。

| 文件 | 职责与主要入口 |
| --- | --- |
| [js/zip-archive.js](js/zip-archive.js) | 只读 ZIP 解析、条目过滤、自然排序、按需解压与 CRC 校验；主要入口 `ZipArchive`、`selectPages` |
| [js/image-size.js](js/image-size.js) | 从 PNG / JPEG / WebP 文件头读取宽高；不解码整图 |
| [js/spread-layout.js](js/spread-layout.js) | 双页配对、首页单开、组归属与双页几何；主要入口 `resolveSpread`、`spreadAt`、`computeSpreadGeometry` |
| [js/continuous-scroll.js](js/continuous-scroll.js) | 连续模式的偏移 / 当前页 / 二分可见范围 / 全书预热顺序 / 几何缩放 |
| [js/wheel-turn-gate.js](js/wheel-turn-gate.js) | 整页 / 双页的普通滚轮与触控板翻页判定；不读 DOM |
| [js/zoom-control.js](js/zoom-control.js) | Ctrl / Cmd + 滚轮与按钮的缩放倍率、步进和 10%–400% 边界 |
| [js/page-quality.js](js/page-quality.js) | 大图压缩预览策略：RGBA 解码内存估算（宽 × 高 × 4）、32 MiB 阈值、1600 px 预览尺寸与变体选择；主要入口 `decodedBytes`、`isPreviewEligible`、`previewDimensions`、`resolveVariant`；不读 DOM |
| [js/zip-thumbnail.js](js/zip-thumbnail.js) | Eagle `preview.zip.thumbnail` 入口：取阅读器页序首图，校验后写 `dest`、回填 `item.width/height` |
| [css/app.css](css/app.css) | 主题、三种阅读模式、页脚画质按钮、占位与滚动几何；部分尺寸与 JavaScript 的测量和锚点算法耦合 |
| [inspector.html](inspector.html) | 当前主线新增：右侧检查器入口与提示（带 CSP） |
| [css/inspector.css](css/inspector.css) | 当前主线新增：右侧检查器入口样式 |
| [js/inspector-entry.js](js/inspector-entry.js) | 当前主线新增：检查器按钮、内部 IPC 打开请求与失败提示；`requestOpen` 可被 Node 测试直接 `require` |
| [tests/](tests/) | 七个纯逻辑模块各有一个 `*.test.js`，另有 `inspector-entry.test.js` 与 `zip-thumbnail.test.js`；测试用 Node 内置测试运行器并通过 `require` 导入 |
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
- 0.7.0 起按更新目标**不再设缓存页数 / 单次加载页数上限**：`state.pageCache` / `state.pagePromises` 保存会话内已读原始页面，`state.pagePreview` 保存大图的压缩预览（Blob / URL / 节点），`state.pageWarm` 保存按需解码的原图节点（大图默认不建，小图、当前原图、全部原图需要；`warmPage` / `setWarmPlan` / `ensureWarmPump`）。整页、双页、连续共用原始页面与预览缓存及全书准备计划；换模式不丢缓存，只有换书、刷新、窗口结束或失败重试才 `revokeObjectURL` / 移除对应条目，已复用的 URL 不能重复撤销。不要把“保留窗口”“最多 6 页 / 4 页”或滚动淘汰重新加回来；原始页面 Blob 与压缩预览不按页数上限淘汰。后台按阅读方向逐页准备（连续滚动期间会拉长间隔、给可见页优先），大图默认只解码压缩预览；`pageWarm` 原图节点不是整本常驻，按「画质策略与原图切换」在离开当前页 / 关闭原图后经 `pruneUnusedOriginals` 释放，Chromium 仍可回收可丢弃像素。ZIP 安全上限不变。**连续模式不要一量完宽高就显示列表**：`warmAllPagesForFeed` 先按画质策略准备整本（大图解码压缩预览、小图解码原图），`buildContinuousFeed` 在隐藏状态预填全部槽位，全部 loaded / error 后才设 `feedPreparing=false` 并显示 `feed`；准备阶段显示整块逐页进度、切回整页可取消。不要再回到“ZIP 读完 / 表已显示，但后台还在解码”的半成品状态（用户反馈过的假缓存失效）。
- 整页可见页复用当前显示变体的同一个已解码 `<img>` 节点（`getPreferredDisplayEntry` 选择 `pagePreview` 预览或 `pageWarm` 原图；`activatePageImage` / `releasePageImageView`）：整页和双页的翻页**任何时候都不得显示 `pageLoading` 全屏弹窗**（包括首次打开、首次进入双页、旧跨页含错误时）；有可见旧页时只保留旧图直到新页就绪，没有旧图时直接等待就绪，不得重新弹出遮罩。不得在可见 `<img>` 上给同一 URL 再 `decode()` 一次。切到连续模式只释放该节点的当前页身份，不撤销它的 `src`。双页两个槽位同样采用这些已解码节点（`showSpreadSideImage` / `restoreSpreadSideImage`）；有完整旧跨页时换组保留旧跨页到新页就绪，清空槽位时恢复最初的占位 `<img>`，不得撤销已解码节点的 `src`。`warmPage` 的瞬时解码失败可由 `warmPageForDemand` / 连续预热 / 双页换组重试一次并恢复；预览瞬时失败在重试后仍失败则经 `previewFallback` 保底原图；失败条目不能永久污染该页。应用层不设缓存页数上限，不代表能阻止 Chromium 回收可丢弃的已解码像素：文档不得承诺“所有解码位图常驻”或无限内存。
- 双页两页并发加载；一页失败时另一页继续显示，失败侧按成功页自然尺寸占位，**「重试这一页」只重读失败侧**，不出现整屏加载、不丢缩放与滚动锚点。整组失败保留整屏错误和「重试这两页」，同时仍允许翻组离开；整组重试才重置到组顶。这些是已修复过的回归点，不要为了复用代码把单侧重试并回整组加载。
- ZIP 与图片都按不可信输入处理。继续使用现有有界读取与校验，不把归档内文件名 / 内容当 HTML 或脚本，不打印私有路径、书名或页面内容。不要弱化 [index.html](index.html) 的 CSP，不要添加远程资源、网络请求、遥测或自动更新。

### 画质策略与原图切换（v0.7.0 第五轮）

- 默认画质只由 [js/page-quality.js](js/page-quality.js) 的纯策略决定：按**单页** `宽 × 高 × 4` 字节估算解码内存，达到 `32 MiB`（`32 * 1024 * 1024` 字节）的页面默认用压缩预览；阈值不是 ZIP 大小、文件体积或单页压缩后大小，不要把估算字节写成实测内存或固定降幅；小图保持原图。预览最长边 ≤ `1600 px`、等比缩小、不放大（`previewDimensions`）；编码质量为 `0.82`。不要绕过 `PageQualityKit` 在 `app.js` 里另写阈值或尺寸规则。
- 生成：`createPreviewBlob` 优先用 `createImageBitmap(blob, { resizeWidth | resizeHeight })` 按目标尺寸解码，再画到 canvas 并 `canvas.toBlob('image/webp', 0.82)`；`createImageBitmap` 不可用或失败时保底完整解码（`Image`）后缩小。**生成预览仍需要把原图解码一次**，首次打开 / 连续准备仍可能耗时并产生长任务；不能宣称零开销或任意超大图一定可解。例子（不是实测内存承诺）：3200×4800 → 1067×1600；8000×12000 → 1067×1600；15000×15000 → 1600×1600；1280×1810 仍用原图。
- 变体与节点：`shouldUseOriginalNow` / `resolveVariant` 决定显示原图还是预览。大图默认**不**解码原图；小图、当前原图（`currentOriginalPages`）和全部原图（`allOriginal`）解码原图。压缩预览存入 `state.pagePreview`（条目带自己的 Blob / URL / `<img>`）；原图存入 `state.pageWarm`。原图节点不是整本常驻：离开当前页 / 组、连续滚到或跳到别的页、关闭当前原图、关闭全部原图、切换模式 / 首页单开 / 从头开始 / 重新读取后，走 `pruneUnusedOriginals` 释放不再使用的原图节点。可见性必须用 `isOriginalImageVisible` 判定（只有当前视图真正显示且无错误遮罩的原图才算可见），不要退回裸 `isConnected`；错误面板覆盖、`opacity:0`、已 detached 的旧图都不算可见，`showPageError` / `showSpreadError` / 单侧重试失败等分支也要 prune。压缩预览节点、预览 Blob URL 与原始页面 `pageCache` 的 Blob URL 保留到换书 / 刷新 / 关闭 / 失败重试。不要撤销仍被复用或仍可见的 URL，不要重复撤销；Chromium 仍可回收可丢弃像素，文档不得承诺所有位图常驻或无限内存。**原图流畅度提醒必须保留：** README、CHANGELOG 与 Release 说明必须写明原图按钮是画质保底、不保证流畅；切换到原图（尤其连续模式「全部改为原图」）后，大图按原始分辨率解码和绘制，分辨率越高、原图越多、设备资源越弱，越容易出现翻页等待、滚动掉帧 / 卡顿和内存压力；卡顿时应切回压缩图，不能把压缩预览下的性能结果套用到原图模式。
- 失败保底与重试范围：页面头无法得到尺寸、预览生成 / 解码在重试后仍失败时，`warmDisplayPage` 把该页记入 `previewFallback` 并保底 `warmPage` 原图，不能把本来可看的页面变成错误页。**只有 `IMAGE_DECODE_FAILED` 属于可自动重试的瞬时错误**（`isRetryableDisplayError` / `warmDisplayPageForDemand`）；ZIP 读取 / CRC / 解压等确定性错误直接显示错误，不得当作瞬时解码错误反复重试。`state.pageReadErrors` 在当前 `cacheEpoch` 缓存读取失败，`getPageUrl` 命中后直接拒绝；只有 `discardCachedPage` / `resetPageCache` 清理后才会再读（用户重试、换书或刷新）。原图也失败仍走原有错误面板 / 重试。连续模式 `refreshFeedQuality` 切换原图失败时保留该页可读的压缩预览并提示（`showToast`）；不能把整条列表变成错误页。
- `#qualityActions` 在页脚左侧、`#shortcutHint` 之后，包含 `#currentOriginalBtn` 与 `#allOriginalBtn`；两个按钮的 `textContent`、`aria-pressed`、`disabled`、`title`、`aria-label`（「按钮文字：当前状态 / 原因」，禁用时仍保留原因）由 `updateQualityUi` 统一维护，`data-mode` 为 `auto` / `current-original` / `all-original`。快捷提示、页码、翻页、页路径不得删除；窗口宽度不超过 1000 px 时快捷提示隐藏（CSS），不超过 860 px 时收紧页脚间距 / 按钮 padding；760×520 下（含 `–50000 / 50000` 与最长「当前图用压缩图」标签）两个按钮与页码导航无重叠、无横向溢出。
  - **当前图为原图 / 当前图用压缩图（`#currentOriginalBtn`）**：只对当前视图中的“大图预览页”生效（`getCurrentPreviewTargets`）：整页为当前页；双页为当前跨页中需要压缩的页（小页已原图，不动，混合组只升大图）；连续为当前页。点击后该页改用原图，按钮文字变为「当前图用压缩图」且 `aria-pressed="true"`；再点恢复预览。离开当前页 / 组、连续滚到或跳到别的页、切换阅读模式、切换首页单开、从头开始、换书或重新读取后，会自动清除 `currentOriginalPages` 并恢复该页压缩预览（沿用 `displayPage`、feed 当前页变化、`scrollToFeedPage`、`setFit`、`setFirstPageSingle`、`restartReading`、`resetPageCache` 等现有路径；新增导航路径时不能遗漏）。当前视图没有需要压缩的大图（`getCurrentPreviewTargets` 为空）或 `allOriginal` 开启时禁用。
  - **全部改为原图 / 全部用压缩图（`#allOriginalBtn`）**：`state.allOriginal` 让当前书当前窗口会话内的全部页面（含之后翻到的页）使用原图，按钮文字切换且 `aria-pressed=true`；再点恢复自动压缩（大图预览、小图原图）。在当前书内切换阅读模式仍保留（`setFit` 只清 `currentOriginalPages`，不清 `allOriginal`）；换书 / 刷新 / 重开 / 重新读取由 `resetPageCache` 清 `allOriginal`、`currentOriginalPages`、`previewFallback` 并撤销预览 / 原始缓存。开启全部原图时当前图按钮禁用。
  - 连续模式的画质切换必须**就地**走 `queueFeedQualityRefresh` / `queueFeedOriginalRestore` / `startFeedQualityLoop`（`refreshFeedQuality`、`adoptFeedSlotImage`、`feedQualityOrder`）：不重建列表、不重弹 `feedPreparing` 遮罩；`refreshFeedQuality` 是持续协调循环，`feedQualityOrder(feed, state.feedQualityPriority)` 先处理 priority，再按当前页优先顺序；当前可见预览保留到目标就绪。**翻页 / 离开当前原图只能把旧页加入 `feedQualityPriority`，不得取消正在进行的全书画质任务**（`queueFeedOriginalRestore` 在 `feedQualityRunning` 时只补优先级）；同一槽位同一期望变体失败过用 `attempted` 防原地打转，换变体仍要再试；循环结束清 priority、prune、更新 UI / toast。不得为翻页重建 feed，或让被窄任务取消的槽位永久停在旧变体。主顺序只扫描一遍（cursor），每 8 个成功槽位让出一次事件循环；**`loadFeedPage` 加载完成后若 `entry.kind !== feedQualityDesiredKind(index)`，必须 `requestFeedQualitySync([index])`**，避免 loading 期间切换画质后永久停在旧变体。
  - 两个按钮在页面加载（`pageBusy`）、连续准备（`feedPreparing`）、双页加载（`spreadView.loading`）或双页单侧重试（`retryingSide >= 0`）时不可操作（`updateQualityUi` 禁用 + `qualityInteractionBlocked` 守卫，二者都保留）；`updateQualityUi` 在 `busy` 或 `retryingSide >= 0` 时为**两个**按钮都设 `disabled=true`（不能只禁当前图）；加载中不得切换画质。按钮是窗口会话状态，不写 `progress.json`；切换画质保持进度、缩放与锚点 / 滚动，换页 / 换组沿用现有规则；不重读已缓存页面（预览与原图共用 `getPageUrl` / `pageCache` 的同一次 ZIP 读取和同一份原始 Blob）。
  - 画质预览 / 按钮行为只在临时 Chrome 测试台验证；第五轮运行期文件已复制到本机 Eagle 插件目录并核对 SHA-256（该目录 `manifest.json` 已是 `0.7.0`），但未在 Eagle 中打开阅读窗口或实测。相关改动后要重跑仓库外的 `probe-quality*.cjs`、`reviewer-probe-*.cjs` 等临时探针（不在仓库 / CI），并在文档中按实际范围说明。

### 隐私与持久化

- 持久化仍只允许写 Eagle 用户数据目录下 `eagle-zip-reader/progress.json`（按 Eagle 条目记录页码；双页记组首）。不修改 ZIP，不改 Eagle 条目的名称、标签、注释或文件，不解压页面到磁盘或临时目录，不保存图像内容；压缩预览只在内存中生成与持有，不写盘、不改 ZIP、不保存图像内容、无新增持久化或网络请求。**唯一例外是 Eagle 自己调用的缩略图挂钩：** `preview.zip.thumbnail` 的入口只把已校验的首图字节写到 Eagle 传入的 `dest`（资源库条目的标准缩略图缓存），并返回首图宽高，随后由 Eagle 压缩为 WebP 并更新条目的缩略图 / 宽高 / 色板；不要用归档内文件名构造写入路径，不要增加其他写文件或持久化方式。
- 进度通过 `initProgress` / `saveCurrentProgress` / `persistProgress` 的 dirty / writing 串行路径落盘，避免并发写覆盖；0.7.0 起普通更新用 120ms 防抖合并滚动时的页码变化，`beforeunload` 走 immediate。模式、缩放、首页单开、当前图 / 全部原图与预览回退状态（`currentOriginalPages`、`allOriginal`、`previewFallback`）都不写入进度。重载同一本 / 换书、刷新与重开的状态保留范围见产品基线，改前先确认，不要凭感觉“顺便记住”。
- 安全上限保持有界：最多 50,000 个条目、64 MiB 中央目录、单页压缩 / 未压缩各 128 MiB；只支持 store / deflate，拒绝加密、分卷、越界偏移和坏 CRC。详见 [SECURITY.md](SECURITY.md) 与 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 验证与交付

1. 运行 `npm test` 和 `npm run lint:syntax`（Node.js 20+；不需要也不要擅自 `npm install`）。CI 在 Node 20 / 22 / 24 上重复这两项。行为变化要补确定性的离线测试；不要删改失败用例来让测试变绿。
2. 当前 72 项 Node 测试覆盖七个纯逻辑模块（含新增 `js/page-quality.js` 的画质策略）、检查器入口的桥接 / 清单 / 打包接线，以及 ZIP 缩略图入口（页序选择、写入字节、失败路径与 manifest 接线），不覆盖 canvas 预览生成、真实 DOM、按钮状态、Eagle API、内部 IPC 或真实滚轮 / 缩放时序。仓库外的 Chrome CDP 测试台、`probe-quality*.cjs` 探针和 Eagle 手工验证记录在 [docs/testing.md](docs/testing.md)，测试台与探针不在仓库里，CI 也不运行它们。没有在 Eagle 中做过的事写“未实测”，不要说“Eagle 已验证”；只说执行过的测试和范围。
3. 涉及界面 / Eagle 流程的改动，在临时或自己的 Eagle 库中用允许使用的 ZIP 实测，并记录 Eagle 版本、系统与验证项。不要使用或上传私有漫画内容。产品 / 测试文档中的测试数量与断言数多处手写，新增或修改测试后要同步检查 README 两份、CONTRIBUTING 与测试记录，别让数字自相矛盾。
4. 用户可见变化要同步更新 [README.md](README.md)、[README.en.md](README.en.md)，并按需要更新 [CHANGELOG.md](CHANGELOG.md) 与测试记录。文档、注释、issue 模板和界面文案遵守原有语言与安全约束；界面目前只提供简体中文。对检查器入口、打包清单、版本 / 发布状态或 GitHub 说明的改动，必须保持 README 顶部及 [docs/inspector-sidebar.md](docs/inspector-sidebar.md) 中“未公开内部 IPC、官方文档未承认、实验性”的警告准确：`0.7.0` 已于 2026-12-17 发布；升级 Eagle 或下次发版前仍要重测按钮并确认 `P` 回退。**v0.7.0 的压缩预览、原图按钮与性能尚未在 Eagle 中手工回归**（第五轮运行期文件已复制到本机插件目录并核对哈希，但未在 Eagle 中打开阅读窗口，发布前只在临时 Chrome 测试台验证）；Chrome 合成素材结果不能写成 Eagle 实测。
5. 版本号需在 `manifest.json` 与 `package.json` 中一致。除非维护者明确要求，不要升版本、提交、推送、打标签或发布。`npm run package` 只从**已提交且工作区干净**的 `HEAD` 用 `git archive` 生成 `dist/eagle-zip-reader-v<version>.zip`，且只包含清单、HTML、logo、CSS、JS、两份 README、许可证和 CHANGELOG；不要手改 `dist/`，不要把它当源码。普通的代码 / 文档改动不需要重新打包。

完成时向维护者说明：改了哪些文件、保留 / 破坏了哪些行为、实际跑过的测试、手工验证了什么、还有什么未验证。不要把“测试通过”扩写成超出其覆盖范围的结论。
