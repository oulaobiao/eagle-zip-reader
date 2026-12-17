'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const generateZipThumbnail = require('../js/zip-thumbnail.js');
const { crc32, ZipArchive, selectPages } = require('../js/zip-archive.js');

const root = path.join(__dirname, '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eagle-zip-reader-thumbnail-test-'));
let fixtureCounter = 0;

test.after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
});

function makeZip(files) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const file of files) {
        const raw = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data || '', 'utf8');
        const nameBuf = Buffer.from(file.name, 'utf8');
        const method = file.method === undefined ? 0 : file.method;
        const compressed = method === 8 ? zlib.deflateRawSync(raw) : raw;
        const checksum = crc32(raw);
        const flags = 0x0800 | (file.encrypted ? 0x0001 : 0);
        const declaredSize = Number.isSafeInteger(file.declaredUncompressedSize)
            ? file.declaredUncompressedSize
            : raw.length;
        const localOffset = offset;

        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(flags, 6);
        local.writeUInt16LE(method, 8);
        local.writeUInt32LE(checksum, 14);
        local.writeUInt32LE(compressed.length, 18);
        local.writeUInt32LE(declaredSize, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        localParts.push(local, nameBuf, compressed);
        offset += local.length + nameBuf.length + compressed.length;

        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(flags, 8);
        central.writeUInt16LE(method, 10);
        central.writeUInt32LE(checksum, 16);
        central.writeUInt32LE(compressed.length, 20);
        central.writeUInt32LE(declaredSize, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt32LE(localOffset, 42);
        centralParts.push(central, nameBuf);
    }

    const centralDirectory = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(files.length, 8);
    eocd.writeUInt16LE(files.length, 10);
    eocd.writeUInt32LE(centralDirectory.length, 12);
    eocd.writeUInt32LE(offset, 16);
    return Buffer.concat([...localParts, centralDirectory, eocd]);
}

function makePng(width, height, payload) {
    const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = Buffer.alloc(25);
    ihdr.writeUInt32BE(13, 0);
    ihdr.write('IHDR', 4, 'ascii');
    ihdr.writeUInt32BE(width, 8);
    ihdr.writeUInt32BE(height, 12);
    return Buffer.concat([signature, ihdr, Buffer.from(payload || 'image-bytes')]);
}

function writeFixture(buffer) {
    const filePath = path.join(tmpDir, 'fixture-' + (++fixtureCounter) + '.zip');
    fs.writeFileSync(filePath, buffer);
    return filePath;
}

function makeDest() {
    return path.join(tmpDir, 'thumb-' + (++fixtureCounter) + '_thumbnail.png');
}

test('manifest wires the ZIP thumbnail entry without removing the window or inspector entries', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    assert.equal(manifest.main.url, 'index.html');
    assert.ok(manifest.preview && manifest.preview.zip);
    const zipPreview = manifest.preview.zip;
    assert.equal(zipPreview.thumbnail.path, 'js/zip-thumbnail.js');
    assert.equal(zipPreview.thumbnail.size, 400);
    assert.equal(zipPreview.inspector.path, 'inspector.html');
    assert.equal(fs.existsSync(path.join(root, zipPreview.thumbnail.path)), true);
    assert.equal(typeof generateZipThumbnail, 'function');

    const packager = fs.readFileSync(path.join(root, 'scripts', 'package-release.mjs'), 'utf8');
    assert.match(packager, /['"]js['"]/);
});

test('writes the first page in reader order to dest and returns its dimensions', async () => {
    const first = makePng(1200, 1600, 'first page');
    const second = makePng(300, 400, 'second page');
    const tenth = makePng(1000, 1500, 'tenth page');
    const zipPath = writeFixture(makeZip([
        { name: 'pages/10.png', data: tenth, method: 0 },
        { name: 'pages/2.png', data: second, method: 0 },
        { name: 'pages/1.png', data: first, method: 8 },
        { name: 'pages/1.gif', data: 'unsupported image' },
        { name: 'readme.txt', data: 'not a page' },
        { name: '__MACOSX/pages/._1.png', data: 'macOS metadata' }
    ]));
    const original = fs.readFileSync(zipPath);
    const dest = makeDest();
    const item = { id: 'TESTITEM', name: 'fixture', ext: 'zip', noThumbnail: true };

    const result = await generateZipThumbnail({ src: zipPath, dest, item });

    assert.equal(result, item);
    assert.deepEqual(fs.readFileSync(dest), first);
    assert.equal(item.width, 1200);
    assert.equal(item.height, 1600);
    assert.equal('noThumbnail' in item, false);
    assert.deepEqual(fs.readFileSync(zipPath), original, 'the source ZIP must stay unchanged');

    // In Eagle's thumbnail window an Image element reports the displayed
    // (EXIF-oriented) dimensions; prefer them over the raw header values.
    const OriginalImage = globalThis.Image;
    try {
        globalThis.Image = class {
            set src(value) {
                this._src = value;
                queueMicrotask(() => {
                    this.naturalWidth = 50;
                    this.naturalHeight = 100;
                    this.onload();
                });
            }
        };
        const orientedDest = makeDest();
        const orientedItem = { id: 'ROTATED', name: 'rotated', ext: 'zip' };
        await generateZipThumbnail({ src: zipPath, dest: orientedDest, item: orientedItem });
        assert.deepEqual(fs.readFileSync(orientedDest), first);
        assert.equal(orientedItem.width, 50);
        assert.equal(orientedItem.height, 100);
    } finally {
        if (OriginalImage === undefined) delete globalThis.Image;
        else globalThis.Image = OriginalImage;
    }
});

test('uses the same natural page order as the reader for the demo ZIP', async () => {
    const zipPath = path.join(root, 'samples', 'eagle-zip-reader-demo.zip');
    const archive = await ZipArchive.open(zipPath);
    let expected;
    try {
        const pages = selectPages(archive.entries);
        assert.equal(pages.length, 6);
        expected = await archive.readPage(pages[0]);
    } finally {
        await archive.close();
    }
    const dest = makeDest();
    const item = { id: 'DEMO', name: 'demo', ext: 'zip' };
    await generateZipThumbnail({ src: zipPath, dest, item });
    assert.deepEqual(fs.readFileSync(dest), expected);
    assert.ok(item.width > 0 && item.height > 0);
});

test('rejects archives without a supported image and leaves dest untouched', async () => {
    const dest = makeDest();
    fs.writeFileSync(dest, 'existing thumbnail');
    const item = { id: 'EMPTY', name: 'empty', ext: 'zip' };

    const txtOnly = writeFixture(makeZip([
        { name: 'readme.txt', data: 'no images here' },
        { name: '__MACOSX/._cover.png', data: 'metadata only' }
    ]));
    await assert.rejects(
        () => generateZipThumbnail({ src: txtOnly, dest, item }),
        (err) => err.code === 'NO_PAGES'
    );
    assert.equal(fs.readFileSync(dest, 'utf8'), 'existing thumbnail');

    const empty = writeFixture(makeZip([]));
    await assert.rejects(
        () => generateZipThumbnail({ src: empty, dest, item }),
        (err) => err.code === 'NO_PAGES'
    );
    assert.equal(fs.readFileSync(dest, 'utf8'), 'existing thumbnail');
    assert.equal(item.width, undefined);
    assert.equal(item.height, undefined);
});

test('rejects a first page with an unrecognised header or a bad CRC without overwriting dest', async () => {
    const dest = makeDest();
    fs.writeFileSync(dest, 'existing thumbnail');
    const item = { id: 'BAD', name: 'bad', ext: 'zip' };

    const notAnImage = writeFixture(makeZip([
        { name: '01.png', data: 'this is not a PNG header' }
    ]));
    await assert.rejects(
        () => generateZipThumbnail({ src: notAnImage, dest, item }),
        (err) => err.code === 'UNSUPPORTED_IMAGE'
    );
    assert.equal(fs.readFileSync(dest, 'utf8'), 'existing thumbnail');

    const page = makePng(640, 480, 'payload-to-corrupt');
    const corrupted = makeZip([{ name: '01.png', data: page, method: 0 }]);
    const dataAt = corrupted.indexOf(page);
    assert.ok(dataAt > 0);
    corrupted[dataAt + page.length - 1] ^= 0xff;
    const corruptedPath = writeFixture(corrupted);
    await assert.rejects(
        () => generateZipThumbnail({ src: corruptedPath, dest, item }),
        (err) => err.code === 'CRC_MISMATCH'
    );
    assert.equal(fs.readFileSync(dest, 'utf8'), 'existing thumbnail');

    const encryptedPath = writeFixture(makeZip([
        { name: '01.png', data: page, encrypted: true }
    ]));
    await assert.rejects(
        () => generateZipThumbnail({ src: encryptedPath, dest, item }),
        (err) => err.code === 'ENCRYPTED'
    );
    assert.equal(fs.readFileSync(dest, 'utf8'), 'existing thumbnail');

    const oversizedPath = writeFixture(makeZip([
        { name: '01.png', data: page, declaredUncompressedSize: 128 * 1024 * 1024 + 1 }
    ]));
    await assert.rejects(
        () => generateZipThumbnail({ src: oversizedPath, dest, item }),
        (err) => err.code === 'RESOURCE_LIMIT'
    );
    assert.equal(fs.readFileSync(dest, 'utf8'), 'existing thumbnail');
    assert.equal(item.width, undefined);
    assert.equal(item.height, undefined);
});

test('rejects missing arguments before touching the output path', async () => {
    const dest = makeDest();
    await assert.rejects(() => generateZipThumbnail(null), /ZIP 文件路径/);
    await assert.rejects(() => generateZipThumbnail({ src: 'x.zip' }), /缩略图输出路径/);
    await assert.rejects(() => generateZipThumbnail({ src: 'x.zip', dest }), /Eagle 条目对象/);
    assert.equal(fs.existsSync(dest), false);
});
