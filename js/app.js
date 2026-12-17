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
        isAtZoomLimit,
        DEFAULT_OPTIONS: ZOOM_OPTIONS
    } = window.ZoomControlKit;
    const {
        findPageAtOffset,
        findTopPage,
        findVisibleRange,
        buildPreloadPlan,
        scaleMetrics,
        updatePageHeight,
        clampIndex
    } = window.ContinuousScrollKit;
    const { parseImageDimensions } = window.ImageSizeKit;
    const {
        resolveSpread,
        spreadAt,
        computeSpreadGeometry,
        DEFAULT_PAGE_GUTTER
    } = window.SpreadLayoutKit;
    const PageQualityKit = window.PageQualityKit;

    const $ = (id) => document.getElementById(id);
    const els = {
        bookName: $('bookName'),
        bookSub: $('bookSub'),
        reloadSelectionBtn: $('reloadSelectionBtn'),
        fitContainBtn: $('fitContainBtn'),
        fitDoubleBtn: $('fitDoubleBtn'),
        fitWidthBtn: $('fitWidthBtn'),
        firstPageSingleBtn: $('firstPageSingleBtn'),
        zoomOutBtn: $('zoomOutBtn'),
        zoomResetBtn: $('zoomResetBtn'),
        zoomInBtn: $('zoomInBtn'),
        restartBtn: $('restartBtn'),
        fullscreenBtn: $('fullscreenBtn'),
        fullscreenIcon: $('fullscreenIcon'),
        fullscreenLabel: $('fullscreenLabel'),
        reader: $('reader'),
        stage: $('stage'),
        feed: $('feed'),
        viewport: $('viewport'),
        pageImage: $('pageImage'),
        spread: $('spread'),
        spreadSideA: $('spreadSideA'),
        spreadSideB: $('spreadSideB'),
        spreadImageA: $('spreadImageA'),
        spreadImageB: $('spreadImageB'),
        spreadErrorA: $('spreadErrorA'),
        spreadErrorB: $('spreadErrorB'),
        spreadErrorTextA: $('spreadErrorTextA'),
        spreadErrorTextB: $('spreadErrorTextB'),
        spreadRetryA: $('spreadRetryA'),
        spreadRetryB: $('spreadRetryB'),
        pageLoading: $('pageLoading'),
        pageLoadingText: $('pageLoadingText'),
        pageError: $('pageError'),
        pageErrorTitle: $('pageErrorTitle'),
        pageErrorText: $('pageErrorText'),
        retryPageBtn: $('retryPageBtn'),
        retryPageLabel: $('retryPageLabel'),
        prevBtn: $('prevBtn'),
        prevLabel: $('prevLabel'),
        nextBtn: $('nextBtn'),
        nextLabel: $('nextLabel'),
        pageForm: $('pageForm'),
        pageInput: $('pageInput'),
        pageRange: $('pageRange'),
        totalPages: $('totalPages'),
        pageFileMeta: $('pageFileMeta'),
        qualityActions: $('qualityActions'),
        currentOriginalBtn: $('currentOriginalBtn'),
        allOriginalBtn: $('allOriginalBtn'),
        stateView: $('stateView'),
        stateIcon: $('stateIcon'),
        stateIconUse: $('stateIconUse'),
        stateTitle: $('stateTitle'),
        stateMessage: $('stateMessage'),
        stateAction: $('stateAction'),
        stateActionLabel: $('stateActionLabel'),
        stateHint: $('stateHint'),
        toast: $('toast'),
        hintPaged: $('hintPaged'),
        hintDouble: $('hintDouble'),
        hintContinuous: $('hintContinuous')
    };

    const spreadSideEls = [
        {
            frame: els.spreadSideA,
            img: els.spreadImageA,
            imageId: 'spreadImageA',
            error: els.spreadErrorA,
            text: els.spreadErrorTextA,
            retry: els.spreadRetryA
        },
        {
            frame: els.spreadSideB,
            img: els.spreadImageB,
            imageId: 'spreadImageB',
            error: els.spreadErrorB,
            text: els.spreadErrorTextB,
            retry: els.spreadRetryB
        }
    ];
    const dormantSpreadImages = [els.spreadImageA, els.spreadImageB];
    // displayPage 会复用 pageWarm 中已经解码好的 <img> 节点作为当前页，避免
    // 再为同一个 Blob URL 创建第二份原位图。进入连续模式时，这个节点会移入
    // feed 槽位，els.pageImage 暂时回到这个不显示的占位节点，避免导航栏等
    // 逻辑给 feed 里的图片写入当前页的 alt 或样式。
    const dormantPageImage = els.pageImage;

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
        firstPageSingle: false,
        // 仅用于「首页单开」反复切换时保持同一页可见，避免每次切换向后漂移；
        // 进入双页、换组、跳页、从头开始或换书时更新，切换本身不更新。
        toggleAnchor: -1,
        fitEpoch: 0,
        zoom: 1,
        wheelGate: createWheelTurnGate(),
        pageCache: new Map(),
        pagePromises: new Map(),
        pageReadErrors: new Map(),
        pageWarm: new Map(),
        pagePreview: new Map(),
        pageInfo: new Map(),
        warmImages: new WeakSet(),
        currentOriginalPages: new Set(),
        allOriginal: false,
        previewFallback: new Set(),
        qualityJob: 0,
        feedQualityRunning: false,
        feedQualityJob: 0,
        feedQualityPriority: new Set(),
        qualityUiKey: '',
        cacheEpoch: 0,
        warmEpoch: 0,
        warmPlan: null,
        warmPlanAnchor: -1,
        warmPlanDirection: 1,
        warmScanCursor: 0,
        warmPumpToken: 0,
        warmPumpRunning: false,
        warmDirection: 1,
        pageBusy: false,
        feed: null,
        feedEpoch: 0,
        feedPreparing: false,
        spreadView: null,
        spreadEpoch: 0,
        // 连续 Ctrl + 滚轮缩放时保留同一锚点。浏览器在 DPR 1 下会把 scrollTop
        // 取整；若每次事件都从被取整后的位置重新捕获锚点，1px 级别的小步进
        // 会让滚动量一直卡在同一个整数上。按手势保留锚点可让目标累计推进。
        zoomGesture: null,
        progressFile: null,
        progressData: { version: 1, books: {} },
        progressDirty: false,
        progressWriting: false,
        progressTimer: null,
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
        const count = state.pages.length;
        const hasPages = Boolean(state.archive && count && state.current >= 0 && state.current < count);
        const double = isDoubleMode();
        const spread = hasPages && double
            ? resolveSpread(count, state.current, state.firstPageSingle)
            : null;
        const displayIndex = spread ? spread.start : state.current;
        const startNumber = displayIndex + 1;
        const endNumber = spread ? spread.end + 1 : startNumber;

        els.totalPages.textContent = hasPages ? String(count) : '0';
        els.pageInput.value = hasPages ? String(startNumber) : '';
        els.pageInput.disabled = !hasPages;
        els.pageInput.removeAttribute('aria-invalid');
        els.pageRange.hidden = !spread || spread.end === spread.start;
        els.pageRange.textContent = spread && spread.end > spread.start ? '–' + endNumber : '';

        if (hasPages && spread) {
            const firstSpread = resolveSpread(count, 0, state.firstPageSingle);
            const lastSpread = resolveSpread(count, count - 1, state.firstPageSingle);
            els.prevBtn.disabled = !firstSpread || spread.index <= firstSpread.index;
            els.nextBtn.disabled = !lastSpread || spread.index >= lastSpread.index;
        } else {
            els.prevBtn.disabled = !hasPages || state.current <= 0;
            els.nextBtn.disabled = !hasPages || state.current >= count - 1;
        }
        els.restartBtn.disabled = !hasPages;
        els.fitContainBtn.disabled = !hasPages;
        els.fitDoubleBtn.disabled = !hasPages;
        els.fitWidthBtn.disabled = !hasPages;
        els.firstPageSingleBtn.disabled = !hasPages || !double || count < 2;

        let pageNames = '';
        if (hasPages && spread) {
            pageNames = spread.pages.map((index) => state.pages[index].name).join(' · ');
        } else if (hasPages) {
            pageNames = state.pages[state.current].name;
        }
        els.pageFileMeta.textContent = pageNames;
        els.pageFileMeta.title = pageNames ? 'ZIP 内路径：' + pageNames : '';
        els.pageImage.alt = hasPages && !double ? state.pages[state.current].name : '';

        spreadSideEls.forEach((side, sideIndex) => {
            const pageIndex = spread ? spread.pages[sideIndex] : undefined;
            side.img.alt = pageIndex === undefined
                ? ''
                : '第 ' + (pageIndex + 1) + ' 页：' + state.pages[pageIndex].name;
        });

        if (spread) {
            els.spread.setAttribute(
                'aria-label',
                '双页跨页：第 ' + startNumber + (endNumber > startNumber ? '–' + endNumber : '') + ' 页'
            );
            els.pageInput.setAttribute('aria-label', '当前双页起始页码');
            els.pageInput.title = endNumber > startNumber
                ? '当前双页：第 ' + startNumber + '–' + endNumber + ' 页；输入任意一页的页码可跳到该组'
                : '当前页：第 ' + startNumber + ' 页';
        } else {
            els.spread.setAttribute('aria-label', '双页跨页');
            els.pageInput.setAttribute('aria-label', '当前页码');
            els.pageInput.title = '';
        }
        updateZoomUi();
        updateQualityUi();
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
        els.zoomOutBtn.disabled = !hasPages || isAtZoomLimit(state.zoom, -1);
        els.zoomInBtn.disabled = !hasPages || isAtZoomLimit(state.zoom, 1);
    }

    // 「连续」模式沿用内部的 fit='width' 标识：页面基准宽度仍按阅读区宽度适配，
    // 但所有页面上下拼接成一条连续滚动列表。
    function isContinuousMode() {
        return state.fit === 'width';
    }

    function isDoubleMode() {
        return state.fit === 'double';
    }

    function isFeedReady() {
        return Boolean(isContinuousMode() && state.feed && state.feed.alive && !state.feedPreparing);
    }

    function updateFitUi() {
        const continuous = isContinuousMode();
        const double = isDoubleMode();
        const hasPages = Boolean(state.archive && state.pages.length && state.current >= 0);
        els.stage.setAttribute('data-fit', state.fit);
        els.stage.setAttribute(
            'aria-label',
            double
                ? '漫画阅读区，双页模式，支持滚轮翻组翻页与 Ctrl + 滚轮缩放'
                : '漫画阅读区，支持滚轮滚动或翻页与 Ctrl + 滚轮缩放'
        );
        els.fitContainBtn.classList.toggle('is-active', state.fit === 'contain');
        els.fitDoubleBtn.classList.toggle('is-active', double);
        els.fitWidthBtn.classList.toggle('is-active', continuous);
        els.fitContainBtn.setAttribute('aria-pressed', String(state.fit === 'contain'));
        els.fitDoubleBtn.setAttribute('aria-pressed', String(double));
        els.fitWidthBtn.setAttribute('aria-pressed', String(continuous));
        els.hintPaged.hidden = state.fit !== 'contain';
        els.hintDouble.hidden = !double;
        els.hintContinuous.hidden = !continuous;

        els.firstPageSingleBtn.hidden = !double;
        els.firstPageSingleBtn.classList.toggle('is-active', state.firstPageSingle);
        els.firstPageSingleBtn.setAttribute('aria-pressed', String(state.firstPageSingle));
        els.firstPageSingleBtn.disabled = !hasPages || !double || state.pages.length < 2;
        els.firstPageSingleBtn.title = state.firstPageSingle
            ? '首页占双页（首页单开已开启）：第 1 页占满双页，从第 2 页起两页一组（点击关闭）'
            : '首页占双页：首页单独占满一屏（首页单开），从第 2 页起两页一组';
        els.firstPageSingleBtn.setAttribute(
            'aria-label',
            (state.firstPageSingle ? '首页单开已开启：' : '首页单开：') +
            '首页占双页，首页单独占满双页，从第 2 页起两页一组'
        );

        els.prevLabel.textContent = double ? '上一组' : '上一页';
        els.nextLabel.textContent = double ? '下一组' : '下一页';
        els.prevBtn.title = double ? '上一组双页（← / PageUp）' : '上一页（← / PageUp）';
        els.nextBtn.title = double ? '下一组双页（→ / PageDown / 空格）' : '下一页（→ / PageDown / 空格）';
    }

    function setFit(mode) {
        if (mode !== 'contain' && mode !== 'double' && mode !== 'width') return;
        if (!state.archive || state.current < 0) return;
        const previous = state.fit;
        const modeChanged = previous !== mode;
        const previousZoom = state.zoom;
        state.fitEpoch += 1;
        state.zoom = 1;
        state.zoomGesture = null;
        state.wheelGate.reset();
        state.pageBusy = false;
        if (modeChanged) {
            // 「当前图为原图」只属于刚离开的那一屏；换模式后回到自动压缩。
            state.currentOriginalPages.clear();
            state.qualityJob += 1;
        }

        if (mode === 'width') {
            state.fit = 'width';
            state.toggleAnchor = -1;
            updateFitUi();
            updateZoomUi();
            if (previous === 'width' && isFeedReady()) {
                // 再次点击「连续」：只重置缩放与当前页位置，不重新测量整本书。
                if (els.feed) els.feed.style.setProperty('--feed-zoom', '1');
                const feed = state.feed;
                if (feed) {
                    feed.metrics = scaleMetrics(feed.metrics, 1 / previousZoom) || feed.metrics;
                    scrollToFeedPage(feed, state.current, { save: false });
                }
                return;
            }
            if (previous === 'width' && state.feedPreparing) {
                // 准备过程按最新 state.zoom / state.current 落地。
                return;
            }
            state.displayToken += 1;
            clearSpreadView();
            beginContinuousFeed(state.current);
            return;
        }

        if (mode === 'double') {
            state.fit = 'double';
            updateFitUi();
            updateZoomUi();
            if (previous === 'double') {
                // 再次点击「双页」：重置缩放并回到当前组顶部，不重新读取页面。
                state.toggleAnchor = state.current;
                if (isSpreadReady()) {
                    applySpreadLayout(null);
                    els.stage.scrollLeft = 0;
                    els.stage.scrollTop = 0;
                }
                return;
            }

            if (previous === 'width') {
                abortContinuousFeed({ resetCache: false });
            }
            state.toggleAnchor = state.current;
            state.displayToken += 1;
            clearSpreadView();
            els.feed.hidden = true;
            els.viewport.hidden = false;
            // 整页图节点可能来自预热缓存；进入双页时解除当前页身份并移出视口，
            // 不撤销 src（它仍由 pageWarm / pagePreview 持有）。
            releasePageImageView();
            els.pageImage.hidden = true;
            els.pageLoading.hidden = true;
            els.pageError.hidden = true;
            resetPageErrorUi();
            els.stage.scrollLeft = 0;
            els.stage.scrollTop = 0;
            const resolved = resolveSpread(state.pages.length, state.current, state.firstPageSingle);
            if (resolved) displaySpread(resolved.index, { scrollEdge: 'top' });
            return;
        }

        // 「整页」；如果本来就在整页，只重置缩放并回到当前页顶部。
        state.fit = 'contain';
        state.toggleAnchor = -1;
        updateFitUi();
        updateZoomUi();
        if (previous === 'width') {
            state.displayToken += 1;
            clearSpreadView();
            abortContinuousFeed({ resetCache: false });
            els.feed.hidden = true;
            els.viewport.hidden = false;
            els.pageImage.hidden = false;
            els.pageLoading.hidden = true;
            els.pageError.hidden = true;
            resetPageErrorUi();
            els.stage.scrollTop = 0;
            els.stage.scrollLeft = 0;
            displayPage(state.current);
        } else if (previous === 'double') {
            state.displayToken += 1;
            clearSpreadView();
            els.feed.hidden = true;
            els.viewport.hidden = false;
            els.pageImage.hidden = false;
            els.pageLoading.hidden = true;
            els.pageError.hidden = true;
            resetPageErrorUi();
            els.stage.scrollTop = 0;
            els.stage.scrollLeft = 0;
            displayPage(state.current);
        } else {
            els.stage.scrollTop = 0;
            els.stage.scrollLeft = 0;
            if (isPageReady()) applyPageLayout(null);
            updateNav();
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
            !state.pageBusy &&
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
        const previousZoom = state.zoom;
        const opts = options || {};
        const continuous = isContinuousMode();
        const double = isDoubleMode();
        const applyNow = continuous ? isFeedReady() : (double ? isSpreadReady() : isPageReady());
        const wheelZoom = double && opts.wheel === true;
        let anchor = null;
        if (applyNow) {
            if (continuous) {
                anchor = captureFeedZoomAnchor(opts.anchor);
            } else if (double) {
                const now = performance.now();
                const pointer = opts.anchor && Number.isFinite(opts.anchor.clientX) && Number.isFinite(opts.anchor.clientY)
                    ? opts.anchor
                    : null;
                const session = wheelZoom ? state.zoomGesture : null;
                const sameView = Boolean(
                    session &&
                    session.view === state.spreadView &&
                    session.token === state.displayToken &&
                    session.stageWidth === els.stage.offsetWidth &&
                    session.stageHeight === els.stage.offsetHeight
                );
                const moved = Boolean(
                    sameView && pointer &&
                    (Math.abs(pointer.clientX - session.pointerX) > 2 ||
                        Math.abs(pointer.clientY - session.pointerY) > 2)
                );
                if (sameView && !moved && now - session.at <= 650) {
                    anchor = {
                        clientX: session.clientX,
                        clientY: session.clientY,
                        fx: session.fx,
                        fy: session.fy
                    };
                } else {
                    anchor = captureSpreadZoomAnchor(pointer);
                }
                if (wheelZoom && anchor) {
                    state.zoomGesture = {
                        view: state.spreadView,
                        token: state.displayToken,
                        stageWidth: els.stage.offsetWidth,
                        stageHeight: els.stage.offsetHeight,
                        pointerX: pointer ? pointer.clientX : null,
                        pointerY: pointer ? pointer.clientY : null,
                        clientX: anchor.clientX,
                        clientY: anchor.clientY,
                        fx: anchor.fx,
                        fy: anchor.fy,
                        at: now
                    };
                } else if (!wheelZoom) {
                    state.zoomGesture = null;
                } else {
                    state.zoomGesture = null;
                }
            } else {
                anchor = captureZoomAnchor(opts.anchor);
            }
        } else if (double) {
            state.zoomGesture = null;
        }
        state.zoom = target;
        state.wheelGate.reset();
        updateZoomUi();
        if (continuous) {
            if (els.feed) els.feed.style.setProperty('--feed-zoom', String(target));
            const feed = state.feed;
            if (applyNow && feed) {
                feed.navOverride = null;
                feed.metrics = scaleMetrics(feed.metrics, target / previousZoom) || feed.metrics;
                restoreFeedAnchor(feed, anchor);
                feed.lastScrollTop = els.stage.scrollTop;
                feed.lastMoveAt = 0;
                feed.velocity = 0;
                refreshFeedWindow(feed);
            }
        } else if (double) {
            if (applyNow) {
                applySpreadLayout(anchor);
                if (wheelZoom && state.zoomGesture) state.zoomGesture.at = performance.now();
            }
        } else if (applyNow) {
            applyPageLayout(anchor);
        }
        return true;
    }

    let resizeFrame = 0;
    function handleWindowResize() {
        if (resizeFrame) return;
        resizeFrame = requestAnimationFrame(() => {
            resizeFrame = 0;
            if (isContinuousMode()) {
                resizeContinuousFeed();
                return;
            }
            if (isDoubleMode()) {
                if (!isSpreadReady()) return;
                applySpreadLayout(null);
                return;
            }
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
        setZoom(next, { anchor: { clientX: event.clientX, clientY: event.clientY }, wheel: true });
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

    // 连续快滚时当前页可能每帧都变；把落盘合并成短时间内的最后一次。
    // 关闭 / 刷新窗口时走 immediate 路径，不等待这 120ms 防抖。
    function scheduleProgressWrite() {
        if (!state.progressFile || !state.progressDirty ||
            state.progressWriting || state.progressTimer) return;
        state.progressTimer = setTimeout(() => {
            state.progressTimer = null;
            flushProgress();
        }, 120);
    }

    function flushProgress() {
        if (!state.progressFile || state.progressWriting) return;
        if (state.progressTimer) {
            clearTimeout(state.progressTimer);
            state.progressTimer = null;
        }
        if (!state.progressDirty) return;
        state.progressDirty = false;
        state.progressWriting = true;
        const text = JSON.stringify(state.progressData);
        (async function () {
            try {
                await fs.promises.mkdir(path.dirname(state.progressFile), { recursive: true });
                await fs.promises.writeFile(state.progressFile, text, 'utf8');
            } catch (err) {
                console.warn('[ZIP Reader] 保存阅读进度失败', err);
            } finally {
                state.progressWriting = false;
                if (state.progressDirty) scheduleProgressWrite();
            }
        })();
    }

    function persistProgress(options) {
        if (!state.progressFile) return;
        state.progressDirty = true;
        if (options && options.immediate) {
            if (!state.progressWriting) flushProgress();
            return;
        }
        scheduleProgressWrite();
    }

    // ------------------------------------------------------------------------
    // 切换漫画 / 清理状态
    // ------------------------------------------------------------------------

    function revokeCache(cache) {
        for (const entry of cache.values()) {
            try { URL.revokeObjectURL(entry.url); } catch (err) { /* ignore */ }
        }
    }

    function resetPageCache() {
        state.cacheEpoch += 1;
        state.warmEpoch += 1;
        state.warmPumpToken += 1;
        state.qualityJob += 1;
        state.feedQualityRunning = false;
        state.feedQualityJob = state.qualityJob;
        state.feedQualityPriority = new Set();
        state.warmPumpRunning = false;
        state.warmPlan = null;
        state.warmPlanAnchor = -1;
        state.warmPlanDirection = 1;
        state.warmScanCursor = 0;
        state.currentOriginalPages = new Set();
        state.allOriginal = false;
        state.previewFallback = new Set();
        state.qualityUiKey = '';
        for (const entry of state.pageWarm.values()) {
            if (entry.img) entry.img.removeAttribute('src');
        }
        for (const entry of state.pagePreview.values()) {
            if (entry.img) entry.img.removeAttribute('src');
            if (entry.url) {
                try { URL.revokeObjectURL(entry.url); } catch (err) { /* ignore */ }
                entry.url = null;
            }
        }
        state.pageWarm = new Map();
        state.pagePreview = new Map();
        state.pageInfo = new Map();
        state.warmImages = new WeakSet();
        const oldCache = state.pageCache;
        state.pageCache = new Map();
        state.pagePromises = new Map();
        state.pageReadErrors = new Map();
        revokeCache(oldCache);
    }

    function invalidateReader() {
        state.session++;
        state.displayToken++;
        state.pageBusy = false;
        state.warmDirection = 1;
        state.zoom = 1;
        state.wheelGate.reset();
        abortContinuousFeed({ resetCache: true });
        clearSpreadView();
        state.toggleAnchor = -1;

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
        resetPageErrorUi();
        els.pageImage.classList.remove('is-ready');
        els.pageImage.removeAttribute('src');
        els.pageImage.style.width = '';
        els.pageImage.style.height = '';
        els.pageImage.hidden = false;
        els.feed.hidden = true;
        els.viewport.hidden = false;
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
        const toggleAnchorTarget = target;
        if (isDoubleMode()) {
            const resolvedTarget = resolveSpread(pages.length, target, state.firstPageSingle);
            if (resolvedTarget) target = resolvedTarget.start;
        }

        state.archive = archive;
        state.pages = pages;
        state.item = item;
        state.current = target;
        state.toggleAnchor = isDoubleMode() ? (Number.isInteger(toggleAnchorTarget) ? toggleAnchorTarget : target) : -1;
        state.session++;
        state.zoom = 1;
        state.wheelGate.reset();
        state.fitEpoch += 1;
        state.displayToken += 1;
        abortContinuousFeed({ resetCache: true });
        clearSpreadView();

        updateHeader(fileName, 'ZIP 漫画 · 共 ' + pages.length + ' 页', filePath);
        showReader();
        updateFitUi();
        updateZoomUi();
        updateNav();
        saveCurrentProgress();
        if (isContinuousMode()) {
            beginContinuousFeed(target);
        } else if (isDoubleMode()) {
            els.feed.hidden = true;
            els.viewport.hidden = false;
            els.pageImage.hidden = true;
            els.pageImage.classList.remove('is-ready');
            els.pageImage.removeAttribute('src');
            els.pageLoading.hidden = true;
            els.pageError.hidden = true;
            resetPageErrorUi();
            els.stage.scrollLeft = 0;
            els.stage.scrollTop = 0;
            const resolved = resolveSpread(pages.length, target, state.firstPageSingle);
            if (resolved) displaySpread(resolved.index, { scrollEdge: 'top' });
        } else {
            clearSpreadView();
            els.feed.hidden = true;
            els.viewport.hidden = false;
            els.pageImage.hidden = false;
            els.pageLoading.hidden = true;
            els.pageError.hidden = true;
            els.stage.scrollLeft = 0;
            els.stage.scrollTop = 0;
            displayPage(target);
        }

        if (adjusted) {
            if (isDoubleMode()) {
                const spread = resolveSpread(pages.length, target, state.firstPageSingle);
                const range = spread && spread.end > spread.start
                    ? '第 ' + (spread.start + 1) + '–' + (spread.end + 1) + ' 页'
                    : '第 ' + (target + 1) + ' 页';
                showToast('上次阅读到第 ' + (saved.page + 1) + ' 页，但本 ZIP 只有 ' + pages.length + ' 页，已调整到' + range + '。');
            } else {
                showToast('上次阅读到第 ' + (saved.page + 1) + ' 页，但本 ZIP 只有 ' + pages.length + ' 页，已调整到第 ' + (target + 1) + ' 页。');
            }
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
        const cacheEpoch = state.cacheEpoch;
        if (cache.has(index)) return Promise.resolve(cache.get(index).url);
        if (promises.has(index)) return promises.get(index);
        const readError = state.pageReadErrors.get(index);
        if (readError) return Promise.reject(readError);
        const page = state.pages[index];
        if (!archive || !page) return Promise.reject(new ZipError('STALE', '没有可读取的页面'));

        const promise = (async function () {
            try {
                const bytes = await archive.readPage(page);
                if (state.archive !== archive || cacheEpoch !== state.cacheEpoch) {
                    throw new ZipError('STALE', '漫画已切换');
                }
                const blob = new Blob(
                    [new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)],
                    { type: mimeTypeForName(page.name) }
                );
                let dims = null;
                try {
                    dims = parseImageDimensions(bytes);
                } catch (err) {
                    dims = null;
                }
                const url = URL.createObjectURL(blob);
                if (state.archive !== archive || cacheEpoch !== state.cacheEpoch) {
                    URL.revokeObjectURL(url);
                    throw new ZipError('STALE', '漫画已切换');
                }
                state.pageReadErrors.delete(index);
                cache.set(index, { url, blob, dims: dims ? { width: dims.width, height: dims.height } : null });
                if (dims) state.pageInfo.set(index, { width: dims.width, height: dims.height });
                return url;
            } catch (err) {
                // 同一页的读取失败在本代次内缓存，避免“量尺寸 / 解码 / 重试”把
                // 损坏页反复读多遍；用户点重试或换页清缓存时会先 discard。
                if (state.archive === archive && cacheEpoch === state.cacheEpoch &&
                    err && err.code !== 'STALE') {
                    state.pageReadErrors.set(index, err);
                }
                throw err;
            }
        })();

        promises.set(index, promise);
        promise.then(
            () => {
                if (promises.get(index) === promise) promises.delete(index);
            },
            () => {
                if (promises.get(index) === promise) promises.delete(index);
            }
        );
        return promise;
    }

    // 0.7 起不再按“保留几页 / 最多几个并发”做窗口淘汰。每页在后台按阅读方向
    // 预先读入并解码一次；成功后 Blob URL 和已解码的 Image 一直保留到换书。
    // 这样翻页 / 快滚时不需要再做 ZIP 解压或整页解码，模式切换也不会丢缓存。
    function warmPage(index, options) {
        const existing = state.pageWarm.get(index);
        if (existing) {
            if (existing.status === 'error' && options && options.retryOnError) {
                // 解码可能因瞬时内存压力失败，不能让一个失败条目永久污染该页。
                // 只有调用方明确要求重试时才丢弃；后台泵不会无限重试损坏页。
                discardWarmPage(index);
            } else {
                return existing.promise;
            }
        }
        if (!state.archive || index < 0 || index >= state.pages.length) return Promise.resolve(null);

        const archive = state.archive;
        const cacheEpoch = state.cacheEpoch;
        const warmEpoch = state.warmEpoch;
        const img = new Image();
        img.decoding = 'async';
        img.draggable = false;
        img.dataset.quality = 'original';
        state.warmImages.add(img);
        const entry = {
            kind: 'original',
            img,
            url: null,
            status: 'loading',
            error: null,
            promise: null
        };
        state.pageWarm.set(index, entry);
        entry.promise = (async function () {
            try {
                const url = await getPageUrl(index);
                if (state.pageWarm.get(index) !== entry || archive !== state.archive ||
                    cacheEpoch !== state.cacheEpoch || warmEpoch !== state.warmEpoch) {
                    return entry;
                }
                entry.url = url;
                try {
                    await decodeImageElement(img, url);
                } catch (decodeErr) {
                    throw new ZipError('IMAGE_DECODE_FAILED', '图片解码失败', decodeErr);
                }
                if (state.pageWarm.get(index) !== entry || archive !== state.archive ||
                    cacheEpoch !== state.cacheEpoch || warmEpoch !== state.warmEpoch) {
                    img.removeAttribute('src');
                    return entry;
                }
                if (!(img.naturalWidth > 0) || !(img.naturalHeight > 0)) {
                    img.removeAttribute('src');
                    throw new ZipError('IMAGE_DECODE_FAILED', '图片解码失败');
                }
                state.pageInfo.set(index, {
                    width: img.naturalWidth,
                    height: img.naturalHeight
                });
                entry.status = 'ready';
            } catch (err) {
                if (state.pageWarm.get(index) === entry) {
                    img.removeAttribute('src');
                    entry.status = 'error';
                    entry.error = err;
                }
            }
            return entry;
        })();
        return entry.promise;
    }

    function ensurePageDims(index) {
        const known = state.pageInfo.get(index);
        if (known) return Promise.resolve(known);
        if (!state.archive || index < 0 || index >= state.pages.length) return Promise.resolve(null);
        const archive = state.archive;
        return (async function () {
            try {
                if (!state.pageCache.has(index)) await getPageUrl(index);
            } catch (err) {
                return null;
            }
            if (archive !== state.archive) return null;
            const cached = state.pageCache.get(index);
            const dims = cached && cached.dims;
            if (!dims || !(dims.width > 0) || !(dims.height > 0)) return null;
            state.pageInfo.set(index, { width: dims.width, height: dims.height });
            return state.pageInfo.get(index);
        })();
    }

    function shouldUseOriginalNow(index, dims) {
        const info = dims || state.pageInfo.get(index);
        return PageQualityKit.resolveVariant({
            width: info && info.width,
            height: info && info.height,
            allOriginal: state.allOriginal,
            currentOriginal: state.currentOriginalPages.has(index),
            previewUnavailable: state.previewFallback.has(index)
        }) === 'original';
    }

    function getPreferredDisplayEntry(index) {
        return shouldUseOriginalNow(index)
            ? state.pageWarm.get(index)
            : state.pagePreview.get(index);
    }

    function isPreviewTarget(index) {
        const info = state.pageInfo.get(index);
        if (!info || state.allOriginal || state.previewFallback.has(index)) return false;
        return PageQualityKit.resolveVariant({
            width: info.width,
            height: info.height
        }) === 'preview';
    }

    function getCurrentViewIndices() {
        if (!state.archive || state.current < 0 || state.current >= state.pages.length) return [];
        if (isDoubleMode()) {
            const spread = resolveSpread(state.pages.length, state.current, state.firstPageSingle);
            return spread ? spread.pages.slice() : [];
        }
        return [state.current];
    }

    function getCurrentPreviewTargets() {
        return getCurrentViewIndices().filter((index) => isPreviewTarget(index));
    }

    function updateQualityUi() {
        if (!els.currentOriginalBtn || !els.allOriginalBtn) return;
        const hasPages = Boolean(state.archive && state.pages.length && state.current >= 0);
        const targets = hasPages ? getCurrentPreviewTargets() : [];
        const allActive = hasPages && state.allOriginal;
        const spreadLoading = Boolean(
            isDoubleMode() && state.spreadView && state.spreadView.loading
        );
        const busy = !hasPages || state.feedPreparing || state.pageBusy || spreadLoading;
        const retryingSide = isDoubleMode() && state.spreadView && state.spreadView.retryingSide >= 0;
        const viewIndices = hasPages ? getCurrentViewIndices() : [];

        let currentLabel = '当前图为原图';
        let currentPressed = false;
        let currentDisabled = true;
        let currentTitle = '当前页本来就是原图，无需切换。';
        if (hasPages && allActive) {
            currentPressed = true;
            currentTitle = '已全部使用原图；点击「全部用压缩图」可恢复压缩预览。';
        } else if (hasPages && targets.length > 0) {
            const active = targets.every((index) => state.currentOriginalPages.has(index));
            if (active) {
                currentLabel = '当前图用压缩图';
                currentPressed = true;
                currentTitle = '当前页正在使用原图；点击恢复压缩图以释放内存。离开当前页也会自动恢复。';
            } else {
                currentTitle = '当前页正在使用压缩预览；点击只为当前页加载原图，离开当前页后恢复压缩图。';
            }
            currentDisabled = busy || retryingSide;
        } else if (hasPages && viewIndices.some((index) => state.previewFallback.has(index))) {
            currentTitle = '压缩预览不可用，当前页已自动使用原图。';
        }

        let allLabel = allActive ? '全部用压缩图' : '全部改为原图';
        let allTitle = allActive
            ? '所有页面恢复自动压缩：内存占用大的页面使用压缩图，小页面仍用原图。'
            : '所有页面都改为原图（包括后续翻页），会明显增加内存占用。';
        const allDisabled = !hasPages || busy || retryingSide;

        const mode = allActive ? 'all-original' : (currentPressed ? 'current-original' : 'auto');
        const key = [currentLabel, currentPressed, currentDisabled, currentTitle,
            allLabel, allTitle, allDisabled, mode].join('\u0001');
        if (key === state.qualityUiKey) return;
        state.qualityUiKey = key;

        els.currentOriginalBtn.textContent = currentLabel;
        els.currentOriginalBtn.setAttribute('aria-pressed', String(currentPressed));
        els.currentOriginalBtn.disabled = currentDisabled;
        els.currentOriginalBtn.title = currentTitle;
        els.currentOriginalBtn.setAttribute('aria-label', currentLabel + '：' + currentTitle);
        els.allOriginalBtn.textContent = allLabel;
        els.allOriginalBtn.setAttribute('aria-pressed', String(allActive));
        els.allOriginalBtn.disabled = allDisabled;
        els.allOriginalBtn.title = allTitle;
        els.allOriginalBtn.setAttribute('aria-label', allLabel + '：' + allTitle);
        if (els.qualityActions) els.qualityActions.dataset.mode = mode;
    }

    function discardPreviewPage(index) {
        const entry = state.pagePreview.get(index);
        if (!entry) return;
        state.pagePreview.delete(index);
        state.warmImages.delete(entry.img);
        if (entry.img) entry.img.removeAttribute('src');
        if (entry.url) {
            try { URL.revokeObjectURL(entry.url); } catch (err) { /* ignore */ }
            entry.url = null;
        }
    }

    function canvasToBlob(canvas, type, quality) {
        return new Promise((resolve, reject) => {
            try {
                canvas.toBlob((blob) => {
                    if (blob) resolve(blob);
                    else reject(new ZipError('IMAGE_DECODE_FAILED', '压缩预览生成失败'));
                }, type, quality);
            } catch (err) {
                reject(new ZipError('IMAGE_DECODE_FAILED', '压缩预览生成失败', err));
            }
        });
    }

    async function createPreviewBlob(blob, originalUrl, info) {
        const target = PageQualityKit.previewDimensions(info.width, info.height);
        if (!target) throw new ZipError('IMAGE_DECODE_FAILED', '无法计算压缩预览尺寸');
        let source = null;
        let sourceKind = '';
        if (typeof createImageBitmap === 'function') {
            const options = { resizeQuality: 'high' };
            if (target.width >= target.height) options.resizeWidth = target.width;
            else options.resizeHeight = target.height;
            try {
                source = await createImageBitmap(blob, options);
                sourceKind = 'bitmap';
            } catch (scaledErr) {
                // 某些图片或运行环境不支持按目标尺寸解码时，再尝试完整解码后缩放。
                try {
                    source = await createImageBitmap(blob);
                    sourceKind = 'bitmap';
                } catch (fullErr) {
                    source = null;
                }
            }
        }
        if (!source) {
            const image = new Image();
            image.decoding = 'async';
            image.draggable = false;
            try {
                await decodeImageElement(image, originalUrl);
            } catch (err) {
                image.removeAttribute('src');
                throw new ZipError('IMAGE_DECODE_FAILED', '图片解码失败', err);
            }
            source = image;
            sourceKind = 'image';
        }
        try {
            const sourceWidth = source.naturalWidth || source.width;
            const sourceHeight = source.naturalHeight || source.height;
            if (!(sourceWidth > 0) || !(sourceHeight > 0)) {
                throw new ZipError('IMAGE_DECODE_FAILED', '压缩预览解码失败');
            }
            const drawSize = PageQualityKit.previewDimensions(
                sourceWidth,
                sourceHeight,
                PageQualityKit.PREVIEW_MAX_EDGE
            );
            const canvas = document.createElement('canvas');
            canvas.width = drawSize.width;
            canvas.height = drawSize.height;
            const context = canvas.getContext('2d', { alpha: true });
            if (!context) throw new ZipError('IMAGE_DECODE_FAILED', '无法生成压缩预览');
            context.imageSmoothingEnabled = true;
            context.imageSmoothingQuality = 'high';
            context.drawImage(source, 0, 0, canvas.width, canvas.height);
            try {
                return await canvasToBlob(canvas, 'image/webp', PageQualityKit.PREVIEW_QUALITY);
            } finally {
                canvas.width = 0;
                canvas.height = 0;
            }
        } finally {
            if (sourceKind === 'bitmap' && source && typeof source.close === 'function') {
                try { source.close(); } catch (err) { /* ignore */ }
            } else if (sourceKind === 'image' && source) {
                source.removeAttribute('src');
            }
        }
    }

    function warmPreviewPage(index, options) {
        const existing = state.pagePreview.get(index);
        if (existing) {
            if (existing.status === 'error' && options && options.retryOnError) {
                if (existing.url) {
                    // 预览图已经生成，只是解码时可能因瞬时内存压力失败。复用
                    // 同一条预览 URL 重试解码，不重新缩图 / 编码。
                    const archive = state.archive;
                    const cacheEpoch = state.cacheEpoch;
                    const warmEpoch = state.warmEpoch;
                    const oldImg = existing.img;
                    state.warmImages.delete(oldImg);
                    if (oldImg) oldImg.removeAttribute('src');
                    const img = new Image();
                    img.decoding = 'async';
                    img.draggable = false;
                    img.dataset.quality = 'preview';
                    state.warmImages.add(img);
                    existing.img = img;
                    existing.status = 'loading';
                    existing.error = null;
                    existing.promise = (async function () {
                        const isCurrent = () => state.pagePreview.get(index) === existing &&
                            archive === state.archive && cacheEpoch === state.cacheEpoch &&
                            warmEpoch === state.warmEpoch;
                        try {
                            await decodeImageElement(img, existing.url);
                            if (!isCurrent()) {
                                img.removeAttribute('src');
                                return existing;
                            }
                            if (!(img.naturalWidth > 0) || !(img.naturalHeight > 0)) {
                                throw new ZipError('IMAGE_DECODE_FAILED', '压缩预览解码失败');
                            }
                            existing.status = 'ready';
                        } catch (err) {
                            img.removeAttribute('src');
                            if (state.pagePreview.get(index) === existing) {
                                existing.status = 'error';
                                existing.error = err && err.code
                                    ? err
                                    : new ZipError('IMAGE_DECODE_FAILED', '压缩预览解码失败', err);
                            }
                        }
                        return existing;
                    })();
                    return existing.promise;
                }
                discardPreviewPage(index);
            } else {
                return existing.promise;
            }
        }
        if (!state.archive || index < 0 || index >= state.pages.length) return Promise.resolve(null);

        const archive = state.archive;
        const cacheEpoch = state.cacheEpoch;
        const warmEpoch = state.warmEpoch;
        const img = new Image();
        img.decoding = 'async';
        img.draggable = false;
        img.dataset.quality = 'preview';
        state.warmImages.add(img);
        const entry = {
            kind: 'preview',
            img,
            url: null,
            status: 'loading',
            error: null,
            promise: null
        };
        state.pagePreview.set(index, entry);
        entry.promise = (async function () {
            const isCurrent = () => state.pagePreview.get(index) === entry &&
                archive === state.archive && cacheEpoch === state.cacheEpoch && warmEpoch === state.warmEpoch;
            try {
                const url = await getPageUrl(index);
                if (!isCurrent()) return entry;
                const cached = state.pageCache.get(index);
                if (!cached || !cached.blob) throw new ZipError('FILE_READ_FAILED', '页面缓存不可用');
                const info = state.pageInfo.get(index) || cached.dims;
                if (!info) throw new ZipError('IMAGE_DECODE_FAILED', '无法读取图片尺寸');
                const previewBlob = await createPreviewBlob(cached.blob, url, info);
                if (!isCurrent()) return entry;
                const previewUrl = URL.createObjectURL(previewBlob);
                entry.url = previewUrl;
                try {
                    await decodeImageElement(img, previewUrl);
                } catch (decodeErr) {
                    throw new ZipError('IMAGE_DECODE_FAILED', '压缩预览解码失败', decodeErr);
                }
                if (!isCurrent()) {
                    img.removeAttribute('src');
                    if (entry.url) {
                        try { URL.revokeObjectURL(entry.url); } catch (err) { /* ignore */ }
                        entry.url = null;
                    }
                    return entry;
                }
                if (!(img.naturalWidth > 0) || !(img.naturalHeight > 0)) {
                    throw new ZipError('IMAGE_DECODE_FAILED', '压缩预览解码失败');
                }
                entry.status = 'ready';
            } catch (err) {
                img.removeAttribute('src');
                if (state.pagePreview.get(index) === entry) {
                    entry.status = 'error';
                    entry.error = err && err.code
                        ? err
                        : new ZipError('IMAGE_DECODE_FAILED', '压缩预览生成失败', err);
                }
            }
            return entry;
        })();
        return entry.promise;
    }

    function isDisplayEntryCurrent(index, entry) {
        if (!entry) return false;
        return entry.kind === 'preview'
            ? state.pagePreview.get(index) === entry
            : state.pageWarm.get(index) === entry;
    }

    async function warmDisplayPage(index, options) {
        const info = await ensurePageDims(index);
        if (!state.archive || index < 0 || index >= state.pages.length) return null;
        if (shouldUseOriginalNow(index, info)) {
            return warmPage(index, options);
        }
        let entry = await warmPreviewPage(index, options);
        if (entry && entry.status === 'error') {
            if (!entry.error || entry.error.code !== 'IMAGE_DECODE_FAILED') return entry;
            // 首次失败交给按需加载重试一次（瞬时解码失败很常见）。重试仍失败
            // 才保底改用原图，不能把本来可看的页面变成错误页。
            if (!(options && options.retryOnError)) return entry;
            if (state.pagePreview.get(index) === entry) {
                discardPreviewPage(index);
                state.previewFallback.add(index);
                state.qualityUiKey = '';
            }
            entry = await warmPage(index, options);
            if (isRetryableDisplayError(entry) && state.pageWarm.get(index) === entry) {
                entry = await warmPage(index, { retryOnError: true });
            }
        }
        return entry;
    }

    function isRetryableDisplayError(entry) {
        return Boolean(entry && entry.error && entry.error.code === 'IMAGE_DECODE_FAILED');
    }

    async function warmDisplayPageForDemand(index) {
        let entry = await warmDisplayPage(index);
        // 常规先尝试一次；预览瞬时失败重试一次；预览失败后的原图回退也会重试一次。
        for (let attempt = 0; attempt < 1 && entry && entry.status === 'error' &&
            isRetryableDisplayError(entry); attempt += 1) {
            const stillThisEntry = isDisplayEntryCurrent(index, entry);
            const next = await warmDisplayPage(index, { retryOnError: stillThisEntry });
            if (!next || next === entry) break;
            entry = next;
        }
        return entry;
    }

    function isOriginalImageVisible(index, img) {
        if (!img) return false;
        if (isContinuousMode()) {
            return Boolean(state.feed && state.feed.alive && !els.feed.hidden && els.feed.contains(img));
        }
        if (isDoubleMode()) {
            return Boolean(!els.spread.hidden && els.spread.classList.contains('is-ready') &&
                els.pageError.hidden && els.spread.contains(img));
        }
        return Boolean(!els.viewport.hidden && els.pageImage === img && !els.pageImage.hidden &&
            els.pageImage.classList.contains('is-ready') && els.pageError.hidden);
    }

    function pruneUnusedOriginals() {
        if (!state.pageWarm.size) return;
        for (const [index, entry] of Array.from(state.pageWarm.entries())) {
            if (shouldUseOriginalNow(index)) continue;
            // 只有当前视图确实显示着的旧图（换页等待期间 / 连续列表）才保留；
            // 错误面板盖住、opacity:0 或已从 DOM 摘下的原图都立即释放解码位图。
            if (isOriginalImageVisible(index, entry.img)) continue;
            state.pageWarm.delete(index);
            state.warmImages.delete(entry.img);
            if (entry.img) entry.img.removeAttribute('src');
        }
    }

    function discardWarmPage(index) {
        state.warmScanCursor = 0;
        const entry = state.pageWarm.get(index);
        if (!entry) return;
        state.pageWarm.delete(index);
        state.warmImages.delete(entry.img);
        if (entry.img) entry.img.removeAttribute('src');
    }

    function setWarmPlan(anchor, direction) {
        if (!state.archive || !state.pages.length) return;
        const count = state.pages.length;
        const nextAnchor = clampIndex(anchor, count);
        const nextDirection = direction === -1 ? -1 : 1;
        if (state.warmPlan &&
            state.warmPlanAnchor === nextAnchor &&
            state.warmPlanDirection === nextDirection &&
            state.warmPlan.loadOrder.length === count) {
            return;
        }
        state.warmPlanAnchor = nextAnchor;
        state.warmPlanDirection = nextDirection;
        state.warmPlan = buildPreloadPlan({
            count,
            first: nextAnchor,
            last: nextAnchor,
            direction: nextDirection
        });
        state.warmScanCursor = 0;
    }

    function findNextWarmIndex() {
        const plan = state.warmPlan;
        if (!plan) return -1;
        const feed = state.feed;
        const feedAlive = Boolean(
            feed && feed.alive && feed.archive === state.archive && isFeedReady()
        );
        const order = plan.loadOrder;
        while (state.warmScanCursor < order.length) {
            const index = order[state.warmScanCursor];
            if (feedAlive) {
                const slot = feed.slots[index];
                if (slot && slot.state === 'idle') return index;
            } else {
                const desiredEntry = shouldUseOriginalNow(index)
                    ? state.pageWarm.get(index)
                    : state.pagePreview.get(index);
                if (!desiredEntry) return index;
            }
            state.warmScanCursor += 1;
        }
        return -1;
    }

    function waitForWarmTurn() {
        const feed = state.feed;
        const scrolling = Boolean(
            feed && feed.alive && performance.now() - feed.lastMoveAt < 180
        );
        // 平时约一帧启动一次后台解码；用户正在连续滚动时主动拉长间隔，
        // 把解码线程和主线程留给当前帧。可见页仍会由 refreshFeedWindow 立即启动。
        return new Promise((resolve) => setTimeout(resolve, scrolling ? 64 : 12));
    }

    function ensureWarmPump() {
        if (!state.archive || !state.warmPlan || state.warmPumpRunning) return;
        const token = ++state.warmPumpToken;
        const archive = state.archive;
        const cacheEpoch = state.cacheEpoch;
        state.warmPumpRunning = true;
        (async function () {
            try {
                while (token === state.warmPumpToken && state.archive === archive &&
                    cacheEpoch === state.cacheEpoch && state.warmPlan) {
                    const index = findNextWarmIndex();
                    if (index < 0) break;
                    const entry = await warmDisplayPage(index);
                    if (token !== state.warmPumpToken || state.archive !== archive ||
                        cacheEpoch !== state.cacheEpoch) return;
                    if (entry && isDisplayEntryCurrent(index, entry) &&
                        (entry.status === 'ready' || entry.status === 'error')) {
                        const feed = state.feed;
                        if (feed && feed.alive && feed.archive === archive &&
                            feed.epoch === state.feedEpoch && isFeedReady()) {
                            const slot = feed.slots[index];
                            if (slot && slot.state === 'idle') {
                                await loadFeedPage(feed, index);
                            }
                        }
                    }
                    const currentPlan = state.warmPlan;
                    const currentOrder = currentPlan && currentPlan.loadOrder;
                    if (currentOrder && currentOrder[state.warmScanCursor] === index) {
                        state.warmScanCursor += 1;
                    }
                    if (token !== state.warmPumpToken) return;
                    await waitForWarmTurn();
                }
            } catch (err) {
                console.warn('[ZIP Reader] 后台预加载失败', err);
            } finally {
                if (token === state.warmPumpToken) state.warmPumpRunning = false;
            }
        })();
    }

    function releaseCachedPage(index, url) {
        if (!url) return;
        const entry = state.pageCache.get(index);
        if (entry && entry.url === url) state.pageCache.delete(index);
        let stillUsed = false;
        for (const current of state.pageCache.values()) {
            if (current.url === url) {
                stillUsed = true;
                break;
            }
        }
        if (!stillUsed) {
            try { URL.revokeObjectURL(url); } catch (err) { /* ignore */ }
        }
    }

    function preloadAround(index, archive) {
        if (archive !== state.archive || !state.archive) return;
        const direction = state.warmDirection === -1 ? -1 : 1;
        setWarmPlan(index, direction);
        // 先把阅读方向上最近的一页（双页为一组）立刻排进解码；其余页面由后台泵
        // 按计划顺序继续，不再因为离开某个窗口而释放。
        if (isDoubleMode()) {
            const count = state.pages.length;
            const currentSpread = resolveSpread(count, index, state.firstPageSingle);
            if (currentSpread) {
                const neighbor = spreadAt(count, currentSpread.index + direction, state.firstPageSingle);
                if (neighbor) neighbor.pages.forEach((pageIndex) => { warmDisplayPage(pageIndex); });
            }
        } else if (!isContinuousMode()) {
            const neighbor = index + direction;
            if (neighbor >= 0 && neighbor < state.pages.length) warmDisplayPage(neighbor);
        }
        ensureWarmPump();
    }

    function decodeImageElement(img, url) {
        if (typeof img.decode === 'function') {
            img.src = url;
            return img.decode();
        }
        return new Promise((resolve, reject) => {
            let settled = false;
            const onLoad = () => {
                if (settled) return;
                settled = true;
                cleanup();
                resolve();
            };
            const onError = () => {
                if (settled) return;
                settled = true;
                cleanup();
                reject(new Error('图片解码失败'));
            };
            const cleanup = () => {
                img.removeEventListener('load', onLoad);
                img.removeEventListener('error', onError);
            };
            img.addEventListener('load', onLoad);
            img.addEventListener('error', onError);
            img.src = url;
            if (img.complete) {
                if (img.naturalWidth > 0) onLoad();
                else onError();
            }
        });
    }

    // 把 pageWarm 的已解码节点挂成当前页。只移动节点、复用同一条 Blob URL，
    // 不重新赋值 src，也不重新 decode()。
    function activatePageImage(img) {
        if (!img) return false;
        const previous = els.pageImage;
        if (previous && previous !== img) {
            if (previous.id === 'pageImage') previous.removeAttribute('id');
            previous.classList.remove('page-image', 'is-ready');
            // 旧预热节点仍由 pageWarm 持有；从视口移出即可，不能撤销 src。
            if (previous.parentNode === els.viewport) previous.remove();
        }
        img.hidden = false;
        img.id = 'pageImage';
        img.className = 'page-image is-ready';
        img.removeAttribute('aria-hidden');
        img.draggable = false;
        img.decoding = 'async';
        img.style.removeProperty('width');
        img.style.removeProperty('height');
        if (img.parentNode !== els.viewport) els.viewport.insertBefore(img, els.spread);
        els.pageImage = img;
        return true;
    }

    // 连续模式把预热图节点移入 feed 前，先结束它作为“当前整页图”的角色。
    // 同样不撤销 src，否则会破坏 pageWarm 中已经解码好的同一份图片。
    function releasePageImageView() {
        const previous = els.pageImage;
        if (previous && previous !== dormantPageImage) {
            if (previous.id === 'pageImage') previous.removeAttribute('id');
            previous.classList.remove('page-image', 'is-ready');
            previous.hidden = false;
            if (previous.parentNode === els.viewport) previous.remove();
        }
        els.pageImage = dormantPageImage;
        els.pageImage.classList.remove('page-image', 'is-ready');
        els.pageImage.removeAttribute('aria-hidden');
        els.pageImage.hidden = false;
        els.pageImage.removeAttribute('src');
    }

    async function displayPage(index, options) {
        if (isContinuousMode() || isDoubleMode()) return;
        if (!state.archive || index < 0 || index >= state.pages.length) return;
        const opts = options || {};
        const scrollEdge = opts.scrollEdge === 'bottom' ? 'bottom' : 'top';
        const preserveView = opts.preserveView === true;
        const fitEpochAtStart = state.fitEpoch;
        const archive = state.archive;
        const token = ++state.displayToken;
        const changed = index !== state.current;
        if (changed) state.currentOriginalPages.clear();
        state.current = index;
        const page = state.pages[index];
        // 只要当前已经有一张可见页，换页时就保留它直到新页完成，不再先擦掉
        // 旧图再弹整屏 loading。即使下一页还没预热完，也不会出现“闪一下转圈”。
        const hadVisiblePage = Boolean(
            els.pageImage &&
            els.pageImage !== dormantPageImage &&
            !els.pageImage.hidden &&
            !els.viewport.hidden &&
            els.pageImage.naturalWidth > 0 &&
            els.pageImage.naturalHeight > 0 &&
            els.pageImage.classList.contains('is-ready')
        );
        const qualityAnchor = preserveView && hadVisiblePage ? captureZoomAnchor(null) : null;
        // 页面由 pageWarm 统一解码并直接复用同一个 <img> 节点；整页模式不再
        // 另建一张可见图重新 decode 同一页，避免大图出现两份解码内存峰值。
        state.pageBusy = true;

        // 单页 / 双页翻页不使用整屏 loading 弹窗：旧图保留到新图就绪；首次
        // 打开等没有任何旧图可保留的情况也直接等待，不再盖一层转圈弹窗。
        // 新页从顶部开始时立刻归位；从上一页向上翻时等内容解码完再定位到底部。
        if (!preserveView) {
            els.stage.scrollLeft = 0;
            if (scrollEdge === 'top') els.stage.scrollTop = 0;
        }
        els.pageLoading.hidden = true;
        els.pageError.hidden = true;
        if (!hadVisiblePage) els.pageImage.classList.remove('is-ready');
        updateNav();
        if (changed) saveCurrentProgress();

        try {
            const entry = await warmDisplayPageForDemand(index);
            if (token !== state.displayToken || archive !== state.archive) return;
            if (!entry || entry.status !== 'ready' || !entry.img ||
                !(entry.img.naturalWidth > 0) || !(entry.img.naturalHeight > 0)) {
                throw (entry && entry.error) || new ZipError('IMAGE_DECODE_FAILED', '图片解码失败');
            }
            activatePageImage(entry.img);
            els.pageLoading.hidden = true;
            els.pageError.hidden = true;
            state.pageBusy = false;
            updateNav();
            // 先按当前显示比例与缩放倍率计算图片尺寸，再定位新的滚动位置。
            applyPageLayout(preserveView ? qualityAnchor : null);
            if (!preserveView) {
                // 滚轮向上翻页时把上一页定位到底部；若加载期间用户切换了显示比例，
                // 则以「切换显示比例会回到当前页顶部」为准，避免迟到的加载结果覆盖该重置。
                const landAtBottom = scrollEdge === 'bottom' && fitEpochAtStart === state.fitEpoch;
                els.stage.scrollLeft = 0;
                els.stage.scrollTop = landAtBottom ? els.stage.scrollHeight : 0;
            }
            pruneUnusedOriginals();
            updateQualityUi();
            preloadAround(index, archive);
        } catch (err) {
            if (token !== state.displayToken || archive !== state.archive) return;
            state.pageBusy = false;
            updateQualityUi();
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
            message = '图片数据存在，但浏览器无法解码它。可能是图片文件损坏、当前 Eagle 版本不支持的编码，或浏览器在内存紧张时暂时无法解码。';
        } else if (code === 'FILE_NOT_FOUND' || code === 'FILE_ACCESS' || code === 'FILE_READ_FAILED') {
            message = '读取这一页时无法访问 ZIP 文件，它可能已经被移动或删除。';
        } else {
            message = '读取这一页时出错：' + errorDetail(err);
        }
        return message + '（' + page.name + '）';
    }

    function resetPageErrorUi() {
        els.pageErrorTitle.textContent = '这一页无法显示';
        els.retryPageLabel.textContent = '重试这一页';
    }

    function showPageError(err, page, options) {
        const opts = options || {};
        els.pageLoading.hidden = true;
        els.pageImage.classList.remove('is-ready');
        els.pageErrorTitle.textContent = opts.title || '这一页无法显示';
        els.retryPageLabel.textContent = opts.retryLabel || '重试这一页';
        els.pageError.hidden = false;
        els.pageErrorText.textContent = describePageError(err, page);
        console.warn('[ZIP Reader] 页面显示失败', page && page.name, err);
        pruneUnusedOriginals();
    }

    // ------------------------------------------------------------------------
    // 双页观看
    //
    // 一次完整适配并排显示两页（也可只显示单页：首页单开或落单的尾页）。
    // 「首页单开」开启时第 1 页独占一组，从第 2 页起两页一组；关闭时从
    // 第 1 页起两页一组。分组与尺寸计算由 SpreadLayoutKit 纯函数完成。
    // ------------------------------------------------------------------------

    const SPREAD_GUTTER = DEFAULT_PAGE_GUTTER;

    function pxFloor(value) {
        return (Math.floor(value * 100) / 100).toFixed(2) + 'px';
    }

    function getSpreadAvailableArea() {
        const viewportStyle = getComputedStyle(els.viewport);
        const padX = (parseFloat(viewportStyle.paddingLeft) || 0) + (parseFloat(viewportStyle.paddingRight) || 0);
        const padY = (parseFloat(viewportStyle.paddingTop) || 0) + (parseFloat(viewportStyle.paddingBottom) || 0);
        return {
            width: Math.max(0, els.stage.offsetWidth - padX),
            height: Math.max(0, els.stage.offsetHeight - padY)
        };
    }

    function isSpreadReady() {
        return Boolean(
            state.archive &&
            isDoubleMode() &&
            state.spreadView &&
            state.spreadView.alive &&
            state.spreadView.ready &&
            !state.spreadView.loading &&
            !els.spread.hidden &&
            els.pageError.hidden &&
            els.pageLoading.hidden
        );
    }

    // 双页槽位也会临时采用 pageWarm 中已经解码好的节点；离开该槽位时只把
    // 图片节点移出 DOM，不能撤销 src（它仍由 pageWarm 持有）。每个槽位保留
    // 最初的空 <img> 占位节点，清空时恢复它的 id / class，避免留下悬空引用。
    function restoreSpreadSideImage(dom, sideIndex) {
        const fallback = dormantSpreadImages[sideIndex];
        const previous = dom.img;
        if (previous && previous !== fallback) {
            if (previous.id === dom.imageId) previous.removeAttribute('id');
            previous.classList.remove('spread-image');
            previous.removeAttribute('aria-hidden');
            if (previous.parentNode === dom.frame) previous.remove();
        }
        fallback.hidden = false;
        fallback.id = dom.imageId;
        fallback.className = 'spread-image';
        fallback.removeAttribute('aria-hidden');
        fallback.alt = '';
        fallback.removeAttribute('src');
        if (fallback.parentNode !== dom.frame) dom.frame.insertBefore(fallback, dom.error);
        dom.img = fallback;
    }

    function showSpreadSideImage(dom, img, alt) {
        if (!img) return false;
        const previous = dom.img;
        if (previous && previous !== img) {
            if (previous.id === dom.imageId) previous.removeAttribute('id');
            previous.classList.remove('spread-image');
            if (previous.parentNode === dom.frame) previous.remove();
        }
        img.hidden = false;
        img.id = dom.imageId;
        img.className = 'spread-image';
        img.removeAttribute('aria-hidden');
        img.draggable = false;
        img.decoding = 'async';
        img.alt = alt || '';
        img.style.removeProperty('width');
        img.style.removeProperty('height');
        if (img.parentNode !== dom.frame) dom.frame.insertBefore(img, dom.error);
        dom.img = img;
        return true;
    }

    function clearSpreadView() {
        state.zoomGesture = null;
        if (state.spreadView) {
            state.spreadView.alive = false;
            state.spreadView = null;
        }
        state.spreadEpoch += 1;
        if (!els.spread) return;
        els.spread.classList.remove('is-ready');
        els.spread.setAttribute('aria-busy', 'false');
        els.spread.hidden = true;
        els.spread.style.removeProperty('gap');
        spreadSideEls.forEach((side, sideIndex) => {
            restoreSpreadSideImage(side, sideIndex);
            side.frame.hidden = true;
            side.frame.style.width = '';
            side.frame.style.height = '';
            side.frame.classList.remove('is-loaded', 'is-error', 'is-loading');
            side.frame.setAttribute('aria-busy', 'false');
            side.error.hidden = true;
            side.text.textContent = '';
            side.retry.setAttribute('aria-label', '重试这一页');
        });
    }

    function discardCachedPage(index) {
        discardWarmPage(index);
        discardPreviewPage(index);
        state.pageInfo.delete(index);
        state.pageReadErrors.delete(index);
        state.previewFallback.delete(index);
        state.qualityUiKey = '';
        const entry = state.pageCache.get(index);
        if (entry) releaseCachedPage(index, entry.url);
        state.pagePromises.delete(index);
    }

    function captureSpreadZoomAnchor(point) {
        if (!isSpreadReady()) return null;
        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        const spreadRect = els.spread.getBoundingClientRect();
        if (!(spreadRect.width > 0) || !(spreadRect.height > 0)) return null;
        let clientX = point && Number.isFinite(point.clientX)
            ? point.clientX
            : stageRect.left + stage.clientWidth / 2;
        let clientY = point && Number.isFinite(point.clientY)
            ? point.clientY
            : stageRect.top + stage.clientHeight / 2;
        const overSpread = clientX >= spreadRect.left && clientX <= spreadRect.right &&
            clientY >= spreadRect.top && clientY <= spreadRect.bottom;
        if (!overSpread) {
            clientX = stageRect.left + stage.clientWidth / 2;
            clientY = stageRect.top + stage.clientHeight / 2;
        }
        return {
            clientX,
            clientY,
            fx: clamp01((clientX - spreadRect.left) / spreadRect.width),
            fy: clamp01((clientY - spreadRect.top) / spreadRect.height)
        };
    }

    function applySpreadLayout(anchor) {
        if (!isSpreadReady()) return false;
        const view = state.spreadView;
        if (!view || !Array.isArray(view.sizes)) return false;
        const geometry = computeSpreadGeometry(
            view.sizes,
            getSpreadAvailableArea(),
            SPREAD_GUTTER,
            state.zoom
        );
        if (!geometry) return false;
        view.geometry = geometry;

        for (let sideIndex = 0; sideIndex < spreadSideEls.length; sideIndex += 1) {
            const frame = spreadSideEls[sideIndex].frame;
            const item = geometry.items[sideIndex];
            if (!item || sideIndex >= view.spread.pages.length) {
                frame.hidden = true;
                continue;
            }
            frame.hidden = false;
            frame.style.width = pxFloor(item.width);
            frame.style.height = pxFloor(item.height);
        }
        els.spread.style.gap = pxFloor(geometry.gap);
        if (!anchor) return true;

        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        const spreadRect = els.spread.getBoundingClientRect();
        if (!(spreadRect.width > 0) || !(spreadRect.height > 0)) return true;
        const contentLeft = stage.scrollLeft + (spreadRect.left - stageRect.left);
        const contentTop = stage.scrollTop + (spreadRect.top - stageRect.top);
        const targetLeft = contentLeft + anchor.fx * spreadRect.width - (anchor.clientX - stageRect.left);
        const targetTop = contentTop + anchor.fy * spreadRect.height - (anchor.clientY - stageRect.top);
        stage.scrollLeft = Math.max(0, targetLeft);
        stage.scrollTop = Math.max(0, targetTop);
        return true;
    }

    function showSpreadError(view) {
        const spread = view.spread;
        els.pageLoading.hidden = true;
        els.spread.classList.remove('is-ready');
        els.spread.hidden = true;
        els.spread.setAttribute('aria-busy', 'false');
        // 全局错误面板是阅读区的绝对定位子元素：向上翻组或放大后滚动位置可能
        // 已偏离顶部，先把阅读区归位，确保错误说明和重试按钮始终在视口内。
        els.stage.scrollLeft = 0;
        els.stage.scrollTop = 0;
        const failed = spread.pages.filter((pageIndex) => view.errors.has(pageIndex));
        if (spread.pages.length === 1) {
            const pageIndex = spread.pages[0];
            const error = view.errors.get(pageIndex) || new ZipError('IMAGE_DECODE_FAILED', '图片解码失败');
            showPageError(error, state.pages[pageIndex]);
            return;
        }
        els.pageErrorTitle.textContent = '这一组双页无法显示';
        els.retryPageLabel.textContent = '重试这两页';
        els.pageErrorText.textContent = failed
            .map((pageIndex) => describePageError(
                view.errors.get(pageIndex) || new ZipError('IMAGE_DECODE_FAILED', '图片解码失败'),
                state.pages[pageIndex]
            ))
            .join('；');
        els.pageError.hidden = false;
        console.warn('[ZIP Reader] 双页显示失败', failed.map((index) => state.pages[index].name));
        pruneUnusedOriginals();
    }

    async function loadSpreadSide(view, sideIndex) {
        const pageIndex = view.spread.pages[sideIndex];
        const isCurrent = () => Boolean(
            view.alive &&
            view === state.spreadView &&
            view.token === state.displayToken &&
            view.epoch === state.spreadEpoch &&
            view.archive === state.archive &&
            isDoubleMode()
        );

        try {
            const entry = await warmDisplayPageForDemand(pageIndex);
            if (!isCurrent()) return { sideIndex, status: 'stale' };
            if (!entry || entry.status !== 'ready' || !entry.img ||
                !(entry.img.naturalWidth > 0) || !(entry.img.naturalHeight > 0)) {
                throw (entry && entry.error) || new ZipError('IMAGE_DECODE_FAILED', '图片解码失败');
            }
            return {
                sideIndex,
                status: 'loaded',
                naturalWidth: entry.img.naturalWidth,
                naturalHeight: entry.img.naturalHeight,
                image: entry.img
            };
        } catch (err) {
            if (!isCurrent() || (err && err.code === 'STALE')) {
                return { sideIndex, status: 'stale' };
            }
            return { sideIndex, status: 'error', error: err };
        }
    }

    function finalizeSpreadLoad(view, results, options) {
        if (!view || !view.alive || view !== state.spreadView ||
            view.token !== state.displayToken || view.archive !== state.archive ||
            view.epoch !== state.spreadEpoch || !isDoubleMode()) return;
        const opts = options || {};
        if (!Array.isArray(results) ||
            results.some((result) => !result || (result.status !== 'loaded' && result.status !== 'error'))) {
            view.loading = false;
            els.pageLoading.hidden = true;
            els.spread.setAttribute('aria-busy', 'false');
            updateQualityUi();
            return;
        }

        const spread = view.spread;
        view.loading = false;
        view.ready = false;
        view.sides = [];
        view.errors = new Map();
        els.pageLoading.hidden = true;
        els.spread.setAttribute('aria-busy', 'false');

        for (let sideIndex = 0; sideIndex < spread.pages.length; sideIndex += 1) {
            const pageIndex = spread.pages[sideIndex];
            const dom = spreadSideEls[sideIndex];
            const result = results[sideIndex];
            if (result && result.status === 'loaded') {
                showSpreadSideImage(
                    dom,
                    result.image,
                    '第 ' + (pageIndex + 1) + ' 页：' + state.pages[pageIndex].name
                );
                view.sides.push({
                    side: sideIndex,
                    index: pageIndex,
                    page: state.pages[pageIndex],
                    state: 'loaded',
                    naturalWidth: result.naturalWidth,
                    naturalHeight: result.naturalHeight,
                    image: result.image
                });
                dom.frame.classList.add('is-loaded');
                dom.frame.classList.remove('is-error');
                dom.error.hidden = true;
                dom.text.textContent = '';
            } else {
                const error = result && result.error
                    ? result.error
                    : new ZipError('IMAGE_DECODE_FAILED', '图片解码失败');
                view.errors.set(pageIndex, error);
                view.sides.push({
                    side: sideIndex,
                    index: pageIndex,
                    page: state.pages[pageIndex],
                    state: 'error',
                    error
                });
                restoreSpreadSideImage(dom, sideIndex);
                dom.frame.classList.remove('is-loaded');
                dom.frame.classList.add('is-error');
                dom.error.hidden = false;
                dom.text.textContent = describePageError(error, state.pages[pageIndex]);
                dom.retry.setAttribute('aria-label', '重试第 ' + (pageIndex + 1) + ' 页');
                console.warn('[ZIP Reader] 双页模式页面加载失败', state.pages[pageIndex].name, error);
            }
        }
        for (let sideIndex = spread.pages.length; sideIndex < spreadSideEls.length; sideIndex += 1) {
            const dom = spreadSideEls[sideIndex];
            restoreSpreadSideImage(dom, sideIndex);
            dom.frame.hidden = true;
            dom.frame.classList.remove('is-loaded', 'is-error', 'is-loading');
            dom.error.hidden = true;
        }

        if (view.errors.size === spread.pages.length) {
            showSpreadError(view);
            updateQualityUi();
            return;
        }

        const reference = view.sides.find((side) => side.state === 'loaded');
        view.sizes = view.sides.map((side) => {
            if (side.state === 'loaded') return { width: side.naturalWidth, height: side.naturalHeight };
            // 单页失败时用同组另一页的比例占位，让总宽度与缩放锚点保持稳定。
            return { width: reference.naturalWidth, height: reference.naturalHeight };
        });
        view.ready = true;
        els.pageError.hidden = true;
        els.spread.hidden = false;
        updateNav();
        applySpreadLayout(opts.preserveView ? opts.qualityAnchor : null);
        els.spread.classList.add('is-ready');

        if (!opts.preserveView) {
            const landAtBottom = opts.scrollEdge === 'bottom' && opts.fitEpochAtStart === state.fitEpoch;
            els.stage.scrollLeft = 0;
            els.stage.scrollTop = landAtBottom ? els.stage.scrollHeight : 0;
        }

        pruneUnusedOriginals();
        updateQualityUi();
        preloadAround(spread.start, view.archive);
    }

    function displaySpread(spreadIndex, options) {
        if (!isDoubleMode() || !state.archive || !state.pages.length) return;
        state.zoomGesture = null;
        const opts = options || {};
        const spread = spreadAt(state.pages.length, spreadIndex, state.firstPageSingle);
        if (!spread) return;
        const scrollEdge = opts.scrollEdge === 'bottom' ? 'bottom' : 'top';
        const preserveView = opts.preserveView === true;
        const fitEpochAtStart = state.fitEpoch;
        const archive = state.archive;
        const token = ++state.displayToken;
        const epoch = state.spreadEpoch;
        // 已有一组完整可见的旧跨页时，新组在后台解码期间继续显示它；不再
        // 先清空旧图再弹整屏 loading。旧跨页自身带错误卡时不做保留，避免把
        // 半张旧图误当成新的进度画面。
        const keepOldSpread = Boolean(
            state.spreadView &&
            state.spreadView.ready &&
            state.spreadView.errors.size === 0 &&
            !els.spread.hidden &&
            els.spread.classList.contains('is-ready')
        );
        // 画质切换只替换当前跨页的图片节点，保留正在看的缩放与滚动位置。
        const qualityAnchor = preserveView && keepOldSpread ? captureSpreadZoomAnchor(null) : null;
        if (state.spreadView) state.spreadView.alive = false;

        const view = {
            token,
            epoch,
            archive,
            spread,
            alive: true,
            loading: true,
            ready: false,
            sides: [],
            errors: new Map(),
            sizes: null,
            geometry: null,
            retryingSide: -1,
            keepOldSpread
        };
        state.spreadView = view;

        const changed = state.current !== spread.start;
        if (changed) state.currentOriginalPages.clear();
        state.current = spread.start;
        updateNav();
        if (changed) saveCurrentProgress();

        // 双页翻页也不再弹整屏 loading；可用的旧跨页会保留到新跨页就绪。
        // 首次进入双页（没有旧跨页）时同样不显示页面加载弹窗。
        els.pageLoading.hidden = true;
        els.pageError.hidden = true;
        resetPageErrorUi();
        if (!keepOldSpread) {
            els.spread.classList.remove('is-ready');
            els.spread.style.removeProperty('gap');
        }
        els.spread.setAttribute('aria-busy', 'true');
        els.spread.hidden = false;
        els.pageImage.hidden = true;

        spreadSideEls.forEach((dom, sideIndex) => {
            const hasPage = sideIndex < spread.pages.length;
            if (keepOldSpread) {
                dom.frame.classList.remove('is-loading', 'is-error');
                dom.frame.hidden = !hasPage;
                dom.error.hidden = true;
                dom.text.textContent = '';
                dom.retry.setAttribute('aria-label', '重试这一页');
                if (hasPage) {
                    const pageIndex = spread.pages[sideIndex];
                    dom.img.alt = '第 ' + (pageIndex + 1) + ' 页：' + state.pages[pageIndex].name;
                } else {
                    restoreSpreadSideImage(dom, sideIndex);
                    dom.frame.classList.remove('is-loaded');
                }
                return;
            }
            restoreSpreadSideImage(dom, sideIndex);
            dom.frame.hidden = !hasPage;
            dom.frame.style.width = '';
            dom.frame.style.height = '';
            dom.frame.classList.remove('is-loaded', 'is-error', 'is-loading');
            dom.frame.setAttribute('aria-busy', 'false');
            dom.error.hidden = true;
            dom.text.textContent = '';
            dom.retry.setAttribute('aria-label', '重试这一页');
            if (hasPage) {
                const pageIndex = spread.pages[sideIndex];
                dom.img.alt = '第 ' + (pageIndex + 1) + ' 页：' + state.pages[pageIndex].name;
            } else {
                dom.img.alt = '';
            }
        });

        const results = spread.pages.map((_, sideIndex) => loadSpreadSide(view, sideIndex));
        Promise.all(results)
            .then((loaded) => finalizeSpreadLoad(view, loaded, {
                scrollEdge,
                fitEpochAtStart,
                preserveView,
                qualityAnchor
            }))
            .catch((err) => {
                if (view !== state.spreadView || view.token !== state.displayToken) return;
                console.warn('[ZIP Reader] 双页加载出现未预期错误', err);
                view.loading = false;
                els.pageLoading.hidden = true;
                els.spread.setAttribute('aria-busy', 'false');
                view.errors.set(spread.start, err);
                showSpreadError(view);
                updateQualityUi();
            });
    }

    async function retrySpreadFailedSide(sideIndex) {
        if (!isDoubleMode() || !state.archive) return;
        const view = state.spreadView;
        if (!view || !view.spread || view.loading || view.token !== state.displayToken) return;
        if (view.retryingSide >= 0) return;
        const pageIndex = view.spread.pages[sideIndex];
        if (pageIndex === undefined || !view.errors.has(pageIndex)) return;
        const previousError = view.errors.get(pageIndex);
        const dom = spreadSideEls[sideIndex];
        discardCachedPage(pageIndex);
        view.errors.delete(pageIndex);
        view.retryingSide = sideIndex;
        dom.frame.classList.remove('is-error', 'is-loaded');
        dom.frame.classList.add('is-loading');
        dom.frame.setAttribute('aria-busy', 'true');
        dom.error.hidden = true;
        dom.text.textContent = '';
        els.pageError.hidden = true;
        resetPageErrorUi();
        els.spread.setAttribute('aria-busy', 'true');
        updateQualityUi();

        // 只重读并重解码失败的那一页：另一页继续保持可见，阅读位置在重排后
        // 以阅读区中心为锚点恢复；不显示整屏 loading，也不回到组顶。
        const result = await loadSpreadSide(view, sideIndex);
        if (!view.alive || view !== state.spreadView || view.token !== state.displayToken ||
            view.epoch !== state.spreadEpoch || !isDoubleMode()) return;
        view.retryingSide = -1;
        dom.frame.classList.remove('is-loading');
        dom.frame.setAttribute('aria-busy', 'false');

        if (result && result.status === 'loaded') {
            const anchor = captureSpreadZoomAnchor(null);
            showSpreadSideImage(
                dom,
                result.image,
                '第 ' + (pageIndex + 1) + ' 页：' + state.pages[pageIndex].name
            );
            view.sides[sideIndex] = {
                side: sideIndex,
                index: pageIndex,
                page: state.pages[pageIndex],
                state: 'loaded',
                naturalWidth: result.naturalWidth,
                naturalHeight: result.naturalHeight,
                image: result.image
            };
            dom.frame.classList.add('is-loaded');
            dom.frame.classList.remove('is-error');
            dom.error.hidden = true;
            dom.text.textContent = '';
            const reference = view.sides.find((side) => side.state === 'loaded');
            view.sizes = view.sides.map((side) => {
                if (side.state === 'loaded') return { width: side.naturalWidth, height: side.naturalHeight };
                return { width: reference.naturalWidth, height: reference.naturalHeight };
            });
            view.ready = true;
            els.spread.setAttribute('aria-busy', 'false');
            applySpreadLayout(anchor);
            els.spread.classList.add('is-ready');
            pruneUnusedOriginals();
            updateQualityUi();
            preloadAround(view.spread.start, view.archive);
            return;
        }

        let error;
        if (result && result.status === 'stale') {
            error = previousError || new ZipError('IMAGE_DECODE_FAILED', '图片解码失败');
        } else {
            error = result && result.error
                ? result.error
                : new ZipError('IMAGE_DECODE_FAILED', '图片解码失败');
            console.warn('[ZIP Reader] 双页模式页面重试失败', state.pages[pageIndex].name, error);
        }
        view.errors.set(pageIndex, error);
        dom.frame.classList.add('is-error');
        dom.error.hidden = false;
        dom.text.textContent = describePageError(error, state.pages[pageIndex]);
        dom.retry.setAttribute('aria-label', '重试第 ' + (pageIndex + 1) + ' 页');
        els.spread.setAttribute('aria-busy', 'false');
        pruneUnusedOriginals();
        updateQualityUi();
    }

    // ------------------------------------------------------------------------
    // 连续滚动（原「宽度」模式）
    //
    // 所有页面按窗口宽度适配后上下拼接；先用文件头宽高比为每页预留高度。
    // 滚动完全交给浏览器原生处理，页面在后台按阅读方向逐页预热并整本保留，
    // 滚动当帧只做二分定位、可见页兜底加载和原生合成。
    // ------------------------------------------------------------------------

    const FEED_FALLBACK_RATIO = 1.45;

    function getFeedBaseWidth() {
        return Math.max(1, els.stage.clientWidth);
    }

    function abortContinuousFeed(options) {
        state.feedEpoch += 1;
        state.qualityJob += 1;
        state.feedQualityRunning = false;
        state.feedQualityJob = state.qualityJob;
        state.feedQualityPriority = new Set();
        state.feedPreparing = false;
        const feed = state.feed;
        if (feed) {
            feed.alive = false;
            for (const slot of feed.slots) {
                slot.loadId += 1;
                // 已解码的预热会直接把同一个 <img> 挂进连续槽位，切模式只移出 DOM，
                // 不撤销它的 src；否则会把 pageWarm 里那份已解码图片一起清掉。
                if (slot.img && !(slot.warmImage && state.warmImages.has(slot.img))) {
                    slot.img.removeAttribute('src');
                }
            }
            feed.metrics = null;
        }
        state.feed = null;
        if (els.feed) {
            els.feed.replaceChildren();
            els.feed.hidden = true;
            els.feed.style.removeProperty('--feed-base-width');
            els.feed.style.removeProperty('--feed-zoom');
        }
        if (options && options.resetCache) resetPageCache();
    }

    async function probeFeedDimensions(archive, pages, epoch) {
        const ratios = new Array(pages.length).fill(null);
        for (let i = 0; i < pages.length; i += 1) {
            if (epoch !== state.feedEpoch || archive !== state.archive || state.fit !== 'width') return null;
            let dims = null;
            try {
                const warm = getPreferredDisplayEntry(i);
                if (warm && warm.status === 'ready' && warm.img &&
                    warm.img.naturalWidth > 0 && warm.img.naturalHeight > 0) {
                    // 已经解码过的页面直接用显示宽高（包含 EXIF 旋转后的方向），
                    // 切换模式时不需要重新读 ZIP 或重新解析文件头。
                    dims = { width: warm.img.naturalWidth, height: warm.img.naturalHeight };
                } else {
                    // 未预热的页面只读一次 ZIP：Blob URL 进入全书的持久页面缓存，
                    // 后续后台解码和翻页都复用它，不再第二次读取 / 解压。
                    await getPageUrl(i);
                    if (epoch !== state.feedEpoch || archive !== state.archive || state.fit !== 'width') return null;
                    const cached = state.pageCache.get(i);
                    if (!cached || !cached.blob) throw new ZipError('FILE_READ_FAILED', '页面缓存不可用');
                    dims = cached.dims;
                    if (!dims) {
                        const buffer = await cached.blob.arrayBuffer();
                        if (epoch !== state.feedEpoch || archive !== state.archive || state.fit !== 'width') return null;
                        dims = parseImageDimensions(new Uint8Array(buffer));
                    }
                }
            } catch (err) {
                // 单页损坏不阻止整条连续列表建立；滚到它时会显示该页的错误与重试。
                if (epoch !== state.feedEpoch || archive !== state.archive || state.fit !== 'width') return null;
                dims = null;
            }
            if (epoch !== state.feedEpoch || archive !== state.archive || state.fit !== 'width') return null;
            if (dims && dims.width > 0 && dims.height > 0) ratios[i] = dims.height / dims.width;
            els.pageLoadingText.textContent = '正在准备连续滚动… ' + (i + 1) + ' / ' + pages.length + ' 页';
            // 大书量取尺寸时定期让出事件循环，进度文字和「整页」按钮才能及时响应。
            if ((i + 1) % 4 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
        }
        const known = ratios.filter((ratio) => Number.isFinite(ratio) && ratio > 0);
        const fallback = known.length
            ? known.reduce((sum, ratio) => sum + ratio, 0) / known.length
            : FEED_FALLBACK_RATIO;
        for (let i = 0; i < ratios.length; i += 1) {
            if (!(ratios[i] > 0)) ratios[i] = fallback;
        }
        return ratios;
    }

    async function beginContinuousFeed(target) {
        if (!state.archive || !state.pages.length) return;
        state.fit = 'width';
        state.displayToken += 1;
        state.qualityJob += 1;
        state.currentOriginalPages.clear();
        clearSpreadView();
        abortContinuousFeed({ resetCache: false });
        releasePageImageView();
        const epoch = state.feedEpoch;
        const archive = state.archive;
        const pages = state.pages;
        state.feedPreparing = true;
        state.current = clampIndex(Number.isInteger(target) ? target : state.current, pages.length);

        els.pageLoading.hidden = true;
        els.pageError.hidden = true;
        resetPageErrorUi();
        els.viewport.hidden = true;
        els.feed.hidden = true;
        els.stage.scrollLeft = 0;
        els.stage.scrollTop = 0;
        els.pageLoadingText.textContent = '正在准备连续滚动… 0 / ' + pages.length + ' 页';
        els.pageLoading.hidden = false;
        updateFitUi();
        updateZoomUi();
        updateNav();

        let ratios = null;
        try {
            ratios = await probeFeedDimensions(archive, pages, epoch);
        } catch (err) {
            if (epoch !== state.feedEpoch || archive !== state.archive) return;
            console.warn('[ZIP Reader] 连续滚动准备失败', err);
            state.feedPreparing = false;
            els.pageLoading.hidden = true;
            state.fit = 'contain';
            state.zoom = 1;
            clearSpreadView();
            updateFitUi();
            updateZoomUi();
            els.viewport.hidden = false;
            els.pageImage.hidden = false;
            resetPageErrorUi();
            displayPage(state.current);
            showToast('连续滚动准备失败，已切换回整页模式。');
            return;
        }
        if (!ratios || epoch !== state.feedEpoch || archive !== state.archive || state.fit !== 'width') return;
        // “准备连续滚动 n / N 页”只完成“读入页面 + 量宽高比”，此时页面还没有
        // 解码。若立刻显示列表，用户马上跳到远处仍会看到占位图，像缓存被清掉了。
        // 既然 0.7 的目标是不限缓存、读起来不卡，就把整本解码也纳入准备阶段。
        const warmed = await warmAllPagesForFeed(archive, pages, epoch);
        if (!warmed || epoch !== state.feedEpoch || archive !== state.archive || state.fit !== 'width') return;
        await buildContinuousFeed(archive, ratios);
    }

    async function warmAllPagesForFeed(archive, pages, epoch) {
        for (let i = 0; i < pages.length; i += 1) {
            if (epoch !== state.feedEpoch || archive !== state.archive || state.fit !== 'width') return false;
            // 预亮完成后立刻显示列表的前提是全部页都已真实解码。前置预热里
            // 的瞬时解码失败需要在收尾前重试一次，否则会把可恢复失败固化成
            // 页内错误卡片（大图、内存紧张时尤其明显）。
            await warmDisplayPageForDemand(i);
            if (epoch !== state.feedEpoch || archive !== state.archive || state.fit !== 'width') return false;
            els.pageLoadingText.textContent = '正在预热连续页面… ' + (i + 1) + ' / ' + pages.length + ' 页';
            if ((i + 1) % 2 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
        }
        return true;
    }

    async function buildContinuousFeed(archive, ratios) {
        if (archive !== state.archive || state.fit !== 'width' || !state.pages.length) return;
        const baseWidth = getFeedBaseWidth();
        const fragment = document.createDocumentFragment();
        const slots = [];
        for (let i = 0; i < state.pages.length; i += 1) {
            let ratio = Number(ratios[i]);
            if (!Number.isFinite(ratio) || ratio <= 0.01 || ratio >= 1000) ratio = FEED_FALLBACK_RATIO;
            const page = state.pages[i];
            const slot = document.createElement('div');
            slot.className = 'feed-page';
            slot.dataset.pageIndex = String(i);
            slot.style.setProperty('--page-ratio', ratio.toFixed(6));
            slot.setAttribute('role', 'group');
            slot.setAttribute('aria-label', '第 ' + (i + 1) + ' 页：' + page.name);
            const warm = getPreferredDisplayEntry(i);
            const img = warm && warm.status === 'ready' && warm.img
                ? warm.img
                : document.createElement('img');
            // 该节点可能刚从整页视口移过来：清掉整页专用的 id 和内联尺寸。
            img.removeAttribute('id');
            img.hidden = false;
            img.style.removeProperty('width');
            img.style.removeProperty('height');
            img.className = 'feed-image';
            img.alt = '';
            img.draggable = false;
            img.decoding = 'async';
            if (!img.dataset.quality) img.dataset.quality = (warm && warm.kind) || '';
            img.setAttribute('aria-hidden', 'true');
            slot.appendChild(img);
            fragment.appendChild(slot);
            slots.push({
                index: i,
                name: page.name,
                ratio,
                slot,
                img,
                state: 'idle',
                loadId: 0,
                errorEl: null,
                warmImage: state.warmImages.has(img)
            });
        }

        els.feed.replaceChildren(fragment);
        els.feed.style.setProperty('--feed-base-width', baseWidth.toFixed(2) + 'px');
        els.feed.style.setProperty('--feed-zoom', String(state.zoom));
        els.viewport.hidden = true;
        els.pageError.hidden = true;

        const now = performance.now();
        const epoch = state.feedEpoch;
        const feed = {
            archive,
            epoch,
            baseWidth,
            slots,
            metrics: null,
            alive: true,
            prefilling: true,
            direction: 1,
            lastScrollTop: 0,
            lastScrollAt: now,
            lastMoveAt: 0,
            velocity: 0,
            scrollRaf: 0,
            activeSlot: null,
            resizeAnchor: null,
            navOverride: null,
            unsettled: slots.length
        };
        state.feed = feed;

        // 后面的预填充由本函数独占，停掉旧的后台泵，避免它提前把某个槽位设为
        // loading、导致预填充完成后仍留下未就绪页面。
        state.warmPumpToken += 1;
        state.warmPumpRunning = false;
        els.pageLoadingText.textContent = '正在预热连续页面… 0 / ' + slots.length + ' 页';
        for (let i = 0; i < slots.length; i += 1) {
            if (epoch !== state.feedEpoch || archive !== state.archive ||
                feed !== state.feed || !feed.alive || state.fit !== 'width') return;
            await loadFeedPage(feed, i);
            if (epoch !== state.feedEpoch || archive !== state.archive ||
                feed !== state.feed || !feed.alive || state.fit !== 'width') return;
            els.pageLoadingText.textContent = '正在预热连续页面… ' + (i + 1) + ' / ' + slots.length + ' 页';
            if ((i + 1) % 2 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
        }
        if (epoch !== state.feedEpoch || archive !== state.archive ||
            feed !== state.feed || !feed.alive || state.fit !== 'width') return;

        // 只有整本页面槽位都已进入 loaded / error 状态后才显示连续列表。之后滚动
        // 和跳页不会再落到“只是 ZIP 已读、但图片还没解码”的半成品占位。
        feed.prefilling = false;
        state.feedPreparing = false;
        els.feed.hidden = false;
        els.pageLoading.hidden = true;
        els.pageError.hidden = true;

        const target = clampIndex(state.current, slots.length);
        state.current = target;
        feed.metrics = null;
        const metrics = measureFeedMetrics(feed);
        els.stage.scrollLeft = 0;
        const maxScroll = Math.max(0, els.stage.scrollHeight - els.stage.clientHeight);
        els.stage.scrollTop = Math.min(metrics.offsets[target] || 0, maxScroll);
        // 若目标页靠近末尾、它的页顶无法滚到视口顶部（页面较短或总高不足），
        // 浏览器会把 scrollTop 夹到 maxScroll；显式保留请求的目标页，直到用户
        // 下一次真正滚动。否则「跳页 / End / 续读」会立刻被几何判定覆盖。
        feed.navOverride = { index: target, scrollTop: els.stage.scrollTop };
        feed.lastScrollTop = els.stage.scrollTop;
        feed.lastScrollAt = performance.now();
        feed.lastMoveAt = 0;
        updateNav();
        markFeedCurrentSlot(feed, target);
        saveCurrentProgress();
        state.warmScanCursor = 0;
        pruneUnusedOriginals();
        refreshFeedWindow(feed);
    }

    function measureFeedMetrics(feed) {
        if (feed.metrics) return feed.metrics;
        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        const scrollTop = stage.scrollTop;
        const count = feed.slots.length;
        const offsets = new Array(count);
        const heights = new Array(count);
        for (let i = 0; i < count; i += 1) {
            const rect = feed.slots[i].slot.getBoundingClientRect();
            offsets[i] = rect.top - stageRect.top + scrollTop;
            heights[i] = rect.height;
        }
        const totalHeight = count ? offsets[count - 1] + heights[count - 1] : 0;
        feed.metrics = { offsets, heights, totalHeight };
        return feed.metrics;
    }

    function markFeedCurrentSlot(feed, index) {
        if (!feed) return;
        const slot = feed.slots[index];
        if (!slot || feed.activeSlot === slot) return;
        if (feed.activeSlot) feed.activeSlot.slot.removeAttribute('aria-current');
        slot.slot.setAttribute('aria-current', 'page');
        feed.activeSlot = slot;
    }

    // 连续滚动跨页时只改真正会变的页脚字段。完整 updateNav 还会重设标题、
    // 标签、按钮可用态等几十个属性；在 400+ 页的 DOM 里，每跨一页都做这些
    // 无变化的写入会把样式失效传播到整条长卷，慢机上足以吃掉一帧。
    function updateContinuousNav() {
        if (!state.archive || state.current < 0 || state.current >= state.pages.length) return;
        const count = state.pages.length;
        const pageName = state.pages[state.current].name;
        els.pageInput.value = String(state.current + 1);
        els.pageInput.removeAttribute('aria-invalid');
        els.prevBtn.disabled = state.current <= 0;
        els.nextBtn.disabled = state.current >= count - 1;
        els.pageFileMeta.textContent = pageName;
        els.pageFileMeta.title = 'ZIP 内路径：' + pageName;
        els.pageImage.alt = pageName;
        updateQualityUi();
    }

    function syncFeedActivePage(feed, metrics) {
        const stage = els.stage;
        const count = feed.slots.length;
        const maxScroll = Math.max(0, metrics.totalHeight - stage.clientHeight);
        let index;
        if (feed.navOverride) {
            if (Math.abs(stage.scrollTop - feed.navOverride.scrollTop) < 0.75) {
                index = clampIndex(feed.navOverride.index, count);
            } else {
                feed.navOverride = null;
            }
        }
        if (index === undefined) {
            // 到末页底部时把最后一页作为当前页：短尾页（或缩小后多页同屏）时，
            // 它的页顶可能永远滚不到视口顶部，但 End / 下一页 / 续读都应落到它。
            if (maxScroll > 1 && stage.scrollTop >= maxScroll - 1) index = count - 1;
            else index = findTopPage(metrics.offsets, metrics.heights, stage.scrollTop);
        }
        if (index < 0) return -1;
        if (index !== state.current) {
            const previousOriginal = state.currentOriginalPages.size > 0
                ? Array.from(state.currentOriginalPages)
                : null;
            if (previousOriginal) state.currentOriginalPages.clear();
            state.current = index;
            if (previousOriginal) queueFeedOriginalRestore(previousOriginal);
            updateContinuousNav();
            saveCurrentProgress();
        }
        markFeedCurrentSlot(feed, index);
        return index;
    }

    function refreshFeedWindow(feed) {
        if (!feed || !feed.alive || feed !== state.feed || !isFeedReady()) return;
        // 浏览器窗口的尺寸会先于 resize 回调 / ResizeObserver 生效。若此时滚动
        // 事件抢先触发，不能拿「新视口中心 + 旧布局」去更新锚点，而应先按上次
        // 正常布局记下的锚点完成宽度重排。
        if (Math.abs(getFeedBaseWidth() - feed.baseWidth) >= 0.5) {
            resizeContinuousFeed();
            return;
        }
        const metrics = measureFeedMetrics(feed);
        const stage = els.stage;
        const count = feed.slots.length;
        const scrollTop = stage.scrollTop;
        const now = performance.now();
        const dy = scrollTop - feed.lastScrollTop;
        const elapsed = now - feed.lastScrollAt;
        if (Math.abs(dy) >= 0.5) {
            feed.direction = dy > 0 ? 1 : -1;
            feed.lastMoveAt = now;
            if (elapsed > 0.5) feed.velocity = Math.abs(dy) / elapsed;
        } else if (now - feed.lastMoveAt > 200) {
            feed.velocity = 0;
        }
        feed.lastScrollTop = scrollTop;
        feed.lastScrollAt = now;

        // 先完成这一帧需要的全部读取，再更新页码 / 页脚 / 预加载状态。否则
        // updateNav 写入 DOM 后再 getBoundingClientRect 会强制同步一次全书布局。
        const viewportHeight = stage.clientHeight;
        let stableAnchor = captureFeedTopAnchor(feed);
        if (!stableAnchor) stableAnchor = captureFeedCenterAnchor(feed);

        syncFeedActivePage(feed, metrics);

        const range = findVisibleRange(metrics.offsets, metrics.heights, scrollTop, viewportHeight);
        let first = range.start;
        let last = range.end;
        if (last < first) {
            first = clampIndex(state.current, count);
            last = first;
        }

        // 视口内页面立即启动，其余页面交给后台全书预热泵；不再扫描全书槽位、
        // 不再按保留窗口淘汰，也不在滚动的每帧构造全书加载计划。
        for (let index = first; index <= last; index += 1) {
            const slot = feed.slots[index];
            if (slot && slot.state === 'idle') loadFeedPage(feed, index);
        }
        if (feed.unsettled > 0) {
            if (!state.warmPlan || state.warmPlanAnchor !== state.current ||
                state.warmPlanDirection !== feed.direction) {
                setWarmPlan(state.current, feed.direction);
            }
            ensureWarmPump();
        }
        // 正常布局下的视口顶部锚点。窗口尺寸变化发生在两次布局之间，resize
        // 回调只能从这里恢复原来的阅读位置（尤其是放大后横向平移的位置）。
        feed.resizeAnchor = stableAnchor;
    }

    function handleFeedScroll() {
        const feed = state.feed;
        if (!feed || !feed.alive || !isFeedReady()) return;
        if (feed.scrollRaf) return;
        feed.scrollRaf = requestAnimationFrame(() => {
            feed.scrollRaf = 0;
            if (feed !== state.feed || !feed.alive || !isFeedReady()) return;
            refreshFeedWindow(feed);
        });
    }

    function adoptFeedSlotImage(feed, index, img) {
        const slot = feed && feed.slots && feed.slots[index];
        if (!slot || !img) return false;
        if (slot.img !== img) {
            const previous = slot.img;
            if (previous && previous !== img) {
                if (!state.warmImages.has(previous)) previous.removeAttribute('src');
                if (previous.parentNode === slot.slot) previous.remove();
            }
            img.removeAttribute('id');
            img.hidden = false;
            img.style.removeProperty('width');
            img.style.removeProperty('height');
            img.className = 'feed-image';
            img.alt = '';
            img.draggable = false;
            img.decoding = 'async';
            img.setAttribute('aria-hidden', 'true');
            if (img.parentNode !== slot.slot) {
                if (img.parentNode) img.remove();
                slot.slot.insertBefore(img, slot.slot.firstChild);
            }
            slot.img = img;
        }
        slot.warmImage = state.warmImages.has(slot.img);
        if (slot.errorEl) {
            slot.errorEl.remove();
            slot.errorEl = null;
        }
        slot.slot.classList.remove('is-loading', 'is-error');
        slot.slot.classList.add('is-loaded');
        slot.slot.setAttribute('aria-busy', 'false');
        return true;
    }

    function feedQualityOrder(feed, priority) {
        const count = feed.slots.length;
        const order = [];
        const seen = new Set();
        const push = (index) => {
            if (!Number.isInteger(index) || index < 0 || index >= count || seen.has(index)) return;
            seen.add(index);
            order.push(index);
        };
        if (priority) for (const index of priority) push(index);
        const current = clampIndex(state.current, count);
        for (let i = current; i < count; i += 1) push(i);
        for (let i = current - 1; i >= 0; i -= 1) push(i);
        return order;
    }

    function feedQualityDesiredKind(index) {
        return shouldUseOriginalNow(index) ? 'original' : 'preview';
    }

    function startFeedQualityLoop(job) {
        const feed = state.feed;
        if (!feed || !feed.alive || !isFeedReady()) {
            state.feedQualityRunning = false;
            updateQualityUi();
            return;
        }
        state.feedQualityRunning = true;
        state.feedQualityJob = job;
        refreshFeedQuality(job).finally(() => {
            if (state.feedQualityJob === job) state.feedQualityRunning = false;
        });
    }

    function feedSlotNeedsQualityRefresh(feed, index) {
        const slot = feed && feed.slots && feed.slots[index];
        if (!slot || slot.state !== 'loaded') return false;
        const desired = getPreferredDisplayEntry(index);
        return !(desired && desired.status === 'ready' && desired.img && slot.img === desired.img);
    }

    function requestFeedQualitySync(indices) {
        if (!indices || !indices.length) return;
        const feed = state.feed;
        if (!feed || !feed.alive || !isFeedReady()) return;
        for (const index of indices) state.feedQualityPriority.add(index);
        // 若全书画质任务仍在进行，只补上优先级，不要取消它；新加入的槽位
        // （例如翻页时离开的旧原图、刚完成加载的槽位）会由同一个循环优先处理。
        if (state.feedQualityRunning && state.feedQualityJob === state.qualityJob) return;
        const job = ++state.qualityJob;
        startFeedQualityLoop(job);
    }

    async function refreshFeedQuality(job) {
        const feed = state.feed;
        if (!feed || !feed.alive || !isFeedReady()) return;
        const archive = state.archive;
        const epoch = state.feedEpoch;
        const isActive = () => job === state.qualityJob &&
            state.feedQualityJob === job &&
            state.archive === archive &&
            state.feedEpoch === epoch &&
            state.feed === feed &&
            feed.alive &&
            isFeedReady();
        // 同一个槽位在当前期望变体下失败过就不再原地打转；如果它后来因为
        // “当前原图”被清除而改成另一变体，仍会在下一轮重新尝试。
        const attempted = new Map();
        let failed = 0;
        let processed = 0;
        let order = feedQualityOrder(feed, state.feedQualityPriority);
        state.feedQualityPriority.clear();
        let cursor = 0;
        let lastCurrent = state.current;

        function pickNext() {
            // 优先处理循环运行期间新加入的槽位（翻页离开的当前原图、刚加载完
            // 但与最新画质期望不一致的槽位）。
            if (state.feedQualityPriority.size) {
                for (const candidate of Array.from(state.feedQualityPriority)) {
                    const slot = feed.slots[candidate];
                    if (!slot || slot.state !== 'loaded' ||
                        !feedSlotNeedsQualityRefresh(feed, candidate) ||
                        attempted.get(candidate) === feedQualityDesiredKind(candidate)) {
                        state.feedQualityPriority.delete(candidate);
                        continue;
                    }
                    state.feedQualityPriority.delete(candidate);
                    return candidate;
                }
            }
            // 用户翻到新页时，立刻优先补齐当前页，而不是继续从旧顺序扫描。
            if (state.current !== lastCurrent) {
                lastCurrent = state.current;
                const candidate = clampIndex(state.current, feed.slots.length);
                if (feedSlotNeedsQualityRefresh(feed, candidate) &&
                    attempted.get(candidate) !== feedQualityDesiredKind(candidate)) {
                    return candidate;
                }
            }
            // 主顺序只扫描一次，避免大书全量切换时每个槽位都重扫全书。
            while (cursor < order.length) {
                const candidate = order[cursor];
                cursor += 1;
                if (!feedSlotNeedsQualityRefresh(feed, candidate)) continue;
                if (attempted.get(candidate) === feedQualityDesiredKind(candidate)) continue;
                return candidate;
            }
            return -1;
        }

        while (isActive()) {
            const index = pickNext();
            if (index < 0) break;
            const kind = feedQualityDesiredKind(index);
            let entry = null;
            try {
                entry = await warmDisplayPageForDemand(index);
            } catch (err) {
                entry = null;
            }
            if (!isActive()) return;
            const slot = feed.slots[index];
            if (!entry || entry.status !== 'ready' || !entry.img ||
                !slot || slot.state !== 'loaded') {
                // 切换失败时保留当前可读的图片，不让整条连续列表变成错误页。
                attempted.set(index, kind);
                failed += 1;
                continue;
            }
            adoptFeedSlotImage(feed, index, entry.img);
            const ratio = entry.img.naturalHeight / entry.img.naturalWidth;
            if (Number.isFinite(ratio) && ratio > 0 && Math.abs(ratio - slot.ratio) > 0.0005) {
                applyFeedRatio(feed, index, ratio);
            }
            attempted.delete(index);
            processed += 1;
            // 每 8 个槽位让出一次事件循环：既保持滚动 / 点击响应，也避免
            // 数千页全量切换时给每个槽位都付一次定时器下限。
            if (processed % 8 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
        }
        if (!isActive()) return;
        state.feedQualityPriority.clear();
        pruneUnusedOriginals();
        updateQualityUi();
        if (failed > 0) {
            showToast('有 ' + failed + ' 页画质未能切换，已保留当前可读的图片。');
        }
    }

    function queueFeedQualityRefresh() {
        const feed = state.feed;
        if (!feed || !feed.alive || !isFeedReady()) {
            updateQualityUi();
            return;
        }
        state.feedQualityPriority.clear();
        const job = ++state.qualityJob;
        startFeedQualityLoop(job);
    }

    function queueFeedOriginalRestore(indices) {
        if (!indices || !indices.length || state.allOriginal) return;
        requestFeedQualitySync(indices);
    }

    async function loadFeedPage(feed, index) {
        if (!feed || !feed.alive || feed !== state.feed || (!isFeedReady() && !feed.prefilling)) return;
        const slot = feed.slots[index];
        if (!slot || slot.state !== 'idle') return;
        slot.state = 'loading';
        const loadId = ++slot.loadId;
        slot.slot.classList.add('is-loading');
        slot.slot.setAttribute('aria-busy', 'true');
        if (slot.errorEl) {
            slot.errorEl.remove();
            slot.errorEl = null;
        }

        const isCurrent = () => feed.alive &&
            feed === state.feed &&
            feed.epoch === state.feedEpoch &&
            loadId === slot.loadId;

        try {
            const entry = await warmDisplayPageForDemand(index);
            if (!isCurrent()) return;
            if (!entry || !isDisplayEntryCurrent(index, entry)) {
                throw new ZipError('STALE', '页面预热已取消');
            }
            if (entry.status !== 'ready') {
                throw entry.error || new ZipError('IMAGE_DECODE_FAILED', '图片解码失败');
            }
            // 预热完成时 entry.img 已经解码；直接把同一个节点挂进槽位，首次显示
            // 不需要再赋 src / decode 一次。重试或换原图时也复用这份解码结果。
            adoptFeedSlotImage(feed, index, entry.img);
            const naturalWidth = slot.img.naturalWidth;
            const naturalHeight = slot.img.naturalHeight;
            if (!(naturalWidth > 0) || !(naturalHeight > 0)) {
                throw new ZipError('IMAGE_DECODE_FAILED', '图片解码失败');
            }
            const naturalRatio = naturalHeight / naturalWidth;
            if (Math.abs(naturalRatio - slot.ratio) > 0.0005) {
                applyFeedRatio(feed, index, naturalRatio);
            }
            if (!isCurrent()) return;
            slot.state = 'loaded';
            feed.unsettled = Math.max(0, feed.unsettled - 1);
            slot.slot.classList.remove('is-loading', 'is-error');
            slot.slot.classList.add('is-loaded');
            slot.slot.setAttribute('aria-busy', 'false');
            // 加载期间用户可能切换过画质（例如单页重试时点“全部改为原图”）；
            // 加载完成若采用的仍是旧变体，立刻重新纳入协调循环。
            if (isFeedReady() && entry.kind !== feedQualityDesiredKind(index)) {
                requestFeedQualitySync([index]);
            }
        } catch (err) {
            if (!isCurrent()) return;
            if (!state.warmImages.has(slot.img)) slot.img.removeAttribute('src');
            discardCachedPage(index);
            slot.state = 'error';
            feed.unsettled = Math.max(0, feed.unsettled - 1);
            slot.slot.classList.remove('is-loading', 'is-loaded');
            slot.slot.classList.add('is-error');
            slot.slot.setAttribute('aria-busy', 'false');
            showFeedPageError(feed, slot, err);
        }
    }

    function showFeedPageError(feed, slot, err) {
        if (slot.errorEl) slot.errorEl.remove();
        const box = document.createElement('div');
        box.className = 'feed-error';
        const svgNS = 'http://www.w3.org/2000/svg';
        const icon = document.createElementNS(svgNS, 'svg');
        icon.setAttribute('class', 'icon');
        icon.setAttribute('aria-hidden', 'true');
        const use = document.createElementNS(svgNS, 'use');
        use.setAttribute('href', '#i-warning');
        icon.appendChild(use);
        const message = document.createElement('p');
        message.textContent = describePageError(err, { name: slot.name });
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'feed-retry';
        retry.textContent = '重试这一页';
        retry.addEventListener('click', () => { retryFeedPage(feed, slot.index); });
        box.append(icon, message, retry);
        slot.slot.appendChild(box);
        slot.errorEl = box;
        console.warn('[ZIP Reader] 连续模式页面加载失败', slot.name, err);
    }

    function retryFeedPage(feed, index) {
        if (!feed || !feed.alive || feed !== state.feed || !isFeedReady()) return;
        const slot = feed.slots[index];
        if (!slot || slot.state === 'loading' || slot.state === 'loaded') return;
        if (slot.errorEl) {
            slot.errorEl.remove();
            slot.errorEl = null;
        }
        discardCachedPage(index);
        slot.loadId += 1;
        feed.unsettled += 1;
        slot.state = 'idle';
        slot.slot.classList.remove('is-error');
        slot.slot.setAttribute('aria-busy', 'false');
        refreshFeedWindow(feed);
    }

    function applyFeedRatio(feed, index, ratio) {
        const slot = feed.slots[index];
        if (!slot) return;
        if (!Number.isFinite(ratio) || ratio < 0.01 || ratio >= 1000) return;
        if (Math.abs(slot.ratio - ratio) < 0.0005) return;
        let anchor = null;
        if (isFeedReady() && feed === state.feed) {
            anchor = captureFeedTopAnchor(feed);
            if (!anchor) anchor = captureFeedCenterAnchor(feed);
        }
        slot.ratio = ratio;
        slot.slot.style.setProperty('--page-ratio', ratio.toFixed(6));
        if (feed.metrics) {
            feed.metrics = updatePageHeight(
                feed.metrics,
                index,
                slot.slot.getBoundingClientRect().height
            );
        }
        if (anchor) restoreFeedAnchor(feed, anchor);
        feed.lastScrollTop = els.stage.scrollTop;
        feed.lastMoveAt = 0;
        feed.velocity = 0;
        refreshFeedWindow(feed);
    }

    function clamp01(value) {
        return Math.min(1, Math.max(0, value));
    }

    // 记下视口内某个客户端坐标对应的页面及其页内相对位置（0–1）。
    // 窗口调整为阅读位置、缩放为指针锚点、以及页面实际比例修正时共用。
    function captureFeedAnchorAtClientPoint(feed, clientX, clientY) {
        if (!feed || !feed.alive || !isFeedReady()) return null;
        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        if (!(clientX >= stageRect.left && clientX <= stageRect.left + stage.clientWidth &&
            clientY >= stageRect.top && clientY <= stageRect.top + stage.clientHeight)) {
            return null;
        }
        const metrics = measureFeedMetrics(feed);
        const contentY = stage.scrollTop + (clientY - stageRect.top);
        const index = findPageAtOffset(metrics.offsets, metrics.heights, contentY);
        if (index < 0) return null;
        const rect = feed.slots[index].slot.getBoundingClientRect();
        if (!(rect.width > 0) || !(rect.height > 0)) return null;
        if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
        return {
            index,
            fx: clamp01((clientX - rect.left) / rect.width),
            fy: clamp01((clientY - rect.top) / rect.height),
            clientX,
            clientY
        };
    }

    function captureFeedZoomAnchor(point) {
        if (!isFeedReady()) return null;
        const feed = state.feed;
        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        const centerX = stageRect.left + stage.clientWidth / 2;
        const centerY = stageRect.top + stage.clientHeight / 2;
        let clientX = centerX;
        let clientY = centerY;
        if (point && Number.isFinite(point.clientX) && Number.isFinite(point.clientY)) {
            clientX = point.clientX;
            clientY = point.clientY;
        }
        let anchor = captureFeedAnchorAtClientPoint(feed, clientX, clientY);
        if (!anchor && (clientX !== centerX || clientY !== centerY)) {
            anchor = captureFeedAnchorAtClientPoint(feed, centerX, centerY);
        }
        return anchor;
    }

    function captureFeedTopAnchor(feed) {
        if (!feed || !feed.alive) return null;
        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        return captureFeedAnchorAtClientPoint(
            feed,
            stageRect.left + stage.clientWidth / 2,
            stageRect.top + 1
        );
    }

    function captureFeedCenterAnchor(feed) {
        if (!feed || !feed.alive) return null;
        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        return captureFeedAnchorAtClientPoint(
            feed,
            stageRect.left + stage.clientWidth / 2,
            stageRect.top + stage.clientHeight / 2
        );
    }

    // targetPoint 可选：缩放时锚点要回到原来的指针屏幕坐标；窗口宽度变化时，
    // 原来视口中心的那个页面点应回到新视口的中心，而不是留在旧宽度下的屏幕 x。
    function restoreFeedAnchor(feed, anchor, targetPoint) {
        if (!feed || !feed.alive || !anchor) return;
        const slot = feed.slots[anchor.index];
        if (!slot) return;
        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        const rect = slot.slot.getBoundingClientRect();
        if (!(rect.width > 0) || !(rect.height > 0)) return;
        const targetX = targetPoint && Number.isFinite(targetPoint.clientX)
            ? targetPoint.clientX
            : anchor.clientX;
        const targetY = targetPoint && Number.isFinite(targetPoint.clientY)
            ? targetPoint.clientY
            : anchor.clientY;
        const contentLeft = stage.scrollLeft + rect.left - stageRect.left;
        const contentTop = stage.scrollTop + rect.top - stageRect.top;
        const targetLeft = contentLeft + anchor.fx * rect.width - (targetX - stageRect.left);
        const targetTop = contentTop + anchor.fy * rect.height - (targetY - stageRect.top);
        stage.scrollLeft = Math.max(0, targetLeft);
        stage.scrollTop = Math.max(0, targetTop);
    }

    function scrollToFeedPage(feed, index, options) {
        if (!feed || !feed.alive || feed !== state.feed || !isFeedReady()) return;
        const target = clampIndex(index, feed.slots.length);
        if (target < 0) return;
        const previousOriginal = target !== state.current && state.currentOriginalPages.size > 0
            ? Array.from(state.currentOriginalPages)
            : null;
        if (previousOriginal) state.currentOriginalPages.clear();
        const metrics = measureFeedMetrics(feed);
        const stage = els.stage;
        stage.scrollLeft = 0;
        const maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);
        stage.scrollTop = Math.min(metrics.offsets[target] || 0, maxScroll);
        feed.navOverride = { index: target, scrollTop: stage.scrollTop };
        feed.direction = 1;
        feed.velocity = 0;
        feed.lastMoveAt = 0;
        feed.lastScrollTop = stage.scrollTop;
        feed.lastScrollAt = performance.now();
        state.current = target;
        if (previousOriginal) queueFeedOriginalRestore(previousOriginal);
        updateNav();
        markFeedCurrentSlot(feed, target);
        if (!options || options.save !== false) saveCurrentProgress();
        refreshFeedWindow(feed);
    }

    function resizeContinuousFeed() {
        const feed = state.feed;
        if (!feed || !feed.alive || !isFeedReady()) return;
        const newBaseWidth = getFeedBaseWidth();
        if (Math.abs(newBaseWidth - feed.baseWidth) < 0.5) {
            // 仅高度变化时不必重排页面宽度，但可见范围可能变大 / 变小，
            // 需要刷新预加载顺序（否则新露出的页会停在未加载占位）。
            refreshFeedWindow(feed);
            return;
        }
        // 优先用上一次正常布局时记下的锚点：进入 resize 回调时 stage 已经是
        // 新宽度，此时再量「当前视口中心」拿到的是新位置，而不是原阅读位置。
        let anchor = feed.resizeAnchor;
        let anchorAtTop = Boolean(anchor);
        if (!anchor) anchor = captureFeedTopAnchor(feed);
        if (!anchor) {
            anchorAtTop = false;
            anchor = captureFeedCenterAnchor(feed);
        }
        const oldBaseWidth = feed.baseWidth;
        feed.baseWidth = newBaseWidth;
        els.feed.style.setProperty('--feed-base-width', newBaseWidth.toFixed(2) + 'px');
        feed.metrics = scaleMetrics(feed.metrics, newBaseWidth / oldBaseWidth) || feed.metrics;
        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        if (anchor) {
            const targetY = anchorAtTop
                ? stageRect.top + 1
                : stageRect.top + stage.clientHeight / 2;
            restoreFeedAnchor(feed, anchor, {
                clientX: stageRect.left + stage.clientWidth / 2,
                clientY: targetY
            });
        }
        feed.lastScrollTop = els.stage.scrollTop;
        feed.lastMoveAt = 0;
        feed.velocity = 0;
        refreshFeedWindow(feed);
    }

    function goToPage(index, options) {
        if (!state.archive || !state.pages.length) return;
        if (!Number.isInteger(index) || index < 0 || index >= state.pages.length) return;
        if (state.current >= 0 && index !== state.current) {
            state.warmDirection = index > state.current ? 1 : -1;
        }
        if (!options || options.resetWheel !== false) state.wheelGate.reset();
        if (isContinuousMode()) {
            if (isFeedReady()) {
                scrollToFeedPage(state.feed, index, options);
            } else if (state.feedPreparing) {
                // 连续模式仍在量取页面尺寸：先记下目标页，准备完成后直接落到那里。
                state.current = index;
                updateNav();
                saveCurrentProgress();
            }
            return;
        }
        if (isDoubleMode()) {
            state.toggleAnchor = index;
            const resolved = resolveSpread(state.pages.length, index, state.firstPageSingle);
            if (resolved) displaySpread(resolved.index, options);
            return;
        }
        displayPage(index, options);
    }

    function goRelative(delta, options) {
        if (!state.archive || state.current < 0) return;
        if (isDoubleMode()) {
            const currentSpread = resolveSpread(state.pages.length, state.current, state.firstPageSingle);
            if (!currentSpread) return;
            const target = spreadAt(state.pages.length, currentSpread.index + delta, state.firstPageSingle);
            if (!target) return;
            goToPage(target.start, options);
            return;
        }
        goToPage(state.current + delta, options);
    }

    // 「整页 / 双页」模式下，当前内容超出阅读区时允许滚轮先滚动。
    // 内容完全放得下时，把滚动量交给翻组判定。
    function canScrollStage(direction) {
        if (isContinuousMode()) return false;
        if (!els.pageError.hidden) return false;
        if (isDoubleMode() && !isSpreadReady()) return false;
        const stage = els.stage;
        const stageRect = stage.getBoundingClientRect();
        const viewportBottom = stageRect.top + stage.clientHeight;
        let overflows;
        if (isDoubleMode()) {
            const spreadRect = els.spread.getBoundingClientRect();
            overflows = spreadRect.height > 0 &&
                (spreadRect.top < stageRect.top - 1 || spreadRect.bottom > viewportBottom + 1);
        } else {
            // 用图片自身的实际位置判断是否真的超出阅读区。不能只看图片高度：
            // 适合整页有 16px 上下留白、可能出现横向滚动条，图片高度略小于阅读区时
            // 仍可能溢出几像素；适合宽度则有 28px 底部留白，图片完整可见时也不应滚动。
            const imageRect = els.pageImage.getBoundingClientRect();
            overflows = imageRect.height > 0 &&
                (imageRect.top < stageRect.top - 1 || imageRect.bottom > viewportBottom + 1);
        }
        if (!overflows) return false;
        const maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);
        if (maxScroll <= 1) return false;
        return direction > 0
            ? stage.scrollTop < maxScroll - 1
            : stage.scrollTop > 1;
    }

    function handleStageWheel(event) {
        if (!state.archive || state.current < 0 || els.reader.hidden) return;
        if (event.defaultPrevented) return;
        // 连续模式完全交给浏览器原生滚动；Ctrl / Meta + 滚轮由 window 上的
        // handleZoomWheel 拦截并缩放页面，不在这里做翻页判定。
        if (isContinuousMode()) return;
        if (!event.ctrlKey && !event.metaKey) state.zoomGesture = null;
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        if (Math.abs(event.deltaY) < 0.5) return;
        if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;

        const direction = event.deltaY > 0 ? 1 : -1;
        if (state.pageBusy || !els.pageLoading.hidden ||
            (isDoubleMode() && state.spreadView && state.spreadView.loading)) {
            // 当前页还在读取/解码/定位。此时 DOM 仍是旧页的滚动尺寸，
            // 先拦住滚轮，等新页落地后再按新页的 scrollTop / scrollHeight 判定。
            event.preventDefault();
            return;
        }
        const scrollable = canScrollStage(direction);
        let hasTarget;
        if (isDoubleMode()) {
            const currentSpread = resolveSpread(state.pages.length, state.current, state.firstPageSingle);
            hasTarget = Boolean(
                currentSpread &&
                spreadAt(state.pages.length, currentSpread.index + direction, state.firstPageSingle)
            );
        } else {
            const target = state.current + direction;
            hasTarget = target >= 0 && target < state.pages.length;
        }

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
        if (isContinuousMode()) {
            if (isFeedReady()) retryFeedPage(state.feed, state.current);
            return;
        }
        if (isDoubleMode()) {
            const view = state.spreadView;
            if (!view || !view.spread || view.loading) return;
            const failed = Array.from(view.errors.keys());
            if (!failed.length) return;
            failed.forEach((pageIndex) => discardCachedPage(pageIndex));
            els.pageError.hidden = true;
            resetPageErrorUi();
            displaySpread(view.spread.index, { scrollEdge: 'top' });
            return;
        }
        const index = state.current;
        discardCachedPage(index);
        els.pageError.hidden = true;
        displayPage(index);
    }

    function setFirstPageSingle(enabled) {
        if (!isDoubleMode() || !state.archive || state.current < 0) return;
        const next = Boolean(enabled);
        if (state.firstPageSingle === next) return;
        const anchorPage = Number.isInteger(state.toggleAnchor) &&
            state.toggleAnchor >= 0 && state.toggleAnchor < state.pages.length
            ? state.toggleAnchor
            : state.current;
        state.firstPageSingle = next;
        state.fitEpoch += 1;
        state.zoom = 1;
        state.zoomGesture = null;
        state.wheelGate.reset();
        state.displayToken += 1;
        state.currentOriginalPages.clear();
        updateZoomUi();
        updateFitUi();
        const resolved = resolveSpread(state.pages.length, anchorPage, next);
        showToast(next
            ? '首页单开已开启：第 1 页单独占满双页，从第 2 页起两页一组。'
            : '首页单开已关闭：从第 1 页起两页一组。');
        if (resolved) displaySpread(resolved.index, { scrollEdge: 'top' });
    }

    function restartReading() {
        if (!state.archive || !state.pages.length) return;
        const previousOriginal = state.currentOriginalPages.size > 0
            ? Array.from(state.currentOriginalPages)
            : null;
        if (previousOriginal) state.currentOriginalPages.clear();
        state.wheelGate.reset();
        state.zoomGesture = null;
        state.toggleAnchor = 0;
        if (isContinuousMode()) {
            if (previousOriginal) queueFeedOriginalRestore(previousOriginal);
            goToPage(0);
        } else if (state.current === 0) {
            if (previousOriginal) {
                if (isDoubleMode()) {
                    const view = state.spreadView;
                    if (view && view.spread) displaySpread(view.spread.index, { scrollEdge: 'top' });
                } else {
                    displayPage(0, { scrollEdge: 'top' });
                }
            }
            els.stage.scrollTop = 0;
            els.stage.scrollLeft = 0;
            saveCurrentProgress();
        } else {
            goToPage(0);
        }
        showToast('已回到第 1 页，并重置了这本漫画的阅读进度。');
    }

    function qualityInteractionBlocked() {
        if (!state.archive || state.current < 0 || state.feedPreparing || state.pageBusy) return true;
        if (isDoubleMode() && state.spreadView &&
            (state.spreadView.loading || state.spreadView.retryingSide >= 0)) {
            return true;
        }
        return false;
    }

    function refreshPagedQualityView() {
        if (!state.archive || isContinuousMode()) return;
        state.warmPumpToken += 1;
        state.warmPumpRunning = false;
        state.warmScanCursor = 0;
        if (isDoubleMode()) {
            const view = state.spreadView;
            if (!view || !view.spread) return;
            displaySpread(view.spread.index, { preserveView: true });
        } else {
            displayPage(state.current, { preserveView: true });
        }
    }

    function toggleCurrentOriginal() {
        if (qualityInteractionBlocked()) {
            showToast('页面还在加载，请稍候再切换画质。');
            return;
        }
        if (state.allOriginal) return;
        const targets = getCurrentPreviewTargets();
        if (!targets.length) return;
        const active = targets.every((index) => state.currentOriginalPages.has(index));
        if (active) {
            state.currentOriginalPages.clear();
        } else {
            state.currentOriginalPages = new Set(targets);
        }
        state.qualityUiKey = '';
        updateQualityUi();
        if (isContinuousMode()) {
            queueFeedQualityRefresh();
        } else {
            refreshPagedQualityView();
        }
        showToast(active
            ? '当前图已恢复压缩预览。'
            : '当前图已切换为原图；离开当前页后会自动恢复压缩预览。');
    }

    function toggleAllOriginal() {
        if (qualityInteractionBlocked()) {
            showToast('页面还在加载，请稍候再切换画质。');
            return;
        }
        const next = !state.allOriginal;
        state.allOriginal = next;
        state.currentOriginalPages.clear();
        state.qualityUiKey = '';
        updateQualityUi();
        if (isContinuousMode()) {
            queueFeedQualityRefresh();
        } else {
            refreshPagedQualityView();
        }
        showToast(next
            ? '已全部改为原图；点击「全部用压缩图」可恢复自动压缩。'
            : '已恢复自动压缩：内存占用大的页面使用压缩图。');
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
        els.fitDoubleBtn.addEventListener('click', () => { setFit('double'); });
        els.fitWidthBtn.addEventListener('click', () => { setFit('width'); });
        els.firstPageSingleBtn.addEventListener('click', () => {
            setFirstPageSingle(!state.firstPageSingle);
        });
        els.currentOriginalBtn.addEventListener('click', toggleCurrentOriginal);
        els.allOriginalBtn.addEventListener('click', toggleAllOriginal);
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
        els.spreadRetryA.addEventListener('click', () => { retrySpreadFailedSide(0); });
        els.spreadRetryB.addEventListener('click', () => { retrySpreadFailedSide(1); });
        // 整页图会在 pageWarm 的多个 <img> 节点之间切换，不能只给最初的
        // #pageImage 绑定事件；在稳定的容器上统一拦截图片拖拽。
        els.viewport.addEventListener('dragstart', (event) => {
            if (event.target && event.target.tagName === 'IMG') event.preventDefault();
        });
        els.spreadImageA.addEventListener('dragstart', (event) => { event.preventDefault(); });
        els.spreadImageB.addEventListener('dragstart', (event) => { event.preventDefault(); });
        els.stage.addEventListener('wheel', handleStageWheel, { passive: false });
        els.stage.addEventListener('scroll', handleFeedScroll, { passive: true });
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
            // 焦点在按钮 / 链接上时，空格应激活该控件（例如页内「重试这一页」），
            // 而不是被页面快捷键抢走变成「下一页」。
            if (event.key === ' ' && target && typeof target.closest === 'function' &&
                target.closest('button, a, input, textarea, select, [contenteditable]')) return;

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

        window.addEventListener('beforeunload', () => { persistProgress({ immediate: true }); });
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
