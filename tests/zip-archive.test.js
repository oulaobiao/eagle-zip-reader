'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const {
    ZipArchive,
    ZipError,
    crc32,
    naturalCompare,
    selectPages
} = require('../js/zip-archive.js');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eagle-zip-reader-test-'));
let fixtureCounter = 0;

test.after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
});

function writeFixture(buffer) {
    const filePath = path.join(tmpDir, 'fixture-' + (++fixtureCounter) + '.zip');
    fs.writeFileSync(filePath, buffer);
    return filePath;
}

function makeZip(files, options = {}) {
    const zip64 = Boolean(options.zip64);
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const file of files) {
        const raw = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data || '', 'utf8');
        const nameBuf = file.rawName || Buffer.from(file.name, 'utf8');
        const method = file.method === undefined ? 8 : file.method;
        const compressed = method === 8 ? zlib.deflateRawSync(raw) : raw;
        const checksum = crc32(raw);
        let flags = (file.rawName ? 0 : 0x0800) | (file.flags || 0);
        if (file.descriptor) flags |= 0x0008;
        if (file.encrypted) flags |= 0x0001;

        const localExtra = zip64
            ? (() => {
                const b = Buffer.alloc(20);
                b.writeUInt16LE(0x0001, 0);
                b.writeUInt16LE(16, 2);
                b.writeBigUInt64LE(BigInt(raw.length), 4);
                b.writeBigUInt64LE(BigInt(compressed.length), 12);
                return b;
            })()
            : Buffer.alloc(0);

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(zip64 ? 45 : 20, 4);
        local.writeUInt16LE(flags, 6);
        local.writeUInt16LE(method, 8);
        local.writeUInt32LE(file.descriptor ? 0 : checksum, 14);
        local.writeUInt32LE(file.descriptor ? 0 : (zip64 ? 0xffffffff : compressed.length), 18);
        local.writeUInt32LE(file.descriptor ? 0 : (zip64 ? 0xffffffff : raw.length), 22);
        local.writeUInt16LE(nameBuf.length, 26);
        local.writeUInt16LE(localExtra.length, 28);

        localParts.push(local, nameBuf, localExtra, compressed);
        offset += local.length + nameBuf.length + localExtra.length + compressed.length;

        if (file.descriptor) {
            const descriptor = Buffer.alloc(16);
            descriptor.writeUInt32LE(0x08074b50, 0);
            descriptor.writeUInt32LE(checksum, 4);
            descriptor.writeUInt32LE(compressed.length, 8);
            descriptor.writeUInt32LE(raw.length, 12);
            localParts.push(descriptor);
            offset += descriptor.length;
        }

        const centralExtra = zip64
            ? (() => {
                const b = Buffer.alloc(20);
                b.writeUInt16LE(0x0001, 0);
                b.writeUInt16LE(16, 2);
                b.writeBigUInt64LE(BigInt(raw.length), 4);
                b.writeBigUInt64LE(BigInt(compressed.length), 12);
                return b;
            })()
            : Buffer.alloc(0);

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(zip64 ? 45 : 20, 4);
        central.writeUInt16LE(zip64 ? 45 : 20, 6);
        central.writeUInt16LE(flags, 8);
        central.writeUInt16LE(method, 10);
        central.writeUInt32LE(checksum, 16);
        central.writeUInt32LE(zip64 ? 0xffffffff : compressed.length, 20);
        central.writeUInt32LE(zip64 ? 0xffffffff : raw.length, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt16LE(centralExtra.length, 30);
        central.writeUInt32LE(file.externalAttributes || 0, 38);
        central.writeUInt32LE(offset - (file.descriptor ? 16 : 0) - compressed.length - localExtra.length - nameBuf.length - 30, 42);
        centralParts.push(central, nameBuf, centralExtra);
    }

    const centralDirectory = Buffer.concat(centralParts);
    const centralOffset = offset;
    const chunks = [...localParts, centralDirectory];
    let tail;

    if (zip64) {
        const zip64RecordOffset = centralOffset + centralDirectory.length;
        const record = Buffer.alloc(56);
        record.writeUInt32LE(0x06064b50, 0);
        record.writeBigUInt64LE(44n, 4);
        record.writeUInt16LE(45, 12);
        record.writeUInt16LE(45, 14);
        record.writeBigUInt64LE(BigInt(files.length), 24);
        record.writeBigUInt64LE(BigInt(files.length), 32);
        record.writeBigUInt64LE(BigInt(centralDirectory.length), 40);
        record.writeBigUInt64LE(BigInt(centralOffset), 48);

        const locator = Buffer.alloc(20);
        locator.writeUInt32LE(0x07064b50, 0);
        locator.writeBigUInt64LE(BigInt(zip64RecordOffset), 8);
        locator.writeUInt32LE(1, 16);

        const eocd = Buffer.alloc(22);
        eocd.writeUInt32LE(0x06054b50, 0);
        eocd.writeUInt16LE(0xffff, 8);
        eocd.writeUInt16LE(0xffff, 10);
        eocd.writeUInt32LE(0xffffffff, 12);
        eocd.writeUInt32LE(0xffffffff, 16);
        tail = Buffer.concat([record, locator, eocd]);
    } else {
        const eocd = Buffer.alloc(22);
        eocd.writeUInt32LE(0x06054b50, 0);
        eocd.writeUInt16LE(files.length, 8);
        eocd.writeUInt16LE(files.length, 10);
        eocd.writeUInt32LE(centralDirectory.length, 12);
        eocd.writeUInt32LE(centralOffset, 16);
        tail = eocd;
    }

    chunks.push(tail);
    return Buffer.concat(chunks);
}

test('natural order handles page numbers and paths', () => {
    assert.deepEqual(['10.jpg', '2.jpg', '1.jpg'].sort(naturalCompare), ['1.jpg', '2.jpg', '10.jpg']);
    assert.ok(naturalCompare('第1话/2.jpg', '第1话/10.jpg') < 0);
    assert.ok(naturalCompare('a/2.jpg', 'a/10.jpg') < 0);
    assert.equal(naturalCompare('a/2.jpg', 'a/2.jpg'), 0);
});

test('opens nested mixed entries, skips junk, and lazily inflates pages', async () => {
    const first = Buffer.from('first page bytes');
    const second = Buffer.from('second page bytes '.repeat(50));
    const zipPath = writeFixture(makeZip([
        { name: 'chapter2/10.JPG', data: second, method: 8 },
        { name: 'chapter2/2.jpg', data: first, method: 0 },
        { name: 'chapter1/1.png', data: 'png-one', method: 8, descriptor: true },
        { name: 'chapter1/001.png', data: 'png-two', method: 8 },
        { name: 'cover.webp', data: 'webp-cover', method: 0 },
        { name: 'folder/', data: '', method: 0, externalAttributes: 0x10 },
        { name: 'readme.txt', data: 'not a page' },
        { name: '__MACOSX/chapter1/._1.png', data: 'junk' },
        { name: 'chapter1/._1.png', data: 'junk' }
    ]));

    const archive = await ZipArchive.open(zipPath);
    try {
        assert.equal(archive.entries.length, 9);
        const pages = selectPages(archive.entries);
        assert.deepEqual(pages.map((p) => p.name), [
            'chapter1/1.png',
            'chapter1/001.png',
            'chapter2/2.jpg',
            'chapter2/10.JPG',
            'cover.webp'
        ]);
        assert.deepEqual(await archive.readPage(pages[0]), Buffer.from('png-one'));
        assert.deepEqual(await archive.readPage(pages[1]), Buffer.from('png-two'));
        assert.deepEqual(await archive.readPage(pages[2]), first);
        assert.deepEqual(await archive.readPage(pages[3]), second);
    } finally {
        await archive.close();
    }
});

test('decodes UTF-8 and legacy GBK names', async () => {
    const utf8Name = '漫画/第 2 话 封面.jpg';
    // GBK 编码的「漫画.jpg」
    const gbkName = Buffer.from([0xc2, 0xfe, 0xbb, 0xad, 0x2e, 0x6a, 0x70, 0x67]);
    const zipPath = writeFixture(makeZip([
        { name: utf8Name, data: 'utf8' },
        { rawName: gbkName, data: 'gbk', method: 0 }
    ]));
    const archive = await ZipArchive.open(zipPath);
    try {
        assert.deepEqual(archive.entries.map((e) => e.name), [utf8Name, '漫画.jpg']);
        assert.deepEqual(await archive.readPage(archive.entries[1]), Buffer.from('gbk'));
    } finally {
        await archive.close();
    }
});

test('reads ZIP64 archives', async () => {
    const zipPath = writeFixture(makeZip([
        { name: '02.webp', data: 'second'.repeat(80), method: 8 },
        { name: '01.webp', data: 'first', method: 0 }
    ], { zip64: true }));
    const archive = await ZipArchive.open(zipPath);
    try {
        const pages = selectPages(archive.entries);
        assert.deepEqual(pages.map((e) => e.name), ['01.webp', '02.webp']);
        assert.deepEqual(await archive.readPage(pages[0]), Buffer.from('first'));
        assert.deepEqual(await archive.readPage(pages[1]), Buffer.from('second'.repeat(80)));
    } finally {
        await archive.close();
    }
});

test('rejects broken, encrypted, and CRC-damaged data with typed errors', async () => {
    const notZip = writeFixture(Buffer.from('this is not a zip file'));
    await assert.rejects(() => ZipArchive.open(notZip), (err) => err instanceof ZipError && err.code === 'INVALID_ZIP');

    const encryptedPath = writeFixture(makeZip([{ name: '01.jpg', data: 'secret', encrypted: true, method: 0 }]));
    const encrypted = await ZipArchive.open(encryptedPath);
    try {
        const pages = selectPages(encrypted.entries);
        assert.equal(pages.length, 1);
        assert.equal(pages[0].encrypted, true);
        await assert.rejects(() => encrypted.readPage(pages[0]), (err) => err.code === 'ENCRYPTED');
    } finally {
        await encrypted.close();
    }

    const goodStoreZip = makeZip([{ name: '01.jpg', data: 'corrupt me', method: 0 }]);
    const dataAt = goodStoreZip.indexOf(Buffer.from('corrupt me'));
    assert.ok(dataAt > 0);
    goodStoreZip[dataAt] ^= 0xff;
    const corruptedPath = writeFixture(goodStoreZip);
    const corrupted = await ZipArchive.open(corruptedPath);
    try {
        await assert.rejects(() => corrupted.readPage(selectPages(corrupted.entries)[0]), (err) => err.code === 'CRC_MISMATCH');
    } finally {
        await corrupted.close();
    }
});
