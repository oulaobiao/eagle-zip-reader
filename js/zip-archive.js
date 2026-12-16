/*
 * 轻量、只读的 ZIP 阅读核心。
 *
 * 只依赖 Node.js 内置模块：读取中央目录，按页取数据并解压，不落盘、不修改原文件。
 * 支持：普通 ZIP / ZIP64、store(0) / deflate(8)、UTF-8 与常见 GBK 中文文件名。
 * 不负责：加密 ZIP、分卷 ZIP、写 ZIP 或解压整个压缩包。
 */
(function (root) {
    'use strict';

    const fs = require('fs');
    const zlib = require('zlib');

    const SIG_LOCAL = 0x04034b50;
    const SIG_CENTRAL = 0x02014b50;
    const SIG_EOCD = 0x06054b50;
    const SIG_ZIP64_EOCD = 0x06064b50;
    const SIG_ZIP64_LOCATOR = 0x07064b50;

    const MAX_ENTRIES = 50000;
    const MAX_CENTRAL_DIRECTORY_BYTES = 64 * 1024 * 1024;
    const MAX_PAGE_BYTES = 128 * 1024 * 1024;
    const MAX_EOCD_SEARCH = 22 + 65535;
    const MAX_SAFE = Number.MAX_SAFE_INTEGER;

    const UTF8_STRICT = new TextDecoder('utf-8', { fatal: true });
    let gbDecoder = null;

    class ZipError extends Error {
        constructor(code, message, cause) {
            super(message || code);
            this.name = 'ZipError';
            this.code = code;
            if (cause) this.cause = cause;
        }
    }

    const CRC_TABLE = (function () {
        const table = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) {
                c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
            }
            table[n] = c >>> 0;
        }
        return table;
    })();

    function crc32(buffer) {
        let c = 0xffffffff;
        for (let i = 0; i < buffer.length; i++) {
            c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
        }
        return (c ^ 0xffffffff) >>> 0;
    }

    function u64(buffer, offset) {
        const value = buffer.readBigUInt64LE(offset);
        if (value > BigInt(MAX_SAFE)) {
            throw new ZipError('INVALID_ZIP', 'ZIP 中的数值超出可安全读取的范围');
        }
        return Number(value);
    }

    function normalizeEntryName(name) {
        return String(name).replace(/\\/g, '/');
    }

    function decodeEntryName(rawName, flags, unicodeName) {
        let decoded;
        if (unicodeName) {
            decoded = unicodeName;
        } else if (flags & 0x0800) {
            try {
                decoded = UTF8_STRICT.decode(rawName);
            } catch (err) {
                decoded = rawName.toString('utf8');
            }
        } else {
            // ZIP 的旧式文件名字节没有统一编码。先尝试严格 UTF-8，再尝试中文 Windows 常用的 GBK/GB18030。
            let hasUtf8Bom = rawName.length >= 3 && rawName[0] === 0xef && rawName[1] === 0xbb && rawName[2] === 0xbf;
            let utf8Name = null;
            try {
                utf8Name = UTF8_STRICT.decode(hasUtf8Bom ? rawName.subarray(3) : rawName);
            } catch (err) {
                utf8Name = null;
            }
            if (utf8Name !== null && (hasUtf8Bom || !/[^\x00-\x7f]/.test(rawName.toString('latin1')) || isValidUtf8(rawName))) {
                decoded = utf8Name;
            } else {
                try {
                    if (!gbDecoder) gbDecoder = new TextDecoder('gb18030', { fatal: true });
                    decoded = gbDecoder.decode(rawName);
                } catch (err) {
                    decoded = rawName.toString('latin1');
                }
            }
        }
        return normalizeEntryName(decoded);
    }

    function isValidUtf8(rawName) {
        try {
            UTF8_STRICT.decode(rawName);
            return true;
        } catch (err) {
            return false;
        }
    }

    function parseZip64Extra(extra, entry, rawName) {
        let unicodeName = null;
        let p = 0;
        while (p + 4 <= extra.length) {
            const id = extra.readUInt16LE(p);
            const size = extra.readUInt16LE(p + 2);
            const start = p + 4;
            const end = start + size;
            if (end > extra.length) break;

            if (id === 0x0001) {
                let q = start;
                if (entry.uncompressedSize === 0xffffffff && q + 8 <= end) {
                    entry.uncompressedSize = u64(extra, q);
                    q += 8;
                }
                if (entry.compressedSize === 0xffffffff && q + 8 <= end) {
                    entry.compressedSize = u64(extra, q);
                    q += 8;
                }
                if (entry.localHeaderOffset === 0xffffffff && q + 8 <= end) {
                    entry.localHeaderOffset = u64(extra, q);
                    q += 8;
                }
                if (entry.diskStart === 0xffff && q + 4 <= end) {
                    entry.diskStart = extra.readUInt32LE(q);
                }
            } else if (id === 0x7075 && size >= 5 && extra[start] === 1) {
                const nameCrc = extra.readUInt32LE(start + 1);
                if (nameCrc === crc32(rawName)) {
                    try {
                        unicodeName = UTF8_STRICT.decode(extra.subarray(start + 5, end));
                    } catch (err) {
                        unicodeName = null;
                    }
                }
            }
            p = end;
        }
        return unicodeName;
    }

    function naturalCompare(a, b) {
        if (a === b) return 0;
        const ar = String(a).match(/\d+|\D+/g) || [];
        const br = String(b).match(/\d+|\D+/g) || [];
        const length = Math.min(ar.length, br.length);
        for (let i = 0; i < length; i++) {
            const x = ar[i];
            const y = br[i];
            const xDigit = x.charCodeAt(0) >= 48 && x.charCodeAt(0) <= 57;
            const yDigit = y.charCodeAt(0) >= 48 && y.charCodeAt(0) <= 57;
            if (xDigit && yDigit) {
                const xs = x.replace(/^0+/, '') || '0';
                const ys = y.replace(/^0+/, '') || '0';
                if (xs.length !== ys.length) return xs.length - ys.length;
                if (xs !== ys) return xs < ys ? -1 : 1;
                if (x.length !== y.length) return x.length - y.length;
            } else {
                const xl = x.toLowerCase();
                const yl = y.toLowerCase();
                if (xl !== yl) return xl < yl ? -1 : 1;
                if (x !== y) return x < y ? -1 : 1;
            }
        }
        if (ar.length !== br.length) return ar.length - br.length;
        return a < b ? -1 : (a > b ? 1 : 0);
    }

    function isSupportedImageName(name) {
        return /\.(?:jpe?g|png|webp)$/i.test(name);
    }

    function isMetadataImage(name) {
        const parts = name.split('/');
        const base = parts[parts.length - 1];
        for (let i = 0; i < parts.length - 1; i++) {
            if (parts[i].toLowerCase() === '__macosx') return true;
        }
        // macOS 的 AppleDouble 伴随文件，例如 ._01.jpg。
        return base.startsWith('._');
    }

    function selectPages(entries) {
        return entries
            .filter((entry) => !entry.isDirectory && !isMetadataImage(entry.name) && isSupportedImageName(entry.name))
            .sort((a, b) => naturalCompare(a.name, b.name));
    }

    function mimeTypeForName(name) {
        const lower = String(name).toLowerCase();
        if (lower.endsWith('.png')) return 'image/png';
        if (lower.endsWith('.webp')) return 'image/webp';
        return 'image/jpeg';
    }

    class ZipArchive {
        constructor(filePath, fileHandle, fileSize) {
            this.filePath = filePath;
            this.fileHandle = fileHandle;
            this.fileSize = fileSize;
            this.entries = [];
            this._closed = false;
        }

        static async open(filePath) {
            let handle = null;
            try {
                handle = await fs.promises.open(filePath, 'r');
                const stat = await handle.stat();
                if (!stat.isFile()) {
                    throw new ZipError('NOT_A_FILE', '所选路径不是文件');
                }
                const archive = new ZipArchive(filePath, handle, stat.size);
                await archive._readDirectory();
                handle = null; // 所有权已交给 archive
                return archive;
            } catch (err) {
                if (handle) {
                    try { await handle.close(); } catch (closeErr) { /* ignore */ }
                }
                if (err instanceof ZipError) throw err;
                const code = err && err.code;
                if (code === 'ENOENT' || code === 'ENOTDIR') {
                    throw new ZipError('FILE_NOT_FOUND', '找不到 ZIP 文件', err);
                }
                if (code === 'EACCES' || code === 'EPERM') {
                    throw new ZipError('FILE_ACCESS', '没有权限读取 ZIP 文件', err);
                }
                throw new ZipError('FILE_READ_FAILED', '读取 ZIP 文件失败', err);
            }
        }

        async _readAt(position, length) {
            if (!Number.isSafeInteger(position) || !Number.isSafeInteger(length) || position < 0 || length < 0) {
                throw new ZipError('INVALID_ZIP', 'ZIP 中的偏移量无效');
            }
            if (position + length > this.fileSize) {
                throw new ZipError('TRUNCATED', 'ZIP 文件不完整');
            }
            if (length === 0) return Buffer.alloc(0);
            const buffer = Buffer.allocUnsafe(length);
            let offset = 0;
            while (offset < length) {
                const result = await this.fileHandle.read(buffer, offset, length - offset, position + offset);
                if (!result || result.bytesRead === 0) {
                    throw new ZipError('TRUNCATED', 'ZIP 文件不完整');
                }
                offset += result.bytesRead;
            }
            return buffer;
        }

        async _readDirectory() {
            if (this.fileSize < 22) {
                throw new ZipError('INVALID_ZIP', '文件太小，不是有效的 ZIP');
            }

            const tailLength = Math.min(this.fileSize, MAX_EOCD_SEARCH);
            const tailStart = this.fileSize - tailLength;
            const tail = await this._readAt(tailStart, tailLength);
            let eocdInTail = -1;
            for (let i = tailLength - 22; i >= 0; i--) {
                if (tail.readUInt32LE(i) === SIG_EOCD) {
                    const commentLength = tail.readUInt16LE(i + 20);
                    if (i + 22 + commentLength === tailLength) {
                        eocdInTail = i;
                        break;
                    }
                }
            }
            if (eocdInTail < 0) {
                throw new ZipError('INVALID_ZIP', '找不到 ZIP 的中央目录');
            }
            const eocdFileOffset = tailStart + eocdInTail;

            let diskNumber = tail.readUInt16LE(eocdInTail + 4);
            let directoryDisk = tail.readUInt16LE(eocdInTail + 6);
            let entriesOnDisk = tail.readUInt16LE(eocdInTail + 8);
            let entriesTotal = tail.readUInt16LE(eocdInTail + 10);
            let directorySize = tail.readUInt32LE(eocdInTail + 12);
            let directoryOffset = tail.readUInt32LE(eocdInTail + 16);

            const needsZip64 =
                diskNumber === 0xffff || directoryDisk === 0xffff ||
                entriesOnDisk === 0xffff || entriesTotal === 0xffff ||
                directorySize === 0xffffffff || directoryOffset === 0xffffffff;

            if (needsZip64) {
                if (eocdFileOffset < 20) {
                    throw new ZipError('INVALID_ZIP', 'ZIP64 定位记录缺失');
                }
                const locator = await this._readAt(eocdFileOffset - 20, 20);
                if (locator.readUInt32LE(0) !== SIG_ZIP64_LOCATOR) {
                    throw new ZipError('INVALID_ZIP', 'ZIP64 定位记录无效');
                }
                if (locator.readUInt32LE(4) !== 0) {
                    throw new ZipError('MULTI_DISK', '暂不支持分卷 ZIP');
                }
                const zip64Offset = u64(locator, 8);
                const record = await this._readAt(zip64Offset, 56);
                if (record.readUInt32LE(0) !== SIG_ZIP64_EOCD) {
                    throw new ZipError('INVALID_ZIP', 'ZIP64 结束记录无效');
                }
                diskNumber = record.readUInt32LE(16);
                directoryDisk = record.readUInt32LE(20);
                entriesOnDisk = u64(record, 24);
                entriesTotal = u64(record, 32);
                directorySize = u64(record, 40);
                directoryOffset = u64(record, 48);
            }

            if (diskNumber !== 0 || directoryDisk !== 0 || entriesOnDisk !== entriesTotal) {
                throw new ZipError('MULTI_DISK', '暂不支持分卷 ZIP');
            }
            if (entriesTotal > MAX_ENTRIES) {
                throw new ZipError('RESOURCE_LIMIT', 'ZIP 内条目数量超过安全上限');
            }
            if (directorySize > MAX_CENTRAL_DIRECTORY_BYTES) {
                throw new ZipError('RESOURCE_LIMIT', 'ZIP 中央目录过大');
            }
            if (entriesTotal === 0) {
                this.entries = [];
                return;
            }
            if (directorySize < 4 || directoryOffset >= this.fileSize) {
                throw new ZipError('INVALID_ZIP', 'ZIP 中央目录位置无效');
            }

            let directoryStart = directoryOffset;
            let directory = await this._readAt(directoryStart, directorySize);
            let offsetBias = 0;
            if (directory.readUInt32LE(0) !== SIG_CENTRAL) {
                // 兼容少量带额外前缀、但中央目录偏移未计入前缀的 ZIP。
                const fallbackStart = eocdFileOffset - directorySize;
                if (fallbackStart >= 0 && fallbackStart !== directoryStart && fallbackStart + directorySize <= eocdFileOffset) {
                    const fallback = await this._readAt(fallbackStart, directorySize);
                    if (fallback.readUInt32LE(0) === SIG_CENTRAL) {
                        directory = fallback;
                        offsetBias = fallbackStart - directoryStart;
                        directoryStart = fallbackStart;
                    }
                }
                if (directory.readUInt32LE(0) !== SIG_CENTRAL) {
                    throw new ZipError('INVALID_ZIP', 'ZIP 中央目录签名无效');
                }
            }

            const entries = [];
            let p = 0;
            for (let index = 0; index < entriesTotal; index++) {
                if (p + 46 > directory.length || directory.readUInt32LE(p) !== SIG_CENTRAL) {
                    throw new ZipError('INVALID_ZIP', 'ZIP 中央目录条目无效');
                }
                const flags = directory.readUInt16LE(p + 8);
                const method = directory.readUInt16LE(p + 10);
                const nameLength = directory.readUInt16LE(p + 28);
                const extraLength = directory.readUInt16LE(p + 30);
                const commentLength = directory.readUInt16LE(p + 32);
                const next = p + 46 + nameLength + extraLength + commentLength;
                if (next > directory.length) {
                    throw new ZipError('INVALID_ZIP', 'ZIP 中央目录条目越界');
                }
                const rawName = directory.subarray(p + 46, p + 46 + nameLength);
                const extra = directory.subarray(p + 46 + nameLength, p + 46 + nameLength + extraLength);

                const entry = {
                    flags,
                    method,
                    crc32: directory.readUInt32LE(p + 16),
                    compressedSize: directory.readUInt32LE(p + 20),
                    uncompressedSize: directory.readUInt32LE(p + 24),
                    diskStart: directory.readUInt16LE(p + 34),
                    externalAttributes: directory.readUInt32LE(p + 38),
                    localHeaderOffset: directory.readUInt32LE(p + 42),
                    isDirectory: false,
                    encrypted: false,
                    name: ''
                };

                const unicodeName = parseZip64Extra(extra, entry, rawName);
                if (entry.diskStart !== 0) {
                    throw new ZipError('MULTI_DISK', '暂不支持分卷 ZIP');
                }
                if (entry.uncompressedSize > MAX_SAFE || entry.compressedSize > MAX_SAFE || entry.localHeaderOffset > MAX_SAFE) {
                    throw new ZipError('INVALID_ZIP', 'ZIP 条目数值超出范围');
                }
                entry.localHeaderOffset += offsetBias;
                if (entry.localHeaderOffset < 0 || entry.localHeaderOffset >= this.fileSize) {
                    throw new ZipError('INVALID_ZIP', 'ZIP 条目的本地文件头位置无效');
                }
                entry.encrypted = Boolean(flags & 0x0001) || Boolean(flags & 0x0040) || method === 99;
                entry.name = decodeEntryName(rawName, flags, unicodeName);
                entry.isDirectory = /\/$/.test(entry.name) || Boolean(entry.externalAttributes & 0x10);
                entries.push(entry);
                p = next;
            }
            this.entries = entries;
        }

        async readPage(entry) {
            if (this._closed) {
                throw new ZipError('ARCHIVE_CLOSED', 'ZIP 已关闭');
            }
            if (entry.encrypted) {
                throw new ZipError('ENCRYPTED', '这个 ZIP 包含加密内容，暂不支持读取');
            }
            if (entry.method !== 0 && entry.method !== 8) {
                throw new ZipError('UNSUPPORTED_METHOD', '这一页使用了不支持的 ZIP 压缩方式');
            }
            if (entry.compressedSize > MAX_PAGE_BYTES || entry.uncompressedSize > MAX_PAGE_BYTES) {
                throw new ZipError('RESOURCE_LIMIT', '这一页超过 128 MB 的单页安全上限');
            }

            const local = await this._readAt(entry.localHeaderOffset, 30);
            if (local.readUInt32LE(0) !== SIG_LOCAL) {
                throw new ZipError('INVALID_ZIP', '页面数据的本地文件头无效');
            }
            const localFlags = local.readUInt16LE(6);
            if ((localFlags & 0x0001) || (localFlags & 0x0040)) {
                throw new ZipError('ENCRYPTED', '这个 ZIP 包含加密内容，暂不支持读取');
            }
            const nameLength = local.readUInt16LE(26);
            const extraLength = local.readUInt16LE(28);
            const dataStart = entry.localHeaderOffset + 30 + nameLength + extraLength;
            if (dataStart + entry.compressedSize > this.fileSize) {
                throw new ZipError('TRUNCATED', '这一页的数据不完整');
            }

            const compressed = entry.compressedSize > 0
                ? await this._readAt(dataStart, entry.compressedSize)
                : Buffer.alloc(0);
            let output;
            if (entry.method === 0) {
                if (entry.compressedSize !== entry.uncompressedSize) {
                    throw new ZipError('INVALID_ZIP', '页面大小字段不一致');
                }
                output = compressed;
            } else {
                output = await new Promise((resolve, reject) => {
                    zlib.inflateRaw(compressed, { maxOutputLength: MAX_PAGE_BYTES }, (err, result) => {
                        if (err) {
                            if (err.code === 'ERR_BUFFER_TOO_LARGE') {
                                reject(new ZipError('RESOURCE_LIMIT', '这一页解压后超过 128 MB 的单页安全上限', err));
                            } else {
                                reject(new ZipError('DECOMPRESS_FAILED', '这一页解压失败，图片可能已损坏', err));
                            }
                            return;
                        }
                        resolve(result);
                    });
                });
            }

            if (output.length !== entry.uncompressedSize) {
                throw new ZipError('INVALID_ZIP', '这一页的数据长度和 ZIP 记录不一致');
            }
            if (crc32(output) !== entry.crc32) {
                throw new ZipError('CRC_MISMATCH', '这一页的数据校验失败，图片可能已损坏');
            }
            return output;
        }

        async close() {
            if (this._closed) return;
            this._closed = true;
            try {
                await this.fileHandle.close();
            } catch (err) {
                // 关闭失败不影响只读阅读，交给进程退出时回收句柄。
            }
        }
    }

    const kit = {
        ZipArchive,
        ZipError,
        crc32,
        naturalCompare,
        isSupportedImageName,
        selectPages,
        mimeTypeForName,
        MAX_PAGE_BYTES,
        MAX_ENTRIES
    };

    root.ZipArchiveKit = kit;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = kit;
    }
})(typeof window !== 'undefined' ? window : globalThis);
