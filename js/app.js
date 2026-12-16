(function () {
    'use strict';

    const fs = require('fs');
    const path = require('path');
    const { ZipArchive, ZipError, selectPages, mimeTypeForName } = window.ZipArchiveKit;
    const { createWheelTurnGate } = window.WheelTurnGateKit;
    const {
        applyWheelZoom,
        applyStepZoom,
        clampZoom,
        formatZoomPercent,
        DEFAULT_OPTIONS: ZOOM_OPTIONS
    } = window.ZoomControlKit;

    const $ = (id) => document.getElementById(id);
    const els = {
        bookName: $('bookName'),
        bookSub: $('bookSub'),
        reloadSelectionBtn: $('reloadSelectionBtn'),
        fitContainBtn: $('fitContainBtn'),
        fitWidthBtn: $('fitWidthBtn'),
        zoomOutBtn: $('zoomOutBtn'),
        zoomResetBtn: $('zoomResetBtn'),
        zoomInBtn: $('zoomInBtn'),
        restartBtn: $('restartBtn'),
        fullscreenBtn: $('fullscreenBtn'),
        fullscreenIcon: $('fullscreenIcon'),
        fullscreenLabel: $('fullscreenLabel'),
        reader: $('reader'),
        stage: $('stage'),
        viewport: $('viewport'),
        pageImage: $('pageImage'),
        pageLoading: $('pageLoading'),
        pageLoadingText: $('pageLoadingText'),
        pageError: $('pageError'),
        pageErrorText: $('pageErrorText'),
        retryPageBtn: $('retryPageBtn'),
        prevBtn: $('prevBtn'),
        nextBtn: $('nextBtn'),
        pageForm: $('pageForm'),
        pageInput: $('pageInput'),
        totalPages: $('totalPages'),
        pageFileMeta: $('pageFileMeta'),
        stateView: $('stateView'),
        stateIcon: $('stateIcon'),
        stateIconUse: $('stateIconUse'),
        stateTitle: $('stateTitle'),
        stateMessage: $('stateMessage'),
        stateAction: $('stateAction'),
        stateActionLabel: $('stateActionLabel'),
        stateHint: $('stateHint'),
        toast: $('toast')
    };

    const state = {
        initialized: false,
        initializing: false,
        loadSeq: 0,
        session: 0,
        displayToken: 0,
        archive: null,
        pages: [],
        item: null,
        current: -1,
        fit: 'contain',
        fitEpoch: 0,
        zoom: 1,
        wheelGate: createWheelTurnGate(),
        pageCache: new Map(),
        pagePromises: new Map(),
        progressFile: null,
        progressData: { version: 1, books: {} },
        progressDirty: false,
        progressWriting: false,
        toastTimer: null
    };

    // ------------------------------------------------------------------------
    // 基础界面操作
    // ------------------------------------------------------------------------

    function applyTheme(theme) {
        let resolved = theme ? String(theme).toUpperCase() : '';
        if (!resolved || resolved === 'AUTO') {
            resolved = (window.eagle && eagle.app && eagle.app.isDarkColors && eagle.app.isDarkColors()) ? 'DARK' : 'LIGHT';
        }
        document.body.setAttribute('data-theme', resolved);
    }

    function updateHeader(name, sub, fullPath) {
        els.bookName.textContent = name;
        els.bookName.title = fullPath || name;
        els.bookSub.textContent = sub || '';
    }

    function showToast(message, duration) {
        if (state.toastTimer) clearTimeout(state.toastTimer);
        els.toast.textContent = message;
        els.toast.hidden = false;
        state.toastTimer = setTimeout(() => {
            els.toast.hidden = true;
            state.toastTimer = null;
        }, duration || 3600);
    }

    function setStateIcon(iconId, options) {
        const opts = options || {};
        els.stateIcon.classList.toggle('is-loading', Boolean(opts.loading));
        els.stateIcon.classList.toggle('is-error', Boolean(opts.error));
        if (iconId) els.stateIconUse.setAttribute('href', iconId);
    }

    function showState(options) {
        els.reader.hidden = true;
        els.stateView.hidden = false;
        els.stateTitle.textContent = options.title || '';
        els.stateMessage.textContent = options.message || '';
        els.stateAction.hidden = !options.action;
        if (options.actionLabel) els.stateActionLabel.textContent = options.actionLabel;
        els.stateHint.hidden = !options.hint;
        els.stateHint.textContent = options.hint || '';
        setStateIcon(options.icon || '#i-zip', {
            loading: options.kind === 'loading',
            error: options.kind === 'error'
        });
        updateNav();
    }

    function showReader() {
        els.stateView.hidden = true;
        els.reader.hidden = false;
        try {
            els.reader.focus({ preventScroll: true });
        } catch (err) {
            // 聚焦失败不影响阅读；键盘事件仍由 document 处理。
        }
    }

    function updateNav() {
        const hasPages = Boolean(state.archive && state.pages.length && state.current >= 0);
        els.totalPages.textContent = hasPages ? String(state.pages.length) : '0';
        els.pageInput.value = hasPages ? String(state.current + 1) : '';
        els.pageInput.disabled = !hasPages;
        els.pageInput.removeAttribute('aria-invalid');
        els.prevBtn.disabled = !hasPages || state.current <= 0;
        els.nextBtn.disabled = !hasPages || state.current >= state.pages.length - 1;
        els.restartBtn.disabled = !hasPages;
        els.fitContainBtn.disabled = !hasPages;
        els.fitWidthBtn.disabled = !hasPages;
        const pageName = hasPages ? state.pages[state.current].name : '';
        els.pageFileMeta.textContent = pageName;
        els.pageFileMeta.title = pageName ? 'ZIP 内路径：' + pageName : '';
        els.pageImage.alt = pageName;
        updateZoomUi();
    }

    function updateZoomUi() {
        const hasPages = Boolean(state.archive && state.pages.length && state.current >= 0);
        const percent = formatZoomPercent(state.zoom);
        const atDefault = Math.abs(state.zoom - 1) < 0.0005;
        els.zoomResetBtn.textContent = percent;
        els.zoomResetBtn.title = atDefault
            ? '当前缩放 ' + percent + '；按住 Ctrl + 滚轮缩放'
            : '当前缩放 ' + percent + '；点击恢复 100%（Ctrl + 滚轮缩放）';
        els.zoomResetBtn.setAttribute('aria-label', atDefault
            ? '当前缩放 ' + percent
            : '当前缩放 ' + percent + '，点击重置为 100%');
        els.zoomResetBtn.classList.toggle('is-modified', !atDefault);
        els.zoomResetBtn.disabled = !hasPages || atDefault;
        els.zoomOutBtn.disabled = !hasPages || state.zoom <= ZOOM_OPTIONS.min + 0.0000001;
        els.zoomInBtn.disabled = !hasPages || state.zoom >= ZOOM_OPTIONS.max - 0.0000001;
    }

    function setFit(mode) {
        if (mode !== 'contain' && mode !== 'width') return;
        state.fitEpoch += 1;
        state.fit = mode;
        state.zoom = 1;
        els.stage.setAttribute('data-fit', mode);
        els.fitContainBtn.classList.toggle('is-active', mode === 'contain');
        els.fitWidthBtn.classList.toggle('is-active', mode === 'width');
        els.fitContainBtn.setAttribute('aria-pressed', String(mode === 'contain'));
        els.fitWidthBtn.setAttribute('aria-pressed', String(mode === 'width'));
        state.wheelGate.reset();
        els.stage.scrollTop = 0;
        els.stage.scrollLeft = 0;
        updateZoomUi();
        if (isPageReady()) {
            applyPageLayout(null);
            els.stage.scrollTop = 0;
            els.stage.scrollLeft = 0;
        }
    }

    // ------------------------------------------------------------------------
    // Ctrl + 滚轮缩放
    //
    // 图片尺寸由 JS 按「当前适合方式 × 缩放倍率」计算；DOM 只负责滚动。
    // 缩放以指针所在页面位置为中心；指针不在页面上时以阅读区中心为中心。
    // ------------------------------------------------------------------------

    function isPageReady() {
        return Boolean(
            state.archive &&
            state.current >= 0 &&
            els.pageImage.naturalWidth > 0 &&
            els.pageImage.naturalHeight > 0 &&
            els.pageImage.classList.contains('is-ready') &&
            els.pageLoading.hidden &&
            els.pageError.hidden
        );
    }

    function canMeasurePageImage() {
        return Boolean(
            state.archive &&
            state.current >= 0 &&
            !els.reader.hidden &&
            els.pageImage.naturalWidth > 0 &&
            els.pageImage.naturalHeight > 0
        );
    }

    // 计算 100% 缩放时，当前页在当前适合方式下的显示尺寸。
    function pageBaseSize() {
        const naturalWidth = els.pageImage.naturalWidth;
        const naturalHeight = els.pageImage.naturalHeight;
        if (!naturalWidth || !naturalHeight) return null;
        const viewportStyle = getComputedStyle(els.viewport);
        const padX = (parseFloat(viewportStyle.paddingLeft) || 0) + (parseFloat(viewportStyle.paddingRight) || 0);
        const padY = (parseFloat(viewportStyle.paddingTop) || 0) + (parseFloat(viewportStyle.paddingBottom) || 0);

        if (state.fit === 'width') {
            // 宽度模式已用 scrollbar-gutter 预留纵向滚动条空间，clientWidth 不随放大而变化。
            const width = Math.max(0, els.stage.clientWidth - padX);
            return { width, height: width * naturalHeight / naturalWidth };
        }

        // 适合整页用滚动容器完整的内框（含滚动条占位）作基准。滚动条出现后
        // 不重新缩小基准，否则放大到 110% 时会被新出现的滚动条“吃掉”一截。
        const width = Math.max(0, els.stage.offsetWidth - padX);
        const height = Math.max(0, els.stage.offsetHeight - padY);
        const scale = Math.min(width / naturalWidth, height / naturalHeight);
        return { width: naturalWidth * scale, height: naturalHeight * scale };
    }

    // 在改变缩放之前，记下指针（或阅读区中心）对应的页面相对位置。
    function captureZoomAnchor(point) {
        if (!isPageReady()) return null;
        const stageRect = els.stage.getBoundingClientRect();
        const imageRect = els.pageImage.getBoundingClientRect();
        if (!(imageRect.width > 0) || !(imageRect.height > 0)) return null;
        let clientX = point && Number.isFinite(point.clientX)
            ? point.clientX
            : stageRect.left + stageRect.width / 2;
        let clientY = point && Number.isFinite(point.clientY)
            ? point.clientY
            : stageRect.top + stageRect.height / 2;
        const overImage = clientX >= imageRect.left && clientX <= imageRect.right &&
            clientY >= imageRect.top && clientY <= imageRect.bottom;
        if (!overImage) {
            clientX = stageRect.left + stageRect.width / 2;
            clientY = stageRect.top + stageRect.height / 2;
        }
        return {
            clientX,
            clientY,
            fx: Math.min(1, Math.max(0, (clientX - imageRect.left) / imageRect.width)),
            fy: Math.min(1, Math.max(0, (clientY - imageRect.top) / imageRect.height))
        };
    }

    // 按当前 fit 与 zoom 设置图片像素尺寸；传入 anchor 时，调整滚动位置让
    // 缩放前的那个页面点仍停在同一个屏幕坐标上。
    function applyPageLayout(anchor) {
        if (!canMeasurePageImage()) return false;
        const base = pageBaseSize();
        if (!base || !(base.width > 0) || !(base.height > 0)) return false;
        els.pageImage.style.width = (base.width * state.zoom).toFixed(2) + 'px';
        els.pageImage.style.height = (base.height * state.zoom).toFixed(2) + 'px';
        if (!anchor) return true;

        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        const imageRect = els.pageImage.getBoundingClientRect();
        if (!(imageRect.width > 0) || !(imageRect.height > 0)) return true;
        const imageLeft = stage.scrollLeft + (imageRect.left - stageRect.left);
        const imageTop = stage.scrollTop + (imageRect.top - stageRect.top);
        const targetLeft = imageLeft + anchor.fx * imageRect.width - (anchor.clientX - stageRect.left);
        const targetTop = imageTop + anchor.fy * imageRect.height - (anchor.clientY - stageRect.top);
        stage.scrollLeft = Math.max(0, targetLeft);
        stage.scrollTop = Math.max(0, targetTop);
        return true;
    }

    function setZoom(nextZoom, options) {
        if (!state.archive || state.current < 0) return false;
        const target = clampZoom(nextZoom);
        if (Math.abs(target - state.zoom) < 0.000001) return false;
        const opts = options || {};
        const applyNow = isPageReady();
        const anchor = applyNow ? captureZoomAnchor(opts.anchor) : null;
        state.zoom = target;
        state.wheelGate.reset();
        updateZoomUi();
        if (applyNow) applyPageLayout(anchor);
        return true;
    }

    let resizeFrame = 0;
    function handleWindowResize() {
        if (resizeFrame) return;
        resizeFrame = requestAnimationFrame(() => {
            resizeFrame = 0;
            if (!isPageReady()) return;
            // 调整窗口 / 全屏时保持当前 scrollTop / scrollLeft（超出时由浏览器收敛），
            // 不要把旧的阅读位置换算到新尺寸的另一个页内点；重新适配后仍停在页首或原处。
            applyPageLayout(null);
        });
    }

    let stageResizeObserver = null;

    function handleZoomWheel(event) {
        if (!event.ctrlKey && !event.metaKey) return;
        // 阻止 Electron / Chromium 对整个插件窗口的原生缩放；这里只缩放漫画页面。
        event.preventDefault();
        if (event.altKey || event.shiftKey) return;
        if (!state.archive || state.current < 0 || els.reader.hidden) return;
        if (!Number.isFinite(event.deltaY) || Math.abs(event.deltaY) < 0.5) return;
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
        const next = applyWheelZoom(state.zoom, {
            deltaY: event.deltaY,
            deltaMode: event.deltaMode,
            pageHeight: els.stage.clientHeight
        });
        if (Math.abs(next - state.zoom) < 0.000000001) return;
        setZoom(next, { anchor: { clientX: event.clientX, clientY: event.clientY } });
    }

    function setFullscreenUi(isFullscreen) {
        els.fullscreenBtn.setAttribute('aria-pressed', String(Boolean(isFullscreen)));
        els.fullscreenLabel.textContent = isFullscreen ? '退出全屏' : '全屏';
        els.fullscreenIcon.setAttribute('href', isFullscreen ? '#i-fullscreen-exit' : '#i-fullscreen');
        els.fullscreenBtn.title = isFullscreen ? '退出全屏（Esc / F）' : '全屏（F）';
    }

    async function toggleFullscreen(forceValue) {
        if (!window.eagle || !eagle.window) return;
        try {
            const current = await eagle.window.isFullScreen();
            const target = typeof forceValue === 'boolean' ? forceValue : !current;
            await eagle.window.setFullScreen(target);
            setFullscreenUi(target);
        } catch (err) {
            console.warn('[ZIP Reader] 切换全屏失败', err);
            showToast('切换全屏失败，请重试。');
        }
    }

    async function exitFullscreenIfNeeded() {
        if (!window.eagle || !eagle.window) return;
        try {
            if (await eagle.window.isFullScreen()) {
                await eagle.window.setFullScreen(false);
                setFullscreenUi(false);
            }
        } catch (err) {
            console.warn('[ZIP Reader] 退出全屏失败', err);
        }
    }

    // ------------------------------------------------------------------------
    // 阅读进度（仅保存在本机插件数据目录）
    // ------------------------------------------------------------------------

    async function initProgress() {
        try {
            const userData = typeof eagle.app.userDataPath === 'string' && eagle.app.userDataPath
                ? eagle.app.userDataPath
                : await eagle.app.getPath('userData');
            state.progressFile = path.join(userData, 'eagle-zip-reader', 'progress.json');
            let raw = null;
            try {
                raw = await fs.promises.readFile(state.progressFile, 'utf8');
            } catch (err) {
                if (err.code !== 'ENOENT') throw err;
            }
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.version === 1 && parsed.books && typeof parsed.books === 'object' && !Array.isArray(parsed.books)) {
                    const books = {};
                    Object.keys(parsed.books).forEach((id) => {
                        const item = parsed.books[id];
                        if (item && Number.isInteger(item.page) && item.page >= 0) {
                            books[id] = {
                                page: item.page,
                                total: Number.isInteger(item.total) ? item.total : 0,
                                updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0
                            };
                        }
                    });
                    state.progressData = { version: 1, books };
                }
            }
        } catch (err) {
            // 进度不可用不能影响阅读；本次会话仍保留在内存中。
            console.warn('[ZIP Reader] 读取阅读进度失败，将只在本次会话中记忆。', err);
            state.progressFile = null;
        }
    }

    function saveCurrentProgress() {
        if (!state.item || !state.archive || state.current < 0) return;
        const id = String(state.item.id || state.item.filePath || '');
        if (!id) return;
        state.progressData.books[id] = {
            page: state.current,
            total: state.pages.length,
            updatedAt: Date.now()
        };
        persistProgress();
    }

    function persistProgress() {
        if (!state.progressFile) return;
        state.progressDirty = true;
        if (state.progressWriting) return;
        state.progressWriting = true;
        (async function () {
            while (state.progressDirty) {
                state.progressDirty = false;
                const text = JSON.stringify(state.progressData);
                try {
                    await fs.promises.mkdir(path.dirname(state.progressFile), { recursive: true });
                    await fs.promises.writeFile(state.progressFile, text, 'utf8');
                } catch (err) {
                    console.warn('[ZIP Reader] 保存阅读进度失败', err);
                }
            }
            state.progressWriting = false;
        })();
    }

    // ------------------------------------------------------------------------
    // 切换漫画 / 清理状态
    // ------------------------------------------------------------------------

    function revokeCache(cache) {
        for (const entry of cache.values()) {
            try { URL.revokeObjectURL(entry.url); } catch (err) { /* ignore */ }
        }
    }

    function invalidateReader() {
        state.session++;
        state.displayToken++;
        state.zoom = 1;
        state.wheelGate.reset();
        const oldCache = state.pageCache;
        state.pageCache = new Map();
        state.pagePromises = new Map();
        revokeCache(oldCache);

        const oldArchive = state.archive;
        state.archive = null;
        state.pages = [];
        state.item = null;
        state.current = -1;
        if (oldArchive) {
            oldArchive.close().catch((err) => console.warn('[ZIP Reader] 关闭 ZIP 失败', err));
        }

        els.pageLoading.hidden = true;
        els.pageError.hidden = true;
        els.pageImage.classList.remove('is-ready');
        els.pageImage.removeAttribute('src');
        els.pageImage.style.width = '';
        els.pageImage.style.height = '';
        els.stage.scrollLeft = 0;
        els.stage.scrollTop = 0;
        els.reader.hidden = true;
        updateNav();
    }

    function bookIdFor(item, filePath) {
        return String(item.id || item.filePath || filePath || '');
    }

    async function loadSelectedItem() {
        const seq = ++state.loadSeq;
        invalidateReader();
        updateHeader('正在读取选中项…', '等待 Eagle 返回当前选择');
        showState({
            kind: 'loading',
            title: '正在读取 Eagle 的选中项…',
            message: '马上就好。',
            icon: '#i-zip'
        });

        let items;
        try {
            items = await eagle.item.getSelected();
        } catch (err) {
            if (seq !== state.loadSeq) return;
            console.error('[ZIP Reader] 获取选中条目失败', err);
            updateHeader('无法读取 Eagle 的选中项', '选择读取失败');
            showState({
                kind: 'error',
                icon: '#i-warning',
                title: '读取 Eagle 的选中项失败',
                message: '未能取得当前选中的资源。请回到 Eagle 重新选中 ZIP 后再试。',
                hint: errorDetail(err),
                action: true
            });
            return;
        }
        if (seq !== state.loadSeq) return;

        if (!Array.isArray(items) || items.length === 0) {
            updateHeader('还没有选中 ZIP', '请回到 Eagle 选择一个 .zip 资源');
            showState({
                kind: 'error',
                icon: '#i-select',
                title: '还没有选中 ZIP 文件',
                message: '请先在 Eagle 主窗口的列表中选中一个 .zip 条目，再点击下方按钮读取它。',
                hint: '在 Eagle 中换选其他条目后，阅读器不会自动切换；点击这里或左上角的刷新按钮即可读取新选择。',
                action: true
            });
            return;
        }

        if (items.length > 1) {
            updateHeader('已选中 ' + items.length + ' 个条目', '请只选中一个 ZIP 文件');
            showState({
                kind: 'error',
                icon: '#i-select',
                title: '请只选择一个 ZIP 文件',
                message: '当前选中了 ' + items.length + ' 个条目。请回到 Eagle 只选中一本 ZIP 漫画，再点击下方按钮。',
                hint: '一次打开一本，才能正确记住各自的阅读进度。',
                action: true
            });
            return;
        }

        const item = items[0];
        const filePath = typeof item.filePath === 'string' ? item.filePath : '';
        const baseName = filePath ? path.basename(filePath) : (item.name || '未命名条目');
        const rawExt = item.ext || (filePath ? path.extname(filePath) : '');
        const ext = String(rawExt || '').replace(/^\./, '').toLowerCase();

        if (ext !== 'zip') {
            const extLabel = ext ? ext.toUpperCase() : '没有扩展名';
            updateHeader(baseName, '当前格式：' + extLabel + ' · 不是 ZIP');
            showState({
                kind: 'error',
                icon: '#i-zip',
                title: '请选择一个 ZIP 文件',
                message: '当前选中的是「' + (item.name || baseName) + '」（' + extLabel + '）。请回到 Eagle 选中一个 .zip 漫画条目，再点击下方按钮。',
                hint: '如果你要看的漫画是 .zip 文件，请确认选中的是那一行。',
                action: true
            });
            return;
        }
        if (!filePath) {
            updateHeader(baseName, 'Eagle 没有返回本地文件路径');
            showState({
                kind: 'error',
                icon: '#i-warning',
                title: '找不到这个 ZIP 的本地文件',
                message: 'Eagle 没有返回当前条目的文件路径，无法读取内容。请确认这个资源仍在资源库中。',
                action: true
            });
            return;
        }

        await openArchiveForItem(item, filePath, baseName, seq);
    }

    async function openArchiveForItem(item, filePath, fileName, seq) {
        updateHeader(fileName, '正在建立页面目录…', filePath);
        showState({
            kind: 'loading',
            title: '正在打开 ZIP 漫画…',
            message: fileName,
            icon: '#i-zip'
        });

        let archive = null;
        let pages = [];
        try {
            archive = await ZipArchive.open(filePath);
            if (seq !== state.loadSeq) {
                await archive.close();
                return;
            }
            pages = selectPages(archive.entries);
            if (pages.some((entry) => entry.encrypted)) {
                throw new ZipError('ENCRYPTED', '这个 ZIP 包含加密的页面');
            }
            if (pages.length === 0) {
                throw new ZipError('NO_IMAGES', '这个 ZIP 里没有找到支持的图片');
            }
        } catch (err) {
            if (archive) {
                try { await archive.close(); } catch (closeErr) { /* ignore */ }
            }
            if (seq !== state.loadSeq) return;
            showOpenError(err, fileName, filePath);
            return;
        }

        // 成功：把新 ZIP 交给阅读器。
        const id = bookIdFor(item, filePath);
        const saved = state.progressData.books[id];
        let target = 0;
        let adjusted = false;
        if (saved && Number.isInteger(saved.page)) {
            target = Math.max(0, Math.min(saved.page, pages.length - 1));
            adjusted = target !== saved.page;
        }

        state.archive = archive;
        state.pages = pages;
        state.item = item;
        state.current = target;
        state.session++;

        updateHeader(fileName, 'ZIP 漫画 · 共 ' + pages.length + ' 页', filePath);
        showReader();
        updateNav();
        setFit(state.fit);
        saveCurrentProgress();
        displayPage(target);

        if (adjusted) {
            showToast('上次阅读到第 ' + (saved.page + 1) + ' 页，但本 ZIP 只有 ' + pages.length + ' 页，已调整到第 ' + (target + 1) + ' 页。');
        }
    }

    function errorDetail(err) {
        if (!err) return '';
        return err.message ? String(err.message) : String(err);
    }

    function showOpenError(err, fileName, filePath) {
        invalidateReader();
        console.error('[ZIP Reader] 打开 ZIP 失败', err);
        const code = err && err.code ? err.code : '';
        let title = '打开 ZIP 时出现问题';
        let message = '读取失败：' + errorDetail(err);
        let icon = '#i-warning';
        let hint = '请确认这个 ZIP 能够在压缩软件中正常打开，然后再试。';

        if (code === 'ENCRYPTED') {
            title = '这个 ZIP 已加密';
            message = '首版暂不支持需要密码或包含加密内容的 ZIP。请使用未加密的 ZIP 漫画。';
            icon = '#i-lock';
            hint = '';
        } else if (code === 'MULTI_DISK') {
            title = '暂不支持分卷 ZIP';
            message = '这个 ZIP 被分成了多个文件。请先把它合并成一个普通的未加密 ZIP。';
            icon = '#i-zip';
            hint = '';
        } else if (code === 'NO_IMAGES') {
            title = '没有找到可显示的漫画图片';
            message = '这个 ZIP 里没有找到 JPG、JPEG、PNG 或 WebP 图片。请确认你选中的是漫画压缩包，并且图片不是放在子压缩包里。';
            icon = '#i-empty';
            hint = '当前版本会把 ZIP 内各级文件夹中的支持图片都计入页面。';
        } else if (code === 'FILE_NOT_FOUND') {
            title = '找不到这个 ZIP 文件';
            message = '它可能已经被移动、重命名或删除。请确认 Eagle 中的这个资源仍然存在，或者重新导入后再试。';
            hint = filePath || '';
        } else if (code === 'FILE_ACCESS') {
            title = '没有权限读取这个 ZIP';
            message = '请检查文件是否被占用，以及 Eagle 是否有权限读取这个位置。';
            hint = filePath || '';
        } else if (code === 'RESOURCE_LIMIT') {
            title = '这个 ZIP 超出当前安全上限';
            message = errorDetail(err) + '。为避免占用过多内存，阅读器已停止读取。';
            hint = '这是首版的安全限制，不是 ZIP 损坏。';
        } else if (code === 'INVALID_ZIP' || code === 'TRUNCATED') {
            title = '这个 ZIP 无法读取';
            message = 'ZIP 文件可能已经损坏或没有下载完整，没有找到有效的中央目录。请用压缩软件检查文件能否正常打开。';
        } else if (code === 'FILE_READ_FAILED') {
            title = '读取 ZIP 文件失败';
            message = '读取文件时发生了错误，请确认文件没有被其他程序独占或占用，然后再试。';
        }

        updateHeader(fileName || '无法打开 ZIP', '无法打开这个 ZIP', filePath);
        showState({
            kind: 'error',
            icon,
            title,
            message,
            hint: hint || undefined,
            action: true
        });
    }

    // ------------------------------------------------------------------------
    // 页面读取、显示和翻页
    // ------------------------------------------------------------------------

    function getPageUrl(index) {
        const archive = state.archive;
        const cache = state.pageCache;
        const promises = state.pagePromises;
        if (cache.has(index)) return Promise.resolve(cache.get(index).url);
        if (promises.has(index)) return promises.get(index);
        const page = state.pages[index];
        if (!archive || !page) return Promise.reject(new ZipError('STALE', '没有可读取的页面'));

        const promise = (async function () {
            const bytes = await archive.readPage(page);
            if (state.archive !== archive) throw new ZipError('STALE', '漫画已切换');
            const blob = new Blob(
                [new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)],
                { type: mimeTypeForName(page.name) }
            );
            const url = URL.createObjectURL(blob);
            if (state.archive !== archive) {
                URL.revokeObjectURL(url);
                throw new ZipError('STALE', '漫画已切换');
            }
            cache.set(index, { url });
            return url;
        })();

        promises.set(index, promise);
        promise.then(
            () => {
                if (promises.get(index) === promise) promises.delete(index);
                if (state.archive === archive) prunePageCache();
            },
            () => {
                if (promises.get(index) === promise) promises.delete(index);
                if (state.archive === archive) prunePageCache();
            }
        );
        return promise;
    }

    function prunePageCache() {
        if (!state.archive) return;
        const keep = new Set([state.current - 1, state.current, state.current + 1]);
        for (const [index, entry] of state.pageCache) {
            if (!keep.has(index)) {
                state.pageCache.delete(index);
                try { URL.revokeObjectURL(entry.url); } catch (err) { /* ignore */ }
            }
        }
    }

    function preloadAround(index, archive) {
        [index + 1, index - 1].forEach((neighbor) => {
            if (archive !== state.archive || neighbor < 0 || neighbor >= state.pages.length) return;
            if (state.pageCache.has(neighbor) || state.pagePromises.has(neighbor)) return;
            getPageUrl(neighbor)
                .then(() => { if (state.archive === archive) prunePageCache(); })
                .catch(() => { /* 预加载失败不打扰当前阅读，真正翻到那一页时再处理 */ });
        });
    }

    function decodeWithImageElement(url) {
        const img = els.pageImage;
        img.src = url;
        if (typeof img.decode === 'function') return img.decode();
        return new Promise((resolve, reject) => {
            const onLoad = () => { cleanup(); resolve(); };
            const onError = () => { cleanup(); reject(new Error('图片解码失败')); };
            const cleanup = () => {
                img.removeEventListener('load', onLoad);
                img.removeEventListener('error', onError);
            };
            img.addEventListener('load', onLoad, { once: true });
            img.addEventListener('error', onError, { once: true });
        });
    }

    async function displayPage(index, options) {
        if (!state.archive || index < 0 || index >= state.pages.length) return;
        const scrollEdge = options && options.scrollEdge === 'bottom' ? 'bottom' : 'top';
        const fitEpochAtStart = state.fitEpoch;
        const archive = state.archive;
        const token = ++state.displayToken;
        const changed = index !== state.current;
        state.current = index;
        const page = state.pages[index];

        // 新页从顶部开始时立刻归位，让加载提示留在可视区域内；从上一页向上翻时，
        // 等内容解码完再定位到底部，避免在旧页高度上计算滚动位置。
        els.stage.scrollLeft = 0;
        if (scrollEdge === 'top') els.stage.scrollTop = 0;
        els.pageLoadingText.textContent = '正在加载第 ' + (index + 1) + ' 页…';
        els.pageLoading.hidden = false;
        els.pageError.hidden = true;
        els.pageImage.classList.remove('is-ready');
        updateNav();
        if (changed) saveCurrentProgress();

        try {
            const url = await getPageUrl(index);
            if (token !== state.displayToken || archive !== state.archive) return;
            try {
                await decodeWithImageElement(url);
            } catch (decodeErr) {
                if (token !== state.displayToken || archive !== state.archive) return;
                throw new ZipError('IMAGE_DECODE_FAILED', '图片解码失败', decodeErr);
            }
            if (token !== state.displayToken || archive !== state.archive) return;

            els.pageImage.classList.add('is-ready');
            els.pageLoading.hidden = true;
            els.pageError.hidden = true;
            // 先按当前显示比例与缩放倍率计算图片尺寸，再定位新的滚动位置。
            applyPageLayout(null);
            // 滚轮向上翻页时把上一页定位到底部；若加载期间用户切换了显示比例，
            // 则以「切换显示比例会回到当前页顶部」为准，避免迟到的加载结果覆盖该重置。
            const landAtBottom = scrollEdge === 'bottom' && fitEpochAtStart === state.fitEpoch;
            els.stage.scrollLeft = 0;
            els.stage.scrollTop = landAtBottom ? els.stage.scrollHeight : 0;
            preloadAround(index, archive);
            prunePageCache();
        } catch (err) {
            if (token !== state.displayToken || archive !== state.archive) return;
            if (err && err.code === 'STALE') return;
            showPageError(err, page);
        }
    }

    function describePageError(err, page) {
        const code = err && err.code ? err.code : '';
        let message;
        if (code === 'ENCRYPTED') {
            message = '这一页是加密的，首版暂不支持读取。';
        } else if (code === 'UNSUPPORTED_METHOD') {
            message = '这一页使用了不支持的 ZIP 压缩方式，无法显示。';
        } else if (code === 'RESOURCE_LIMIT') {
            message = errorDetail(err) + '。';
        } else if (code === 'DECOMPRESS_FAILED') {
            message = '这一页在解压时失败，图片数据可能已损坏。';
        } else if (code === 'CRC_MISMATCH') {
            message = '这一页没有通过数据校验，图片可能已损坏。';
        } else if (code === 'INVALID_ZIP' || code === 'TRUNCATED') {
            message = '这一页的数据不完整或格式无效。';
        } else if (code === 'IMAGE_DECODE_FAILED') {
            message = '图片数据存在，但浏览器无法解码它。可能是图片文件损坏，或者是当前 Eagle 版本不支持的图片编码。';
        } else if (code === 'FILE_NOT_FOUND' || code === 'FILE_ACCESS' || code === 'FILE_READ_FAILED') {
            message = '读取这一页时无法访问 ZIP 文件，它可能已经被移动或删除。';
        } else {
            message = '读取这一页时出错：' + errorDetail(err);
        }
        return message + '（' + page.name + '）';
    }

    function showPageError(err, page) {
        els.pageLoading.hidden = true;
        els.pageImage.classList.remove('is-ready');
        els.pageError.hidden = false;
        els.pageErrorText.textContent = describePageError(err, page);
        console.warn('[ZIP Reader] 页面显示失败', page && page.name, err);
    }

    function goToPage(index, options) {
        if (!state.archive || !state.pages.length) return;
        if (!Number.isInteger(index) || index < 0 || index >= state.pages.length) return;
        if (!options || options.resetWheel !== false) state.wheelGate.reset();
        displayPage(index, options);
    }

    function goRelative(delta, options) {
        if (!state.archive || state.current < 0) return;
        goToPage(state.current + delta, options);
    }

    // 当前页超出阅读区时允许滚轮先滚动页面：适合宽度下的长页、以及两种模式下放大后的页面。
    // 页面完全放得下时，把滚动量交给翻页判定。
    function canScrollStage(direction) {
        if (!els.pageError.hidden) return false;
        const stage = els.stage;
        // 用图片自身的实际位置判断是否真的超出阅读区。不能只看图片高度：
        // 适合整页有 16px 上下留白、可能出现横向滚动条，图片高度略小于阅读区时
        // 仍可能溢出几像素；适合宽度则有 28px 底部留白，图片完整可见时也不应滚动。
        const imageRect = els.pageImage.getBoundingClientRect();
        const stageRect = stage.getBoundingClientRect();
        const viewportBottom = stageRect.top + stage.clientHeight;
        const imageOverflows = imageRect.height > 0 &&
            (imageRect.top < stageRect.top - 1 || imageRect.bottom > viewportBottom + 1);
        if (!imageOverflows) return false;
        const maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);
        if (maxScroll <= 1) return false;
        return direction > 0
            ? stage.scrollTop < maxScroll - 1
            : stage.scrollTop > 1;
    }

    function handleStageWheel(event) {
        if (!state.archive || state.current < 0 || els.reader.hidden) return;
        if (event.defaultPrevented) return;
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        if (Math.abs(event.deltaY) < 0.5) return;
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;

        const direction = event.deltaY > 0 ? 1 : -1;
        if (!els.pageLoading.hidden) {
            // 当前页还在读取/解码/定位。此时 DOM 仍是旧页的滚动尺寸，
            // 先拦住滚轮，等新页落地后再按新页的 scrollTop / scrollHeight 判定。
            event.preventDefault();
            return;
        }
        const scrollable = canScrollStage(direction);
        const target = state.current + direction;
        const hasTarget = target >= 0 && target < state.pages.length;

        const turn = state.wheelGate.feed({
            deltaY: event.deltaY,
            deltaMode: event.deltaMode,
            pageHeight: els.stage.clientHeight,
            allowTurn: !scrollable && hasTarget
        });

        if (scrollable) {
            // 正常情况下交给浏览器原生滚动。但刚翻页的同一手势（触控板惯性）不能
            // 接着把新页滚走，否则新页就不是从顶部（或前一页底部）开始阅读。
            if (state.wheelGate.isGestureFlipped()) event.preventDefault();
            return;
        }
        event.preventDefault();
        if (!turn) return;
        goRelative(turn, {
            resetWheel: false,
            scrollEdge: turn > 0 ? 'top' : 'bottom'
        });
    }

    function submitPageJump() {
        if (!state.archive || !state.pages.length) return;
        const raw = els.pageInput.value.trim();
        const total = state.pages.length;
        const number = /^\d+$/.test(raw) ? Number(raw) : NaN;
        if (!Number.isInteger(number) || number < 1 || number > total) {
            els.pageInput.setAttribute('aria-invalid', 'true');
            els.pageInput.focus();
            els.pageInput.select();
            showToast('请输入 1 到 ' + total + ' 之间的页码。');
            return;
        }
        els.pageInput.removeAttribute('aria-invalid');
        goToPage(number - 1);
        els.pageInput.blur();
    }

    function retryCurrentPage() {
        if (!state.archive || state.current < 0) return;
        const index = state.current;
        const cached = state.pageCache.get(index);
        if (cached) {
            state.pageCache.delete(index);
            try { URL.revokeObjectURL(cached.url); } catch (err) { /* ignore */ }
        }
        state.pagePromises.delete(index);
        els.pageError.hidden = true;
        displayPage(index);
    }

    function restartReading() {
        if (!state.archive || !state.pages.length) return;
        state.wheelGate.reset();
        if (state.current === 0) {
            els.stage.scrollTop = 0;
            els.stage.scrollLeft = 0;
            saveCurrentProgress();
        } else {
            goToPage(0);
        }
        showToast('已回到第 1 页，并重置了这本漫画的阅读进度。');
    }

    // ------------------------------------------------------------------------
    // 事件绑定
    // ------------------------------------------------------------------------

    function bindUi() {
        els.reloadSelectionBtn.addEventListener('click', () => { loadSelectedItem(); });
        els.stateAction.addEventListener('click', () => { loadSelectedItem(); });
        els.prevBtn.addEventListener('click', () => { goRelative(-1); });
        els.nextBtn.addEventListener('click', () => { goRelative(1); });
        els.fitContainBtn.addEventListener('click', () => { setFit('contain'); });
        els.fitWidthBtn.addEventListener('click', () => { setFit('width'); });
        els.zoomOutBtn.addEventListener('click', () => {
            setZoom(applyStepZoom(state.zoom, -1), { anchor: null });
        });
        els.zoomResetBtn.addEventListener('click', () => {
            setZoom(1, { anchor: null });
        });
        els.zoomInBtn.addEventListener('click', () => {
            setZoom(applyStepZoom(state.zoom, 1), { anchor: null });
        });
        els.restartBtn.addEventListener('click', () => { restartReading(); });
        els.fullscreenBtn.addEventListener('click', () => { toggleFullscreen(); });
        els.pageForm.addEventListener('submit', (event) => {
            event.preventDefault();
            submitPageJump();
        });
        els.pageInput.addEventListener('focus', () => { els.pageInput.select(); });
        els.pageInput.addEventListener('input', () => { els.pageInput.removeAttribute('aria-invalid'); });
        els.retryPageBtn.addEventListener('click', () => { retryCurrentPage(); });
        els.pageImage.addEventListener('dragstart', (event) => { event.preventDefault(); });
        els.stage.addEventListener('wheel', handleStageWheel, { passive: false });
        window.addEventListener('wheel', handleZoomWheel, { passive: false });
        window.addEventListener('resize', handleWindowResize);
        if (typeof ResizeObserver === 'function') {
            stageResizeObserver = new ResizeObserver(handleWindowResize);
            stageResizeObserver.observe(els.stage);
        }

        document.addEventListener('keydown', (event) => {
            if (!state.archive || els.reader.hidden) return;
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            const target = event.target;
            const tag = target && target.tagName ? target.tagName : '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable)) return;

            let handled = true;
            if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
                goRelative(-1);
            } else if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
                goRelative(1);
            } else if (event.key === 'Home') {
                goToPage(0);
            } else if (event.key === 'End') {
                goToPage(state.pages.length - 1);
            } else if (event.key === 'f' || event.key === 'F') {
                toggleFullscreen();
            } else if (event.key === 'Escape') {
                exitFullscreenIfNeeded();
            } else {
                handled = false;
            }
            if (handled) event.preventDefault();
        });

        window.addEventListener('beforeunload', () => { persistProgress(); });
    }

    function initEagleHandlers() {
        if (typeof eagle === 'undefined' || !eagle) {
            updateHeader('需要在 Eagle 中运行', '无法连接 Eagle 插件 API');
            showState({
                kind: 'error',
                icon: '#i-warning',
                title: '请在 Eagle 中打开这个插件',
                message: '当前页面没有连接到 Eagle 的插件环境，无法读取选中的 ZIP 文件。'
            });
            return;
        }

        eagle.onThemeChanged((theme) => { applyTheme(theme); });

        eagle.onPluginCreate(async () => {
            if (state.initialized || state.initializing) return;
            state.initializing = true;
            try {
                applyTheme(eagle.app.theme);
                await initProgress();
                state.initialized = true;
            } catch (err) {
                console.error('[ZIP Reader] 初始化失败', err);
                state.initializing = false;
                updateHeader('插件初始化失败', '无法启动阅读器');
                showState({
                    kind: 'error',
                    icon: '#i-warning',
                    title: '阅读器初始化失败',
                    message: '没有成功启动 ZIP 阅读器。请重新打开插件后再试。',
                    hint: errorDetail(err),
                    action: true
                });
                return;
            }
            state.initializing = false;
            // Eagle 在窗口第一次建立后会连续发送 plugin-create 与 plugin-run。
            // 这里直接读取一次；紧接着的第一次 plugin-run 会在 initializing 阶段被忽略。
            loadSelectedItem();
        });

        eagle.onPluginRun(() => {
            if (state.initializing || !state.initialized) return;
            loadSelectedItem();
        });
    }

    bindUi();
    applyTheme(typeof eagle !== 'undefined' && eagle.app ? eagle.app.theme : 'DARK');
    initEagleHandlers();
})();
