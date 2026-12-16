/*
 * 连续滚动模式的纯计算模块。
 *
 * 输入是从 DOM 量得的每一页 offsetTop / offsetHeight（相对于滚动内容顶部）。
 * 这里只负责几何判断与预加载窗口规划，不读写 DOM、不加载图片，方便用 Node
 * 单元测试覆盖边界行为。
 */
(function (root) {
    'use strict';

    const DEFAULT_OPTIONS = Object.freeze({
        // 停在原地时：向下多预加载 4 页，向上多预加载 2 页。
        ahead: 4,
        behind: 2,
        // 快速滚动时：朝滚动方向多预加载 6 页，反方向只保留 1 页。
        fastAhead: 6,
        fastBehind: 1,
        // 已解码页面保留范围：朝阅读方向 7 页、反方向 3 页。
        // 快速滚动时多加载的页面不会因为速度下降而立刻被回收。
        keepAhead: 7,
        keepBehind: 3
    });

    function nonNegativeInteger(value, fallback) {
        return Number.isInteger(value) && value >= 0 ? value : fallback;
    }

    function resolveOptions(options) {
        const source = options || {};
        return {
            ahead: nonNegativeInteger(source.ahead, DEFAULT_OPTIONS.ahead),
            behind: nonNegativeInteger(source.behind, DEFAULT_OPTIONS.behind),
            fastAhead: nonNegativeInteger(source.fastAhead, DEFAULT_OPTIONS.fastAhead),
            fastBehind: nonNegativeInteger(source.fastBehind, DEFAULT_OPTIONS.fastBehind),
            keepAhead: nonNegativeInteger(source.keepAhead, DEFAULT_OPTIONS.keepAhead),
            keepBehind: nonNegativeInteger(source.keepBehind, DEFAULT_OPTIONS.keepBehind)
        };
    }

    function validGeometry(offsets, heights) {
        return Array.isArray(offsets) && Array.isArray(heights) &&
            offsets.length > 0 && offsets.length === heights.length;
    }

    /**
     * 返回内容坐标 contentY 所在的页面索引。
     *
     * 页面按顺序相接；恰好落在边界上时归入后一页。contentY 小于第一页时返回 0，
     * 超过末页时返回最后一页。空页面列表返回 -1。
     */
    function findPageAtOffset(offsets, heights, contentY) {
        if (!validGeometry(offsets, heights)) return -1;
        const count = offsets.length;
        const y = Number.isFinite(contentY) ? contentY : 0;
        if (y < offsets[0]) return 0;
        let low = 0;
        let high = count - 1;
        let answer = 0;
        while (low <= high) {
            const middle = (low + high) >> 1;
            if (offsets[middle] <= y) {
                answer = middle;
                low = middle + 1;
            } else {
                high = middle - 1;
            }
        }
        return answer;
    }

    /**
     * 当前页 = 视口顶部所在的页面。给滚动位置留 0.5px 余量，避免滚动条 /
     * 缩放后的亚像素舍入让页码在页界处来回抖动。
     */
    function findTopPage(offsets, heights, scrollTop) {
        const top = Number.isFinite(scrollTop) ? scrollTop : 0;
        return findPageAtOffset(offsets, heights, top + 0.5);
    }

    /**
     * 返回与视口相交的首尾页面（含端点）。页面恰好结束在视口顶部、或恰好
     * 开始于视口底部时不算可见。没有任何页面时返回 { start: 0, end: -1 }。
     */
    function findVisibleRange(offsets, heights, viewportTop, viewportHeight) {
        if (!validGeometry(offsets, heights)) return { start: 0, end: -1 };
        const count = offsets.length;
        const top = (Number.isFinite(viewportTop) ? viewportTop : 0) + 0.5;
        const height = Number.isFinite(viewportHeight) ? Math.max(0, viewportHeight) : 0;
        const bottom = top + height - 0.5;

        let start = count;
        for (let i = 0; i < count; i += 1) {
            if (offsets[i] + heights[i] > top) {
                start = i;
                break;
            }
        }
        if (start === count) return { start: 0, end: -1 };

        let end = -1;
        for (let i = start; i < count; i += 1) {
            if (offsets[i] < bottom) end = i;
            else break;
        }
        if (end < start) return { start, end: start };
        return { start, end };
    }

    function clampIndex(index, count) {
        if (!Number.isInteger(count) || count <= 0) return -1;
        const value = Number.isFinite(index) ? Math.floor(index) : 0;
        return Math.min(count - 1, Math.max(0, value));
    }

    /**
     * 根据当前可见页面、滚动方向和速度生成预加载顺序与保留范围。
     *
     * - 可见页总是最先加载；
     * - 然后沿滚动方向向前加载，再加载反方向作为回滚缓冲；
     * - 保留范围包含可见页、keepAhead 个前方页面与 keepBehind 个后方页面。
     * direction: 1 向下（默认），-1 向上；fast: 是否处于快速滚动。
     */
    function buildPreloadPlan(input, options) {
        const source = input || {};
        const cfg = resolveOptions(options);
        const count = nonNegativeInteger(source.count, 0);
        if (count === 0) return { loadOrder: [], keepStart: 0, keepEnd: -1 };

        const first = clampIndex(source.first, count);
        const rawLast = clampIndex(source.last, count);
        const last = Math.max(first, rawLast);
        const movingUp = source.direction === -1;
        const fast = Boolean(source.fast);
        const ahead = fast ? cfg.fastAhead : cfg.ahead;
        const behind = fast ? cfg.fastBehind : cfg.behind;

        const loadOrder = [];
        const seen = new Set();
        function add(index) {
            if (index < 0 || index >= count || seen.has(index)) return;
            seen.add(index);
            loadOrder.push(index);
        }

        for (let i = first; i <= last; i += 1) add(i);
        if (movingUp) {
            for (let i = first - 1; i >= first - ahead; i -= 1) add(i);
            for (let i = last + 1; i <= last + behind; i += 1) add(i);
        } else {
            for (let i = last + 1; i <= last + ahead; i += 1) add(i);
            for (let i = first - 1; i >= first - behind; i -= 1) add(i);
        }

        const keepStart = clampIndex(
            movingUp ? first - cfg.keepAhead : first - cfg.keepBehind,
            count
        );
        const keepEnd = clampIndex(
            movingUp ? last + cfg.keepBehind : last + cfg.keepAhead,
            count
        );
        return { loadOrder, keepStart, keepEnd };
    }

    const kit = {
        findPageAtOffset,
        findTopPage,
        findVisibleRange,
        buildPreloadPlan,
        clampIndex,
        DEFAULT_OPTIONS
    };

    root.ContinuousScrollKit = kit;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = kit;
    }
})(typeof window !== 'undefined' ? window : globalThis);
