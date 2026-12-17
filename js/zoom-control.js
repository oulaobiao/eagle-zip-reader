/*
 * Ctrl / Cmd + 滚轮缩放的计算模块。
 *
 * 这里只负责缩放倍率的计算与限制，不读写 DOM。
 * 缩放倍率是相对于当前「适合整页 / 适合宽度」基准的倍数：1 表示 100%。
 * 鼠标滚轮向上（deltaY < 0）放大，向下（deltaY > 0）缩小。
 */
(function (root) {
    'use strict';

    const DEFAULT_OPTIONS = Object.freeze({
        // 允许的缩放范围：10%–400%。
        min: 0.1,
        max: 4,
        // 每累计 100px 滚动量，倍率乘以（或除以）该值；一次 wheel 事件最多折算 100px。
        step: 1.1,
        wheelPixels: 100,
        maxWheelPixels: 100,
        // deltaMode=1（按行）时每行折算的像素数。
        lineHeight: 36
    });

    function positiveNumber(value, fallback) {
        return Number.isFinite(value) && value > 0 ? value : fallback;
    }

    function resolveOptions(options) {
        const source = options || {};
        const min = positiveNumber(source.min, DEFAULT_OPTIONS.min);
        const max = positiveNumber(source.max, DEFAULT_OPTIONS.max);
        return {
            min,
            max: max > min ? max : DEFAULT_OPTIONS.max,
            step: positiveNumber(source.step, DEFAULT_OPTIONS.step),
            wheelPixels: positiveNumber(source.wheelPixels, DEFAULT_OPTIONS.wheelPixels),
            maxWheelPixels: positiveNumber(source.maxWheelPixels, DEFAULT_OPTIONS.maxWheelPixels),
            lineHeight: positiveNumber(source.lineHeight, DEFAULT_OPTIONS.lineHeight)
        };
    }

    function clampZoom(value, options) {
        const cfg = resolveOptions(options);
        const zoom = Number(value);
        if (!Number.isFinite(zoom) || zoom <= 0) return 1;
        return Math.min(cfg.max, Math.max(cfg.min, zoom));
    }

    /**
     * 把一个 wheel 事件的 deltaY 换算成缩放用的像素量，并限制单次事件的影响。
     * 返回负值表示向上滚（放大），正值表示向下滚（缩小）。
     */
    function normalizeWheelPixels(deltaY, deltaMode, options) {
        const cfg = resolveOptions(options);
        const raw = Number(deltaY);
        if (!Number.isFinite(raw) || raw === 0) return 0;
        let pixels = raw;
        if (deltaMode === 1) {
            pixels = raw * cfg.lineHeight;
        } else if (deltaMode === 2) {
            const pageHeight = Number.isFinite(options && options.pageHeight)
                ? Math.max(0, options.pageHeight)
                : 0;
            pixels = raw * pageHeight;
        }
        if (!Number.isFinite(pixels) || pixels === 0) return 0;
        if (Math.abs(pixels) > cfg.maxWheelPixels) {
            pixels = Math.sign(pixels) * cfg.maxWheelPixels;
        }
        return pixels;
    }

    /**
     * 根据一次 wheel 事件返回新的缩放倍率。
     * 事件格式：{ deltaY, deltaMode, pageHeight }。
     */
    function applyWheelZoom(currentZoom, event, options) {
        const cfg = resolveOptions(options);
        const base = clampZoom(currentZoom, cfg);
        const source = event || {};
        const pixels = normalizeWheelPixels(source.deltaY, source.deltaMode, {
            min: cfg.min,
            max: cfg.max,
            step: cfg.step,
            wheelPixels: cfg.wheelPixels,
            maxWheelPixels: cfg.maxWheelPixels,
            lineHeight: cfg.lineHeight,
            pageHeight: source.pageHeight
        });
        if (pixels === 0) return base;
        // 向上滚（负值）对应正指数，即放大；向下滚相反。
        const steps = -pixels / cfg.wheelPixels;
        return clampZoom(base * Math.pow(cfg.step, steps), cfg);
    }

    /**
     * 工具栏按钮使用的离散步进：direction > 0 放大，direction < 0 缩小。
     */
    function applyStepZoom(currentZoom, direction, options) {
        const cfg = resolveOptions(options);
        const base = clampZoom(currentZoom, cfg);
        const amount = Number(direction);
        if (!Number.isFinite(amount) || amount === 0) return base;
        return clampZoom(base * Math.pow(cfg.step, Math.sign(amount)), cfg);
    }

    function formatZoomPercent(zoom, options) {
        return Math.round(clampZoom(zoom, options) * 100) + '%';
    }

    /**
     * 工具栏 − / + 是否已到对应的显示极限。
     * 以界面显示的整数百分比为准：倍率可能因连续乘除而略高于 0.1
     * （例如 0.101526 显示为 10%），此时不应还能再点一次“缩小”。
     */
    function isAtZoomLimit(zoom, direction, options) {
        const cfg = resolveOptions(options);
        const amount = Number(direction);
        if (!Number.isFinite(amount) || amount === 0) return false;
        const currentPercent = Math.round(clampZoom(zoom, cfg) * 100);
        return amount < 0
            ? currentPercent <= Math.round(cfg.min * 100)
            : currentPercent >= Math.round(cfg.max * 100);
    }

    const kit = {
        applyWheelZoom,
        applyStepZoom,
        normalizeWheelPixels,
        clampZoom,
        formatZoomPercent,
        isAtZoomLimit,
        DEFAULT_OPTIONS
    };

    root.ZoomControlKit = kit;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = kit;
    }
})(typeof window !== 'undefined' ? window : globalThis);
