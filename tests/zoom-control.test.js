'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    applyWheelZoom,
    applyStepZoom,
    normalizeWheelPixels,
    clampZoom,
    formatZoomPercent,
    isAtZoomLimit,
    DEFAULT_OPTIONS
} = require('../js/zoom-control.js');

function near(actual, expected, tolerance = 1e-9) {
    assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} should be within ${tolerance} of ${expected}`);
}

test('clamps zoom to 10–400 percent and handles invalid values', () => {
    near(clampZoom(1), 1);
    near(clampZoom(0.01), 0.1);
    near(clampZoom(99), 4);
    near(clampZoom(0), 1);
    near(clampZoom(-2), 1);
    near(clampZoom(Number.NaN), 1);
    near(clampZoom(Number.POSITIVE_INFINITY), 1);
    assert.equal(DEFAULT_OPTIONS.min, 0.1);
    assert.equal(DEFAULT_OPTIONS.max, 4);
});

test('wheel up zooms in and wheel down zooms out by one 10 percent step per notch', () => {
    near(applyWheelZoom(1, { deltaY: -100 }), 1.1);
    near(applyWheelZoom(1, { deltaY: 100 }), 1 / 1.1);
    near(applyWheelZoom(applyWheelZoom(1, { deltaY: -100 }), { deltaY: 100 }), 1);
    assert.ok(applyWheelZoom(1.2, { deltaY: -100 }) > 1.2);
    assert.ok(applyWheelZoom(1.2, { deltaY: 100 }) < 1.2);
});

test('line and page delta modes are normalized, and one event is capped to one step', () => {
    // Three lines are 108px and would otherwise exceed one 100px step.
    near(applyWheelZoom(1, { deltaY: -3, deltaMode: 1 }), 1.1);
    near(applyWheelZoom(1, { deltaY: 2, deltaMode: 1 }), Math.pow(1.1, -0.72));
    // A page-sized delta is capped as well.
    near(applyWheelZoom(1, { deltaY: -1, deltaMode: 2, pageHeight: 800 }), 1.1);
    near(applyWheelZoom(1, { deltaY: 1, deltaMode: 2, pageHeight: 800 }), 1 / 1.1);
    // A huge single delta behaves like one normal notch.
    near(applyWheelZoom(1, { deltaY: -100000 }), 1.1);
    near(applyWheelZoom(1, { deltaY: 100000 }), 1 / 1.1);
    near(normalizeWheelPixels(-1000, 0), -DEFAULT_OPTIONS.maxWheelPixels);
    near(normalizeWheelPixels(2, 1, { lineHeight: 50 }), 100);
    near(normalizeWheelPixels(-1, 2, { pageHeight: 0 }), 0);
});

test('small high-resolution wheel events scale smoothly and accumulate', () => {
    const first = applyWheelZoom(1, { deltaY: -10 });
    near(first, Math.pow(1.1, 0.1));

    let zoom = 1;
    for (let i = 0; i < 10; i += 1) zoom = applyWheelZoom(zoom, { deltaY: -10 });
    near(zoom, 1.1);
    for (let i = 0; i < 10; i += 1) zoom = applyWheelZoom(zoom, { deltaY: 10 });
    near(zoom, 1);

    let down = 1;
    for (let i = 0; i < 8; i += 1) down = applyWheelZoom(down, { deltaY: 25 });
    near(down, Math.pow(1.1, -2));
});

test('zoom stops at 10 and 400 percent but can move away from either limit', () => {
    near(applyWheelZoom(4, { deltaY: -100 }), 4);
    near(applyWheelZoom(4, { deltaY: 100 }), 4 / 1.1);
    near(applyWheelZoom(0.1, { deltaY: 100 }), 0.1);
    near(applyWheelZoom(0.1, { deltaY: -100 }), 0.11);

    let high = 1;
    for (let i = 0; i < 20; i += 1) high = applyWheelZoom(high, { deltaY: -100 });
    near(high, 4);
    let low = 1;
    for (let i = 0; i < 30; i += 1) low = applyWheelZoom(low, { deltaY: 100 });
    near(low, 0.1);
    for (let i = 0; i < 10; i += 1) low = applyWheelZoom(low, { deltaY: -100 });
    near(low, 0.1 * Math.pow(1.1, 10));
});

test('step controls zoom multiplicatively and clamp at the limits', () => {
    near(applyStepZoom(1, 1), 1.1);
    near(applyStepZoom(1, -1), 1 / 1.1);
    near(applyStepZoom(applyStepZoom(1.5, 1), -1), 1.5);
    near(applyStepZoom(4, 1), 4);
    near(applyStepZoom(0.1, -1), 0.1);
    near(applyStepZoom(1.25, 0), 1.25);
    near(applyStepZoom(1.25, Number.NaN), 1.25);
});

test('zero or invalid wheel deltas leave zoom unchanged', () => {
    near(applyWheelZoom(1.2, {}), 1.2);
    near(applyWheelZoom(1.2, { deltaY: 0 }), 1.2);
    near(applyWheelZoom(1.2, { deltaY: Number.NaN }), 1.2);
    near(applyWheelZoom(1.2, { deltaY: Number.POSITIVE_INFINITY }), 1.2);
    near(applyWheelZoom(1.2, null), 1.2);
    near(clampZoom(1.2, { step: 0, wheelPixels: -1 }), 1.2);
});

test('formats zoom percentages for the toolbar indicator', () => {
    assert.equal(formatZoomPercent(1), '100%');
    assert.equal(formatZoomPercent(0.1), '10%');
    assert.equal(formatZoomPercent(0.5), '50%');
    assert.equal(formatZoomPercent(1.1), '110%');
    assert.equal(formatZoomPercent(4), '400%');
    assert.equal(formatZoomPercent(1.234), '123%');
    assert.equal(formatZoomPercent(99), '400%');
    assert.equal(formatZoomPercent(0.01), '10%');
    assert.equal(formatZoomPercent(Number.NaN), '100%');
});

test('toolbar limit flags follow the rounded percentage that is displayed', () => {
    // 24 relative 1/1.1 steps from 100% leave 0.101526..., which the UI shows as 10%.
    let zoom = 1;
    for (let i = 0; i < 24; i += 1) zoom = applyStepZoom(zoom, -1);
    assert.equal(formatZoomPercent(zoom), '10%');
    assert.equal(isAtZoomLimit(zoom, -1), true);
    assert.equal(isAtZoomLimit(zoom, 1), false);
    assert.equal(isAtZoomLimit(0.11, -1), false);
    assert.equal(isAtZoomLimit(0.1, -1), true);
    assert.equal(isAtZoomLimit(0.1, 1), false);
    assert.equal(isAtZoomLimit(3.99, 1), false);
    assert.equal(isAtZoomLimit(3.999, 1), true);
    assert.equal(isAtZoomLimit(3.9, 1), false);
    assert.equal(isAtZoomLimit(4, 1), true);
    assert.equal(isAtZoomLimit(1, 0), false);
    assert.equal(isAtZoomLimit(1, Number.NaN), false);
});
