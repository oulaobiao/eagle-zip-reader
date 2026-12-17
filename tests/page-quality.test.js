'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const quality = require('../js/page-quality.js');

test('解码内存按 RGBA 每像素 4 字节估算', () => {
    assert.equal(quality.decodedBytes(4000, 6000), 96000000);
    assert.equal(quality.decodedBytes(0, 6000), 0);
    assert.equal(quality.decodedBytes('4000', 6000), 0);
    assert.equal(quality.decodedBytes(NaN, 6000), 0);
});

test('默认只对解码内存达到 32 MiB 的大图启用压缩预览', () => {
    assert.equal(quality.PREVIEW_TRIGGER_BYTES, 32 * 1024 * 1024);
    assert.equal(quality.isPreviewEligible(1280, 1810), false);
    assert.equal(quality.isPreviewEligible(1600, 2400), false);
    assert.equal(quality.isPreviewEligible(2048, 4095), false);
    assert.equal(quality.isPreviewEligible(2048, 4096), true);
    assert.equal(quality.isPreviewEligible(4000, 6000), true);
    assert.equal(quality.isPreviewEligible(8000, 12000), true);
    assert.equal(quality.isPreviewEligible(12000, 8000), true);
    assert.equal(quality.isPreviewEligible(0, 0), false);
});

test('预览尺寸等比缩小且最长边不超过 1600，不放大原图', () => {
    assert.deepEqual(quality.previewDimensions(4000, 6000), { width: 1067, height: 1600 });
    assert.deepEqual(quality.previewDimensions(6000, 4000), { width: 1600, height: 1067 });
    assert.deepEqual(quality.previewDimensions(8000, 12000), { width: 1067, height: 1600 });
    assert.deepEqual(quality.previewDimensions(12000, 8000), { width: 1600, height: 1067 });
    assert.deepEqual(quality.previewDimensions(1280, 1600), { width: 1280, height: 1600 });
    assert.deepEqual(quality.previewDimensions(1280, 1810), { width: 1131, height: 1600 });
    assert.deepEqual(quality.previewDimensions(1600, 2400), { width: 1067, height: 1600 });
});

test('预览尺寸处理极端宽高比、取整和非法输入', () => {
    assert.deepEqual(quality.previewDimensions(10000, 1000), { width: 1600, height: 160 });
    assert.deepEqual(quality.previewDimensions(1000, 10000), { width: 160, height: 1600 });
    const odd = quality.previewDimensions(3001, 4501);
    assert.equal(Math.max(odd.width, odd.height), 1600);
    assert.ok(Math.abs(odd.width / odd.height - 3001 / 4501) < 0.002);
    assert.deepEqual(quality.previewDimensions(4000, 6000, 800), { width: 533, height: 800 });
    assert.equal(quality.previewDimensions(0, 6000), null);
    assert.equal(quality.previewDimensions(4000, NaN), null);
});

test('画质策略默认缩小大图，小图和强制原图使用原图', () => {
    assert.equal(quality.resolveVariant({ width: 4000, height: 6000 }), 'preview');
    assert.equal(quality.resolveVariant({ width: 1280, height: 1810 }), 'original');
    assert.equal(quality.resolveVariant({ width: 4000, height: 6000, allOriginal: true }), 'original');
    assert.equal(quality.resolveVariant({ width: 4000, height: 6000, currentOriginal: true }), 'original');
    assert.equal(quality.resolveVariant({ width: 4000, height: 6000, previewUnavailable: true }), 'original');
    assert.equal(quality.resolveVariant({ width: 1280, height: 1810, allOriginal: true }), 'original');
    assert.equal(quality.resolveVariant({}), 'original');
    assert.equal(quality.resolveVariant(), 'original');
});

test('压缩预览的默认编码质量有界且在合理范围', () => {
    assert.equal(quality.PREVIEW_QUALITY, 0.82);
    assert.ok(quality.PREVIEW_QUALITY > 0 && quality.PREVIEW_QUALITY < 1);
    assert.equal(quality.PREVIEW_MAX_EDGE, 1600);
});
