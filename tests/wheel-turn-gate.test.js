'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
    createWheelTurnGate,
    normalizeWheelDelta,
    DEFAULT_OPTIONS
} = require('../js/wheel-turn-gate.js');

function feedEvent(gate, deltaY, now, extras = {}) {
    return gate.feed({
        deltaY,
        deltaMode: extras.deltaMode === undefined ? 0 : extras.deltaMode,
        now,
        pageHeight: extras.pageHeight === undefined ? 800 : extras.pageHeight,
        allowTurn: extras.allowTurn === undefined ? true : extras.allowTurn
    });
}

test('normalizes pixel, line, and page wheel deltas with a safety cap', () => {
    assert.equal(normalizeWheelDelta(100, 0), 100);
    assert.equal(normalizeWheelDelta(-100, 0), -100);
    assert.equal(normalizeWheelDelta(1000, 0), DEFAULT_OPTIONS.maxDelta);
    assert.equal(normalizeWheelDelta(-1000, 0), -DEFAULT_OPTIONS.maxDelta);
    assert.equal(normalizeWheelDelta(1, 1), DEFAULT_OPTIONS.lineHeight);
    assert.equal(normalizeWheelDelta(2, 1), 2 * DEFAULT_OPTIONS.lineHeight);
    assert.equal(normalizeWheelDelta(2, 1, { lineHeight: 50 }), 100);
    assert.equal(normalizeWheelDelta(0.5, 2, { pageHeight: 800 }), 400);
    assert.equal(normalizeWheelDelta(-1, 2, { pageHeight: 0 }), 0);
    assert.equal(normalizeWheelDelta(0, 0), 0);
    assert.equal(normalizeWheelDelta(Number.NaN, 0), 0);
    assert.equal(normalizeWheelDelta(Number.POSITIVE_INFINITY, 0), 0);
});

test('one discrete mouse-wheel notch turns one page in either direction', () => {
    const gate = createWheelTurnGate();
    assert.equal(gate.isGestureFlipped(), false);
    assert.equal(feedEvent(gate, 100, 1000), 1);
    assert.equal(gate.isGestureFlipped(), true);
    assert.equal(feedEvent(gate, -100, 1400), -1);
    assert.equal(gate.isGestureFlipped(), true);
});

test('a huge single event never skips more than one page', () => {
    const gate = createWheelTurnGate();
    assert.equal(feedEvent(gate, 100000, 0), 1);
    assert.equal(feedEvent(gate, 100000, 10), 0);
    assert.equal(feedEvent(gate, 100000, 20), 0);
});

test('a slow second notch is treated as a fresh gesture and turns immediately', () => {
    const gate = createWheelTurnGate();
    assert.equal(feedEvent(gate, 100, 0), 1);
    // The cooldown would not have elapsed yet, but the quiet gap starts a new gesture.
    assert.equal(feedEvent(gate, 100, 170), 1);
});

test('fast discrete wheel notches repeat after the short cooldown', () => {
    const gate = createWheelTurnGate();
    const result = [0, 80, 160, 240, 320].map((now) => feedEvent(gate, 100, now));
    assert.deepEqual(result, [1, 0, 0, 1, 0]);
});

test('a trackpad gesture accumulates small deltas but flips only once', () => {
    const gate = createWheelTurnGate();
    assert.equal(gate.isGestureFlipped(), false);
    const result = [];
    // 12px every 8ms: reaches the 32px threshold on the third event.
    for (let now = 0; now <= 240; now += 8) {
        result.push(feedEvent(gate, 12, now));
    }
    assert.equal(result.filter((value) => value === 1).length, 1);
    assert.equal(result[0], 0);
    assert.equal(result[1], 0);
    assert.equal(result[2], 1);
    assert.ok(result.slice(3).every((value) => value === 0));
    assert.equal(gate.isGestureFlipped(), true);

    // Remainder of the same momentum is still ignored after the cooldown elapsed.
    assert.equal(feedEvent(gate, 12, 300), 0);
    assert.equal(gate.isGestureFlipped(), true);
    // Native-scroll events inside the same flipped gesture must not clear the lock;
    // this is what lets the reader suppress trackpad momentum in fit-width mode.
    assert.equal(feedEvent(gate, 12, 308, { allowTurn: false }), 0);
    assert.equal(gate.isGestureFlipped(), true);
    assert.equal(feedEvent(gate, 12, 316), 0);

    // Only after a quiet gap can a new gesture turn another page.
    assert.equal(feedEvent(gate, 12, 500), 0);
    assert.equal(gate.isGestureFlipped(), false);
    assert.equal(feedEvent(gate, 12, 508), 0);
    assert.equal(feedEvent(gate, 12, 516), 1);
    assert.equal(gate.isGestureFlipped(), true);
});

test('high-frequency large events are treated as one continuous trackpad gesture', () => {
    const gate = createWheelTurnGate();
    const result = [];
    // Even when each event is large, 8ms cadence means continuous scrolling.
    for (let now = 0; now <= 400; now += 8) {
        result.push(feedEvent(gate, 100, now));
    }
    assert.equal(result[0], 1);
    assert.ok(result.slice(1).every((value) => value === 0));

    // A new gesture after a pause works again.
    assert.equal(feedEvent(gate, 100, 600), 1);
});

test('small movements below the threshold accumulate in one direction', () => {
    const gate = createWheelTurnGate();
    assert.equal(feedEvent(gate, 12, 0), 0);
    assert.equal(feedEvent(gate, 12, 20), 0);
    assert.equal(feedEvent(gate, 12, 40), 1);
});

test('direction changes discard partial accumulation and are bounded by cooldown', () => {
    const gate = createWheelTurnGate();
    assert.equal(feedEvent(gate, 20, 0), 0);
    assert.equal(feedEvent(gate, -12, 16), 0);
    assert.equal(feedEvent(gate, -12, 32), 0);
    assert.equal(feedEvent(gate, -12, 48), -1);

    // After a flip at 48, reversing immediately is blocked by the cooldown.
    assert.equal(feedEvent(gate, 100, 100), 0);
    // More than one cooldown later, the new direction can turn back.
    assert.equal(feedEvent(gate, 100, 260), 1);
});

test('allowTurn=false lets the page scroll natively without consuming turn intent', () => {
    const gate = createWheelTurnGate();
    // Native scroll events are observed but must not flip or keep partial progress.
    assert.equal(feedEvent(gate, 30, 0, { allowTurn: false }), 0);
    assert.equal(feedEvent(gate, 30, 10, { allowTurn: false }), 0);
    assert.equal(feedEvent(gate, 30, 20, { allowTurn: false }), 0);

    // At the boundary, the next event can turn; previous native events do not count.
    assert.equal(feedEvent(gate, 30, 40, { allowTurn: true }), 0);
    assert.equal(feedEvent(gate, 30, 60, { allowTurn: true }), 1);
});

test('small slow notches and line/page delta modes turn correctly', () => {
    // 40px notches with a 200ms pause are separate gestures and must still turn.
    const slowGate = createWheelTurnGate();
    assert.equal(feedEvent(slowGate, 40, 0), 1);
    assert.equal(feedEvent(slowGate, 40, 200), 1);

    // One line (deltaMode=1) is enough with the default 36px line height.
    const lineGate = createWheelTurnGate();
    assert.equal(feedEvent(lineGate, 1, 0, { deltaMode: 1 }), 1);
    assert.equal(feedEvent(lineGate, 1, 200, { deltaMode: 1 }), 1);

    // Custom lineHeight still goes through normalization and accumulation.
    const shortLineGate = createWheelTurnGate({ lineHeight: 20 });
    assert.equal(feedEvent(shortLineGate, 1, 0, { deltaMode: 1 }), 0);
    assert.equal(feedEvent(shortLineGate, 1, 20, { deltaMode: 1 }), 1);

    const pageGate = createWheelTurnGate();
    assert.equal(feedEvent(pageGate, 0.1, 0, { deltaMode: 2, pageHeight: 800 }), 1);
    assert.equal(feedEvent(pageGate, -0.1, 400, { deltaMode: 2, pageHeight: 800 }), -1);
});

test('reset clears cooldown, accumulated delta, and gesture memory', () => {
    const gate = createWheelTurnGate();
    assert.equal(feedEvent(gate, 100, 0), 1);
    assert.equal(feedEvent(gate, 100, 20), 0);
    gate.reset();
    assert.equal(feedEvent(gate, 100, 30), 1);

    assert.equal(feedEvent(gate, 12, 40), 0);
    gate.reset();
    assert.equal(feedEvent(gate, 12, 50), 0);
    assert.equal(feedEvent(gate, 12, 58), 0);
    assert.equal(feedEvent(gate, 12, 66), 1);
});
