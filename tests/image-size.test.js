'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseImageDimensions, MAX_DIMENSION } = require('../js/image-size.js');
const { ZipArchive, selectPages } = require('../js/zip-archive.js');

function png(width, height) {
    const buffer = Buffer.alloc(24);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0);
    buffer.writeUInt32BE(13, 8);
    buffer.write('IHDR', 12, 'ascii');
    buffer.writeUInt32BE(width, 16);
    buffer.writeUInt32BE(height, 20);
    return buffer;
}

function jpegSegment(marker, payload) {
    const buffer = Buffer.alloc(4 + payload.length);
    buffer[0] = 0xff;
    buffer[1] = marker;
    buffer.writeUInt16BE(payload.length + 2, 2);
    payload.copy(buffer, 4);
    return buffer;
}

function jpeg(options) {
    const opts = options || {};
    const parts = [Buffer.from([0xff, 0xd8])];
    // APP0 / EXIF 一类的元数据段应先被跳过；DHT 的标记值不能被误当成 SOF。
    parts.push(jpegSegment(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')));
    parts.push(jpegSegment(0xc4, Buffer.from([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])));
    if (opts.padding) parts.push(Buffer.from([0xff, 0xff, 0xff]));
    const sof = opts.marker || 0xc0;
    const frame = Buffer.alloc(6);
    frame[0] = 8; // sample precision
    frame.writeUInt16BE(opts.height, 1);
    frame.writeUInt16BE(opts.width, 3);
    frame[5] = 3;
    parts.push(jpegSegment(sof, frame));
    parts.push(jpegSegment(0xda, Buffer.from([1, 2, 3])));
    return Buffer.concat(parts);
}

function riffChunk(fourcc, data) {
    const buffer = Buffer.alloc(20 + data.length);
    buffer.write('RIFF', 0, 'ascii');
    buffer.writeUInt32LE(12 + data.length, 4);
    buffer.write('WEBP', 8, 'ascii');
    buffer.write(fourcc, 12, 'ascii');
    buffer.writeUInt32LE(data.length, 16);
    data.copy(buffer, 20);
    return buffer;
}

function webpVp8x(width, height) {
    const data = Buffer.alloc(10);
    data.writeUIntLE(width - 1, 4, 3);
    data.writeUIntLE(height - 1, 7, 3);
    return riffChunk('VP8X', data);
}

function webpLossy(width, height) {
    const data = Buffer.alloc(10);
    data[3] = 0x9d;
    data[4] = 0x01;
    data[5] = 0x2a;
    data.writeUInt16LE(width, 6);
    data.writeUInt16LE(height, 8);
    return riffChunk('VP8 ', data);
}

function webpLossless(width, height) {
    const data = Buffer.alloc(5);
    data[0] = 0x2f;
    data.writeUInt32LE((width - 1) | ((height - 1) << 14), 1);
    return riffChunk('VP8L', data);
}

test('parses PNG IHDR dimensions and rejects truncated or invalid headers', () => {
    assert.deepEqual(parseImageDimensions(png(900, 2300)), {
        format: 'png',
        width: 900,
        height: 2300
    });
    assert.equal(parseImageDimensions(png(900, 2300).subarray(0, 23)), null);
    const wrongChunk = png(900, 2300);
    wrongChunk.write('IDAT', 12, 'ascii');
    assert.equal(parseImageDimensions(wrongChunk), null);
    assert.equal(parseImageDimensions(png(0, 2300)), null);
    assert.equal(parseImageDimensions(png(MAX_DIMENSION + 1, 1)), null);
});

test('parses baseline and progressive JPEG SOF dimensions after metadata segments', () => {
    assert.deepEqual(parseImageDimensions(jpeg({ width: 1280, height: 1810 })), {
        format: 'jpeg',
        width: 1280,
        height: 1810
    });
    assert.deepEqual(parseImageDimensions(jpeg({ width: 800, height: 2600, marker: 0xc2 })), {
        format: 'jpeg',
        width: 800,
        height: 2600
    });
    assert.deepEqual(parseImageDimensions(jpeg({ width: 640, height: 480, padding: true })), {
        format: 'jpeg',
        width: 640,
        height: 480
    });
    assert.equal(parseImageDimensions(jpeg({ width: 0, height: 480 })), null);
    assert.equal(parseImageDimensions(jpeg({ width: 640, height: 480 }).subarray(0, 12)), null);
});

test('parses all three WebP variants: extended, lossy, and lossless', () => {
    assert.deepEqual(parseImageDimensions(webpVp8x(1027, 15368)), {
        format: 'webp',
        width: 1027,
        height: 15368
    });
    assert.deepEqual(parseImageDimensions(webpLossy(1280, 1856)), {
        format: 'webp',
        width: 1280,
        height: 1856
    });
    assert.deepEqual(parseImageDimensions(webpLossless(900, 2300)), {
        format: 'webp',
        width: 900,
        height: 2300
    });

    const badStartCode = webpLossy(1280, 1856);
    badStartCode[23] = 0;
    assert.equal(parseImageDimensions(badStartCode), null);
    assert.equal(parseImageDimensions(webpVp8x(1280, 1856).subarray(0, 28)), null);
});

test('rejects unsupported formats, empty values, and malformed buffers', () => {
    assert.equal(parseImageDimensions(null), null);
    assert.equal(parseImageDimensions(undefined), null);
    assert.equal(parseImageDimensions(Buffer.alloc(0)), null);
    assert.equal(parseImageDimensions(Buffer.from('GIF89a......')), null);
    assert.equal(parseImageDimensions('<svg></svg>'), null);
    assert.equal(parseImageDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xd9])), null);
    assert.equal(parseImageDimensions(new ArrayBuffer(8)), null);
});

test('reads real PNG, JPEG, and WebP dimensions from the committed demo ZIP', async () => {
    const archive = await ZipArchive.open(require('node:path').join(__dirname, '..', 'samples', 'eagle-zip-reader-demo.zip'));
    try {
        const pages = selectPages(archive.entries);
        const sizes = [];
        for (const page of pages) {
            sizes.push(parseImageDimensions(await archive.readPage(page)));
        }
        assert.deepEqual(sizes.map((size) => size.format), ['png', 'jpeg', 'webp', 'webp', 'jpeg', 'webp']);
        assert.deepEqual(sizes.map((size) => [size.width, size.height]), [
            [900, 1350],
            [900, 1350],
            [900, 1350],
            [900, 2300],
            [900, 1350],
            [900, 1350]
        ]);
    } finally {
        await archive.close();
    }
});
