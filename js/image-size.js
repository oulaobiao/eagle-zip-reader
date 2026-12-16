/*
 * 从图片文件的文件头读取原始宽高。
 *
 * 连续滚动模式需要先知道每一页的宽高比，才能在图片解码前为所有页面预留
 * 正确的高度，避免滚动时布局跳动。这里只解析 PNG / JPEG / WebP 的头部，
 * 不依赖浏览器或 Node.js 的图片解码器，也不读写 DOM。
 */
(function (root) {
    'use strict';

    // 正常的漫画页面远小于这个上限；异常的超大尺寸直接视为无法识别，
    // 由调用方回退到解码后的 naturalWidth / naturalHeight。
    const MAX_DIMENSION = 100000;

    function validDimensions(width, height) {
        return Number.isInteger(width) && Number.isInteger(height) &&
            width > 0 && height > 0 &&
            width <= MAX_DIMENSION && height <= MAX_DIMENSION;
    }

    function result(format, width, height) {
        return validDimensions(width, height) ? { format, width, height } : null;
    }

    function ascii(view, offset, length) {
        let text = '';
        for (let i = 0; i < length; i += 1) text += String.fromCharCode(view.getUint8(offset + i));
        return text;
    }

    function uint24le(view, offset) {
        return view.getUint8(offset) |
            (view.getUint8(offset + 1) << 8) |
            (view.getUint8(offset + 2) << 16);
    }

    function parsePng(view) {
        if (view.byteLength < 24) return null;
        if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a) return null;
        if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452) return null; // IHDR
        return result('png', view.getUint32(16), view.getUint32(20));
    }

    function parseJpeg(view) {
        if (view.byteLength < 4) return null;
        if (view.getUint16(0) !== 0xffd8) return null;

        let pos = 2;
        while (pos + 1 < view.byteLength) {
            if (view.getUint8(pos) !== 0xff) {
                pos += 1;
                continue;
            }
            // 跳过标记前用于填充的连续 0xFF。
            while (pos + 1 < view.byteLength && view.getUint8(pos + 1) === 0xff) pos += 1;
            const marker = view.getUint8(pos + 1);
            pos += 2;

            // 没有长度字段的标记：SOI、TEM、RST0–RST7。
            if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
            // 在 SOF 之前遇到 EOI / SOS / 非法空标记，无法确定尺寸。
            if (marker === 0xd9 || marker === 0xda || marker === 0x00) return null;
            if (pos + 2 > view.byteLength) return null;

            const segmentLength = view.getUint16(pos);
            if (segmentLength < 2 || pos + segmentLength > view.byteLength) return null;

            const isFrameHeader =
                marker >= 0xc0 && marker <= 0xcf &&
                marker !== 0xc4 && // DHT
                marker !== 0xc8 && // JPG extension
                marker !== 0xcc;   // DAC
            if (isFrameHeader) {
                if (segmentLength < 7) return null;
                // 段结构：[长度(2)] [精度(1)] [高度(2)] [宽度(2)] ...
                const height = view.getUint16(pos + 3);
                const width = view.getUint16(pos + 5);
                return result('jpeg', width, height);
            }
            pos += segmentLength;
        }
        return null;
    }

    function parseWebp(view) {
        if (view.byteLength < 20) return null;
        if (ascii(view, 0, 4) !== 'RIFF' || ascii(view, 8, 4) !== 'WEBP') return null;

        const chunk = ascii(view, 12, 4);
        const dataStart = 20;
        if (chunk === 'VP8X') {
            if (view.byteLength < dataStart + 10) return null;
            // 扩展格式：24 位小端宽高（均从 1 开始计数）。
            const width = 1 + uint24le(view, dataStart + 4);
            const height = 1 + uint24le(view, dataStart + 7);
            return result('webp', width, height);
        }
        if (chunk === 'VP8 ') {
            if (view.byteLength < dataStart + 10) return null;
            // 有损格式：3 字节帧标签、3 字节启动码 9D 01 2A，随后是 14 位宽高。
            if (view.getUint8(dataStart + 3) !== 0x9d ||
                view.getUint8(dataStart + 4) !== 0x01 ||
                view.getUint8(dataStart + 5) !== 0x2a) return null;
            return result(
                'webp',
                view.getUint16(dataStart + 6, true) & 0x3fff,
                view.getUint16(dataStart + 8, true) & 0x3fff
            );
        }
        if (chunk === 'VP8L') {
            if (view.byteLength < dataStart + 5) return null;
            if (view.getUint8(dataStart) !== 0x2f) return null;
            const bits = view.getUint32(dataStart + 1, true);
            return result(
                'webp',
                (bits & 0x3fff) + 1,
                ((bits >>> 14) & 0x3fff) + 1
            );
        }
        return null;
    }

    /**
     * 读取图片宽高。bytes 可以是 Uint8Array / Buffer / DataView；无法识别时返回 null。
     * 返回：{ format: 'png' | 'jpeg' | 'webp', width, height }。
     */
    function parseImageDimensions(bytes) {
        if (!bytes) return null;
        let view;
        if (bytes instanceof DataView) {
            view = bytes;
        } else if (bytes instanceof ArrayBuffer) {
            view = new DataView(bytes);
        } else if (ArrayBuffer.isView(bytes)) {
            view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        } else {
            return null;
        }
        if (view.byteLength < 4) return null;
        try {
            const png = parsePng(view);
            if (png) return png;
            const jpeg = parseJpeg(view);
            if (jpeg) return jpeg;
            return parseWebp(view);
        } catch (err) {
            return null;
        }
    }

    const kit = {
        parseImageDimensions,
        MAX_DIMENSION
    };

    root.ImageSizeKit = kit;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = kit;
    }
})(typeof window !== 'undefined' ? window : globalThis);
