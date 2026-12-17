'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    findPageAtOffset,
    findTopPage,
    findVisibleRange,
    buildPreloadPlan,
    scaleMetrics,
    updatePageHeight,
    clampIndex,
} = require('../js/continuous-scroll.js');

// 五页，高度分别为 1000 / 400 / 1200 / 1000 / 800。
const OFFSETS = [0, 1000, 1400, 2600, 3600];
const HEIGHTS = [1000, 400, 1200, 1000, 800];

test('finds the page at a content offset, with boundaries belonging to the next page', () => {
    assert.equal(findPageAtOffset(OFFSETS, HEIGHTS, -10), 0);
    assert.equal(findPageAtOffset(OFFSETS, HEIGHTS, 0), 0);
    assert.equal(findPageAtOffset(OFFSETS, HEIGHTS, 999.9), 0);
    assert.equal(findPageAtOffset(OFFSETS, HEIGHTS, 1000), 1);
    assert.equal(findPageAtOffset(OFFSETS, HEIGHTS, 1399.9), 1);
    assert.equal(findPageAtOffset(OFFSETS, HEIGHTS, 1400), 2);
    assert.equal(findPageAtOffset(OFFSETS, HEIGHTS, 5000), 4);
    assert.equal(findPageAtOffset([], [], 0), -1);
    assert.equal(findPageAtOffset(OFFSETS, [], 0), -1);
});

test('top page uses a half-pixel tolerance so page boundaries do not flicker', () => {
    assert.equal(findTopPage(OFFSETS, HEIGHTS, 0), 0);
    assert.equal(findTopPage(OFFSETS, HEIGHTS, 999.4), 0);
    assert.equal(findTopPage(OFFSETS, HEIGHTS, 999.6), 1);
    assert.equal(findTopPage(OFFSETS, HEIGHTS, 1000), 1);
    assert.equal(findTopPage(OFFSETS, HEIGHTS, 3600), 4);
    assert.equal(findTopPage(OFFSETS, HEIGHTS, 9999), 4);
});

test('visible range includes only pages intersecting the viewport', () => {
    assert.deepEqual(findVisibleRange(OFFSETS, HEIGHTS, 0, 800), { start: 0, end: 0 });
    assert.deepEqual(findVisibleRange(OFFSETS, HEIGHTS, 500, 800), { start: 0, end: 1 });
    assert.deepEqual(findVisibleRange(OFFSETS, HEIGHTS, 800, 300), { start: 0, end: 1 });
    assert.deepEqual(findVisibleRange(OFFSETS, HEIGHTS, 1000, 800), { start: 1, end: 2 });
    assert.deepEqual(findVisibleRange(OFFSETS, HEIGHTS, 1400, 500), { start: 2, end: 2 });
    assert.deepEqual(findVisibleRange(OFFSETS, HEIGHTS, 3600, 800), { start: 4, end: 4 });
    assert.deepEqual(findVisibleRange(OFFSETS, HEIGHTS, 4400, 800), { start: 0, end: -1 });
    assert.deepEqual(findVisibleRange([], [], 0, 800), { start: 0, end: -1 });
});

test('downward preload plans the whole book in reading order without a retention window', () => {
    const plan = buildPreloadPlan({ count: 20, first: 5, last: 5, direction: 1, fast: false });
    assert.deepEqual(
        plan.loadOrder,
        [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 4, 3, 2, 1, 0]
    );
    assert.equal(plan.loadOrder.length, 20);
    assert.equal(new Set(plan.loadOrder).size, 20);
    assert.equal(plan.keepStart, 0);
    assert.equal(plan.keepEnd, 19);
});

test('fast scrolling keeps every page in the same full-book plan', () => {
    const slow = buildPreloadPlan({ count: 30, first: 8, last: 9, direction: 1, fast: false });
    const fast = buildPreloadPlan({ count: 30, first: 8, last: 9, direction: 1, fast: true });
    assert.deepEqual(fast, slow);
    assert.deepEqual(
        fast.loadOrder,
        [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 7, 6, 5, 4, 3, 2, 1, 0]
    );
    assert.equal(fast.keepStart, 0);
    assert.equal(fast.keepEnd, 29);
});

test('upward scrolling prioritises earlier pages and still covers the rest of the book', () => {
    const plan = buildPreloadPlan({ count: 20, first: 10, last: 10, direction: -1, fast: false });
    assert.deepEqual(plan.loadOrder, [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
    assert.equal(plan.keepStart, 0);
    assert.equal(plan.keepEnd, 19);

    const fastPlan = buildPreloadPlan({ count: 30, first: 15, last: 15, direction: -1, fast: true });
    assert.deepEqual(
        fastPlan.loadOrder,
        [15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]
    );
    assert.equal(fastPlan.keepStart, 0);
    assert.equal(fastPlan.keepEnd, 29);
});

test('preload plans clamp at the first and last page and handle tiny books', () => {
    const atStart = buildPreloadPlan({ count: 5, first: 0, last: 0, direction: 1, fast: true });
    assert.deepEqual(atStart.loadOrder, [0, 1, 2, 3, 4]);
    assert.equal(atStart.keepStart, 0);
    assert.equal(atStart.keepEnd, 4);

    const atEnd = buildPreloadPlan({ count: 5, first: 4, last: 4, direction: 1, fast: false });
    assert.deepEqual(atEnd.loadOrder, [4, 3, 2, 1, 0]);
    assert.equal(atEnd.keepStart, 0);
    assert.equal(atEnd.keepEnd, 4);

    const upwards = buildPreloadPlan({ count: 2, first: 1, last: 1, direction: -1, fast: true });
    assert.deepEqual(upwards.loadOrder, [1, 0]);

    const empty = buildPreloadPlan({ count: 0, first: 0, last: 0 });
    assert.deepEqual(empty, { loadOrder: [], keepStart: 0, keepEnd: -1 });
});

test('indices clamp, extra options are ignored, and bad input does not crash', () => {
    assert.equal(clampIndex(-3, 5), 0);
    assert.equal(clampIndex(2.8, 5), 2);
    assert.equal(clampIndex(99, 5), 4);
    assert.equal(clampIndex(0, 0), -1);

    const custom = buildPreloadPlan(
        { count: 10, first: 4, last: 4, direction: 1, fast: false },
        { ahead: 1, keepAhead: 2 }
    );
    assert.deepEqual(custom.loadOrder, [4, 5, 6, 7, 8, 9, 3, 2, 1, 0]);
    assert.equal(custom.keepStart, 0);
    assert.equal(custom.keepEnd, 9);

    const malformed = buildPreloadPlan({ count: 4, first: 99, last: -5, direction: 'weird' });
    assert.deepEqual(malformed.loadOrder, [3, 2, 1, 0]);
    assert.equal(findPageAtOffset(null, null, 0), -1);
    assert.equal(findTopPage(null, null, 0), -1);
});

test('large-book range lookup uses sorted geometry and finds a deep viewport', () => {
    const count = 5000;
    const heights = new Array(count).fill(100);
    const offsets = Array.from({ length: count }, (_, index) => index * 100);
    assert.deepEqual(findVisibleRange(offsets, heights, 420050, 250), { start: 4200, end: 4202 });
    assert.equal(findTopPage(offsets, heights, 420050), 4200);
    assert.deepEqual(findVisibleRange(offsets, heights, 499900, 300), { start: 4999, end: 4999 });
    assert.deepEqual(findVisibleRange(offsets, heights, 500000, 300), { start: 0, end: -1 });
});

test('scaleMetrics scales offsets, heights, and total height without mutating the source', () => {
    const metrics = {
        offsets: [0, 1000, 1400],
        heights: [1000, 400, 1200],
        totalHeight: 2600
    };
    const scaled = scaleMetrics(metrics, 1.5);
    assert.deepEqual(scaled, {
        offsets: [0, 1500, 2100],
        heights: [1500, 600, 1800],
        totalHeight: 3900
    });
    assert.deepEqual(metrics.offsets, [0, 1000, 1400]);
    assert.equal(scaleMetrics(metrics, -1), null);
    assert.equal(scaleMetrics(metrics, NaN), null);
    assert.equal(scaleMetrics(null, 2), null);
});

test('updatePageHeight shifts only later offsets and can be applied after scaling', () => {
    const metrics = {
        offsets: [0, 1000, 1400],
        heights: [1000, 400, 1200],
        totalHeight: 2600
    };
    const updated = updatePageHeight(metrics, 1, 460);
    assert.deepEqual(updated, {
        offsets: [0, 1000, 1460],
        heights: [1000, 460, 1200],
        totalHeight: 2660
    });
    assert.equal(metrics.heights[1], 400);
    assert.equal(updatePageHeight(metrics, 1, 400), metrics);
    assert.equal(updatePageHeight(metrics, 3, 100), metrics);
    assert.equal(updatePageHeight(metrics, 0, -1), metrics);
});
