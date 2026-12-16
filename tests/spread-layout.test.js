'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    DEFAULT_PAGE_GUTTER,
    spreadCount,
    spreadIndexForPage,
    spreadAt,
    resolveSpread,
    buildSpreads,
    computeSpreadGeometry
} = require('../js/spread-layout.js');

function flatten(spreads) {
    return spreads.flatMap((spread) => spread.pages);
}

test('pairs pages from page 1 when the first page is not standalone', () => {
    assert.deepEqual(buildSpreads(7, false).map((spread) => spread.pages), [
        [0, 1], [2, 3], [4, 5], [6]
    ]);
    assert.deepEqual(buildSpreads(6, false).map((spread) => spread.pages), [
        [0, 1], [2, 3], [4, 5]
    ]);
    assert.equal(spreadCount(6, false), 3);
    assert.equal(spreadCount(5, false), 3);
    assert.deepEqual(spreadAt(5, 2, false), { index: 2, start: 4, end: 4, pages: [4] });
});

test('gives the first page its own spread and shifts pairing by one page when enabled', () => {
    assert.deepEqual(buildSpreads(6, true).map((spread) => spread.pages), [
        [0], [1, 2], [3, 4], [5]
    ]);
    assert.deepEqual(buildSpreads(7, true).map((spread) => spread.pages), [
        [0], [1, 2], [3, 4], [5, 6]
    ]);
    assert.deepEqual(buildSpreads(3, true).map((spread) => spread.pages), [
        [0], [1, 2]
    ]);
    assert.equal(spreadCount(6, true), 4);
    assert.equal(spreadCount(5, true), 3);
    assert.deepEqual(spreadAt(6, 3, true), { index: 3, start: 5, end: 5, pages: [5] });
});

test('handles one- and two-page books in both pairing modes', () => {
    assert.deepEqual(buildSpreads(1, false).map((spread) => spread.pages), [[0]]);
    assert.deepEqual(buildSpreads(1, true).map((spread) => spread.pages), [[0]]);
    assert.deepEqual(buildSpreads(2, false).map((spread) => spread.pages), [[0, 1]]);
    assert.deepEqual(buildSpreads(2, true).map((spread) => spread.pages), [[0], [1]]);
    assert.equal(spreadCount(0, false), 0);
    assert.equal(spreadCount(0, true), 0);
    assert.equal(spreadCount(1, false), 1);
    assert.equal(spreadCount(1, true), 1);
    assert.deepEqual(buildSpreads(0, true), []);
    // 只有布尔 true 才开启首页单开；1 / 字符串 / null 等真值不算开启。
    assert.equal(spreadCount(6, 1), 3);
    assert.equal(spreadCount(6, 'true'), 3);
    assert.equal(spreadCount(6, null), 3);
    assert.equal(spreadCount(6, true), 4);
    assert.deepEqual(resolveSpread(6, 1, 1).pages, [0, 1]);
    assert.deepEqual(resolveSpread(6, 1, true).pages, [1, 2]);
});

test('every page belongs to exactly one spread for both pairing modes', () => {
    for (let count = 1; count <= 40; count += 1) {
        for (const firstPageSingle of [false, true]) {
            const spreads = buildSpreads(count, firstPageSingle);
            assert.equal(spreads.length, spreadCount(count, firstPageSingle));
            assert.deepEqual(flatten(spreads), Array.from({ length: count }, (_, i) => i));
            spreads.forEach((spread, index) => {
                assert.equal(spread.index, index);
                assert.equal(spread.start, spread.pages[0]);
                assert.equal(spread.end, spread.pages[spread.pages.length - 1]);
                assert.ok(spread.pages.length === 1 || spread.pages.length === 2);
                assert.ok(spread.end - spread.start <= 1);
                if (firstPageSingle && index === 0) {
                    assert.deepEqual(spread.pages, [0]);
                }
                for (const page of spread.pages) {
                    assert.equal(spreadIndexForPage(count, page, firstPageSingle), index);
                    assert.deepEqual(resolveSpread(count, page, firstPageSingle), spread);
                }
            });
        }
    }
});

test('jumping to the second page of a spread resolves to the same spread start', () => {
    assert.deepEqual(resolveSpread(12, 7, false), { index: 3, start: 6, end: 7, pages: [6, 7] });
    assert.deepEqual(resolveSpread(12, 7, true), { index: 4, start: 7, end: 8, pages: [7, 8] });
    assert.deepEqual(resolveSpread(12, 6, true), { index: 3, start: 5, end: 6, pages: [5, 6] });
    assert.deepEqual(resolveSpread(12, 8, false), { index: 4, start: 8, end: 9, pages: [8, 9] });
    assert.deepEqual(resolveSpread(12, 8, true), { index: 4, start: 7, end: 8, pages: [7, 8] });
    assert.deepEqual(resolveSpread(12, 5, true), { index: 3, start: 5, end: 6, pages: [5, 6] });
    assert.deepEqual(resolveSpread(12, 4, true), { index: 2, start: 3, end: 4, pages: [3, 4] });
});

test('invalid counts, pages and spread indexes are rejected cleanly', () => {
    assert.equal(spreadIndexForPage(0, 0, false), -1);
    assert.equal(spreadIndexForPage(5, -1, false), -1);
    assert.equal(spreadIndexForPage(5, 5, false), -1);
    assert.equal(spreadIndexForPage(5, 1.5, false), -1);
    assert.equal(spreadIndexForPage('5', 0, false), -1);
    assert.equal(spreadAt(5, -1, false), null);
    assert.equal(spreadAt(5, 3, false), null);
    assert.equal(spreadAt(5, 0.5, false), null);
    assert.equal(resolveSpread(5, 9, false), null);
    assert.deepEqual(buildSpreads(-2, true), []);
    assert.equal(spreadCount(NaN, false), 0);
});

test('toggling first-page-standalone around a fixed anchor stays on that page and is reversible', () => {
    for (let count = 1; count <= 30; count += 1) {
        for (let anchor = 0; anchor < count; anchor += 1) {
            for (const startFlag of [false, true]) {
                const first = resolveSpread(count, anchor, startFlag);
                const toggled = resolveSpread(count, anchor, !startFlag);
                const toggledBack = resolveSpread(count, anchor, startFlag);
                assert.ok(first.pages.includes(anchor));
                assert.ok(toggled.pages.includes(anchor));
                assert.deepEqual(toggledBack, first);
                assert.equal(toggledBack.start, first.start);
            }
        }
    }
});

test('two pages fit the reading area together, including the gutter', () => {
    const gap = DEFAULT_PAGE_GUTTER;
    const result = computeSpreadGeometry(
        [{ width: 1000, height: 1500 }, { width: 1000, height: 1500 }],
        { width: 1600, height: 900 },
        gap,
        1
    );
    assert.equal(gap, 6);
    assert.equal(result.scale, 0.6);
    assert.equal(result.gap, 6);
    assert.deepEqual(result.items, [
        { width: 600, height: 900 },
        { width: 600, height: 900 }
    ]);
    assert.equal(result.width, 1206);
    assert.equal(result.height, 900);
});

test('a pair is width-limited when the reading area is narrow or wide pages are shown', () => {
    const result = computeSpreadGeometry(
        [{ width: 1000, height: 1500 }, { width: 1000, height: 1500 }],
        { width: 1000, height: 900 },
        10,
        1
    );
    assert.equal(result.scale, 0.495);
    assert.equal(result.width, 1000);
    assert.equal(result.height, 742.5);
    assert.equal(result.gap, 10);
    assert.deepEqual(result.items, [
        { width: 495, height: 742.5 },
        { width: 495, height: 742.5 }
    ]);
});

test('a single-page spread (first page standalone or lone tail) fits like one page', () => {
    const result = computeSpreadGeometry(
        [{ width: 1000, height: 1500 }],
        { width: 1600, height: 900 },
        24,
        1
    );
    assert.equal(result.scale, 0.6);
    assert.equal(result.gap, 0);
    assert.equal(result.width, 600);
    assert.equal(result.height, 900);
    assert.deepEqual(result.items, [{ width: 600, height: 900 }]);

    const widthLimited = computeSpreadGeometry(
        [{ width: 1500, height: 900 }],
        { width: 800, height: 700 },
        24,
        1
    );
    assert.equal(widthLimited.scale, 800 / 1500);
    assert.equal(widthLimited.width, 800);
    assert.equal(widthLimited.height, 480);
    assert.equal(widthLimited.gap, 0);
});

test('pages with different aspect ratios share one scale and are fitted by the tallest', () => {
    const result = computeSpreadGeometry(
        [{ width: 1000, height: 1500 }, { width: 1400, height: 1000 }],
        { width: 1600, height: 900 },
        10,
        1
    );
    assert.equal(result.scale, 0.6);
    assert.equal(result.gap, 10);
    assert.deepEqual(result.items, [
        { width: 600, height: 900 },
        { width: 840, height: 600 }
    ]);
    assert.equal(result.width, 1450);
    assert.equal(result.height, 900);
});

test('zoom scales both pages, the gutter and the overall spread proportionally', () => {
    const sizes = [{ width: 1000, height: 1500 }, { width: 1000, height: 1500 }];
    const available = { width: 1600, height: 900 };
    const base = computeSpreadGeometry(sizes, available, 6, 1);
    for (const zoom of [0.5, 1.1, 1.21, 1.5, 4]) {
        const scaled = computeSpreadGeometry(sizes, available, 6, zoom);
        assert.ok(Math.abs(scaled.width - base.width * zoom) < 1e-9);
        assert.ok(Math.abs(scaled.height - base.height * zoom) < 1e-9);
        assert.ok(Math.abs(scaled.gap - base.gap * zoom) < 1e-9);
        assert.ok(Math.abs(scaled.items[0].width - base.items[0].width * zoom) < 1e-9);
        assert.ok(Math.abs(scaled.items[1].height - base.items[1].height * zoom) < 1e-9);
        assert.equal(scaled.scale, base.scale);
    }
});

test('default gap, omitted zoom and malformed geometry inputs are handled', () => {
    const sizes = [{ width: 1000, height: 1500 }, { width: 1000, height: 1500 }];
    const withDefaultGap = computeSpreadGeometry(sizes, { width: 1600, height: 900 });
    assert.equal(withDefaultGap.gap, DEFAULT_PAGE_GUTTER);
    assert.equal(withDefaultGap.width, 1206);

    assert.equal(computeSpreadGeometry([], { width: 1600, height: 900 }, 6, 1), null);
    assert.equal(computeSpreadGeometry([{ width: 0, height: 100 }], { width: 1600, height: 900 }, 6, 1), null);
    assert.equal(computeSpreadGeometry([{ width: 1000, height: 1500 }], { width: 0, height: 900 }, 6, 1), null);
    assert.equal(computeSpreadGeometry(sizes, { width: 5, height: 900 }, 6, 1), null);
    assert.equal(computeSpreadGeometry(sizes, { width: 1600, height: 900 }, 6, 0), null);
    assert.equal(computeSpreadGeometry(sizes, { width: 1600, height: 900 }, 6, NaN), null);
    assert.equal(computeSpreadGeometry(sizes, { width: 1600, height: 900 }, -5, 1).gap, 0);
    assert.equal(computeSpreadGeometry(sizes, { width: 1600, height: 900 }, 0, 1).width, 1200);
    assert.equal(computeSpreadGeometry(null, { width: 1600, height: 900 }, 6, 1), null);
});
