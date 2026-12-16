'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    findPageAtOffset,
    findTopPage,
    findVisibleRange,
    buildPreloadPlan,
    clampIndex,
    DEFAULT_OPTIONS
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

test('normal downward preload keeps a small buffer and loads ahead first', () => {
    const plan = buildPreloadPlan({ count: 20, first: 5, last: 5, direction: 1, fast: false });
    assert.deepEqual(plan.loadOrder, [5, 6, 7, 8, 9, 4, 3]);
    assert.equal(plan.keepStart, 2);
    assert.equal(plan.keepEnd, 12);
    assert.equal(DEFAULT_OPTIONS.ahead, 4);
    assert.equal(DEFAULT_OPTIONS.keepAhead, 7);
});

test('fast downward scrolling extends prefetch further ahead but keeps old pages', () => {
    const plan = buildPreloadPlan({ count: 30, first: 8, last: 9, direction: 1, fast: true });
    assert.deepEqual(plan.loadOrder, [8, 9, 10, 11, 12, 13, 14, 15, 7]);
    assert.equal(plan.keepStart, 5);
    assert.equal(plan.keepEnd, 16);
});

test('upward scrolling mirrors the prefetch order and retention window', () => {
    const plan = buildPreloadPlan({ count: 20, first: 10, last: 10, direction: -1, fast: false });
    assert.deepEqual(plan.loadOrder, [10, 9, 8, 7, 6, 11, 12]);
    assert.equal(plan.keepStart, 3);
    assert.equal(plan.keepEnd, 13);

    const fastPlan = buildPreloadPlan({ count: 30, first: 15, last: 15, direction: -1, fast: true });
    assert.deepEqual(fastPlan.loadOrder, [15, 14, 13, 12, 11, 10, 9, 16]);
    assert.equal(fastPlan.keepStart, 8);
    assert.equal(fastPlan.keepEnd, 18);
});

test('preload plans clamp at the first and last page and handle tiny books', () => {
    const atStart = buildPreloadPlan({ count: 5, first: 0, last: 0, direction: 1, fast: true });
    assert.deepEqual(atStart.loadOrder, [0, 1, 2, 3, 4]);
    assert.equal(atStart.keepStart, 0);
    assert.equal(atStart.keepEnd, 4);

    const atEnd = buildPreloadPlan({ count: 5, first: 4, last: 4, direction: 1, fast: false });
    assert.deepEqual(atEnd.loadOrder, [4, 3, 2]);
    assert.equal(atEnd.keepStart, 1);
    assert.equal(atEnd.keepEnd, 4);

    const upwards = buildPreloadPlan({ count: 2, first: 1, last: 1, direction: -1, fast: true });
    assert.deepEqual(upwards.loadOrder, [1, 0]);

    const empty = buildPreloadPlan({ count: 0, first: 0, last: 0 });
    assert.deepEqual(empty, { loadOrder: [], keepStart: 0, keepEnd: -1 });
});

test('default options are merged, indices clamp, and bad input does not crash', () => {
    assert.equal(clampIndex(-3, 5), 0);
    assert.equal(clampIndex(2.8, 5), 2);
    assert.equal(clampIndex(99, 5), 4);
    assert.equal(clampIndex(0, 0), -1);

    const custom = buildPreloadPlan(
        { count: 10, first: 4, last: 4, direction: 1, fast: false },
        { ahead: 1, behind: 1, keepAhead: 2, keepBehind: 1 }
    );
    assert.deepEqual(custom.loadOrder, [4, 5, 3]);
    assert.equal(custom.keepStart, 3);
    assert.equal(custom.keepEnd, 6);

    const malformed = buildPreloadPlan({ count: 4, first: 99, last: -5, direction: 'weird' });
    assert.deepEqual(malformed.loadOrder, [3, 2, 1]);
    assert.equal(findPageAtOffset(null, null, 0), -1);
    assert.equal(findTopPage(null, null, 0), -1);
});
