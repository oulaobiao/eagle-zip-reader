/*
 * 页面画质策略：解码内存大的单页默认显示低分辨率压缩预览，原图按需切换。
 *
 * 判定使用图片宽高估算的 RGBA 解码内存，而不是 ZIP 压缩大小或文件体积。
 * 预览尺寸只做缩小，不放大；该模块不接触 DOM、ZIP 或 Eagle API。
 */
(function (root) {
    'use strict';

    const PREVIEW_MAX_EDGE = 1600;
    const PREVIEW_TRIGGER_BYTES = 32 * 1024 * 1024;
    const PREVIEW_QUALITY = 0.82;

    function validDimensions(width, height) {
        return Number.isFinite(width) && Number.isFinite(height) &&
            width > 0 && height > 0;
    }

    function decodedBytes(width, height) {
        if (!validDimensions(width, height)) return 0;
        return Math.round(width * height * 4);
    }

    function isPreviewEligible(width, height) {
        return decodedBytes(width, height) >= PREVIEW_TRIGGER_BYTES;
    }

    function previewDimensions(width, height, maxEdge) {
        if (!validDimensions(width, height)) return null;
        const edge = Number.isFinite(maxEdge) && maxEdge > 0 ? maxEdge : PREVIEW_MAX_EDGE;
        const longest = Math.max(width, height);
        const scale = Math.min(1, edge / longest);
        return {
            width: Math.max(1, Math.round(width * scale)),
            height: Math.max(1, Math.round(height * scale))
        };
    }

    // original: 使用原图；preview: 使用压缩预览。
    function resolveVariant(options) {
        const opts = options || {};
        if (opts.allOriginal || opts.currentOriginal || opts.previewUnavailable) return 'original';
        return isPreviewEligible(opts.width, opts.height) ? 'preview' : 'original';
    }

    const kit = {
        PREVIEW_MAX_EDGE,
        PREVIEW_TRIGGER_BYTES,
        PREVIEW_QUALITY,
        decodedBytes,
        isPreviewEligible,
        previewDimensions,
        resolveVariant
    };

    root.PageQualityKit = kit;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = kit;
    }
})(typeof window !== 'undefined' ? window : globalThis);
