/*
 * Eagle 格式扩展（preview.zip.thumbnail）的缩略图入口。
 *
 * Eagle 在导入 ZIP 或在资源库中刷新缩略图时调用这里导出的函数，并传入：
 *   src  —— 只读的 ZIP 路径；
 *   dest —— Eagle 指定的缩略图输出路径；
 *   item —— Eagle 条目对象。
 *
 * 使用与阅读器相同的页面识别、自然排序、解压、长度与 CRC 校验，取阅读顺序中
 * 的第一张图原样写入 dest，并把它的宽高写回 item。所有校验都在写 dest 之前
 * 完成；校验失败以拒绝结束，由 Eagle 决定不显示预览。不访问网络或临时目录。
 */
'use strict';

const fs = require('fs');
const { pathToFileURL } = require('url');
const { ZipArchive, ZipError, selectPages } = require('./zip-archive.js');
const { parseImageDimensions } = require('./image-size.js');

// Eagle 的压缩步骤用 <img> 解码首图，带 EXIF 方向的 JPEG / WebP 会按显示方向
// 取 naturalWidth / naturalHeight。缩略图入口运行在 Eagle 的缩略图窗口里，
// 也用它来修正条目宽高；Node 单测没有 Image 时回退到文件头宽高。
function measureRenderedDimensions(filePath) {
    if (typeof Image !== 'function') return Promise.resolve(null);
    return new Promise((resolve) => {
        let image;
        try {
            image = new Image();
        } catch (err) {
            resolve(null);
            return;
        }
        image.onload = () => {
            const width = Number(image.naturalWidth);
            const height = Number(image.naturalHeight);
            resolve(width > 0 && height > 0 ? { width, height } : null);
        };
        image.onerror = () => resolve(null);
        try {
            image.src = pathToFileURL(filePath).href + '?v=' + Date.now();
        } catch (err) {
            resolve(null);
        }
    });
}

async function generateZipThumbnail(options) {
    const { src, dest, item } = options || {};
    if (typeof src !== 'string' || !src) {
        throw new TypeError('缺少 ZIP 文件路径');
    }
    if (typeof dest !== 'string' || !dest) {
        throw new TypeError('缺少缩略图输出路径');
    }
    if (!item || typeof item !== 'object') {
        throw new TypeError('缺少 Eagle 条目对象');
    }

    let archive = null;
    try {
        archive = await ZipArchive.open(src);
        const pages = selectPages(archive.entries);
        if (pages.length === 0) {
            throw new ZipError('NO_PAGES', '这个 ZIP 内没有支持的图片');
        }

        // 先完整读取、解压、校验并确认识别得到的图片头，再写 dest，
        // 这样损坏的归档或非图片内容不会覆盖 Eagle 已有的缩略图。
        const bytes = await archive.readPage(pages[0]);
        const size = parseImageDimensions(bytes);
        if (!size) {
            throw new ZipError('UNSUPPORTED_IMAGE', 'ZIP 内的第一张图片无法识别');
        }

        // dest 由 Eagle 提供（资源库条目的 *_thumbnail.png）。Eagle 随后会把它
        // 压缩成标准缩略图并更新色板；插件不自行生成任何其他文件。
        await fs.promises.writeFile(dest, bytes);
        // 旧条目可能被标记为「无缩略图」；已成功产出缩略图后要让 Eagle 继续走
        // 压缩与色板更新流程，否则它会跳过后处理并把原始首图留在缓存里。
        delete item.noThumbnail;
        const rendered = await measureRenderedDimensions(dest);
        const dimensions = rendered || size;
        item.width = dimensions.width;
        item.height = dimensions.height;
        return item;
    } finally {
        if (archive) await archive.close();
    }
}

module.exports = generateZipThumbnail;
module.exports.generateZipThumbnail = generateZipThumbnail;
