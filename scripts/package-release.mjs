#!/usr/bin/env node
/*
 * 从当前已提交的 HEAD 生成可安装的 GitHub Release 包。
 *
 * 用法：提交全部改动后运行 `npm run package`。
 * 输出：dist/eagle-zip-reader-v<version>.zip，压缩包内是 eagle-zip-reader/ 文件夹。
 * 只使用 Git 与 Node.js 内置模块，不需要安装依赖。
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = manifest.version;
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version || '')) {
    console.error('manifest.json 中的 version 不是有效的语义化版本号：' + version);
    process.exit(1);
}
if (packageJson.version !== version) {
    console.error('版本不一致：manifest.json 为 ' + version + '，package.json 为 ' + packageJson.version + '。');
    process.exit(1);
}

const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim();
if (dirty) {
    console.error('工作区有未提交的改动。请先提交（git add / git commit），再运行 npm run package。');
    console.error(dirty);
    process.exit(1);
}

const distDir = path.join(root, 'dist');
const output = path.join(distDir, 'eagle-zip-reader-v' + version + '.zip');
mkdirSync(distDir, { recursive: true });

const files = [
    'manifest.json',
    'index.html',
    'inspector.html',
    'logo.png',
    'css',
    'js',
    'README.md',
    'README.en.md',
    'LICENSE',
    'CHANGELOG.md'
];

execFileSync('git', [
    'archive',
    '--format=zip',
    '--prefix=eagle-zip-reader/',
    '-o',
    output,
    'HEAD',
    ...files
], { cwd: root, stdio: 'inherit' });

const size = statSync(output).size;
const hash = createHash('sha256').update(readFileSync(output)).digest('hex');
console.log('已生成 ' + path.relative(root, output));
console.log('大小：' + size + ' 字节');
console.log('SHA-256：' + hash);
console.log('安装：解压后把 eagle-zip-reader 文件夹放入 Eagle 的 Plugins 目录，重启 Eagle。');
