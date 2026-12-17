# 主线：右侧检查器入口

> [!WARNING]
> **这个按钮依赖 Eagle 未公开、官方文档没有承认的内部 IPC，不是公开 Plugin API。** 它只验证过 Windows 11 上的 Eagle 4.0.0 Build 23（Electron 22.3.7）；Eagle 更新后可能失效，甚至在 `sendTo` 调用成功时静默无窗口。稳定回退是按 `P` 打开插件面板，或使用自设插件快捷键。详见下文。

| 项目 | 内容 |
| --- | --- |
| 位置 | `main`（当前主线） |
| 基线 | v0.5.0（`d47c852`）之上的检查器入口改动；已包含在 `0.6.0`；`0.7.0` 已发布并保留本入口 |
| 形态 | 当前主线功能，实验性；`0.6.0` 已在 Eagle 实测本入口；`0.7.0` 已发布，但发布前未在 Eagle 中重测本入口 |
| 已验证环境 | Windows 11、Eagle 4.0.0 Build 23、Electron 22.3.7、Node.js 24.11.1 |

自 2026-12-17 起，右侧检查器入口已并入 `main` 并成为当前主线：在原有窗口插件之外，为 ZIP 条目增加一个**右侧检查器入口**。选中单个 ZIP 后，右侧检查器显示 **打开阅读器** 按钮；点击后由 Eagle 的插件管理器打开现有的独立阅读窗口。入口并入时未重写阅读器核心、阅读模式、缓存、进度与界面；`0.7.0` 对缓存 / 滚动的改动见 [README](../README.md) 与 [CHANGELOG](../CHANGELOG.md)，本入口的警告与回退规则不变。后续只在 `main` 维护。

## 官方文档没有承认：这是内部 IPC，不是公开 API

- **实际调用：** 按钮调用 `ipcRenderer.sendTo(window.parentID, 'open-plugin', pluginId)`。这不是 [Eagle Plugin API 文档](https://developer.eagle.cool/plugin-api/) 中的公开方法。
- **官方文档没有记载或承认这个接口。** 截至 2026-12-17，[Eagle Plugin API 文档](https://developer.eagle.cool/plugin-api/)及其[检查器插件文档](https://developer.eagle.cool/plugin-api/zh-cn/get-started/plugin-types/inspector)没有把 `open-plugin`、`window.parentID`、检查器页面可用的 `ipcRenderer` / Node 集成列为可用接口，也没有兼容性承诺。`open-plugin` 仅来自对当前安装版本实现的研究，见下文“实现依据”。
- **仅靠公开路线做不到。** 在检查器里调用浏览器的 `window.open('index.html', '_blank')` 实测返回 `null`，没有打开窗口；因此才使用上面的内部通道。
- **已验证范围很窄。** 只在 **Windows 11、Eagle 4.0.0 Build 23（Electron 22.3.7）** 上实测；macOS 与其他 Eagle 版本均未验证。
- **可能失效的方式。**
  - 检查器环境缺少 `ipcRenderer.sendTo`、`parentID` 或插件 ID 时，页面会显示回退提示；
  - 如果 Eagle 只是移除或改名 `open-plugin` 的内部监听，`sendTo` 仍可能调用成功却没有窗口。界面会显示“已请求打开阅读器”，形成**静默失败**，需要按 `P` 回退。
- **稳定回退始终存在。** 按 `P` 打开插件面板并选择 **ZIP 漫画阅读器**，或使用用户自己设置的插件快捷键。原窗口入口与阅读代码保留，不依赖这条内部通道。
- **当前仍是主线状态，不是稳定公开发布。** `main` 采用它，代表维护者选择继续开发和验证这个入口，不代表 Eagle 官方支持它。需要稳定入口时请使用 `P`。

## 使用

1. 在 Eagle 中只选中一个 `.zip` 条目。
2. 在右侧检查器向下滚动到 **ZIP 漫画阅读器** 区域，点击 **打开阅读器**。
3. 首次点击打开原有的独立阅读窗口；如果窗口已经打开，会复用原窗口并重新读取当前选中项，不会出现第二个阅读窗口。
4. 如果按钮提示当前 Eagle 版本不支持或打开失败，或者点击后窗口没有出现，请按 `P` 从插件面板打开，或使用自设的插件快捷键。

按钮和提示使用简体中文，支持 Eagle 的浅色 / 深色主题。非 ZIP 条目和多选时不会显示该入口（`multiSelect: false`）。

## 实现

[`manifest.json`](../manifest.json) 同时包含原有 `main` 和：

```json
"preview": {
    "zip": {
        "inspector": {
            "path": "inspector.html",
            "height": 104,
            "multiSelect": false
        }
    }
}
```

新增文件：

| 文件 | 作用 |
| --- | --- |
| [`inspector.html`](../inspector.html) | 右侧检查器内容：提示、打开按钮、严格 CSP |
| [`css/inspector.css`](../css/inspector.css) | 检查器入口在浅色 / 深色主题下的紧凑样式 |
| [`js/inspector-entry.js`](../js/inspector-entry.js) | 等待插件 ID、处理按钮点击、发送内部打开请求；前半部分的 `requestOpen` 可离线测试 |
| [`tests/inspector-entry.test.js`](../tests/inspector-entry.test.js) | 打开请求的参数 / 失败分支，以及 manifest、检查器文件接线与打包清单检查 |

调用链（Eagle 4.0.0 Build 23 的实现）：

```text
检查器页面按钮
  → ipcRenderer.sendTo(window.parentID, 'open-plugin', 当前插件 ID)
  → Eagle 主窗口渲染进程的 ipcRenderer.on('open-plugin')
  → pluginModule.openPluginById(pluginId)
  → pluginModule.open(plugin)
  → 原有窗口插件的创建 / 复用路径与 index.html
```

依据是安装包中的 `app/js/directives/inspector-plugin-view.js`（给检查器创建带 Eagle API 的 webview、注入 `window.parentID`）、`app/js/plugin/index.js`（监听 `open-plugin` 并转发给插件管理器）和 `app/js/plugin/main.js`（`create-plugin-window`）。这些是当前版本实现细节，不是稳定的接口约定，官方文档没有承认该通道。

[`scripts/package-release.mjs`](../scripts/package-release.mjs) 的文件清单已加入 `inspector.html`；`css/` 与 `js/` 目录原本就会整体打包，因此 `css/inspector.css` 与 `js/inspector-entry.js` 也会进入构建包。当前主线打包不会再漏掉检查器入口。

**入口实现本身未改阅读器：** 合入检查器入口时没有改动 `index.html`、`css/app.css`、`js/app.js` 及当时的六个阅读纯逻辑模块；后续 `v0.7.0` 的整本缓存、滚动与画质更新另见 [README](../README.md) 与 [CHANGELOG](../CHANGELOG.md)。检查器入口仍不新增持久化、网络请求或文件系统改动；进度仍只写 Eagle 用户数据目录下的 `eagle-zip-reader/progress.json`，检查器页面只通过内部 IPC 请求打开已有窗口。

## 安装

当前 `main` 已含检查器入口；`manifest.json` / `package.json` 为 `0.7.0`，已发布 [v0.7.0 Release](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.7.0)。现有 v0.6.0 及更早的 Release 不含大图默认压缩预览与原图按钮；v0.5.0 及更早还不含检查器入口与 ZIP 缩略图。可以从 v0.7.0 Release ZIP 安装正式版本，或从 `main` 源码安装已发布的 0.7.0：

1. 获取 `main` 源码，例如：

   ```powershell
   git clone https://github.com/oulaobiao/eagle-zip-reader.git eagle-zip-reader
   ```

   也可以下载 GitHub 上 `main` 的源码压缩包。

2. 完全退出 Eagle（包括托盘 / 菜单栏图标）。
3. 在 Eagle 的 Plugins 目录中准备一个插件文件夹，并复制以下运行期内容：`manifest.json`、`index.html`、`inspector.html`、`logo.png`、`css/`、`js/`。也可以把整个主线工作树当作插件目录；不要把项目多套一层父文件夹。
4. 启动 Eagle，选中一个 ZIP，使用右侧检查器的 **打开阅读器** 按钮；也可以按 `P` 从插件面板打开。

## 验证记录（2026-12-17）

实际把检查器入口的运行期文件同步到本机 Eagle 4.0.0 Build 23 的 `%APPDATA%\Eagle\Plugins\eagle-zip-reader-local`，完全退出并重启 Eagle 后检查：

- 选中单个 ZIP 后，右侧检查器出现 **ZIP 漫画阅读器** 区域、状态文案与可用的 **打开阅读器** 按钮。
- 点击按钮打开了标题为 **ZIP 漫画阅读器** 的原有窗口插件；界面显示当前 ZIP 的 29 页和当前保存页，页码、上一页 / 下一页等原控件可用。
- 阅读窗口已经打开时再次点击，窗口列表中仍只有一个阅读窗口，窗口 ID 不变；当前选中项被重新读取。
- 在由按钮打开的阅读窗口里按 `F`，窗口从 2560×1392 进入 2560×1440 全屏，再按 `F` 恢复；全屏能力与原窗口插件一致。
- 对照验证：检查器页面里的 `window.open('index.html', '_blank')` 返回 `null`，没有产生窗口；因此没有采用这条路线。

自动化：检查器入口最初在 v0.5.0 时以 **56 项**通过（原有 51 项 + 5 项检查器入口测试），`npm run lint:syntax` 覆盖当时的 8 个脚本；该轮没有重跑仓库外的 Chrome CDP 测试台，也没有重做全部阅读器交互回归。`0.6.0` 加入 ZIP 缩略图后，`npm test` 为 **63 项**通过（含 5 项检查器入口测试与 6 项缩略图入口测试），`lint:syntax` 覆盖 9 个脚本；并在加入 `preview.zip.thumbnail`、完全重启 Eagle 后，再次用「打开阅读器」按钮成功打开阅读窗口（见 [testing.md](testing.md) 第 10 节）。`0.7.0` 在 2026-12-17 将 `npm test` 扩为 **72 项**、`lint:syntax` 覆盖 **10 个运行期脚本**（新增 `js/page-quality.js` 与 6 项画质策略测试），本入口文件和检查器测试没有改动；**0.7.0 发布前未在 Eagle 中重新验证按钮**。检查器测试覆盖 `requestOpen` 的参数与失败分支、CSP、文件接线和打包清单；不覆盖真实 Eagle webview 的 DOM 或内部 IPC 行为，后者只做了本机实测。

## 维护约定

- `main` 是唯一主线；阅读器、检查器入口、文档与打包改动都直接进入 `main`。
- 修改 `manifest.json`、`inspector.html`、`css/inspector.css`、`js/inspector-entry.js` 或打包清单时，保持窗口入口与检查器入口并存，并重新检查 `preview.zip.inspector`、CSP、测试清单与 `scripts/package-release.mjs` 的 `inspector.html`。
- 升级 Eagle 或计划发版前，必须按上面的步骤重测按钮能否打开 / 复用窗口，并检查回退提示。检查器环境缺少 `ipcRenderer.sendTo`、`parentID` 或插件 ID 时会显示错误；内部监听被移除或改名时可能静默无窗口，应按 `P` 回退。若 Eagle 官方以后提供受支持的公开接口，优先迁移；若内部通道损坏，必须先修复或明确降级并同步更新 README、本文件、仓库说明与 Release 说明。
- README 顶部、本文件与 GitHub 仓库说明必须继续明确：**该入口依赖未公开、官方文档没有承认的内部 IPC，不是公开 API；只在 Windows / Eagle 4.0.0 Build 23 上验证；升级可能失效；`P` 是稳定回退。** 不要把它描述为 Eagle 官方支持的公开接口。
- `manifest.json` / `package.json` 当前为 `0.7.0`，已发布 [v0.7.0 Release](https://github.com/oulaobiao/eagle-zip-reader/releases/tag/v0.7.0)，包含检查器入口、ZIP 缩略图、大图默认压缩预览、原图按钮与 0.7.0 的缓存 / 滚动改动。现有 v0.5.0 Release 与标签指向合入前的提交 `cfed913`，**不含检查器入口**；不要把当前 `main` 的构建产物当作已发布的 v0.5.0 或 v0.6.0 Release 资产。下一次正式发版需由维护者明确决定并操作，同时重测按钮、确认 `P` 回退，并同步更新 CHANGELOG、打包产物和 Release 说明。
