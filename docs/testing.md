# 测试记录

| 项目 | 内容 |
| --- | --- |
| 测试日期 | 2026-12-17 |
| 对应版本 | 0.7.0（2026-12-17 发布） |
| 系统 | Windows 11 专业版，版本 26300 |
| Eagle | 4.0.0 Build 23（Electron 22.3.7） |
| 补充测试台 | Chrome 159.0.8154.59（无头，CDP 真实滚轮 / 点击 / 键盘） |
| Node.js / npm | v24.11.1 / 11.6.2 |

v0.7.0（2026-12-17 发布；以下验证在发布前完成）的验证结果见[第 12 节](#12-v070-验证2026-12-17)：仓库内 **72 项** Node 自动化测试全部通过（第一至四轮时为 66 项）；另用本地临时 Chrome 159 测试台完成第一至四轮的 50 项功能检查与 36 / 400 页合成性能对照，第五轮在 36 页 1280×1810 上复跑该 50 项仍 **50/50**，并新增 **35/35**（`probe-quality.cjs`，混合 6 页）、**38/38**（`probe-quality-modes.cjs`，6 页全大图）与 **9/9**（`probe-quality-edges.cjs`，边界 / 重置）画质检查，以及 24×8000×12000、16×15000×15000 合成素材性能对照；审查后的 stale / 重试 / 错误释放 / 按钮 / 布局探针见 12.5.5。**v0.7.0 没有在 Eagle 中手工回归**（第五轮运行期文件已复制到本机 Eagle 插件目录并核对 SHA-256，但未在 Eagle 中打开阅读窗口）；第五轮的大图压缩预览、原图按钮与相关性能只在 Chrome 合成素材上验证，没有实体触控板或真实私人漫画测试。v0.6.0 的验证结果见[第 10 节](#10-v060-验证2026-12-17)：仓库内 **63 项** Node 自动化测试全部通过，并在 Eagle 4.0.0 Build 23 中实测了 ZIP 首图缩略图与 10% 缩放下限。第 1–9 节保留 v0.5.0 发布时与检查器入口合入时的原始记录和当时数量，不改写历史：v0.5.0 时的仓库内测试为 **51 项**，仓库外的 Chrome CDP 测试台为 **17 个场景、5,384 项断言**（v0.6.0 未重跑，其中缩放下限的描述属于当时）。v0.5.0 / v0.6.0 的 Eagle 真实检查都使用了一本真实的 **29 页、17.68 MiB（18,543,708 字节）WebP 漫画**，未采集其内容截图或标题；所有提交的文档截图仍使用仓库自带的原创演示漫画，并由 Chrome 测试台以同一份 HTML / CSS / JS 截取。各层具体范围与未覆盖项见下文。

v0.5.0 的重点是新增**双页观看**与**首页单开（首页占双页）**，同时回归整页、连续与缩放。上一版（v0.4.0）的完整测试记录保留在 [v0.4.0 标签的 docs/testing.md](https://github.com/oulaobiao/eagle-zip-reader/blob/v0.4.0/docs/testing.md)。

右侧检查器入口已并入 `main` 并成为当前主线；其验证见第 8 节，整合与仓库状态记录见第 9 节。第 1–7 节保留 v0.5.0 正式发布时的原始记录与测试数量，不改写历史结果。

## 1. 自动化测试

命令：`npm test`

结果：**51 项全部通过**（ZIP 核心 5 项，滚轮判定 12 项，缩放计算 8 项，图片尺寸解析 5 项，连续滚动几何 8 项，双页配对 / 首页单开 / 布局计算 13 项）。`npm run lint:syntax` 同时通过（7 个前端脚本）。

| 测试文件 | 覆盖内容 | 数量 |
| --- | --- | ---: |
| `tests/zip-archive.test.js` | 自然排序、嵌套目录与系统元数据过滤、store / deflate、数据描述符、UTF-8 / GBK 文件名、ZIP64、无效 ZIP、加密条目、CRC 损坏 | 5 |
| `tests/wheel-turn-gate.test.js` | 像素 / 行 / 页滚动量归一化与上限；单格翻页、大滚动量不跨多页；新手势；冷却；触控板累计与惯性抑制；`allowTurn=false` 原生滚动旁路；行 / 页 `deltaMode`；重置 | 12 |
| `tests/zoom-control.test.js` | 50%–400% 范围与边界；滚轮方向与每格 10% 相对步进；高精度小步长累计；行 / 页 `deltaMode` 与单次上限；按钮步进；无效输入；百分比格式化 | 8 |
| `tests/image-size.test.js` | PNG IHDR；基线 / 渐进 JPEG SOF；WebP VP8X / VP8 / VP8L；截断、坏启动码、错误格式、0 尺寸与超限；用仓库演示 ZIP 的真实 PNG / JPEG / WebP 交叉校验 | 5 |
| `tests/continuous-scroll.test.js` | 页面边界归属与 0.5px 容差；可见范围；正常 / 快速 / 向上滚动的预加载顺序与保留窗口；首尾和极小书；非法输入 | 8 |
| `tests/spread-layout.test.js` | 1–40 页 × 首页单开开 / 关的配对与全部页归属；组内第二页跳页归一；固定锚点往返可逆；1/2/3 页与奇偶尾页；严格布尔选项；两页 / 单页布局、不同宽高比、6px 中缝、缩放、非法几何输入 | 13 |

CI 工作流在 Node.js 20、22、24 上运行同一套测试（见 `.github/workflows/ci.yml`）。本地验证使用 Node.js 24.11.1。

> CI 运行、Release 与资产校验记录见本文第 7 节。

## 2. Chrome CDP 测试台（17 个场景，5,384 项断言）

测试台加载仓库同一份 `index.html`、`css/app.css` 与全部 `js/*.js`；仅用临时桩替代 Eagle API、ZIP 读取（按真实 `readPage` 语义返回演示图片字节，可注入延迟 / 失败 / 坏图）、磁盘进度和全屏 API。`js/app.js` 没有测试专用分支。通过 Chrome DevTools Protocol 的 `Input.dispatchMouseEvent` / `Input.dispatchKeyEvent` 发送 Chromium 真实输入管线中的滚轮（含 `Ctrl`）、鼠标点击与键盘事件；断言读取页面 DOM 几何、`scrollTop` / `scrollLeft`、无障碍属性、进度写入与请求 / Blob URL 记录。测试台脚本位于被 `.gitignore` 忽略的临时目录，依赖本机 Chrome，**未纳入仓库或 CI**。

最终运行针对修复评审发现后的工作树运行期文件的 SHA-256 为：`index.html b959e981…`、`css/app.css 2ef64962…`、`js/app.js b428b0be…`、`js/spread-layout.js 0e4d594e…`，报告内记录完整哈希，运行后复核一致。视口 1122×812、DPR 1（resize / responsive 场景除外）。**全部通过，console error 0 / 未处理异常 0 / 网络失败 0**（仅故障注入场景按设计产生一条预期 `console.warn`）。

### 2.1 双页模式（12 个场景，5,166 项断言）

| 场景 | 断言数 | 覆盖内容 |
| --- | ---: | --- |
| `double-pairing` | 1,400 | 1/2/3/5/6/7 页 × 首页单开开 / 关：实际显示页、`pageInput`、`pageRange`、两页路径、组边界按钮；混合宽高比与落单页布局；100% 无滚动条 |
| `double-first-single` | 853 | 首页单开切换：`[6] ↔ [5,6]`、`[2] ↔ [1,2]`、`[2,3] ↔ [3]` 可逆锚点；N=12 跳组内第二页后切换保持该页；保持当前页可见、缩放重置 100%、回到组首、进度组首与 toast |
| `double-navigation` | 476 | 上一组 / 下一组、真实点击、`←`/`→`/PageUp/PageDown/空格、Home/End、页码输入（含组内第二页、非法值）、从头开始、再次点击双页重置且不重读 |
| `double-wheel` | 276 | 100% 一格翻一组、首末不循环；放大后先页内滚动、到边界翻组、向上落底（含底部 16px padding）；Shift / Alt / 横向不误翻；Ctrl+滚轮缩放；触控板 20 连发一次手势仅一组（166ms 内仍停在第 3 页） |
| `double-zoom-anchor` | 380 | 100→110→121→133.1→146.41→161.05%；指针在左页 / 右页 / 中缝 / 单页组；可锚定与 clamp 方向（如 100→110% 横向 clamp `scrollLeft=0`、纵向 `36.51→36`）；50% 居中；400% 四角可达（含末端 20/16px padding）；换组 / 从头开始保持；重置条件 |
| `double-zoom-resize` | 336 | 900×700↔1400×900、全屏桩与 Esc/F；resize 后保持组与缩放；缩放跨组保持；模式切换 / 刷新重置 |
| `double-loading-race` | 228 | 450ms 延迟下 loading 文案「正在加载第 9–10 页…」、`maxConcurrent=2`、同刻 start；加载中滚轮被拦；慢组→快组不覆盖；加载中切整页取消；快速连点最终组 |
| `double-errors` | 308 | 单页失败占位与成功页同宽高（398.39×664）；侧重点击重试时成功页保持可见（opacity 1、无整屏 loading）、只重读失败页、保持 110% 与滚动位置（33→33，中心 556→556.01）；整组失败标题 / 文案 / 「重试这两页」；按钮 / 键盘 / 滚轮离开；整组重试；单页组失败；解码失败后丢弃缓存并重读 |
| `double-preload-cache` | 268 | 当前组前后各一组、逐状态 live URL 集合 `[g-1,g,g+1]`；远跳淘汰、不重读缓存；首页单开窗口；Blob URL 守恒 |
| `double-mode-switch` | 312 | 整页↔双页↔连续保持页 / 组首；整页第 4 页→双页 `[3,4]`→整页第 3 页；首页单开与双页同窗口刷新 / 换书保留；重开默认整页 / 100% / 单开关闭；再次点击当前模式不重读 |
| `double-responsive` | 291 | 1154×930 / 1170×989 / 1122×812 / 900×700 / 760×520：工具栏全部可见可点不重叠、页脚不溢出、100% 无滚动条；760×520 开启首页单开与页码范围也通过 |
| `double-anchor-fixes` | 38 | 评审修复验证：1200×1600 固定指针 100→110→121%（scroll [24,33]→[94,70]，漂移 0.39px / 0.14px）；25×1px 高精度滚轮 146.41→150%（scroll [280,167]，漂移 0.41px / 0.21px）；指针移动后锚点会话重置 |

### 2.2 既有模式回归（5 个场景，218 项断言）

| 场景 | 断言数 | 覆盖内容 |
| --- | ---: | --- |
| `baseline-paged-input` | 64 | 整页启动 / 布局 / 真实点击 / 键盘翻页 / 页码输入（含非法值）/ 刷新续读 / 从头开始 / 主题 |
| `baseline-paged-wheel-zoom` | 53 | 整页真实滚轮翻页、放大后原生滚动与边界翻页、向上落底、50% / 400%、指针锚点、按钮缩放、修饰键 / 横向不误翻、触控板一次手势一页 |
| `baseline-continuous-core` | 47 | 连续进入、1112px 零间隙几何、真实滚轮原生滚动 / 当前页、跳页 / 按钮 / 键盘 / 从头开始 / 再次点击当前模式 / 与整页互切保持页 |
| `baseline-continuous-preload` | 24 | 30 页：初始 0–4、6×600px 快速滚轮、远跳、向上、淘汰与有界保留、End |
| `baseline-continuous-zoom` | 30 | 连续 110% 锚点、resize 900×700↔1122×812、50% 居中、400% 横向滚动、重进 / 切整页重置 |

另以固定 `git archive` 的 v0.4.0（`c7c1c85`）快照运行同一基线套件，5 个场景 218 项全部通过；v0.4.0 版本没有双页功能，其双页套件探针按设计自动跳过。

### 2.3 关键实测数据（Chrome 159，1122×812，DPR 1）

- **配对与布局**：6 页关闭首页单开为 `[1,2] [3,4] [5,6]`，开启为 `[1] [2,3] [4,5] [6]`；1 页时只有 `[1]`，首页单开按钮显示但禁用；2 页开启为 `[1] [2]`；5 页开启为 `[1] [2,3] [4,5]`；7 页关闭尾部 `[7]`。600×900 演示页并排：每页 442.66×664、gap 6、spread 891.31×664 居中、100% 无滚动条；混合 5 页中横图 590.22×442.66 与竖图 442.66×664 按共同比例缩放并按较高页垂直居中；单页组按单页完整适配居中。
- **首页单开与防漂移**：N=6 在 `[6]` 关闭后显示 `[5,6]`（进度 4），再开启回到 `[6]`（进度 5）；N=2 `[2]→[1,2]→[2]`；N=3 `[2,3]↔[3]`；N=12 跳页输入 6（`[5,6]`，组内第二页）后开启显示 `[6,7]`，再关闭回 `[5,6]`；从头开始锚点归 0、End 锚定末页。切换后当前页可见、100%、`scrollTop=0`、进度写新组首。不存在反复切换向后漂移。
- **双页缩放**：110% 页 486.92×730.39 / gap 6.6 / spread 980.44×730.39；121% 页 535.61×803.44；133.1% 589.17×883.77；146.41% 648.09×972.16 / gap 8.77；161.05% 高 1069.36 / gap 9.65；50% spread 445.66×332 居中；400% spread 3565.31×2656、maxScroll [2493,2002]（双页阅读区 padding 也计入可滚动溢出；落底时底部保留 16px padding）。100→110% 指针点期望 `expTop 36.51`，实际 `scrollTop 36`；该组宽 980 仍小于阅读区，横向居中。121→133.1% 锚点期望 [76.10,119.68]→实际 [76,120]；146.41→161.05% 期望 [239.58,220.88]→实际 [239,221]；左页、右页、中缝与单页组点均验证。
- **评审锚点修复（F1/F2）**：1200×1600 固定指针在右页 stage(700,350)：100→110% 时 padding 可滚动，`scrollLeft=24`（max 30）、漂移 −0.01px / 0.39px；121% 时 `scrollLeft=94`（max 140）、相对 100% 漂移 0.39px / 0.14px（修复前为 −15.39px）。随后 146.41%→150% 用 25×1px 高精度滚轮（约 310ms）：`scrollTop` 从 155 到 167、相对锚点漂移 −0.41px / −0.21px（修复前卡在 154、偏移 11.76px）；4px / 10px 步进亦正常。
- **窗口 / 全屏**：900×700 / 110% spread 816.19×607.19（页 404.8×607.2，maxScroll 55）；1400×900 / 110% spread 1109.5×827.19（页 551.45×827.2，可用 1360×752，maxScroll 75）；全屏桩 1400×900 保持 `[5,6]` / 110%；F / Esc 状态同步；退出后恢复。
- **加载与竞态**：450ms 延迟下 loading 文案「正在加载第 9–10 页…」、`maxConcurrent=2`、两页同刻 start、450ms 后 done；加载中滚轮不翻组；先慢跳 `[7,8]` 再快跳 `[9,10]`，旧响应到达后仍停在 `[9,10]`；加载 `[3,4]` 时切整页，迟到响应不覆盖整页；快速连点下一组最终 `[5,6]`。
- **错误 / 重试**：单页失败时 A / B 两侧占位均为 398.39×664（与成功页同宽高）；110% 下点「重试这一页」时，A 侧显示页内小转圈（`is-loading`、无整屏 loading），B 成功页保持可见（opacity 1，spread 仍 ready），滚动位置停在 33；完成后按真实比例重排为 584.31×438.23 与 438.23×730.39，缩放保持 110%，滚动 33→33、中心 556→556.01，只重读失败页（page3 starts 2→3，page4 不变）。整组失败标题「这一组双页无法显示」、按钮「重试这两页」、文案含两页；方向键、Home、按钮、滚轮、上一组 5 路均可离开；整组重试重新读两页并回组顶。
- **预加载与缓存**：`[1,2] → [3,4] → [5,6]` 时 live URL 依次为 `{0,1,2,3} → {0..5} → {2..7}`；远跳 `[11,12]` 为 `{8..11}`，回到 `[7,8]` 为 `{4..9}`（7/8 重读且 8/9 仍缓存）；开启首页单开：`[1]{0,1,2} → [2,3]{0..4} → [4,5]{1..6}`，逐状态等于 `[g-1,g,g+1]`。
- **模式 / 进度**：整页第 4 页 → 双页 `[3,4]`（进度 2）→ 整页第 3 页；整页 / 连续切双页取包含组，双页切回取组首；刷新当前书保持双页 + 首页单开（archive 再次打开共 2 次）；页面重载恢复整页 100% + 首页单开关闭，并按保存的组首恢复。
- **响应式**：1154×930 spread 1048.66×782；1170×989 1127.31×841；1122×812 891.31×664；900×700 742×552；760×520 518×384。五个尺寸下 100% 均无滚动条，工具栏全部按钮可见、中心命中自身且互不重叠（760×520 时 toolbar 185–749，页脚 52px 紧凑）；760×520 开启首页单开与页码范围仍通过。
- **既有模式回归**：218 项全部通过；v0.4.0 的 38 项单测保留并全部通过，连续 30 页预加载 / 远跳回收 / 缩放锚点 / 窗口变化与整页滚轮翻页、触控板惯性、放大后边界翻页行为保持。

### 2.4 文档截图

`docs/screenshots/` 下 5 张图均由测试台在 1122×812、DPR 1 视口加载同一份界面与原始 6 页演示 ZIP 截取，使用真实图片（截图前等待 toast 隐藏），因此不含 Eagle 的系统窗口标题栏：

- `fit-page.png`：整页第 1 页、100%。
- `double-page.png`：双页、首页单开关闭、停在第 1–2 页、100%（spread 891.31×664，gap 6，页脚 `1 –2 / 6`）。
- `first-page-single.png`：双页、首页单开开启、第 1 页单独占满一屏（442.66×664 居中）。
- `continuous.png`：连续模式 `scrollTop=1500`，可见第 1 页底部与第 2 页顶部直接相接。
- `zoom.png`：整页模式 Ctrl + 滚轮 5 格到 161%。

真实 29 页漫画的 Eagle 检查未截图，也没有把其标题或内容写入仓库或测试记录。截图生成脚本、meta 与完整流程见临时测试台的 `.ptc-repl-harness/docs-shots.mjs` / `docs-shots/meta.json`（不纳入仓库）。

## 3. Eagle 4.0.0 Build 23 交互验证（v0.5.0）

环境：Windows 11；Eagle 4.0.0 Build 23；真实资源库中的 **29 页、18,543,708 字节（约 17.68 MiB）WebP 漫画**（页面文件名为 01.webp–29.webp）。本轮把构建好的 11 个运行期文件（manifest、index、logo、css、7 个 js）同步到本机 `%APPDATA%\Eagle\Plugins\eagle-zip-reader-local`，逐一核对 SHA-256 与仓库一致；manifest 版本为 0.5.0。随后关闭旧阅读窗口，从 Eagle 的 `P` 插件面板重新打开。旧窗口在本轮开始时停在第 25 页（连续模式）；重新打开的新版恢复到上次保存的第 27 页、默认整页、100%、首页单开隐藏。检查主要用无障碍树 `Invoke` / `Value.SetValue`、窗口级 CUA 普通滚轮与全屏按钮完成；真实漫画的画面只在本地目视检查双页并排布局，未保存或复制任何截图到仓库，也不在本记录写入其标题或内容。验证结束通过页码框回到第 25 页；本地进度最终为第 25 页（与本轮开始时一致），阅读窗口保留在**双页、第 25–26 页、100%、首页单开关闭**，方便继续查看。

| 编号 | 操作 | 实际结果 |
| --- | --- | --- |
| E-01 | 同步 v0.5.0 的 11 个运行期文件并校验 SHA-256；关闭旧阅读窗口，从 `P` 面板重新打开 | 新窗口 1186×1048；工具栏显示「整页 / 双页 / 连续」三模式；默认整页、100%、首页单开按钮隐藏；29 页，恢复到第 27 页 |
| E-02 | 点击「双页」 | 无障碍树出现两张图片「第 27 页：27.webp」「第 28 页：28.webp」；页码框 27、范围 `–28`、页路径 `27.webp · 28.webp`；翻页按钮变为「上一组 / 下一组」，「首页单开」按钮出现；100% |
| E-03 | 开 / 关「首页单开」 | 关闭时 `[27,28]`；开启后按锚点第 27 页换到 `[26,27]`（页码 26、范围 `–27`、toast「首页单开已开启…」）；再关闭回到 `[27,28]`（页码 27、范围 `–28`、toast「首页单开已关闭…」）。可逆，当前页未丢失 |
| E-04 | 页码框输入 28、29、1 并跳转 | 输入 28（组内第二页）仍显示 `[27,28]`，页码框归一为 27；输入 29 显示单页组 `[29]`（仅「第 29 页：29.webp」、范围隐藏、路径 `29.webp`、「下一组」禁用）；点「上一组」回到 `[27,28]`；输入 1 显示 `[1,2]`（范围 `–2`） |
| E-05 | 在 `[1,2]` 开启首页单开；再关闭；用「下一组」前进 | 开启后仅显示「第 1 页：01.webp」，范围隐藏，路径 `01.webp`；关闭恢复 `[1,2]`；点「下一组」到 `[3,4]`（范围 `–4`） |
| E-06 | 输入 25 → `[25,26]`；点「放大」两次 | 缩放显示「当前缩放 121%」；无障碍树仍为第 25、26 页两图；窗口内目视确认双页并排、6px 中缝随缩放、布局未被裁坏（未保存截图） |
| E-07 | 在 100% 双页 `[25,26]` 用 CUA 窗口级滚轮向上 / 向下各一格 | 真实普通滚轮生效：向上 → `[23,24]`，向下 → `[25,26]`；100% 无滚动条，一格精确翻一组 |
| E-08 | 121% 下在 `[25,26]` 用真实滚轮向下 4 格、向上 7 格 | 向下前 3 格在组内原生滚动（仍 `[25,26]`），第 4 格翻到 `[27,28]`；向上第 1 格翻回 `[25,26]` 并落底，随后 5 格组内向上滚动（仍 `[25,26]`），第 7 格翻到 `[23,24]`；全程缩放保持 121% |
| E-09 | 在 `[25,26]` 121% 点击「全屏」，再点「退出全屏」 | 全屏窗口 2560×1440，当前组 `[25,26]` 与 121% 保持；退出后恢复 1186×1048，仍 `[25,26]`、121%；按钮文案在「全屏 / 退出全屏」间切换 |
| E-10 | 重置缩放；切到「连续」再切回「双页」；切「整页」再切「双页」 | 重置后 100%；连续落在第 25 页顶部（页码 25、路径 25.webp、无范围），切回双页为 `[25,26]`；切整页显示第 25 页（首页单开按钮隐藏），再切双页回 `[25,26]` |
| E-11 | 点击「从头开始」；再输入 25 跳转 | 回到 `[1,2]`（页码 1、范围 `–2`、toast「已回到第 1 页，并重置了这本漫画的阅读进度。」）；输入 25 回到 `[25,26]`，进度恢复为第 25 页 |
| E-12 | 尝试 Ctrl + 滚轮：CUA 发送 Ctrl 按下 + 滚轮 + 释放 | 该组合未被应用识别为缩放：页面作为普通滚轮从 `[25,26]` 翻到 `[27,28]`，缩放仍 100%。**不把这次算作 Eagle Ctrl + 滚轮验证**；随后输入 25 回到 `[25,26]` |
| E-13 | 结束状态确认 | 阅读窗口 1186×1048，双页、`[25,26]`、100%、首页单开关闭；`progress.json` 中该条目的 page=24（1 基第 25 页）、total=29；本机 11 个运行期文件与仓库 SHA-256 全部一致；未修改 ZIP 或 Eagle 条目 |

### 3.1 Eagle 验证范围与限制

- **普通滚轮在 Eagle 中已实测**：本轮 CUA 窗口级 `scroll`（窗口相对坐标）向真实 Eagle 窗口成功发送普通滚轮，100% 下翻组、121% 下组内滚动到边界再翻组、向上落底均与 Chrome 测试台一致（E-07、E-08）。这不是实体鼠标/触控板硬件测试；鼠标滚轮由 CUA 输入注入。
- **Ctrl + 滚轮未在 Eagle 中验证**：CUA 的按键与滚动是分开的窗口输入，按住 Ctrl 后滚动仍按普通滚轮处理（E-12），没有改变缩放。Ctrl + 滚轮缩放、指针锚点与高精度 1px 步进由 Chrome 测试台的 Chromium 真实 Ctrl+wheel 事件覆盖（同一份 `js/app.js`；含 `double-anchor-fixes` 38 项），不等同于 Eagle 原生窗口实测。
- **键盘操作未计入 Eagle 结果**：Eagle 中的翻组/跳页通过无障碍树按钮与页码框 `Value.SetValue` + 「跳转」验证；键盘翻组、方向键、Home/End、空格及输入框焦点由 Chrome 测试台覆盖。实体触控板与捏合手势没有硬件；触控板策略由既有 `wheel-turn-gate` 单测和 Chrome 滚轮突发覆盖。
- **Eagle 中的窗口尺寸**：新窗口 1186×1048；全屏 2560×1440 与退出恢复已实测。任意拖动窗口大小只在 Chrome 用 760×520 / 900×700 / 1122×812 / 1154×930 / 1170×989 / 1400×900 视口验证。
- **真实错误注入未在 Eagle 中复现**：单页/整组失败、重试、解码失败与缓存回收由 Chrome 的 `double-errors` / `double-preload-cache` 覆盖；Eagle 只验证真实 ZIP 与磁盘读取的成功路径。

## 4. 历史记录

- v0.4.0 及更早的完整测试环境、逐步记录与限制保留在 [v0.4.0 标签的 docs/testing.md](https://github.com/oulaobiao/eagle-zip-reader/blob/v0.4.0/docs/testing.md)。v0.4.0 的 38 项 Node 测试、11 个场景 / 379 项 Chrome 断言与连续模式 Eagle 实测仍可在那份文档查看。
- 本轮保留原 38 项 Node 测试并新增 13 项双页纯计算测试；Chrome 侧重新搭建了 5 个既有模式回归场景（218 项）与 12 个双页场景（5,166 项），并另外以固定 v0.4.0 快照复跑既有回归（5 / 218 全部通过）。
- v0.4.0 的「适合宽度」边界翻页行为已在 v0.4.0 被连续模式取代；v0.5.0 的双页是新增的第三种阅读方式，不恢复旧「适合宽度」。

## 5. 当前未覆盖或未单独验证

- **Eagle 内普通滚轮与 Ctrl + 滚轮**：本轮普通滚轮已通过 CUA 窗口级滚动在 Eagle 中实测（E-07/E-08），但不是实体鼠标/触控板硬件；Ctrl + 滚轮在 Eagle 中未能通过分开的按键 + 滚动输入触发（E-12），仅由 Chrome 测试台的 Chromium 真实 Ctrl+wheel 事件验证同一份代码路径，不把 Chrome 结果写成 Eagle 实测。实体触控板、真实捏合手势没有硬件。
- **Eagle 中的键盘输入与任意窗口拖拽**：本轮 Eagle 的翻组/跳页通过无障碍树按钮与页码框 `Value.SetValue` + 「跳转」验证；键盘与 900×700 / 1400×900 视口变化由 Chrome 测试台覆盖；未在 Eagle 中拖动窗口大小（全屏已实测）。
- **全屏**：Eagle 中真实全屏 2560×1440 与退出恢复已实测（E-09）；Chrome 测试台中的全屏为桩（窗口尺寸切换），用于自动化覆盖 F / Esc 与重排。
- **双页性能 / 内存基准**：仅验证最多保留 6 页、加载并发 2、预加载窗口与即时释放；未测量长时间翻组后的内存 RSS / 帧率，也没有 300 页以上 / 500 MB 级双页基准。连续模式仍保留 30 页演示书的预加载实测。
- **Chrome 输入细节**：CDP 测试使用像素 `deltaMode`；行 / 页 `deltaMode` 由 `wheel-turn-gate` 的 Node 单测覆盖；没有真实触控板惯性时序。
- **macOS、Linux、其他 Eagle 版本、其他平台 / 高 DPI、界面语言**：未验证；只在 Windows / Eagle 4.0.0 Build 23 / Node 24.11.1 / Chrome 159 上运行。
- **页面尺寸文件头边界**：EXIF Orientation 5–8、CMYK JPEG、动画 WebP、AVIF / HEIC 等仍与 v0.4.0 一样不在文件头阶段识别 / 支持；连续模式已知限制不变。双页按解码后的 `naturalWidth / naturalHeight` 计算布局，未专门测试 EXIF 旋转图为双页或首页单开的情况（布局会使用解码后的真实宽高）。
- **双页配对需求边界**：只支持固定左→右顺序、按顺序两页一组与“仅第 1 页单开”；不自动识别宽幅跨页图，不提供从右到左、更多单开页或手动重排。这些是产品范围限制，不是测试通过项。
- **双页单页错误的视觉极端**：验证了 100% / 110% 下的同宽高占位与重试；未单独测试 400% 缩放时错误卡是否需要在长占位内滚动才能看到按钮。
- **双页缩放锚点边界与末端留白（R1）：** 为了让 110% 时右页指针的锚点目标可达，双页放大溢出后阅读区右侧 / 下侧的 padding 也计入可滚动溢出。副作用是某些刚好只比可视区宽一点的缩放步（如 900×1350 两页在 121%）会出现约 6px 的额外横向滚动条，并占用 10px 视口高度；100% 与 50% 无此现象，也不影响功能与锚点结论。锚点以连续手势为单位：同一指针 ±2px、650ms 内的 Ctrl+滚轮复用最初锚点；若在 110% 停顿超过 650ms 再继续，左页会保留约 6px 的居中偏移（该步左页目标滚动量为负，物理上无法锚定；连续手势会在 121% 恢复）。两项均已写入 README 已知限制；未做进一步 JS 条件化 wrap。

## 6. 发布前独立审查

### 6.1 设计与最终审查（修复前）

发布前进行了两轮独立评审（不改动被审查文件；使用自有测试台与独立断言，不复用 cdp-tester 的结果）。阶段 1 审查了需求口径、配对表与测试矩阵，指出「首页单开」切换若总以当前组首重新锚定会每两次向后漂移一页（如 `[6] → [5,6] → [4,5] → [3,4]`）；实现改为专用 `state.toggleAnchor` 并在切换时保持，`[6]↔[5,6]`、`[2]↔[1,2]`、组内第二页锚定、End/Home/进入方式等均独立验证可逆，已关闭。

阶段 2 对当前实现给出：**无 Blocker；1 项 Important + 2 项 Minor**。

| 级别 | 发现 | 处理与复验 |
| --- | --- | --- |
| Important | 1200×1600 两页、指针在右页时，100%→110%→121% 两格 Ctrl+滚轮后指针下页面点净漂移 **15.39px**（左页 6.6px）；根因是 110% 时 `.viewport` 右 padding 不在 stage 可滚动溢出内，`scrollLeft` 被夹在 10px，121% 又从漂移点继续锚定 | **已修复。** 双页作用域 `.viewport` 改为 `width:max-content; min-width:100%; height:auto; min-height:100%`，padding 进入可滚动溢出；110% `scrollLeft=24`（max 30）、121% `94`（max 140），净漂移 **0.39px / 0.14px**。100% 布局逐项不变（含 900×700 精确贴合仍无滚动条）、50% 居中、760×520、400% 四角、落底 16px padding、错误遮罩与整页/连续回归全部复验通过。残留 R1（121% 的 900 宽两页约 6px 横向滚动条）与 110% 停顿边界已写入 README / 本文第 5 节。 |
| Minor | 1px 高精度 Ctrl+滚轮从 146.41% 到 150%（25 步）时，DPR 1 的 `scrollTop` 取整把每步约 0.46px 的目标增量吞掉，`scrollTop` 卡在 154，指针点纵向偏移 11.76px；4px / 10px 步进正常 | **已修复。** 双页 Ctrl+滚轮增加持久手势锚点（同视图、同指针 ±2px、650ms 内复用最初锚点；换组、模式、首页单开、按钮、普通滚轮、指针移动、超时等清除）。25×1px 后 `scrollTop` 155→167、`scrollLeft` 257→280，相对 100% 漂移 **0.41px / 0.21px**；4px / 10px 步进亦正常；手势清除、往返与新增 13 条断言全部通过。 |
| Minor | 侧「重试这一页」实际重载整组：重试期间成功页被 loading 隐藏、缩放后的滚动位置回组顶；网络层虽然只重读失败页 | **已修复。** 只重读 / 重解码失败侧：成功页保持可见（opacity 1、无整屏 loading）、失败侧页内小转圈、`aria-busy` 标记、缩放与滚动保持（重排后中心锚点）；重试再次失败仍回到侧错误卡并可再次重试；整组重试仍整组重载并回组顶。新增 34 条独立断言（含 121% 落底后重试保持 scrollTop≈149.44）。 |

### 6.2 修复后独立复验

修复后由同一独立评审按新预期复跑：**无 Blocker、无 Important；F1 / F2 / F3 全部关闭**；`run-core` 1494/1494、`run-zoom` 624/624、`run-errors` 299/299、`run-a11y` 97/97、独立 Node 对拍 11/11、`npm test` 51/51、lint 通过；页面异常 0。复验期间运行期代码未再变动。新增的 R1 Minor（121% 的 900 宽两页约 6px 末端 padding 横向滚动条）与「110% 停顿 >650ms 后左页约 6.6px 居中偏移」为已知边界说明，不阻塞发布，已写入 README 与第 5 节。独立评审额外验证了 Blob URL 守恒、异步竞态、单页/整组失败与部分成功重试、解码失败缓存丢弃、预加载静默失败后重读、760×520 至 1170×989 多个窗口宽度下工具栏/页脚无溢出、AX 名称与 Tab/Space 行为、整页/连续回归，均通过。

最终 Chrome 套件（17 场景 / 5,384 断言）与独立评审套件（2,514 项 CDP + 11 项 Node）全部通过；两者使用各自独立的脚本、断言与故障注入，互为交叉验证。

## 7. 发布与 CI 记录

- **功能提交：** `cfed91362a06ad8175e3a41cf6b9c8bb53bc9532` — `feat: add double-page viewing with first-page-standalone option and prepare v0.5.0`（`main` 已推送；提交中 manifest / package 版本为 `0.5.0`）。
- **CI：** GitHub Actions 运行 [49933721820](https://github.com/oulaobiao/eagle-zip-reader/actions/runs/49933721820) 在 Node.js 20 / 22 / 24 三个任务全部成功；Node 24 任务从已提交的 `HEAD` 构建了 `eagle-zip-reader-v0.5.0.zip` 并上传为工作流 artifact `eagle-zip-reader-release-zip`（artifact 155,906 字节，id `17061693900`）。下载 artifact 并解包后：内部 zip 157,066 字节，解压出的 15 个文件与本地发布包逐字节一致；CI 生成的 zip 与本地 `npm run package` 生成的 zip 因 ZIP 元数据不同而二进制哈希不同（`638efdff…` vs `693cd10f…`），内容一致。
- **Release 资产：** 本地从已提交的 `HEAD` 执行 `npm run package`，得到 [eagle-zip-reader-v0.5.0.zip](https://github.com/oulaobiao/eagle-zip-reader/releases/download/v0.5.0/eagle-zip-reader-v0.5.0.zip)（**157,066 字节**，SHA-256 `693cd10f21337eea1f94ea770f20d97b81a87d366cb39cfa4d0e80bfef07587b`），包含 15 个文件（新增 `js/spread-layout.js`）。上传到 [v0.5.0 Release](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.5.0)（release id `485612255`，非 draft / prerelease，发布时间 `2026-12-16T23:40:08Z`，即本地 2026-12-17 07:40）；资产 id `893015266`，GitHub 记录的 `digest` 为 `sha256:693cd10f…`。通过浏览器下载地址重新下载并核对：大小 157,066 字节、SHA-256 与本地完全一致。
- **标签：** 附注标签 `v0.5.0`（tag 对象 `144a208f4b3f5d60fd1ed9fd022209be68872729`，message「v0.5.0 — 双页观看与首页单开」）解引用到 `cfed91362a06ad8175e3a41cf6b9c8bb53bc9532`；本地、远端与 Release 指向同一提交。发布后仅更新 `docs/testing.md` 的文档提交不改变运行期文件、标签或 Release 资产。
- **本机 Eagle 同步：** `%APPDATA%\Eagle\Plugins\eagle-zip-reader-local` 的 11 个运行期文件与本提交 SHA-256 全部一致，manifest 为 `0.5.0`；真实 29 页验证后的最终状态见第 3 节。

## 8. 主线：右侧检查器入口（2026-12-17）

环境：Windows 11；Eagle 4.0.0 Build 23（Electron 22.3.7）；Node.js 24.11.1。实现、为什么内部 IPC 不是官方公开接口与风险见 [docs/inspector-sidebar.md](inspector-sidebar.md)。

验证方式：把检查器入口的运行期文件（manifest、index、inspector、logo、css、js）同步到本机 `%APPDATA%\Eagle\Plugins\eagle-zip-reader-local`，完全退出并重新启动 Eagle；在本机真实资源库中选中一本 29 页的 ZIP 漫画，使用 CUA 窗口级点击按钮、读取无障碍树与窗口列表。没有把该真实漫画的标题或内容写入仓库。

| 编号 | 操作 | 实际结果 |
| --- | --- | --- |
| V-01 | 选中单个 ZIP 后查看右侧检查器 | 出现「ZIP 漫画阅读器」区域、「在独立窗口中阅读当前 ZIP。」提示、可用按钮「打开阅读器」以及「独立窗口 · 整页 / 双页 / 连续」说明 |
| V-02 | 点击「打开阅读器」 | 窗口列表新增标题为「ZIP 漫画阅读器」的窗口（不是弹窗 / 浏览器窗口）；无障碍树显示「ZIP 漫画 · 共 29 页」、当前保存页、上一页 / 下一页与 100% 缩放控件，说明读取、进度与原有窗口 API 均正常 |
| V-03 | 保持阅读窗口打开，再点击同一右侧按钮 | 窗口列表仍只有一个「ZIP 漫画阅读器」窗口，窗口 ID 不变（复用原窗口）；当前选中项被重新读取 |
| V-04 | 在由按钮打开的阅读窗口按 `F`，再按 `F` | 窗口尺寸 2560×1392 → 2560×1440 → 2560×1392；全屏往返正常 |
| V-05 | 对照探针：检查器页面调用 `window.open('index.html', '_blank')` | 返回 `null`，没有出现新窗口；未采用该路线 |

自动化结果：`npm test` 的 **56 项全部通过**（原有 51 项加 5 项 `tests/inspector-entry.test.js`）；`npm run lint:syntax` 通过（8 个前端脚本）。新增的 5 项是纯 Node 测试：内部打开请求的参数 / 缺失 IPC / 缺失 ID / 发送异常，以及 manifest 同时保留窗口入口与 ZIP 检查器入口、文件与 CSP 接线、打包清单包含 `inspector.html`。它们**不覆盖** Eagle 的真实 webview、内部 IPC 或 DOM 行为。

本轮没有重跑仓库外的 Chrome CDP 测试台，也没有重做全部阅读器交互回归；合入的检查器入口未改动 `index.html`、`css/app.css`、`js/app.js` 与六个阅读纯模块，第 1–7 节仍是 v0.5.0 的验证基线。只在当前 Windows / Eagle 4.0.0 Build 23 上验证；macOS、其他 Eagle 版本没有测。当前主线中的右侧入口依赖未公开、官方 Plugin API 文档没有记载或认可的内部通道；升级 Eagle 后需要按 V-01、V-02 重新确认，若点击后无窗口而界面已提示“已请求”，直接按 `P` 回退。

## 9. 检查器入口并入主线（2026-12-17）

- **整合：** 检查器入口的提交（`ccf604c`、`353560a`）通过合并提交 `64c6d13` 并入 `main`，原 `main` 基线为 `d47c852`。`main` 是当前唯一主线，后续改动直接进入 `main`。
- **运行期：** 合入保留原有 `main` 窗口入口与阅读器代码，新增 `preview.zip.inspector`、`inspector.html`、`css/inspector.css`、`js/inspector-entry.js`；阅读器未改动。版本号仍为 `0.5.0`，未升版、未创建新标签或 Release；现有 `v0.5.0` 标签和 Release 仍指向 `cfed913`，不含检查器入口。
- **打包：** `scripts/package-release.mjs` 的文件清单加入 `inspector.html`（`css/`、`js/` 原本整体打包），并在 `tests/inspector-entry.test.js` 增加对应断言。提交后从干净 `HEAD` 运行 `npm test`（56 项）与 `npm run lint:syntax`（8 个脚本）均通过；从该 `HEAD` 生成的包包含 18 个文件（原 15 个 + `inspector.html`、`css/inspector.css`、`js/inspector-entry.js`）。未把构建产物作为 Release 上传，也未覆盖本机 `dist/` 中的 v0.5.0 发布资产。
- **CI：** GitHub Actions 运行 [49947196313](https://github.com/oulaobiao/eagle-zip-reader/actions/runs/49947196313)（`main` 的 `d7c5cef`）在 Node.js 20 / 22 / 24 全部成功。Node 24 上传的 `eagle-zip-reader-release-zip` workflow artifact（164,019 字节）解包后，内部 `eagle-zip-reader-v0.5.0.zip` 为 165,420 字节、18 个文件，包含 `inspector.html`、`css/inspector.css`、`js/inspector-entry.js`。该 artifact 仍是工作流产物，不是 GitHub Release 资产。
- **GitHub 与文档：** README 中英文顶部、`docs/inspector-sidebar.md`、CHANGELOG、AGENTS、CONTRIBUTING、GitHub 仓库简介和现有 v0.5.0 Release 说明均明确：右侧检查器入口依赖 Eagle 未公开、官方 Plugin API 文档没有承认的内部 IPC，不是公开 API；只实测 Windows 11 + Eagle 4.0.0 Build 23；升级可能失效或静默无窗口；稳定回退是按 `P`。未改动运行期代码，因此本轮没有重新执行 Eagle 手工验证或 Chrome CDP 套件。

## 10. v0.6.0 验证（2026-12-17）

环境：Windows 11 专业版，版本 26300；Eagle 4.0.0 Build 23（Electron 22.3.7）；Node.js 24.11.1 / npm 11.6.2。本轮新增的是 ZIP 首图缩略图与更低的缩放下限；**没有重跑**仓库外 Chrome CDP 测试台，其第 2 节的 **17 个场景 / 5,384 项断言仍是 v0.5.0 记录**，所有「50% 边界」描述都属于当时。

### 10.1 自动化测试

- `npm test`：**63 项全部通过**。其中 `tests/zoom-control.test.js` 为 9 项，断言改为 10%–400%（包括从 10% 下限向上放大、多步滚轮到下限，以及显示百分比与按钮禁用状态一致）；`tests/zip-thumbnail.test.js` **6 项**，覆盖 manifest / 打包接线、按阅读器自然顺序取首图并写出完全相同的字节（有 `Image` 时优先使用显示方向宽高）、仓库演示 ZIP、无可用图片的归档、无法识别的头 / CRC / 加密 / 超限失败不覆盖已有 `dest`、缺少参数。
- `npm run lint:syntax`：通过，覆盖 **9 个运行期脚本**（新增 `js/zip-thumbnail.js`）。
- 这些 Node 测试直接 `require` 真实的 `js/zip-thumbnail.js`、`js/zip-archive.js` 与 `js/image-size.js`，但**不调用 Eagle 的缩略图执行器**，也不覆盖真实 DOM、Eagle API、内部 IPC 或 Eagle 中的滚轮 / 缩放时序。

### 10.2 ZIP 首图缩略图（Eagle 4.0.0 Build 23）

把 v0.6.0 运行期文件（manifest、index、inspector、logo、css、js，含 `js/zip-thumbnail.js`）同步到本机 `%APPDATA%\Eagle\Plugins\eagle-zip-reader-local`，核对 SHA-256 与仓库一致（manifest 为 `0.6.0`，`preview.zip.thumbnail.path` 为 `js/zip-thumbnail.js`，`size` 为 400），完全退出并重新启动 Eagle。对照条目是本机真实资源库中一本 **29 页、18,543,708 字节（约 17.68 MiB）WebP 漫画**的 ZIP；不记录其标题或内容。刷新前条目 `noPreview: true`，`images/<itemId>.info/` 中没有缩略图文件。

通过 Eagle 自己的本地 Web API 触发刷新（没有通过菜单点击）：`POST http://localhost:41595/api/v2/item/refreshThumbnail`，请求体 `{"itemId":"MXPW37Q0RPPGI"}`，返回 `{"status":"success","data":true}`；日志显示 Eagle 的后台队列接收了刷新任务。约 1–2 秒后：

| 检查项 | 实测结果 |
| --- | --- |
| Eagle 写入的缩略图 | `images/<itemId>.info/…_thumbnail.png`，**32,664 字节**；文件头为 `RIFF…WEBPVP8X`，尺寸 **400×565**（宽 400、高 565；Eagle 的 `size: 400` 压缩结果） |
| 条目元数据 | `width: 1280`、`height: 1810`（与 ZIP 第 1 页相同），`palettes` 10 项，`noPreview` 已被移除 |
| 来源核对 | 用 `ZipArchive` 按阅读器页序读取：29 页、第 1 页 `01.webp`、217,506 字节、`image-size` 解析为 1280×1810；Node 入口对同一 ZIP 写出的 `dest` 与第 1 页字节完全相等 |
| 画面核对 | 把 Eagle 生成的 400×565 WebP 与缩放后的页面比较，RGB 平均绝对差：第 1 页 **4.84 / 3.59 / 5.23**（0–255），第 2 页 **68.81 / 76.24 / 77.57**，确认缩略图来自第 1 页而非下一页 |
| 源 ZIP | 文件大小 18,543,708、LastWriteTime 2026-04-22 12:58:12 在刷新前后一致；没有被写入 |

这条路径证明 Eagle 4.0.0 Build 23 会调用 `preview.zip.thumbnail` 的 Node 入口，并沿用 Eagle 自己的缩略图压缩、条目宽高与色板更新流程。修复取整、`noThumbnail` 清理与显示方向宽高后，又同步更新后的运行期文件并再次调用 `refreshThumbnail`：缩略图文件重新写入（32,664 字节），条目仍为 `width: 1280`、`height: 1810`、10 项色板且没有 `noPreview` / `noThumbnail`，说明新的 `Image` 测量分支在真实 Eagle 的缩略图窗口里可以正常走通（该测试页没有 EXIF 旋转）。**没有单独验证**：新导入 ZIP 的自动生成（按 Eagle 实现走同一 `ThumbGenerator.generate`，但本轮只用刷新入口触发过）、通过右键 / 应用菜单点击「刷新缩略图」的 UI 路径、无可用首图 / 损坏 ZIP 在真实 Eagle 中的回退外观、带 EXIF 旋转的真实页面。验证结束后把本轮测试中改变的本地阅读进度恢复为原来的值（第 27 页，0 基索引 26）。

### 10.3 缩放下限 10%（Eagle 4.0.0 Build 23）

在重启后的 Eagle 中，通过右侧检查器的 **打开阅读器** 按钮打开同一 ZIP 的阅读窗口（同时也复核了加入 `preview.zip.thumbnail` 后检查器入口仍然可用）。用 CUA 的无障碍树 `Invoke` 反复点击工具栏 **缩小** 按钮：

| 模式 | 操作 | 结果 |
| --- | --- | --- |
| 整页 | 从 100% 连续点击「缩小」直到按钮禁用 | 显示 **10%**；「缩小」按钮变为 disabled；页面约 61×88，位于 1184×900 阅读区中央；点百分比按钮恢复 100% |
| 双页 | 切到「双页」（100%）后同样点击 | 同样停在 **10%**、按钮禁用；第 27 / 28 页两张图各约 58×85，并排（总宽 116）居中 |
| 连续 | 切到「连续」准备完成后同样点击 | 同样停在 **10%**、按钮禁用；页面槽宽约 120px；点百分比按钮恢复 100%，随后关闭窗口 |

三种阅读方式共用 `ZoomControlKit` 的同一范围；本轮只验证了 **工具栏 − 按钮**路径，**没有在 Eagle 中重新验证 Ctrl + 滚轮**（v0.5.0 记录里 Eagle 内的 Ctrl + 滚轮也未验证），也没有重跑真实 Chrome 输入的 10% 锚点 / 滚轮回归。按钮逻辑与 10% 边界的计算由 `tests/zoom-control.test.js` 覆盖。

**取整修复后复验：** 同步更新后的 `js/app.js` / `js/zoom-control.js` 并重新打开阅读窗口，从 100% 用无障碍树 `Invoke` 连续点击「缩小」**24 次**；此时界面显示 **10%**，同时「缩小」按钮已是 disabled（修复前显示 10% 时仍可再点一次，25 次后才禁用）。随后点击百分比按钮恢复 100% 并关闭窗口。该判断由 `ZoomControlKit.isAtZoomLimit` 与新增单测覆盖。

### 10.4 未做 / 未覆盖

- 没有重跑仓库外的 Chrome CDP 测试台；v0.6.0 的 10% 缩放（尤其双页 / 连续的指针锚点、窗口变化）和真实滚轮 / 触控板未由 Chromium 真实输入管线回归。
- 没有在 Eagle 中实测新导入 ZIP 的自动缩略图生成、损坏 ZIP / 无首图 ZIP 的缩略图回退、加密或超限归档的缩略图失败表现；这些入口级失败路径（无首图、坏图头、CRC、加密、超限）由 `tests/zip-thumbnail.test.js` 的 Node 单测覆盖。
- EXIF 方向宽高修正只用 `Image` 桩在 Node 单测覆盖；`Image` 测量分支在真实 Eagle 的非旋转首图上跑通，但没有用带 EXIF Orientation 5–8 的真实旋转 JPEG / WebP 在 Eagle 中核对宽高。`noThumbnail` 清理也只由 Node 单测覆盖，未在真实 Eagle 条目上单独构造旧标记复验。
- 没有在 macOS 或其他 Eagle 版本验证；没有对 300 页以上或 500 MB 级 ZIP 做性能基准。

## 11. v0.6.0 正式发布（2026-12-17）

- 发布：[v0.6.0 Release](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.6.0)（release id `485836930`，非 draft / prerelease，API 的 latest 指向它），Git 标签 `v0.6.0`，manifest / package 版本为 `0.6.0`。
- 标签：附注标签 `v0.6.0`（tag 对象 `d1be99e40cb0d3da3a7e7b62e02ca4b8b5ff4f0d`）解引用到提交 `4937a6de09db0eb7ba025abfa449018700478542`（`docs: record v0.6.0 release package`）。
- 本地从已提交且干净的 `HEAD`（`b8906e7`，`docs: announce v0.6.0 release`）执行 `npm run package`，生成 `dist/eagle-zip-reader-v0.6.0.zip`：**171,695 字节**，SHA-256 `98ea6178810ecd3d88d5b75b980b0c72a358ca52210abd287405fb69a9c4fc36`。
- 已将该 ZIP 上传为 Release 资产（asset id `893979662`，state `uploaded`，GitHub 记录的 digest 为 `sha256:98ea6178…`）；从资产的 `browser_download_url` 重新下载并核对，大小与 SHA-256 完全一致。
- 发布 ZIP 含 19 个文件（含 `js/zip-thumbnail.js`、`js/zoom-control.js`、`inspector.html`、`README.md`、`README.en.md`、`CHANGELOG.md` 等），不含 `docs/`、`tests/` 与 `samples/`；README 与 CHANGELOG 已写明 `v0.6.0` 已发布。
- CI：GitHub Actions 对发布提交 `4937a6d` 的 [run 49975828449](https://github.com/oulaobiao/eagle-zip-reader/actions/runs/49975828449) 在 Node.js 20 / 22 / 24 上运行 `npm test` 与 `npm run lint:syntax`，结论为 success。
- 该正式版本把此前未发布的检查器入口、ZIP 首图缩略图、10%–400% 缩放与评审修复（取整后的缩放按钮禁用、EXIF 显示方向宽高、旧 `noThumbnail` 清理、入口级失败测试）一起交付。

## 12. v0.7.0 验证（2026-12-17，发布前）

环境：Windows 11 专业版，版本 26300；Node.js 24.11.1 / npm 11.6.2；本机 Chrome 159.0.8154.59（无头，CDP）。保留 v0.6.0 的 Eagle 4.0.0 Build 23 记录作历史对照，但**本轮没有在 Eagle 中打开阅读窗口或手工回归，也没有使用本机真实 Eagle 资源库（私有漫画未用于测试）**；第五轮运行期文件已复制到本机 Eagle 插件目录并核对 SHA-256，但未在 Eagle 中实际打开阅读器。本轮所有交互与性能数字都来自仓库外的临时 Chrome 测试台，不要把 Chrome 的结果写成 Eagle 验证。12.1–12.4 保留第一至四轮的原始记录与当时口径（Node 66 项、lint 9 个脚本、默认解码原图，性能对照为 36 页 / 400 页）；**12.5 是第五轮（最终口径：Node 72 项、lint 10 个脚本、大图默认压缩预览与原图按钮）**，其性能对照与 12.3 并列，不替换 12.3 的旧数据。

### 12.1 Node 自动化与语法检查

- **第五轮（最终口径，2026-12-17，v0.7.0 发布前）：** `npm test`：**72 项全部通过**（ZIP 核心 5、滚轮判定 12、缩放计算 9、图片尺寸 5、连续滚动 11、双页配对与布局 13、画质策略 6、检查器入口 5、ZIP 缩略图 6）。新增 `tests/page-quality.test.js` **6 项**：RGBA 估算（宽 × 高 × 4）、单页 32 MiB 阈值与边界、预览尺寸 ≤1600 且不放大 / 极端比例 / 非法输入、变体策略（大图预览、小图原图、全部 / 当前原图、预览不可用回退）、质量 0.82 与 1600 常量。`npm run lint:syntax`：通过，覆盖 **10 个运行期脚本**（新增 `js/page-quality.js`）。`git diff --check`：通过（无空白错误）。以上测试在 v0.7.0 发布前的工作树完成。
- **第一至四轮（当时口径，历史）：** `npm test`：**66 项全部通过**。其余 55 项沿用 v0.6.0；`tests/continuous-scroll.test.js` 从 8 项扩为 **11 项**，新增 / 改写覆盖：向下 / 向上 / fast 的全书预热计划（每个方向都覆盖全部页面）、`keepStart=0 / keepEnd=N-1` 不再保留窗口、5,000 页的深层二分可见范围、`scaleMetrics` 等比缩放偏移 / 页高 / 总高、`updatePageHeight` 只平移后续页偏移且不修改源对象；非法输入、首尾边界与 0.5px 容差继续由原用例覆盖。`npm run lint:syntax`：当时通过，覆盖 **9 个运行期脚本**（当时没有新增脚本文件，`continuous-scroll.js` 的导出增加，HTML / package 清单不需要变动）。
- 这些 Node 测试不调用真实 DOM、canvas、Chrome、Eagle API 或内部 IPC，**不覆盖** `warmPage` / `setWarmPlan` / `ensureWarmPump` / `createPreviewBlob` / canvas 预览生成 / 按钮状态 / 翻页快换 / 滚动帧时序，也不证明性能目标已达到；这些由 12.2 与 12.5 的本地 Chrome 测试台补充。

### 12.2 第一至四轮临时 Chrome 测试台：功能检查（50 项）

测试台加载仓库同一份 `index.html`、`css/app.css` 与全部 `js/*.js`；只把 Eagle API、ZIP 读取与磁盘进度替换为临时桩，用真实的 `js/app.js` / `js/continuous-scroll.js` 等源码，**`js/app.js` 没有测试专用分支**。临时测试目录（`.ptc-perf/`，被 `.gitignore` 忽略）与合成素材不进入仓库和 CI。页面用 Chrome CDP `Emulation.setDeviceMetricsOverride` 设为 1122×812 / DPR 1；导航按钮与模式切换主要用 DOM `click()`，反向翻页与连续模式滚轮用 CDP `Input.dispatchKeyEvent` / `Input.dispatchMouseEvent` 注入真实输入管线；`Ctrl + wheel` 用 CDP 的 `modifiers=2`。测试页面的合成书有 **36 页 1280×1810 WebP**（本机临时生成，约 5.0 MB，属于原创几何 / 噪声合成图，不含任何私人漫画）；两个故障场景用查询参数在桩里把指定页的 ZIP 读取设为 CRC 失败。

**补充回归（用户反馈“都读取缓存过了，翻页后还是得重新加载”）：** 复现确认没有淘汰缓存在回收；问题在连续模式的“准备完成”只代表整本已从 ZIP 读出（`probeFeedDimensions` 后 `reads.size === 36`），不代表已解码进入 `pageWarm` / 列表槽位。修复前，连续列表刚显示时只有 3–4 个 `.is-loaded`，32–33 个仍是 `idle`；此时用页码跳到第 31 页，目标槽位立刻变为 `.is-loading`，2 秒后才最终 `.is-loaded`。修复为在显示前先 `warmAllPagesForFeed` 解码整本，再由 `buildContinuousFeed` 在隐藏状态预填所有槽位，全部 loaded / error 后才取消 `feedPreparing` 并显示列表；同时列表槽位直接复用 `pageWarm` 里已经解码的同一个 `<img>` 节点，不再对预热的整本页面重新赋 `src` / `decode()`。新增两条断言：“连续列表显示瞬间 loaded === 36、loading === 0、idle === 0”，以及准备 / 显示期间 `HTMLImageElement.prototype.decode` 调用增量为 0（失败页重试等非预热路径仍走普通解码）。修复后同一跳页立即得到 `.is-loaded`、不出现页内转圈。

**第三轮补充（用户反馈整页仍弹转圈、图片较大且翻得快时仍报错）：** 本轮复现了整页的转圈：首张刚显示时下一页还没在 `pageWarm` 里完成，`displayPage` 会把当前 `#pageImage` 的 `is-ready` 移除并弹整屏 loading；此前整页和双页都用独立的可见 `<img>` 对同一 Blob URL 再 `decode()` 一次，与后台预热形成两个解码副本。用 8000×12000、15000×15000 的合成页也能在首张刚 ready 后立即点下一页时看到这个 overlay。现在 `displayPage` 复用 `pageWarm` 的已解码节点（`activatePageImage`），已有可见页时翻页不擦旧图、不弹整屏遮罩，`src` 保持到新页节点真正上屏；`warmPage` 的瞬时解码失败会包装为 `IMAGE_DECODE_FAILED`，由 `warmPageForDemand` / 连续预热 / 双页换组丢弃并重试一次，不会再留下永久 `error` 条目。双页随后也改为 `loadSpreadSide` 复用 `pageWarm`、`showSpreadSideImage` / `restoreSpreadSideImage` 切换与恢复槽位节点：有一组完整旧跨页时，下一组在后台等待新节点期间保留旧跨页，完成后一起换页；首次进入双页或旧跨页本身有错误时仍显示 loading，单侧重试仍只显示失败侧小转圈。需要说明：**用户具体是哪条报错文本并没有提供，本轮没有在用户机器或 Eagle 的 Electron 版本上复现那个报错本身**；已验证的是确定存在的双份解码、整页转圈与“一次瞬时失败永久毒化页面”路径。临时 `probe-fast-next.cjs`、`probe-retry.cjs` 与 `probe-double-swap.cjs`（均不进入仓库）确认：36 页上立即点整页下一页时 `overlay=false` 且旧 `src` 仍在，直到完成后 `src` 才换为下一页；人为让每个 Blob URL 的第一次 `decode()` 拒绝一次后，首张、下一页与连续模式 36 个槽位全部恢复成功、无错误卡、无未捕获异常；双页下一组未完成预热时 `overlay=false`、旧跨页仍 `is-ready`、两个旧 `src` 保持，完成后两页都 `is-loaded`，全预热后的下一组 `decode()` 增量为 0。24 张 8000×12000 的双页探针同样完成立即换组且 `decode` 增量 0、无错误卡。

**第四轮（用户要求删除单页 / 双页模式的翻页加载弹窗）：** `displayPage` 和 `displaySpread` 不再给 `els.pageLoading` 写任何翻页提示，二者进入时都把 `pageLoading.hidden` 设为 `true` 且整个等待过程不再显示；不需要的 `isPageWarmReady` 也已删除。单页 / 双页不再通过 loading 遮罩反馈加载，而是保留旧图（有旧图时）直至目标节点就绪；首次打开、首次进入双页、旧跨页带错误时没有旧图可保留，直接等待，页面短暂空白但不再出现弹窗。错误面板、双页单侧重试的页内小转圈和连续模式进入准备的整块进度都保留。新增临时 `probe-no-popup.cjs`：在 `DOMContentLoaded` 时对 `#pageLoading.hidden` 安装 `MutationObserver`，覆盖首开、立即翻整页、切入双页、立即翻双页四个阶段，结果均为 `hidden=true`、`__pagePopupVisible=false`，同时页面正常切换（整页 `src` 改变、双页两边 `src` 改变、无 `.is-error`）；50 项回归仍全部通过。

本轮自动化 **50 项断言全部通过**，console error 0、未处理异常 0。覆盖与结果：

- 打开后 36 页都已读入会话缓存（`reads.size === 36`，共 36 次读取）；此后整页下一页 / 键盘反向翻页都不再访问 ZIP；预热页翻页时 `pageLoading.hidden` 保持 true、旧页 `is-ready` 保持到新解码完成。
- 双页下一组在已预热时同步进入 `aria-busy=true`，加载遮罩保持隐藏、旧跨页 `is-ready` 保持可见；完成后 `aria-busy=false`、页码 / 范围正确；首页单开开启与关闭仍保持可逆锚点（页 3：`[3,4]` 关闭 → 开启 `[2,3]` → 关闭回 `[3,4]`）。
- 双页 → 连续切换时状态保持当前页；**连续列表首次显示的那个同步时刻**，36 个槽位全部 `.is-loaded`、0 个 `.is-loading`、0 个 idle，`readCalls` 保持 36 不增加，准备 / 显示期间没有新增 `decode()` 调用（直接复用已解码节点）；页面跳 21、当前页 / 路径 / 滚动位置与页顶对齐（误差 ≤ 1.5px）。
- 连续 Ctrl + 滚轮 100%→110%：同一指针下的页面索引、横向相对位置与纵向相对位置保持（横向 / 纵向 fx、fy 容差 0.01）；缩放后跳第 30 页与页顶对齐（≤ 2.5px）；窗口 900×700 后当前页仍为 30 且页顶对齐（≤ 6px）；缩到 10% 时缩放文本 `10%`、− 按钮 disabled、页面列居中含误差 ≤ 1.5px。
- 连续模式失败页（`?fail=4`，第 5 页）：35 个 `.is-loaded` + 1 个 `.is-error`，页内出现「重试这一页」；清除注入失败后点重试，仅该页重新读取（读取增量 ≤ 1）并变为 `.is-loaded`。
- 整页失败页（`?fail=1`）：进入第 2 页显示错误面板、旧图不再 ready、无残留 loading；清除失败后重试成功；此路径验证 `discardCachedPage` 清理了失败的预热条目并重新读取。
- 双页单侧失败（`?fail=4`，组 `[5,6]`）：第 6 页仍显示、第 5 页错误卡；点「重试这一页」后回到整组 ready，另一侧图片的 Blob URL 保持不变，组与 100% 缩放保持。
- 连续冷启动（设 20ms 桩读取延迟）时立刻切回整页取消准备：不残留 loading / 错误；再切回连续后全部 36 页最终完成，无全局错误；这覆盖 `probeFeedDimensions` 的取消代次与新缓存回退。

**局限：** 按钮导航多数直接调用 DOM `element.click()`，没有逐一做 CDP 鼠标命中几何；未覆盖真实触控板、真实鼠标滚轮翻页（v0.5 CDP 套件的 100% 滚轮翻页记录仍是历史基线，本轮未重跑）、Eagle 内部 IPC、Eagle 窗口、macOS 与其他 Eagle / Chromium 版本。性能测试合成图的风味与真实复杂漫画不同，也未做长时内存 RSS 测量。

### 12.3 第一至四轮临时 Chrome 测试台：性能对照（36 / 400 页）

同一临时测试台在改动前后、同一台机器上运行，Chrome `Emulation.setCPUThrottlingRate` 把 CPU 节流到 **20×**（模拟慢机 / 重负载；这是压力测试，不是实际 Eagle 帧率）。性能脚本用硬编码的 400px 导航节拍连续发 80 次 `deltaY=480` 的 CDP `mouseWheel`；在页面内用 `requestAnimationFrame` 记录帧间隔，用 `PerformanceObserver(longtask)` 记录长任务，并统计 `.feed-page.is-loaded` 与 ZIP 读取次数。改动前、改动后各跑多轮，取范围而非只挑最好的一轮；数字存在明显波动。**以下为第一至四轮（Node 66 项；当时默认解码原图）的数据，保留不改；第五轮（大图默认压缩预览）在 24×8000×12000 与 16×15000×15000 上的并列对照见 12.5。**

36 页 1280×1810 合成 WebP（5 个整页翻页 + 连续滚动 80 步）：

| 指标 | 改动前（v0.6.0 代码） | 改动后（v0.7.0 发布代码） |
| --- | --- | --- |
| 整页下一页就绪（点击→新图 `src` 已换、`complete`、自然尺寸>0，5 次） | 53.2–72.6 ms | 24.5–45.3 ms（第三轮修正后就绪判定） |
| 连续滚动帧间隔 P95 | 33.4 ms | 16.7 ms（第三轮） |
| 连续滚动最大帧间隔 | 79.1 ms | 25–33.4 ms（第三轮） |
| 连续滚动中 >25 ms 的帧 | 46（约 445 帧） | 0–3（564–571 帧） |
| 连续滚动 longtask | 1 个 / 总 57 ms | 0 |
| 连续模式整本读取次数（进入前已读 2 页） | 50 | 36（后续翻页 / 换模式不再增加） |
| 连续滚动后在内存中保留的已加载槽位 | 10 | 36（整本保留） |
| 改动后无节流（1×）同样 36 页 | — | 整页新图就绪 0.9–3.8 ms；连续 743 帧、P95 / 最大 4.2 / 4.3 ms、0 longtask |

**更正旧记录：** 早先的 0.7–17.3 ms / 8.1–8.2 ms 行来自节点复用前的代码与旧测试脚本。前者只检查 `document.getElementById('pageImage').is-ready` 和 `pageLoading.hidden`；在保留旧页可见的实现里，这两个条件会在新页还没换上时仍为真，因此把“没有遮罩的旧图”误算成“新页 ready”。第三轮已把判定改为新图 `src` 变化、`complete` 且自然宽高可用，重新测得以上数字；旧数字已从 README、英文版与 CHANGELOG 撤回。新测量下整页仍比改动前快，连续 P95 仍约为改动前的一半，但并非早先宣称的 8 ms。

400 页合成书（1100×1650 简单页面，重复循环素材）对照：

- **改动后 1× CPU：** 连续列表显示时整本 400 个槽位已经 `.is-loaded`（共 400 次读取）；连续滚动 80 步，743 帧、P95 4.3 ms、最大 4.3 ms、0 longtask，整页下一页新图就绪 1.5–4.1 ms。这说明新热路径在正常速度下对 400 页整本常驻没有引入卡顿。
- **改动后 20× CPU：** 等整本 400 个槽位都 `.is-loaded` 后，最新一轮为 P95 37.4 ms、最大 50 ms、454 帧、49 个 >25 ms 帧、0 longtask；此前同一代码的轮次出现过 P95 37.5–49.9 ms、最大 79–162 ms 和多个 longtask。改动前同条件（只保留约 10 个已加载槽位）的一轮为 P95 45.8 ms、最大 66.7 ms、3 个 longtask（总 166 ms）。也就是说：**在 20× 极端节流下，400 页全图滚动仍然明显卡顿，本轮并未把它变成“完美流畅”**；profiling 还剩大量渲染 / 合成工作，不能把 36 页的改善外推为所有书 / 所有机器都无掉帧。400 页 20× 准备还曾超过旧测试脚本的 30 秒等待上限（脚本改为 300 秒后成功）；这是整本预热耗时，不是页面错误，也不能宣称大书准备很快。改动前 400 页的读取次数为 414（入口量尺寸 + 按需加载），改动后为 400 次。

### 12.4 未验证

- **第五轮补充（2026-12-17，最终口径）：** 第五轮运行期文件（`index.html`、`css/app.css`、`js/app.js`、`js/page-quality.js`）已复制到本机 Eagle 插件目录并逐一核对 SHA-256 与仓库一致（该目录的 `manifest.json` 已是 `0.7.0`），但**没有在 Eagle 中打开阅读窗口或手工实测**（本机 Eagle 库是用户私有内容，本轮未用私有漫画测试）；大图压缩预览、两个原图按钮、相关性能与 760×520 响应式仍只在临时 Chrome 159 测试台验证。第五轮的限制详见 12.5.6。以下各项为第一至四轮的未验证记录，除已由 12.5 补充的适用项外继续有效。
- **Eagle 4.0.0 Build 23（第一至四轮）：** 当时修改了 `js/app.js`、`css/app.css`、`js/continuous-scroll.js` 与版本号，**没有**把那一轮的新运行期文件同步到本机 Eagle，也没有在 Eagle 窗口里验证真实 ZIP 的翻页 / 连续滚动 / 缩放 / 全屏 / 检查器入口。需重启 Eagle 并重测这些流程后再发版；文档不把 v0.6.0 的 Eagle 结果当作 v0.7.0 结果。第五轮已复制文件但同样未在 Eagle 内实测（见上）。
- **性能调优的设备范围：** 只有本机 Chrome 159 无头 + 20× CPU 节流的 36 页合成书有明显改善；没有实体鼠标 / 触控板、真实 17.68 MiB 漫画、120Hz / 高 DPI、macOS、Linux、其他 Eagle 版本，也没有测 300 页 / 500 MB 真书或整本缓存后的 RSS / 内存压力。第三轮用 8000×12000 与 15000×15000 的合成大页做过 16–80 页的快速翻页 / 连续扫描，没有出现应用错误卡或未捕获异常，但 24 张 8000×12000 页在 20× 下仍有约 179 ms 的帧 / 7 个 longtask；大页会放大 Chromium 的按需重新解码绘制开销，这个问题没有被本轮消除。
- **渲染边界：** 20× 节流下 400 页全图仍有 79 ms 的帧与长任务，说明仅靠缓存与 JS 热路径不能保证任意机器都“完美流畅”；后续若要稳定覆盖低端机，需要继续研究合成 / 解码 / 绘制预算（本轮未做）。
- **后台预热时序：** 测试台覆盖了正常预热完成、失败、取消和重新进入；没有测极慢磁盘 / 50,000 页极端书、系统内存收回 / 页面崩溃，也没有测后台预热与真实 Eagle 窗口焦点、隐藏标签页的 timer throttling 交互。**用户报告的“大图 + 快速滚动时仍报错”没有取得报错文本 / 截图，也没有在用户机器的 Eagle Chromium 上复现**；本轮只验证并修掉了确定的重复解码、整页 loading 和瞬时失败永久化路径。若同样的错误仍出现，需要具体错误文案、当时模式、图片像素尺寸 / 文件大小与系统内存，才能区分是 Chromium 解码拒绝、GPU / 渲染进程崩溃还是其他异常。
- **旧回归套件：** 仓库外 v0.5.0 CDP 的 17 场景 / 5,384 断言本轮没有重跑（其 50% 缩放下限与 6 页 / 10 页保留窗口的断言已不适用于 0.7.0 的新策略）；v0.7.0 的新 50 项检查只覆盖上述流程，不等同于旧套件全部回归。

### 12.5 第五轮：大图压缩预览与原图按钮（2026-12-17，最终口径）

**本轮范围：** 新增纯模块 `js/page-quality.js`；`js/app.js` 接入预览生成、原图按需与两个画质按钮；`index.html` 增加页脚 `#qualityActions` 与脚本；`css/app.css` 增加按钮与窄屏样式；新增 `tests/page-quality.test.js`；`package.json` 的 `test` / `lint:syntax` 清单加入 `js/page-quality.js`。临时 Chrome 测试台与合成素材仍位于被 `.gitignore` 忽略的 `.ptc-perf/`，不进入仓库和 CI。本节沿用 12.2 的环境：Windows 11、Chrome 159.0.8154.59（无头，CDP）、1122×812 / DPR 1；新增合成书为原创几何 / 噪声图，不含私人漫画。

#### 12.5.1 实现与策略

- **纯策略**（`js/page-quality.js`，`PageQualityKit`）：`decodedBytes(width, height) = round(width × height × 4)`；`isPreviewEligible` 为单页估算达到 `32 * 1024 * 1024` 字节（32 MiB）；`previewDimensions` 取最长边 ≤ `1600`、等比缩小、不放大、最小 1 px；`resolveVariant` 在 `allOriginal` / `currentOriginal` / `previewFallback` 或小图时返回 `original`，否则大图返回 `preview`；常量为 `PREVIEW_MAX_EDGE=1600`、`PREVIEW_TRIGGER_BYTES=32 MiB`、`PREVIEW_QUALITY=0.82`。阈值是单页估算解码内存，**不是** ZIP 大小、文件体积或压缩后大小；文中所有 MB 数都是 `宽 × 高 × 4` 估算值，不是实测内存。
- **预览生成**（`createPreviewBlob`）：优先 `createImageBitmap(blob, { resizeWidth | resizeHeight, resizeQuality: 'high' })` 按目标尺寸解码；不可用或失败时先尝试完整 `createImageBitmap(blob)`，再退到 `new Image()` 完整解码；画到 canvas 后用 `canvas.toBlob('image/webp', 0.82)` 编码。因此生成预览仍需要把原图解码一次（优先缩小目标）；canvas 在 `finally` 中归零，bitmap 调用 `close()`。预览示例（由 `previewDimensions` 计算）：3200×4800 → 1067×1600（约 61.44 MB 估算）；8000×12000 → 1067×1600（约 384 MB 估算）；15000×15000 → 1600×1600（约 900 MB 估算）；1280×1810 仍原图（约 9.27 MB 估算）。
- **变体、缓存、释放与错误分支**：`state.pageCache` / `state.pagePromises` 保存原始页面；`state.pagePreview` 保存预览条目（Blob、Blob URL、`<img>`）；`state.pageWarm` 保存原图节点；`state.currentOriginalPages`（Set）、`state.allOriginal`、`state.previewFallback` 构成按钮与回退状态。`shouldUseOriginalNow` / `getPreferredDisplayEntry` 选择变体；`warmDisplayPage` 先按策略准备预览或原图；`pruneUnusedOriginals` 在切换后移除不再需要且不可见的 `pageWarm` 原图节点。**审查修复：** 改用 `isOriginalImageVisible` 而不是裸 `isConnected`——只有当前视图真正显示且无错误遮罩的原图才保留；错误面板覆盖、`opacity:0` 或已 detached 的旧图都不算可见，`showPageError` / `showSpreadError` / 单侧重试失败等分支也会 prune。预览、预览 Blob URL 与原始页面 Blob URL 保留到换书 / 刷新 / 关闭 / 失败重试。`resetPageCache` 在换书 / 刷新 / 重开 / 重新读取时清空 `pageWarm`、`pagePreview`、`pageInfo`、`currentOriginalPages`、`allOriginal`、`previewFallback` 并撤销对应 Blob URL。Chromium 仍可能回收可丢弃的已解码像素；结构上移除节点不等于 OS 内存立即下降。
- **读取错误与重试范围（审查修复）**：只有 `IMAGE_DECODE_FAILED` 属于可自动重试的瞬时错误（`isRetryableDisplayError` / `warmDisplayPageForDemand`）；ZIP 读取、CRC、解压等确定性错误直接返回并显示错误，不作为瞬时解码失败反复重试。`state.pageReadErrors` 在当前 `cacheEpoch` 缓存读取失败，`getPageUrl` 命中后直接拒绝；`discardCachedPage` 与 `resetPageCache` 清理该缓存，用户点重试、换书或刷新才重新读取。`reviewer-probe-retry-count.cjs`（`?fail=2`）：整页按需读取失败页 1 次、连续准备后仍 1 次、点一次连续页内重试后 2 次（旧 6/17/23 次）。
- **连续模式与画质协调循环（审查修复）**：`warmAllPagesForFeed` 按策略准备整本并预填隐藏槽位；`queueFeedQualityRefresh` / `queueFeedOriginalRestore` 通过 `startFeedQualityLoop` 启动 `refreshFeedQuality` 持续协调循环（不重建列表、不重新置 `feedPreparing`）。`feedQualityOrder(feed, priority)` 先处理 `feedQualityPriority`，再按当前页优先顺序；翻页 / 离开当前原图只把旧页加入 `feedQualityPriority`，不取消正在进行的全书画质任务（`queueFeedOriginalRestore` 在 `feedQualityRunning` 时仅补优先级）；同一槽位在同一期望变体下失败过会记入 `attempted` 防止原地打转，换成另一变体仍会重试；循环结束清理 `feedQualityPriority`、`pruneUnusedOriginals`、`updateQualityUi` 并 toast。`reviewer-probe-stale-human.cjs` / `reviewer-probe-stale-variant.cjs` 复验“全部压缩 → 当前原图 → 跳末页”最终收敛为 6/6 预览、原图节点清空、`scrollTop=8340` 稳定、当前页优先。原图切换失败时保留可读预览。`adoptFeedSlotImage` 复用已解码 `<img>`。
- **按钮与无障碍**：页脚左侧 `#qualityActions`（`role="group"`、`aria-label="画质与原图"`）含 `#currentOriginalBtn` 与 `#allOriginalBtn`；`updateQualityUi` 维护文字、`aria-pressed`、`disabled`、`title`、`aria-label`（「按钮文字：当前状态 / 原因」，禁用时仍保留原因）与 `data-mode`（`auto` / `current-original` / `all-original`）；`qualityInteractionBlocked` 在 `pageBusy`、`feedPreparing`、双页 `loading` / `retryingSide` 时拦截点击，`updateQualityUi` 在 `busy` **或 `retryingSide >= 0`** 时为两个按钮都设 `disabled=true`（审查修复：此前只禁当前图；`reviewer-probe-retry-buttons.cjs` 复验 `currentDisabled=true`、`allDisabled=true`）。窗口宽度 ≤1000 px 时 CSS 隐藏 `#shortcutHint`；≤860 px 时收紧页脚间距 / 按钮 padding（`.quality-actions` gap 4px、`.quality-btn` padding 7px、`.nav-btn` padding 9px）。`reviewer-probe-layout-extreme.cjs` 在 760×520、页码 `–50000 / 50000`、标签「当前图用压缩图」下测得 quality 宽 179、右缘 191、导航左缘 197.81、间距 6.8px、无重叠、`footerScrollWidth = footerClientWidth = 760`。画质切换不调用 `getPageUrl` 重读；按钮状态不写 `progress.json`，无新增持久化、磁盘写入或网络请求。
- **审查修复概要**：连续画质协调循环 / 翻页优先级（不再取消全书画质任务）、仅解码错误重试与 `pageReadErrors` 缓存、错误画面 / 不可见旧图的 `pruneUnusedOriginals`、双页单侧重试两按钮都禁用、760×520 五位页码布局、按钮 `aria-label`；逐项复验见 12.5.5。

#### 12.5.2 Node、lint 与既有回归

- `npm test`：**72 / 72 全部通过**（新增 `tests/page-quality.test.js` 6 项；其余 66 项沿用前四轮）。`npm run lint:syntax`：通过，覆盖 **10 个运行期脚本**（新增 `js/page-quality.js`）。`git diff --check`：通过。以上为 2026-12-17 当前工作树实跑结果，未提交。
- 既有 50 项回归 `verify.cjs` 在 **36 页 1280×1810** 上仍 **50 / 50** 通过；`probe-no-popup.cjs` 在新增的小图 / 大图混合素材上冒烟通过，页面切换正常且未出现 loading 弹窗。第一至四轮的 12.2 / 12.3 记录保持原样。
- Node 测试只覆盖纯策略，不调用 canvas、DOM、Chrome 或 Eagle；预览生成、按钮交互、布局与性能以下面的临时 CDP 探针为准。

#### 12.5.3 功能探针

合成素材（本机临时生成，属原创合成图）：

| 名称 | 页数 / 尺寸 | 用途 |
| --- | --- | --- |
| pages-mixed | 6 页：2 小 1100×1650 + 4 大 3200×4800 | 混合大小图、双页混合组、按钮 / 跳页 / 全部原图 |
| pages-huge | 6 页 3200×4800 | 全大图、双页 / 连续 / 整页切换 |
| pages-massive | 24 页 8000×12000 | 连续准备与滚动性能 |
| pages-giant | 16 页 15000×15000 | 超大页准备与滚动性能 |
| 既有合成书 | 36 页 1280×1810 | 既有 50 项回归与 `probe-no-popup` |

**`probe-quality.cjs`（pages-mixed，6 页）：35 / 35 通过**。覆盖：小图 1100×1650 仍原图且“当前图为原图”禁用；大图自动显示 1067×1600 预览；按钮文字 / `aria-pressed` / 禁用态；当前原图显示 3200×4800 且保持 146% 缩放与中心锚点；切回预览；切换画质不重读当前页（读取计数不变）；翻页清除当前原图且保留缩放；全部原图覆盖当前页和后续页、小页保持原图、再点恢复自动；双页混合组（小 1100×1650 + 大 3200×4800）小页原图、大页预览，当前原图只升大页、保持 146% 缩放与锚点、可还原；翻组清除当前原图；双页混合组当前原图只需大页。

**`probe-quality-modes.cjs`（pages-huge，6 页全大图）：38 / 38 通过**。覆盖：双页两页均为 1067×1600 预览；当前原图两页都变 3200×4800、保持 146% 缩放与锚点、可还原；全部原图 / 恢复；连续 6 个槽位全部预览、准备显示时 `loaded=6 / errors=0`、不弹翻页遮罩；连续当前原图只升当前槽位（1 原图 + 5 预览）、保持缩放与滚动；离开当前页恢复预览并清除按钮；跳页清除当前原图且新当前页为预览；全部原图 6 个槽位皆原图、位置 / 页不变、无错误；全部还原 6 个预览；切回整页恢复自动预览。

**`probe-quality-edges.cjs`（pages-huge，6 页）：9 / 9 通过**。覆盖：从头开始清除当前原图并回到顶部、保留 146% 缩放；切换首页单开清除当前原图；全部原图跨模式保留到整页 / 连续；连续恢复全部压缩图；连续当前原图切模式清除；重新读取选中项恢复自动预览。该探针补上了 12.5.5 原先未纳入计数的边界。

**补充探针（临时检查，非正式计数）：**

- `probe-quality-memory.cjs`：离开当前原图后 `pageWarm` 中原图节点已移除；连续离开当前原图、或全部原图恢复预览后原图节点清空；原始页面与预览缓存保留。只检查应用层节点与缓存结构，不测 RSS / 进程内存。
- `probe-quality-fallback.cjs`：把 `canvas.toBlob` 改为前两次返回 `null`（预览生成连续失败 2 次）后，首张自动原图显示（3200×4800）、无错误面板、“当前图为原图”禁用；下一页仍正常显示 1067×1600 预览；回到第 1 页仍用原图。
- `probe-retry.cjs`：对每个 Blob URL 首次 `decode()` 注入失败（第二次成功）后，大图仍恢复为预览，连续 6 / 6 `loaded`，无未捕获异常；该注入只覆盖瞬时解码失败，不代表持续失败 / 永久失败路径。
- `reviewer-probe-layout-extreme.cjs` / `reviewer-probe-layout-760.cjs`：760×520 下以页码 `–50000 / 50000`、最长标签「当前图用压缩图」核对页脚：quality 宽 179、右缘 191、导航左缘 197.81、间距 6.8 px、无重叠、无横向溢出（`footerScrollWidth = footerClientWidth = 760`）；常规 760×520 场景也核对快捷提示隐藏、按钮与导航无重叠。临时 `quality-*.png` 截图不进入仓库。

#### 12.5.4 性能对照（24×8000×12000 与 16×15000×15000）

方法同 12.3：80 次 `deltaY=480` 的 CDP `mouseWheel`、页面内 `requestAnimationFrame` 记帧、`PerformanceObserver(longtask)` 记长任务，连续模式在列表显示后滚动；pages 数组循环。**新实现默认显示压缩预览，旧实现默认解码原图，两者输出画质不同，不是同画质对比；以下只说明本功能后的默认路径，不代表所有书 / 机器或 Eagle 性能。**

24 页 8000×12000（1× CPU，同一台机器）：

| 指标 | 旧实现（第一至四轮，默认解码原图） | 新实现（第五轮，默认压缩预览） |
| --- | --- | --- |
| 连续准备 | —（该轮未单独记录准备耗时） | 约 4.25 s（`prepMs=4252`） |
| 准备期间 longtask | — | 19 个，70–80 ms |
| 首张就绪 / 首张长任务 | — | 约 479 ms / 127 ms |
| 列表显示后 80 步滚动帧数 | 929–942 | 738 |
| P95 帧间隔 | 4.3 ms | 4.3 ms |
| 最大帧间隔 | 175–179 ms | 5.2 ms |
| >25 ms 的帧 | 19–22 | 0 |
| 滚动期间 longtask | 7–9 个，合计 1185–1533 ms | 0 |

16 页 15000×15000（1× CPU）：连续准备 **6.55 s**（`prepMs=6548`；13 个长任务，约 150–250 ms，其中首张 877 ms 就绪 / 250 ms 长任务）；显示后 80 步滚动 **739 帧、P95 4.3 ms、最大 4.4 ms、>25 ms 0、longtask 0**。读取 16 次，16 个槽位全部 loaded / 0 error。

20× CPU 节流（24 页 8000×12000）：滚动 597 帧、P95 16.6 ms、最大 20.9 ms、>25 ms 0、longtask 0；但首开 / 翻页会等预览生成，记录到约 110–117 ms ready、单次约 1.2 s 的长任务。这是压力测试，不宣称 20× 下流畅或零等待。

**结论边界：** 就这组合成素材与滚动脚本，第五轮默认路径的滚动热路径明显改善（最大帧、>25 ms 帧与 longtask 显著减少），但准备阶段更久、有 70–250 ms 级长任务，首开 / 20× 下翻页仍会等待；准备不是零成本，不能外推到所有书 / 机器 / 真实漫画。旧实现的 400 页与 36 页结果仍见 12.3，本轮未重跑 400 页套件，不用第五轮数据替换旧记录。

#### 12.5.5 边界探针、审查修复复验与按钮清除覆盖

**补充计数探针：** `probe-quality-edges.cjs`（pages-huge，6 页）**9 / 9 通过**（详见 12.5.3）：从头开始清除当前原图并回到顶部、保留 146% 缩放；切换首页单开清除当前原图；全部原图跨模式保留到整页 / 连续；连续恢复全部压缩图；连续当前原图切模式清除；重新读取选中项恢复自动预览。此前这些重置 / 跨模式边界未单独计数的缺口，现由这 9/9 补充覆盖。探针直接验证了重新读取选中项；换书 / 刷新走同一条 `loadSelectedItem → invalidateReader → resetPageCache` 清理路径，重新打开插件则是新窗口的默认状态。

**审查后复验（临时 reviewer 探针，输出快照 / 断言，非统一通过计数）：**

- **连续画质任务不被翻页取消**（`reviewer-probe-stale-human.cjs`、`reviewer-probe-stale-variant.cjs`）：在“全部原图 → 全部压缩 → 当前原图 → 跳到末页”的在途混合操作下，修复前会出现被窄任务取消后一直停在旧变体的槽位；修复后 `refreshFeedQuality` 持续协调，翻页只把旧页加入 `feedQualityPriority`，不再取消全书画质任务。`reviewer-probe-stale-variant` 在 `t+5.2s` 得到 6 个 `preview:1067`、0 个原图节点、`page=6`，`scrollTop=8340` 全程稳定；`reviewer-probe-stale-human` 在 `t+4.2s` 同样 6/6 预览、0 个原图节点。
- **重试范围与读取次数**（`reviewer-probe-retry-count.cjs`，`?fail=2`）：只有 `IMAGE_DECODE_FAILED` 会自动重试；永久 CRC / 读取错误直接显示错误文本「这一页没有通过数据校验，图片可能已损坏。」，不被当瞬时解码错误重试。失败页读取次数：整页按需 1 次、连续准备完成后仍 1 次、点一次连续页内重试后 2 次（旧 6 / 17 / 23 次）；其余页各 1 次。
- **错误画面释放原图**（`reviewer-probe-prune-error.cjs` 的 `?fail=2,3` 整组失败与 `?fail=3` 单侧失败、`reviewer-probe-prune-contain-error.cjs` 整页失败）：错误画面停留时没有 detached 旧原图带 `src`，错误页旧 `pageImage` 的 `src` 已移除；整页失败时 `opacity:0` 的当前节点不被算作可见，整组 / 单侧失败离开时原图节点为 0 connected / 0 with src。
- **双页单侧重试按钮**（`reviewer-probe-retry-buttons.cjs`）：`retryingSide >= 0` 期间 `currentDisabled=true` 且 `allDisabled=true`，重试完成后恢复；修复前只禁当前图。
- **760×520 五位页码布局**（`reviewer-probe-layout-extreme.cjs`、`reviewer-probe-layout-760.cjs`）：在 `–50000 / 50000`、最长标签「当前图用压缩图」下 quality 宽 179、quality 右缘 191、nav 左缘 197.81、间距 6.8 px，无重叠、footer / 文档无横向溢出（scrollWidth = clientWidth = 760）；≤860 px CSS 收紧 gap / padding；常规 760×520 场景通过。
- **无障碍**：两个按钮的 `aria-label` 由 `updateQualityUi` 设为「按钮文字：当前状态 / 原因」，`title` 同步；禁用时仍保留原因（例如当前视图无大图、正在加载 / 重试、全部原图已开启）。已核对 DOM / 无障碍属性，未使用真实读屏软件实测。
- **加载中槽位按最新画质对齐**（`reviewer-probe-loading-slot-race.cjs`）：连续模式第 1 页重试进入 `is-loading` 时点「全部改为原图」，其余槽位先升为原图；第 1 页加载完成后 `loadFeedPage` 发现采用的仍是旧 `preview` 变体，立即 `requestFeedQualitySync([index])`，最终 6/6 槽位为 `original:3200`，不再永久停在旧变体。`refreshFeedQuality` 主顺序改为单遍 cursor，动态 priority 优先；每 8 个成功槽位让出一次事件循环，避免大书全量切换时每槽一次定时器与重复重扫全书。
- **重试次数口径**（`reviewer-probe-recovery-counts.cjs`）：仅当前原图、强制原图 `decode()` 始终失败时，共记录 **2 次** `original` 解码尝试（初始 + 1 次自动重试）；预览失败后回退原图路径仍先重试预览一次、再原图一次。`?fail=1` 清除注入后，整页「重试这一页」读取 1→2 次并恢复 `preview:1067`，双页 B 侧重试也恢复 `preview:1067`。

**未逐阶段单列计数的部分：** 各加载阶段（`pageBusy`、`feedPreparing`、双页 `loading`、`retryingSide`）的按钮禁用由 `updateQualityUi` + `qualityInteractionBlocked` 双重保证，其中双页单侧重试两按钮禁用已有专门探针；未逐个阶段单独统计断言。发布前仍需在 Eagle 或独立交互套件中复验这些路径。

#### 12.5.6 局限与未验证

- **Eagle 未实测（运行期文件已复制并核对哈希）：** 第五轮运行期文件 `index.html`、`css/app.css`、`js/app.js`、`js/page-quality.js` 已复制到本机 Eagle 插件目录（`%APPDATA%\Eagle\Plugins\eagle-zip-reader-local`）并逐一核对 SHA-256 与仓库一致（该目录的 `manifest.json` 已是 `0.7.0`）；但**没有在 Eagle 中打开阅读窗口或手工回归**，也没有使用本机真实 Eagle 资源库中的私有漫画做测试。第五轮所有结果来自 Windows 11 上的临时 Chrome 159 无头测试台与合成图；大图压缩预览、两个原图按钮、窄屏布局、WebP 编解码或相关性能**未在 Eagle 中验证**。Eagle 4.0.0 Build 23 的记录仍是 v0.6.0（第 10 节），不能当作 0.7.0 结果。
- **估算不是实测：** 32 MiB、61.44 MB、384 MB、900 MB 都是 `宽 × 高 × 4` 估算，不是 RSS / 进程内存实测；没有采集 Chrome / Electron 的像素内存、GPU 内存或系统压力数据。`pageWarm` 节点被移除只是应用层释放证据，不保证 OS 内存立刻下降（Chromium 可延迟回收）。
- **准备成本与长任务：** 生成预览仍解码原图一次；24×8000×12000 准备约 4.25 s、19 个 70–80 ms 长任务；16×15000×15000 准备约 6.55 s、13 个约 150–250 ms 长任务；20× 下单次约 1.2 s 长任务。首次打开 / 切连续 / 翻页可能等待；不承诺任意超大图一定能解码。未测 50,000 页、系统内存压力、页面崩溃、Chrome 后台标签 timer throttling。
- **画质与编码：** 只验证了 WebP 输出路径与尺寸 / 质量常量，没有做 PSNR / SSIM 或主观画质评测，也不保证 WebP 0.82 对文字、细线、渐变或透明图的效果。未覆盖 EXIF Orientation 5–8 的大图、动画 WebP、极宽 / 极窄比例、带透明通道 / ICC 色彩配置的图片与进度式解码边界。`createImageBitmap` 不可用或按目标尺寸解码失败后回退到完整解码的路径未单独注入测试；`canvas.toBlob` 失败仅通过“前两次返回 null”注入；`probe-retry` 注入每 URL 首次 `decode()` 失败，`reviewer-probe-recovery-counts` 另强制原图 `decode()` 始终失败以核对重试次数（2 次），但未覆盖预览解码持续失败 / 系统级内存拒绝等路径。
- **原图模式性能：** 第五轮性能记录的是默认压缩预览路径；没有对当前版本「当前图为原图 / 全部改为原图」重新做滚动帧 / 长任务基准，不能把 12.5 的预览滚动数据套用到原图模式。原图模式按原始分辨率解码与绘制，大图（尤其连续模式全部原图）可能翻页等待、滚动掉帧 / 卡顿和内存压力；旧实现默认解码原图的 175–179 ms 最大帧等记录只能作为风险参照，不是当前原图模式的实测。
- **机器与基线：** 只有本机 Chrome 159 + 1× / 20× CPU 节流 + 合成几何 / 噪声图；没有实体鼠标 / 触控板、真实 29 页漫画、高 DPI / 120Hz、macOS / Linux、其他 Eagle / Chromium 版本，也没有 300 页以上 / 500 MB 真书或长时 RSS 基准。旧实现的 24×8000×12000 帧数 / 最大帧与 longtask 来自其自身记录；两次运行的帧数、滚动距离与素材默认画质不同，不能当作严格同条件基准；P95 两者均约 4.3 ms，改善体现在长帧与长任务。
- **按钮交互边界：** 760×520 已用 `reviewer-probe-layout-extreme` / `layout-760` 对 `–50000 / 50000`、最长标签与常规场景做 DOM 几何复验（无重叠、无横向溢出），但未做全字号 / 显示缩放 / 逐像素视觉回归；`aria-label` / `aria-pressed` / 禁用态已核对 DOM 属性，未使用真实读屏软件（NVDA / VoiceOver）实测；未穷举极快连续点击、拖拽滚动中切换、触摸设备点击、加载瞬间的点击竞态。未在 Eagle 验证工具栏 / 页脚的真实窗口外观。`reviewer-probe-*` 均为临时探针，不进入仓库 / CI。
- **版本状态：** 第五轮验证在 v0.7.0 发布前的工作树完成，`manifest.json` / `package.json` 为 `0.7.0`，并于 2026-12-17 作为 `v0.7.0` 发布；正式发布标识见第 13 节。不要将本节 Chrome 合成结果当作 Eagle 实测。

## 13. v0.7.0 正式发布（2026-12-17）

- 发布：[v0.7.0 Release](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.7.0)（release id `486188469`，非 draft / prerelease，API 的 latest 指向它），Git 标签 `v0.7.0`，manifest / package 版本为 `0.7.0`。
- 标签：附注标签 `v0.7.0`（tag 对象 `d4dfb0746f3a8a51f48db1cdfc53e91ea6048e72`）解引用到提交 `8d489269d083c54ee085fe5b54540b4239db5e29`（`feat: add compressed previews and release v0.7.0`）。
- 本地从已提交且干净的 `HEAD`（`8d48926`）执行 `npm run package`，生成 `dist/eagle-zip-reader-v0.7.0.zip`：**211,167 字节**，SHA-256 `3a23c1d06d1dd8ca548dcc4e86adda159cf8a576e53e8695477fa83a1cc4c372`。
- 已将该 ZIP 上传为 Release 资产（asset id `895271761`，state `uploaded`，GitHub 记录的 digest 为 `sha256:3a23c1d0…`）；从资产的 `browser_download_url` 重新下载并核对，大小与 SHA-256 完全一致。
- 发布 ZIP 含 20 个文件（含 `js/page-quality.js`、其余运行期脚本、`inspector.html`、`README.md`、`README.en.md`、`CHANGELOG.md` 等），不含 `docs/`、`tests/`、`samples/`；README 与 CHANGELOG 已写明 `v0.7.0` 已发布，并写明“查看原图仍可能卡顿”的限制与切回压缩图的建议。GitHub Release 说明同样以警告块突出原图可能卡顿，并明确 v0.7.0 未在 Eagle 中手工回归。
- CI：GitHub Actions 对发布提交 `8d48926` 的 [run 50031142905](https://github.com/oulaobiao/eagle-zip-reader/actions/runs/50031142905) 在 Node.js 20 / 22 / 24 上运行 `npm test`、`npm run lint:syntax` 与发布包构建，结论为 success。
- 本节的发布标识在 `v0.7.0` 标签之后的文档提交中补记，不改变标签和发布包内容。
