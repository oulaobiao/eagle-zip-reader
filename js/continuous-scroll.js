/*
 * 连续滚动模式的纯计算模块。
 *
 * 输入是每一页的 offsetTop / offsetHeight（相对于滚动内容顶部）。
 * 这里只负责几何判断与全书预热顺序规划，不读写 DOM、不加载图片，方便用 Node
 * 单元测试覆盖边界行为。
 */
(function (root) {
    'use strict';

    function nonNegativeInteger(value, fallback) {
        return Number.isInteger(value) && value >= 0 ? value : fallback;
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

        // 页面首尾相接、越往后越靠下。用二分查找而不是从第 1 页开始逐页扫描，
        // 这样滚动到长书后半段时，每帧的可见范围判定仍是 O(log N)。
        let low = 0;
        let high = count - 1;
        let start = count;
        while (low <= high) {
            const middle = (low + high) >> 1;
            if (offsets[middle] + heights[middle] > top) {
                start = middle;
                high = middle - 1;
            } else {
                low = middle + 1;
            }
        }
        if (start === count) return { start: 0, end: -1 };

        low = start;
        high = count - 1;
        let end = -1;
        while (low <= high) {
            const middle = (low + high) >> 1;
            if (offsets[middle] < bottom) {
                end = middle;
                low = middle + 1;
            } else {
                high = middle - 1;
            }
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
     * 根据当前可见页面和滚动方向生成全书预热顺序。
     *
     * - 可见页总是最先加载；
     * - 然后一直沿滚动方向加载到书尾 / 书首，再回头加载另一侧；
     * - 所有页面最终都在计划里，不再有页数窗口或淘汰范围。
     * direction: 1 向下（默认），-1 向上。fast 参数保留给调用方兼容，
     * 不影响计划：快滚也不会跳过或丢弃任何页面。
     */
    function buildPreloadPlan(input) {
        const source = input || {};
        const count = nonNegativeInteger(source.count, 0);
        if (count === 0) return { loadOrder: [], keepStart: 0, keepEnd: -1 };

        const first = clampIndex(source.first, count);
        const rawLast = clampIndex(source.last, count);
        const last = Math.max(first, rawLast);
        const movingUp = source.direction === -1;

        const loadOrder = [];
        function add(index) {
            if (index < 0 || index >= count) return;
            loadOrder.push(index);
        }

        for (let i = first; i <= last; i += 1) add(i);
        if (movingUp) {
            for (let i = first - 1; i >= 0; i -= 1) add(i);
            for (let i = last + 1; i < count; i += 1) add(i);
        } else {
            for (let i = last + 1; i < count; i += 1) add(i);
            for (let i = first - 1; i >= 0; i -= 1) add(i);
        }

        // 不再淘汰任何已加载页面；保留这两个字段，方便调用方显式断言“全书保留”。
        return { loadOrder, keepStart: 0, keepEnd: count - 1 };
    }

    function validMetrics(metrics) {
        return Boolean(
            metrics &&
            Array.isArray(metrics.offsets) &&
            Array.isArray(metrics.heights) &&
            metrics.offsets.length > 0 &&
            metrics.offsets.length === metrics.heights.length &&
            Number.isFinite(metrics.totalHeight)
        );
    }

    /**
     * 缩放整条连续页面列时，不重新逐个读取 DOM：所有偏移、页高和总高
     * 都是同一线性缩放因子的倍数。
     */
    function scaleMetrics(metrics, factor) {
        if (!validMetrics(metrics) || !Number.isFinite(factor) || factor < 0) return null;
        return {
            offsets: metrics.offsets.map((value) => value * factor),
            heights: metrics.heights.map((value) => value * factor),
            totalHeight: metrics.totalHeight * factor
        };
    }

    /**
     * 某一页按真实宽高比修正占位高度后，只平移其后页面的偏移和总高。
     * 其它页面已经测得的分数像素保持不变。
     */
    function updatePageHeight(metrics, index, height) {
        if (!validMetrics(metrics) || !Number.isInteger(index) ||
            index < 0 || index >= metrics.heights.length ||
            !Number.isFinite(height) || height < 0) {
            return metrics;
        }
        const delta = height - metrics.heights[index];
        if (Math.abs(delta) < 0.000001) return metrics;
        const heights = metrics.heights.slice();
        heights[index] = height;
        const offsets = metrics.offsets.slice();
        for (let i = index + 1; i < offsets.length; i += 1) offsets[i] += delta;
        return {
            offsets,
            heights,
            totalHeight: metrics.totalHeight + delta
        };
    }

    const kit = {
        findPageAtOffset,
        findTopPage,
        findVisibleRange,
        buildPreloadPlan,
        scaleMetrics,
        updatePageHeight,
        clampIndex
    };

    root.ContinuousScrollKit = kit;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = kit;
    }
})(typeof window !== 'undefined' ? window : globalThis);
