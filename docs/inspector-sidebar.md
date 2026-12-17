# 变种分支：右侧检查器入口（B 方案）

| 项目 | 内容 |
| --- | --- |
| 分支 | `variant/inspector-sidebar` |
| 基线 | `main` / v0.5.0（`d47c852`） |
| 形态 | 同一仓库的独立变种分支；不升版本号，不发布 Release 或标签 |
| 已验证环境 | Windows 11、Eagle 4.0.0 Build 23、Electron 22.3.7、Node.js 24.11.1 |

这个分支在原有窗口插件之外，为 ZIP 条目增加一个**右侧检查器入口**：选中单个 ZIP 后，右侧检查器显示 **打开阅读器** 按钮；点击后由 Eagle 的插件管理器打开现有的独立阅读窗口。阅读器核心、阅读模式、缓存、进度与界面均未重写。

## 结论与边界

- **可行。** 在 Eagle 4.0.0 Build 23 中，一个插件可以同时声明 `main`（窗口）和 `preview.zip.inspector`（检查器）；右侧检查器可以显示自定义按钮，并通过 Eagle 的内部通道打开同一个窗口插件。
- **只依赖公开 API 做不到。** 浏览器的 `window.open('index.html', '_blank')` 在检查器里实测返回 `null`，没有打开窗口。可用的是未公开的 `ipcRenderer.sendTo(window.parentID, 'open-plugin', pluginId)`。
- **风险等级：实验性。** `open-plugin`、`parentID` 和检查器对带 Node 集成的页面注入 Eagle API 的行为，来自对当前安装版本实现的研究，不是 [Eagle Plugin API 文档](https://developer.eagle.cool/plugin-api/zh-cn/) 的承诺。Eagle 更新后可能失效，也未经 macOS 或其他 Eagle 版本验证。不要把本分支当作稳定的公开发布方案。
- 本分支的日常回退入口仍然是原窗口插件：按 `P` 打开插件面板，选中 **ZIP 漫画阅读器**，或使用用户自己设置的插件快捷键。原有的窗口入口与阅读代码保留。

## 使用

1. 在 Eagle 中只选中一个 `.zip` 条目。
2. 在右侧检查器向下滚动到 **ZIP 漫画阅读器** 区域，点击 **打开阅读器**。
3. 首次点击打开原有的独立阅读窗口；如果窗口已经打开，会复用原窗口并重新读取当前选中项，不会出现第二个阅读窗口。
4. 如果按钮提示当前 Eagle 版本不支持或打开失败，或者点击后窗口没有出现，请按 `P` 从插件面板打开。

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
| [`js/inspector-entry.js`](../js/inspector-entry.js) | 等待插件 ID、处理按钮点击、发送打开请求；前半部分的 `requestOpen` 可离线测试 |
| [`tests/inspector-entry.test.js`](../tests/inspector-entry.test.js) | 打开请求的参数 / 失败分支，以及 manifest 与检查器文件接线检查 |

调用链（Eagle 4.0.0 Build 23 的实现）：

```text
检查器页面按钮
  → ipcRenderer.sendTo(window.parentID, 'open-plugin', 当前插件 ID)
  → Eagle 主窗口渲染进程的 ipcRenderer.on('open-plugin')
  → pluginModule.openPluginById(pluginId)
  → pluginModule.open(plugin)
  → 原有窗口插件的创建 / 复用路径与 index.html
```

依据是安装包中的 `app/js/directives/inspector-plugin-view.js`（给检查器创建带 Eagle API 的 webview、注入 `window.parentID`）、`app/js/plugin/index.js`（监听 `open-plugin` 并转发给插件管理器）和 `app/js/plugin/main.js`（`create-plugin-window`）。这些是当前版本实现细节，不是稳定的接口约定。

**未改动：** `index.html`、`css/app.css`、`js/app.js` 以及六个阅读纯逻辑模块。进度仍只写 Eagle 用户数据目录下的 `eagle-zip-reader/progress.json`，没有新增持久化、网络请求或文件系统改动。检查器页面只通过内部 IPC 请求打开已有窗口。

## 安装

本分支**没有单独的 Release 包**；`main` 的 v0.5.0 Release ZIP 不含检查器入口。请从本分支的源码安装：

1. 获取本分支源码，例如：

   ```powershell
   git clone --branch variant/inspector-sidebar https://github.com/oulaobiao/eagle-zip-reader.git eagle-zip-reader
   ```

2. 完全退出 Eagle（包括托盘 / 菜单栏图标）。
3. 在 Eagle 的 Plugins 目录中准备一个插件文件夹，并复制以下运行期内容：`manifest.json`、`index.html`、`inspector.html`、`logo.png`、`css/`、`js/`。也可以把整个分支工作树当作插件目录；不要把项目多套一层父文件夹。
4. 启动 Eagle，选中一个 ZIP，使用右侧检查器的 **打开阅读器** 按钮。

## 验证记录（2026-12-17）

实际把本分支运行期文件同步到本机 Eagle 4.0.0 Build 23 的 `%APPDATA%\Eagle\Plugins\eagle-zip-reader-local`，完全退出并重启 Eagle 后检查：

- 选中单个 ZIP 后，右侧检查器出现 **ZIP 漫画阅读器** 区域、状态文案与可用的 **打开阅读器** 按钮。
- 点击按钮打开了标题为 **ZIP 漫画阅读器** 的原有窗口插件；界面显示当前 ZIP 的 29 页和当前保存页，页码、上一页 / 下一页等原控件可用。
- 阅读窗口已经打开时再次点击，窗口列表中仍只有一个阅读窗口，窗口 ID 不变；当前选中项被重新读取。
- 在由按钮打开的阅读窗口里按 `F`，窗口从 2560×1392 进入 2560×1440 全屏，再按 `F` 恢复；全屏能力与原窗口插件一致。
- 对照验证：检查器页面里的 `window.open('index.html', '_blank')` 返回 `null`，没有产生窗口；因此没有采用这条路线。

自动化：在 Node.js 24.11.1 下运行 `npm test`，**56 项全部通过**（原有 51 项 + 新增 5 项检查器入口测试）；`npm run lint:syntax` 通过（8 个前端脚本）。没有重跑仓库外的 Chrome CDP 测试台，也没有重做全部阅读器交互回归；`main` 的原有验证记录仍在 [docs/testing.md](testing.md)。新增测试覆盖 `requestOpen` 的参数与失败分支，以及 manifest、CSP 和文件接线；不覆盖真实 Eagle webview 的 DOM 或内部 IPC 行为，后者只做了上述本机实测。

## 维护约定

- 本分支与 `main` 共享源码历史，只增加检查器入口相关文件、测试与文档；阅读器行为不以本分支为准。
- `main` 更新后合并 / 变基到本分支时，优先保留 `main` 的阅读器代码，重新确认 `manifest.json` 的 `preview`、`package.json` 的测试与语法清单，以及 `inspector-entry.js` 使用的内部通道。
- 升级 Eagle 或计划在插件中心分发前，必须重测按钮能否打开 / 复用窗口。检查器环境缺少 `ipcRenderer.sendTo`、`parentID` 或插件 ID 时，页面会显示回退提示；如果 Eagle 只是移除或改名 `open-plugin` 的监听，`sendTo` 仍可能调用成功却没有窗口——这种无提示失败需按 `P` 回退，原来的 `P` 入口始终保留。需要稳定公开发布时，应等待官方 API，或评估把阅读器搬进检查器 / 格式扩展的路线。
- 当前不升 `manifest.json` / `package.json` 的 `0.5.0` 版本号，不创建标签，不发布 Release；不要把该分支的构建产物当作 `main` 的 v0.5.0 发布包。
