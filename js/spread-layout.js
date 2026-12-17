/*
 * 双页观看模式的纯计算模块。
 *
 * 负责把页面按「两页一组」配对（可让首页单独占满一组），以及计算一组
 * 页面在阅读区内的适配尺寸。不读写 DOM、不加载图片，方便用 Node 单元
 * 测试覆盖首页单开、奇偶页、跳页与缩放等边界。
 */
(function (root) {
    'use strict';

    const DEFAULT_PAGE_GUTTER = 6;

    function pageCount(value) {
        return Number.isInteger(value) && value > 0 ? value : 0;
    }

    function flag(value) {
        return value === true;
    }

    /**
     * 双页模式下共有多少组。
     *
     * 关闭「首页单开」：第 1 页起每两页一组，例如 5 页 -> 3 组。
     * 开启「首页单开」：第 1 页独自一组，从第 2 页起每两页一组；
     * 例如 6 页 -> [1], [2,3], [4,5], [6]，共 4 组。
     */
    function spreadCount(count, firstPageSingle) {
        const total = pageCount(count);
        if (!total) return 0;
        if (!flag(firstPageSingle)) return Math.ceil(total / 2);
        return total === 1 ? 1 : 1 + Math.ceil((total - 1) / 2);
    }

    /**
     * 返回包含 pageIndex（零基）的组序号；非法页索引返回 -1。
     */
    function spreadIndexForPage(count, pageIndex, firstPageSingle) {
        const total = pageCount(count);
        if (!total || !Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= total) return -1;
        if (!flag(firstPageSingle)) return Math.floor(pageIndex / 2);
        if (pageIndex === 0) return 0;
        return 1 + Math.floor((pageIndex - 1) / 2);
    }

    /**
     * 按组序号取一组页面。返回的 pages 是零基页索引数组，只会有一个或两个
     * 元素；start/end 为闭区间端点。非法组序号返回 null。
     */
    function spreadAt(count, spreadIndex, firstPageSingle) {
        const total = pageCount(count);
        const per = flag(firstPageSingle);
        const groups = spreadCount(total, per);
        if (!Number.isInteger(spreadIndex) || spreadIndex < 0 || spreadIndex >= groups) return null;

        let start;
        let end;
        if (per && spreadIndex === 0) {
            start = 0;
            end = 0;
        } else if (per) {
            start = 1 + (spreadIndex - 1) * 2;
            end = Math.min(total - 1, start + 1);
        } else {
            start = spreadIndex * 2;
            end = Math.min(total - 1, start + 1);
        }
        const pages = start === end ? [start] : [start, end];
        return { index: spreadIndex, start, end, pages };
    }

    /**
     * 找到包含指定页面的组。跳页输入组内第二页时也会解析到该组，当前页
     * 规范化为组起始页。非法页索引返回 null。
     */
    function resolveSpread(count, pageIndex, firstPageSingle) {
        const total = pageCount(count);
        const index = spreadIndexForPage(total, pageIndex, flag(firstPageSingle));
        if (index < 0) return null;
        return spreadAt(total, index, flag(firstPageSingle));
    }

    /**
     * 枚举所有组。主要供测试、文档与需要完整配对表的调用方使用。
     */
    function buildSpreads(count, firstPageSingle) {
        const total = pageCount(count);
        const groups = spreadCount(total, firstPageSingle);
        const result = [];
        for (let i = 0; i < groups; i += 1) {
            result.push(spreadAt(total, i, firstPageSingle));
        }
        return result;
    }

    /**
     * 计算一组页面（1 页或 2 页）在阅读区内的尺寸。
     *
     * sizes：按显示顺序排列的自然尺寸 { width, height }，1 或 2 项。
     * available：100% 时阅读区的可用宽高（已扣除 padding）。
     * gap：两页之间在 100% 时的间距（像素），仅当有两个页面时生效。
     * zoom：10%–400% 的缩放倍率，默认 1；间距与页面一起按比例缩放。
     *
     * 返回 { scale, gap, width, height, items }：scale 是 100% 时的自然像素
     * 缩放比；items 为各页最终的像素宽高；width 含页间距，height 取最高页。
     * 单页组按单页完整适配。输入非法或没有可用空间时返回 null。
     */
    function computeSpreadGeometry(sizes, available, gap, zoom) {
        if (!Array.isArray(sizes) || sizes.length < 1 || sizes.length > 2) return null;
        if (!available || typeof available !== 'object') return null;
        const availWidth = Number(available.width);
        const availHeight = Number(available.height);
        if (!(availWidth > 0) || !(availHeight > 0)) return null;
        const rawZoom = zoom === undefined ? 1 : Number(zoom);
        if (!(rawZoom > 0) || !Number.isFinite(rawZoom)) return null;
        const rawGap = gap === undefined ? DEFAULT_PAGE_GUTTER : Number(gap);
        const gapBase = sizes.length > 1 && Number.isFinite(rawGap) && rawGap > 0 ? rawGap : 0;

        const natural = [];
        let totalWidth = 0;
        let maxHeight = 0;
        for (const size of sizes) {
            if (!size || typeof size !== 'object') return null;
            const width = Number(size.width);
            const height = Number(size.height);
            if (!(width > 0) || !(height > 0) || !Number.isFinite(width) || !Number.isFinite(height)) return null;
            natural.push({ width, height });
            totalWidth += width;
            maxHeight = Math.max(maxHeight, height);
        }

        const usableWidth = availWidth - gapBase;
        if (!(usableWidth > 0)) return null;
        const scale = Math.min(usableWidth / totalWidth, availHeight / maxHeight);
        if (!(scale > 0) || !Number.isFinite(scale)) return null;

        const items = natural.map((size) => ({
            width: size.width * scale * rawZoom,
            height: size.height * scale * rawZoom
        }));
        const finalGap = gapBase * rawZoom;
        const width = totalWidth * scale * rawZoom + finalGap;
        const height = maxHeight * scale * rawZoom;
        return { scale, gap: finalGap, width, height, items };
    }

    const kit = {
        DEFAULT_PAGE_GUTTER,
        spreadCount,
        spreadIndexForPage,
        spreadAt,
        resolveSpread,
        buildSpreads,
        computeSpreadGeometry
    };

    root.SpreadLayoutKit = kit;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = kit;
    }
})(typeof window !== 'undefined' ? window : globalThis);
