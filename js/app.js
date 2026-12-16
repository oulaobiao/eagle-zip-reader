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
    const {
        findPageAtOffset,
        findTopPage,
        findVisibleRange,
        buildPreloadPlan,
        clampIndex
    } = window.ContinuousScrollKit;
    const { parseImageDimensions } = window.ImageSizeKit;
    const {
        resolveSpread,
        spreadAt,
        computeSpreadGeometry,
        DEFAULT_PAGE_GUTTER
    } = window.SpreadLayoutKit;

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
            error: els.spreadErrorA,
            text: els.spreadErrorTextA,
            retry: els.spreadRetryA
        },
        {
            frame: els.spreadSideB,
            img: els.spreadImageB,
            error: els.spreadErrorB,
            text: els.spreadErrorTextB,
            retry: els.spreadRetryB
        }
    ];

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
        cacheEpoch: 0,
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
        state.fitEpoch += 1;
        state.zoom = 1;
        state.zoomGesture = null;
        state.wheelGate.reset();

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
                    feed.metrics = null;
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
                abortContinuousFeed({ resetCache: true });
            }
            state.toggleAnchor = state.current;
            state.displayToken += 1;
            clearSpreadView();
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
            abortContinuousFeed({ resetCache: true });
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
                feed.metrics = null;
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

    function resetPageCache() {
        state.cacheEpoch += 1;
        const oldCache = state.pageCache;
        state.pageCache = new Map();
        state.pagePromises = new Map();
        revokeCache(oldCache);
    }

    function invalidateReader() {
        state.session++;
        state.displayToken++;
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
        const page = state.pages[index];
        if (!archive || !page) return Promise.reject(new ZipError('STALE', '没有可读取的页面'));

        const promise = (async function () {
            const bytes = await archive.readPage(page);
            if (state.archive !== archive || cacheEpoch !== state.cacheEpoch) {
                throw new ZipError('STALE', '漫画已切换');
            }
            const blob = new Blob(
                [new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)],
                { type: mimeTypeForName(page.name) }
            );
            const url = URL.createObjectURL(blob);
            if (state.archive !== archive || cacheEpoch !== state.cacheEpoch) {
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
                if (state.archive === archive && cacheEpoch === state.cacheEpoch) prunePageCache();
            },
            () => {
                if (promises.get(index) === promise) promises.delete(index);
                if (state.archive === archive && cacheEpoch === state.cacheEpoch) prunePageCache();
            }
        );
        return promise;
    }

    function prunePageCache() {
        // 连续模式自己管理保留窗口（视口内多页 + 预加载页），不按单页缓存裁剪。
        if (!state.archive || isContinuousMode()) return;
        let keep;
        if (isDoubleMode()) {
            // 双页模式保留当前组及前后各一组（最多 6 页），翻组与回退都无需重读。
            keep = new Set();
            const count = state.pages.length;
            const currentSpread = resolveSpread(count, state.current, state.firstPageSingle);
            if (currentSpread) {
                for (let i = currentSpread.index - 1; i <= currentSpread.index + 1; i += 1) {
                    const spread = spreadAt(count, i, state.firstPageSingle);
                    if (spread) spread.pages.forEach((pageIndex) => keep.add(pageIndex));
                }
            }
        } else {
            keep = new Set([state.current - 1, state.current, state.current + 1]);
        }
        for (const [index, entry] of state.pageCache) {
            if (!keep.has(index)) {
                state.pageCache.delete(index);
                try { URL.revokeObjectURL(entry.url); } catch (err) { /* ignore */ }
            }
        }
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
        if (isContinuousMode()) return;
        if (isDoubleMode()) {
            if (archive !== state.archive) return;
            const count = state.pages.length;
            const current = resolveSpread(count, index, state.firstPageSingle);
            if (!current) return;
            // 预读下一组和上一组；当前组的两页在显示时已经读取或处于读取中。
            for (const offset of [1, -1]) {
                const neighbor = spreadAt(count, current.index + offset, state.firstPageSingle);
                if (!neighbor) continue;
                for (const pageIndex of neighbor.pages) {
                    if (archive !== state.archive || !isDoubleMode()) return;
                    if (state.pageCache.has(pageIndex) || state.pagePromises.has(pageIndex)) continue;
                    getPageUrl(pageIndex)
                        .then(() => {
                            if (state.archive === archive && isDoubleMode()) prunePageCache();
                        })
                        .catch(() => { /* 预加载失败不打扰当前阅读，翻到那一组时再处理 */ });
                }
            }
            return;
        }
        [index + 1, index - 1].forEach((neighbor) => {
            if (archive !== state.archive || neighbor < 0 || neighbor >= state.pages.length) return;
            if (state.pageCache.has(neighbor) || state.pagePromises.has(neighbor)) return;
            getPageUrl(neighbor)
                .then(() => { if (state.archive === archive) prunePageCache(); })
                .catch(() => { /* 预加载失败不打扰当前阅读，真正翻到那一页时再处理 */ });
        });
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

    function decodeWithImageElement(url) {
        const img = els.pageImage;
        return decodeImageElement(img, url);
    }

    async function displayPage(index, options) {
        if (isContinuousMode() || isDoubleMode()) return;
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
        spreadSideEls.forEach((side) => {
            side.img.removeAttribute('src');
            side.img.alt = '';
            side.frame.hidden = true;
            side.frame.style.width = '';
            side.frame.style.height = '';
            side.frame.classList.remove('is-loaded', 'is-error');
            side.error.hidden = true;
            side.text.textContent = '';
            side.retry.setAttribute('aria-label', '重试这一页');
        });
    }

    function discardCachedPage(index) {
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
    }

    async function loadSpreadSide(view, sideIndex) {
        const pageIndex = view.spread.pages[sideIndex];
        const dom = spreadSideEls[sideIndex];
        const isCurrent = () => Boolean(
            view.alive &&
            view === state.spreadView &&
            view.token === state.displayToken &&
            view.epoch === state.spreadEpoch &&
            view.archive === state.archive &&
            isDoubleMode()
        );

        let url = null;
        try {
            url = await getPageUrl(pageIndex);
        } catch (err) {
            if (!isCurrent() || (err && err.code === 'STALE')) {
                return { sideIndex, status: 'stale' };
            }
            dom.img.removeAttribute('src');
            return { sideIndex, status: 'error', error: err };
        }
        if (!isCurrent()) return { sideIndex, status: 'stale' };

        try {
            await decodeImageElement(dom.img, url);
        } catch (decodeErr) {
            if (!isCurrent()) return { sideIndex, status: 'stale' };
            dom.img.removeAttribute('src');
            discardCachedPage(pageIndex);
            return {
                sideIndex,
                status: 'error',
                error: new ZipError('IMAGE_DECODE_FAILED', '图片解码失败', decodeErr)
            };
        }
        if (!isCurrent()) return { sideIndex, status: 'stale' };

        const naturalWidth = dom.img.naturalWidth;
        const naturalHeight = dom.img.naturalHeight;
        if (!(naturalWidth > 0) || !(naturalHeight > 0)) {
            dom.img.removeAttribute('src');
            discardCachedPage(pageIndex);
            return {
                sideIndex,
                status: 'error',
                error: new ZipError('IMAGE_DECODE_FAILED', '图片解码失败')
            };
        }
        return { sideIndex, status: 'loaded', naturalWidth, naturalHeight, url };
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
                view.sides.push({
                    side: sideIndex,
                    index: pageIndex,
                    page: state.pages[pageIndex],
                    state: 'loaded',
                    naturalWidth: result.naturalWidth,
                    naturalHeight: result.naturalHeight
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
            dom.img.removeAttribute('src');
            dom.frame.hidden = true;
            dom.frame.classList.remove('is-loaded', 'is-error');
            dom.error.hidden = true;
        }

        if (view.errors.size === spread.pages.length) {
            showSpreadError(view);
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
        applySpreadLayout(null);
        els.spread.classList.add('is-ready');

        const landAtBottom = opts.scrollEdge === 'bottom' && opts.fitEpochAtStart === state.fitEpoch;
        els.stage.scrollLeft = 0;
        els.stage.scrollTop = landAtBottom ? els.stage.scrollHeight : 0;

        preloadAround(spread.start, view.archive);
        prunePageCache();
    }

    function displaySpread(spreadIndex, options) {
        if (!isDoubleMode() || !state.archive || !state.pages.length) return;
        state.zoomGesture = null;
        const opts = options || {};
        const spread = spreadAt(state.pages.length, spreadIndex, state.firstPageSingle);
        if (!spread) return;
        const scrollEdge = opts.scrollEdge === 'bottom' ? 'bottom' : 'top';
        const fitEpochAtStart = state.fitEpoch;
        const archive = state.archive;
        const token = ++state.displayToken;
        const epoch = state.spreadEpoch;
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
            retryingSide: -1
        };
        state.spreadView = view;

        const changed = state.current !== spread.start;
        state.current = spread.start;
        updateNav();
        if (changed) saveCurrentProgress();

        els.pageLoadingText.textContent = spread.pages.length > 1
            ? '正在加载第 ' + (spread.start + 1) + '–' + (spread.end + 1) + ' 页…'
            : '正在加载第 ' + (spread.start + 1) + ' 页…';
        els.pageLoading.hidden = false;
        els.pageError.hidden = true;
        resetPageErrorUi();
        els.spread.classList.remove('is-ready');
        els.spread.style.removeProperty('gap');
        els.spread.setAttribute('aria-busy', 'true');
        els.spread.hidden = false;
        els.pageImage.hidden = true;

        spreadSideEls.forEach((dom, sideIndex) => {
            const hasPage = sideIndex < spread.pages.length;
            dom.img.removeAttribute('src');
            dom.frame.hidden = !hasPage;
            dom.frame.style.width = '';
            dom.frame.style.height = '';
            dom.frame.classList.remove('is-loaded', 'is-error');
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
            .then((loaded) => finalizeSpreadLoad(view, loaded, { scrollEdge, fitEpochAtStart }))
            .catch((err) => {
                if (view !== state.spreadView || view.token !== state.displayToken) return;
                console.warn('[ZIP Reader] 双页加载出现未预期错误', err);
                view.loading = false;
                els.pageLoading.hidden = true;
                els.spread.setAttribute('aria-busy', 'false');
                view.errors.set(spread.start, err);
                showSpreadError(view);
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
            view.sides[sideIndex] = {
                side: sideIndex,
                index: pageIndex,
                page: state.pages[pageIndex],
                state: 'loaded',
                naturalWidth: result.naturalWidth,
                naturalHeight: result.naturalHeight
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
            preloadAround(view.spread.start, view.archive);
            prunePageCache();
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
    }

    // ------------------------------------------------------------------------
    // 连续滚动（原「宽度」模式）
    //
    // 所有页面按窗口宽度适配后上下拼接；图片未加载时先用从文件头读到的宽高比
    // 预留高度。滚动完全交给浏览器原生处理，滚动位置附近及前进方向上的页面
    // 会提前读取、解码并保留，避免每翻到一页才加载一张图。
    // ------------------------------------------------------------------------

    const MAX_FEED_LOADS = 4;
    const FEED_FALLBACK_RATIO = 1.45;

    function getFeedBaseWidth() {
        return Math.max(1, els.stage.clientWidth);
    }

    function abortContinuousFeed(options) {
        state.feedEpoch += 1;
        state.feedPreparing = false;
        const feed = state.feed;
        if (feed) {
            feed.alive = false;
            for (const slot of feed.slots) {
                slot.loadId += 1;
                if (slot.img) slot.img.removeAttribute('src');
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
                const bytes = await archive.readPage(pages[i]);
                dims = parseImageDimensions(bytes);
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
        clearSpreadView();
        abortContinuousFeed({ resetCache: true });
        const epoch = state.feedEpoch;
        const archive = state.archive;
        const pages = state.pages;
        state.feedPreparing = true;
        state.current = clampIndex(Number.isInteger(target) ? target : state.current, pages.length);

        els.pageLoading.hidden = true;
        els.pageError.hidden = true;
        resetPageErrorUi();
        els.pageImage.classList.remove('is-ready');
        els.pageImage.removeAttribute('src');
        els.pageImage.hidden = false;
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
        state.feedPreparing = false;
        buildContinuousFeed(archive, ratios);
    }

    function buildContinuousFeed(archive, ratios) {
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
            const img = document.createElement('img');
            img.className = 'feed-image';
            img.alt = '';
            img.draggable = false;
            img.decoding = 'async';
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
                errorEl: null
            });
        }

        els.feed.replaceChildren(fragment);
        els.feed.style.setProperty('--feed-base-width', baseWidth.toFixed(2) + 'px');
        els.feed.style.setProperty('--feed-zoom', String(state.zoom));
        els.feed.hidden = false;
        els.viewport.hidden = true;
        els.pageLoading.hidden = true;
        els.pageError.hidden = true;

        const now = performance.now();
        const feed = {
            archive,
            epoch: state.feedEpoch,
            baseWidth,
            slots,
            metrics: null,
            alive: true,
            direction: 1,
            lastScrollTop: 0,
            lastScrollAt: now,
            lastMoveAt: 0,
            velocity: 0,
            scrollRaf: 0,
            activeSlot: null,
            resizeAnchor: null,
            navOverride: null
        };
        state.feed = feed;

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
        if (feed.activeSlot) feed.activeSlot.slot.removeAttribute('aria-current');
        const slot = feed.slots[index];
        if (slot) {
            slot.slot.setAttribute('aria-current', 'page');
            feed.activeSlot = slot;
        }
    }

    function syncFeedActivePage(feed, metrics) {
        const stage = els.stage;
        const count = feed.slots.length;
        const maxScroll = Math.max(0, stage.scrollHeight - stage.clientHeight);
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
            state.current = index;
            updateNav();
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
        // 一个普通滚轮格（约 100px）或更长的滚动条拖动直接按快速处理；
        // 触控板的小步长连续事件则看最近速度。
        const fast = Math.abs(dy) >= 24 ||
            (now - feed.lastMoveAt < 180 && feed.velocity >= 0.8);

        syncFeedActivePage(feed, metrics);

        const range = findVisibleRange(metrics.offsets, metrics.heights, scrollTop, stage.clientHeight);
        let first = range.start;
        let last = range.end;
        if (last < first) {
            first = clampIndex(state.current, count);
            last = first;
        }
        const plan = buildPreloadPlan({
            count,
            first,
            last,
            direction: feed.direction,
            fast
        });

        for (let i = 0; i < count; i += 1) {
            const slot = feed.slots[i];
            if (slot.state === 'loaded' && (i < plan.keepStart || i > plan.keepEnd)) {
                evictFeedSlot(feed, i);
            }
        }

        let inFlight = 0;
        for (const slot of feed.slots) {
            if (slot.state === 'loading') inFlight += 1;
        }
        for (const index of plan.loadOrder) {
            if (inFlight >= MAX_FEED_LOADS) break;
            const slot = feed.slots[index];
            if (!slot || slot.state !== 'idle') continue;
            inFlight += 1;
            loadFeedPage(feed, index);
        }
        // 正常布局下的视口顶部锚点。窗口尺寸变化发生在两次布局之间，resize
        // 回调只能从这里恢复原来的阅读位置（尤其是放大后横向平移的位置）。
        let stableAnchor = captureFeedTopAnchor(feed);
        if (!stableAnchor) stableAnchor = captureFeedCenterAnchor(feed);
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

    function decodeFeedImage(img) {
        if (typeof img.decode === 'function') return img.decode();
        return new Promise((resolve, reject) => {
            const onLoad = () => { cleanup(); resolve(); };
            const onError = () => { cleanup(); reject(new Error('图片解码失败')); };
            const cleanup = () => {
                img.removeEventListener('load', onLoad);
                img.removeEventListener('error', onError);
            };
            if (img.complete && img.naturalWidth > 0) {
                resolve();
                return;
            }
            img.addEventListener('load', onLoad, { once: true });
            img.addEventListener('error', onError, { once: true });
        });
    }

    async function loadFeedPage(feed, index) {
        if (!feed || !feed.alive || feed !== state.feed || !isFeedReady()) return;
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

        let url = null;
        try {
            url = await getPageUrl(index);
            if (!isCurrent()) {
                releaseCachedPage(index, url);
                return;
            }
            slot.img.src = url;
            await decodeFeedImage(slot.img);
            if (!isCurrent()) {
                slot.img.removeAttribute('src');
                releaseCachedPage(index, url);
                return;
            }
            const naturalWidth = slot.img.naturalWidth;
            const naturalHeight = slot.img.naturalHeight;
            if (!(naturalWidth > 0) || !(naturalHeight > 0)) {
                throw new ZipError('IMAGE_DECODE_FAILED', '图片解码失败');
            }
            const naturalRatio = naturalHeight / naturalWidth;
            if (Math.abs(naturalRatio - slot.ratio) > 0.0005) {
                applyFeedRatio(feed, index, naturalRatio);
            }
            if (!isCurrent()) {
                slot.img.removeAttribute('src');
                releaseCachedPage(index, url);
                return;
            }
            slot.state = 'loaded';
            slot.slot.classList.remove('is-loading', 'is-error');
            slot.slot.classList.add('is-loaded');
            slot.slot.setAttribute('aria-busy', 'false');
            refreshFeedWindow(feed);
        } catch (err) {
            if (!isCurrent()) {
                slot.img.removeAttribute('src');
                if (url) releaseCachedPage(index, url);
                return;
            }
            slot.img.removeAttribute('src');
            if (url) releaseCachedPage(index, url);
            slot.state = 'error';
            slot.slot.classList.remove('is-loading', 'is-loaded');
            slot.slot.classList.add('is-error');
            slot.slot.setAttribute('aria-busy', 'false');
            showFeedPageError(feed, slot, err);
            refreshFeedWindow(feed);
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
        const cached = state.pageCache.get(index);
        if (cached) releaseCachedPage(index, cached.url);
        state.pagePromises.delete(index);
        slot.loadId += 1;
        slot.state = 'idle';
        slot.slot.classList.remove('is-error');
        slot.slot.setAttribute('aria-busy', 'false');
        refreshFeedWindow(feed);
    }

    function evictFeedSlot(feed, index) {
        const slot = feed.slots[index];
        if (!slot || slot.state !== 'loaded') return;
        slot.loadId += 1;
        slot.img.removeAttribute('src');
        slot.slot.classList.remove('is-loaded', 'is-loading');
        slot.slot.setAttribute('aria-busy', 'false');
        slot.state = 'idle';
        const cached = state.pageCache.get(index);
        if (cached) releaseCachedPage(index, cached.url);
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
        feed.metrics = null;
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
            // 需要刷新预加载与淘汰窗口（否则新露出的页会停在未加载占位）。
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
        feed.baseWidth = newBaseWidth;
        els.feed.style.setProperty('--feed-base-width', newBaseWidth.toFixed(2) + 'px');
        feed.metrics = null;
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
        if (!els.pageLoading.hidden) {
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
        const cached = state.pageCache.get(index);
        if (cached) {
            state.pageCache.delete(index);
            try { URL.revokeObjectURL(cached.url); } catch (err) { /* ignore */ }
        }
        state.pagePromises.delete(index);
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
        state.wheelGate.reset();
        state.zoomGesture = null;
        state.toggleAnchor = 0;
        if (isContinuousMode()) {
            goToPage(0);
        } else if (state.current === 0) {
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
        els.fitDoubleBtn.addEventListener('click', () => { setFit('double'); });
        els.fitWidthBtn.addEventListener('click', () => { setFit('width'); });
        els.firstPageSingleBtn.addEventListener('click', () => {
            setFirstPageSingle(!state.firstPageSingle);
        });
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
        els.pageImage.addEventListener('dragstart', (event) => { event.preventDefault(); });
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
