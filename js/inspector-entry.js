(function () {
    'use strict';

    const OPEN_PLUGIN_CHANNEL = 'open-plugin';

    // 这是 Eagle 4.0.0 Build 23 的内部通道，不是公开 Plugin API。
    // 纯函数形式便于离线测试；真正的 DOM 接线在本文件下半部分。
    function requestOpen(ipcRenderer, parentId, pluginId) {
        if (!ipcRenderer || typeof ipcRenderer.sendTo !== 'function') {
            return { ok: false, reason: 'IPC_UNAVAILABLE' };
        }
        if (!Number.isInteger(parentId) || parentId <= 0) {
            return { ok: false, reason: 'PARENT_UNAVAILABLE' };
        }
        if (typeof pluginId !== 'string' || !pluginId) {
            return { ok: false, reason: 'PLUGIN_UNAVAILABLE' };
        }
        try {
            ipcRenderer.sendTo(parentId, OPEN_PLUGIN_CHANNEL, pluginId);
        } catch (err) {
            return { ok: false, reason: 'SEND_FAILED' };
        }
        return { ok: true };
    }

    const api = { requestOpen: requestOpen };
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    window.InspectorEntryKit = api;

    const button = document.getElementById('openReaderBtn');
    const statusEl = document.getElementById('entryStatus');
    if (!button || !statusEl) return;

    const FAILURE_MESSAGES = {
        IPC_UNAVAILABLE: '当前 Eagle 版本不支持检查器入口。请按 P 打开插件面板。',
        PARENT_UNAVAILABLE: '未取得 Eagle 主窗口。请重新选择 ZIP 后再试。',
        PLUGIN_UNAVAILABLE: '未取得阅读器插件信息。请重新打开 Eagle。',
        SEND_FAILED: '未能发送打开请求。请按 P 从插件面板打开。'
    };

    let electron = null;
    let installedPluginId = '';

    try {
        electron = require('electron');
    } catch (err) {
        // 浏览器测试或其他没有 Node 的环境没有 require；按钮会显示不支持提示。
    }

    function setStatus(message, isError) {
        statusEl.textContent = message;
        statusEl.classList.toggle('is-error', Boolean(isError));
    }

    function applyTheme(theme) {
        let resolved = String(theme || '').toUpperCase();
        if (!resolved || resolved === 'AUTO') {
            resolved = window.eagle && eagle.app && eagle.app.isDarkColors && eagle.app.isDarkColors()
                ? 'DARK'
                : 'LIGHT';
        }
        document.body.setAttribute('data-theme', resolved);
    }

    button.addEventListener('click', () => {
        const parentId = typeof window.parentID === 'number' ? window.parentID : 0;
        const result = requestOpen(electron && electron.ipcRenderer, parentId, installedPluginId);
        if (result.ok) {
            setStatus('已请求打开阅读器；若窗口已打开，会切回原窗口。');
            return;
        }
        setStatus(FAILURE_MESSAGES[result.reason] || '未能打开阅读器。请按 P 从插件面板打开。', true);
    });

    if (typeof window.eagle === 'undefined' || !window.eagle) {
        setStatus('没有检测到 Eagle 插件环境。', true);
        return;
    }

    applyTheme(eagle.app.theme);
    eagle.onThemeChanged((theme) => {
        applyTheme(theme);
    });

    eagle.onPluginCreate((plugin) => {
        applyTheme(eagle.app.theme);
        installedPluginId = plugin && plugin.manifest && typeof plugin.manifest.id === 'string'
            ? plugin.manifest.id
            : '';
        if (!installedPluginId) {
            button.disabled = true;
            setStatus('未取得阅读器插件 ID，无法打开窗口。请按 P 从插件面板打开。', true);
            return;
        }
        button.disabled = false;
        setStatus('在独立窗口中阅读当前 ZIP。');
    });
})();
