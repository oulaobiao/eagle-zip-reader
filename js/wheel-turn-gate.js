/*
 * 滚轮翻页状态机。
 *
 * 只负责判断一次 wheel 事件是否应该触发翻页，不读写 DOM、不加载页面。
 * 这样既能避免触控板惯性一次划过好几页，又允许鼠标滚轮逐格快速翻页。
 * 适合宽度时，调用方先判断当前页能否继续原生滚动；能滚动时传入 allowTurn: false，
 * 只有到达边界后才把滚动量交给这里累计。
 */
(function (root) {
    'use strict';

    const DEFAULT_OPTIONS = Object.freeze({
        // 累计滚动超过该像素数（已按 deltaMode 归一化）才翻一页。
        // 32px 可覆盖常见的 33/36/40/100px 单格滚轮，同时避免轻触即翻。
        threshold: 32,
        // 同一次连续手势里，两次翻页之间的最短间隔，避免鼠标滚轮一格格连翻太快。
        cooldownMs: 180,
        // 超过这段静默时间就视为一次新手势。
        gestureGapMs: 160,
        // 相邻 wheel 事件间隔短于该值，视为触控板/平滑滚动的连续事件（一次手势最多一页）。
        continuousGapMs: 30,
        // deltaMode=1（按行）时每行折算的像素数。
        lineHeight: 36,
        // deltaMode=0 时，单次原始滚动量达到该值视为离散的鼠标滚轮格。
        notchDelta: 80,
        // 单次事件折算后的滚动量上限，防止异常大的数值直接穿透阈值逻辑。
        maxDelta: 400
    });

    function positiveNumber(value, fallback) {
        return Number.isFinite(value) && value > 0 ? value : fallback;
    }

    function nonNegativeNumber(value, fallback) {
        return Number.isFinite(value) && value >= 0 ? value : fallback;
    }

    function resolveOptions(options) {
        const source = options || {};
        return {
            threshold: positiveNumber(source.threshold, DEFAULT_OPTIONS.threshold),
            cooldownMs: nonNegativeNumber(source.cooldownMs, DEFAULT_OPTIONS.cooldownMs),
            gestureGapMs: positiveNumber(source.gestureGapMs, DEFAULT_OPTIONS.gestureGapMs),
            continuousGapMs: positiveNumber(source.continuousGapMs, DEFAULT_OPTIONS.continuousGapMs),
            lineHeight: positiveNumber(source.lineHeight, DEFAULT_OPTIONS.lineHeight),
            notchDelta: positiveNumber(source.notchDelta, DEFAULT_OPTIONS.notchDelta),
            maxDelta: positiveNumber(source.maxDelta, DEFAULT_OPTIONS.maxDelta)
        };
    }

    /**
     * 把 wheel 事件的滚动量换算成像素。deltaMode: 0=pixel, 1=line, 2=page。
     * pageHeight 由调用方传入（通常为阅读区 clientHeight）。
     */
    function normalizeWheelDelta(deltaY, deltaMode, options) {
        const raw = Number(deltaY);
        if (!Number.isFinite(raw) || raw === 0) return 0;
        const cfg = resolveOptions(options);
        let pixels = raw;
        if (deltaMode === 1) {
            pixels = raw * cfg.lineHeight;
        } else if (deltaMode === 2) {
            const pageHeight = Number.isFinite(options && options.pageHeight) ? Math.max(0, options.pageHeight) : 0;
            pixels = raw * pageHeight;
        }
        if (!Number.isFinite(pixels) || pixels === 0) return 0;
        const limit = cfg.maxDelta;
        if (Math.abs(pixels) > limit) pixels = Math.sign(pixels) * limit;
        return pixels;
    }

    /**
     * 创建滚轮翻页判定器。
     *
     * feed() 输入：{
     *   deltaY, deltaMode, now, pageHeight,
     *   allowTurn: false 表示这次滚动用于当前页原生滚动，不翻页（但仍记录手势）
     * }
     * 返回：0 不翻页；1 下一页；-1 上一页。
     */
    function createWheelTurnGate(options) {
        const cfg = resolveOptions(options);

        let accumulated = 0;
        let lastDirection = 0;
        let allDiscrete = true;
        let gestureFlipped = false;
        let lastEventAt = null;
        let cooldownUntil = 0;

        function reset() {
            accumulated = 0;
            lastDirection = 0;
            allDiscrete = true;
            gestureFlipped = false;
            lastEventAt = null;
            cooldownUntil = 0;
        }

        function feed(event) {
            const source = event || {};
            const rawDelta = Number(source.deltaY);
            if (!Number.isFinite(rawDelta) || rawDelta === 0) return 0;

            const deltaMode = source.deltaMode === 1 || source.deltaMode === 2 ? source.deltaMode : 0;
            const pageHeight = Number.isFinite(source.pageHeight) ? Math.max(0, source.pageHeight) : 0;
            const delta = normalizeWheelDelta(rawDelta, deltaMode, {
                lineHeight: cfg.lineHeight,
                maxDelta: cfg.maxDelta,
                pageHeight
            });
            if (delta === 0) return 0;

            const now = Number.isFinite(source.now) ? source.now : Date.now();
            const direction = delta > 0 ? 1 : -1;
            const gap = lastEventAt === null ? Infinity : now - lastEventAt;
            const newGesture = gap > cfg.gestureGapMs;
            const discrete = deltaMode !== 0 || Math.abs(rawDelta) >= cfg.notchDelta;

            if (newGesture) {
                accumulated = 0;
                allDiscrete = true;
                gestureFlipped = false;
                cooldownUntil = 0;
            } else if (direction !== lastDirection) {
                // 用户主动反向滚动时，把反向当作新的滚动意图；仍受冷却时间限制。
                accumulated = 0;
                gestureFlipped = false;
                allDiscrete = true;
            }

            lastDirection = direction;
            lastEventAt = now;

            // 连续高频事件或小步长事件按触控板/平滑滚动处理：一次手势最多翻一页。
            if (!discrete || (!newGesture && gap < cfg.continuousGapMs)) {
                allDiscrete = false;
            }

            if (source.allowTurn === false) {
                // 当前页自己会滚动，滚动量不由翻页状态机消费；但要防止边界处的残余累计。
                accumulated = 0;
                return 0;
            }

            if (now < cooldownUntil) {
                accumulated = 0;
                return 0;
            }
            if (gestureFlipped && !allDiscrete) {
                accumulated = 0;
                return 0;
            }

            accumulated += delta;
            if (Math.abs(accumulated) < cfg.threshold) return 0;

            const turnDirection = accumulated > 0 ? 1 : -1;
            accumulated = 0;
            gestureFlipped = true;
            cooldownUntil = now + cfg.cooldownMs;
            return turnDirection;
        }

        // 供调用方判断当前是否仍处于「已经翻过页、但手势还没结束」的阶段。
        // 适合宽度时用它拦住翻页后的同一手势惯性，避免新页一出现就被继续滚走。
        function isGestureFlipped() {
            return gestureFlipped;
        }

        return { feed, reset, isGestureFlipped };
    }

    const kit = {
        createWheelTurnGate,
        normalizeWheelDelta,
        DEFAULT_OPTIONS
    };

    root.WheelTurnGateKit = kit;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = kit;
    }
})(typeof window !== 'undefined' ? window : globalThis);
