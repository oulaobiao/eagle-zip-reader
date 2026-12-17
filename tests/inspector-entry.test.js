'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { requestOpen } = require('../js/inspector-entry.js');
const root = path.join(__dirname, '..');

test('requestOpen uses the Eagle open-plugin bridge with the plugin ID', () => {
    const calls = [];
    const ipcRenderer = {
        sendTo(...args) {
            calls.push(args);
        }
    };

    assert.deepEqual(requestOpen(ipcRenderer, 42, 'plugin-id'), { ok: true });
    assert.deepEqual(calls, [[42, 'open-plugin', 'plugin-id']]);
});

test('requestOpen reports a missing Electron IPC bridge', () => {
    assert.deepEqual(requestOpen(null, 42, 'plugin-id'), { ok: false, reason: 'IPC_UNAVAILABLE' });
    assert.deepEqual(requestOpen({}, 42, 'plugin-id'), { ok: false, reason: 'IPC_UNAVAILABLE' });
});

test('requestOpen reports missing parent or plugin identifiers', () => {
    const ipcRenderer = { sendTo() {} };
    assert.deepEqual(requestOpen(ipcRenderer, 0, 'plugin-id'), { ok: false, reason: 'PARENT_UNAVAILABLE' });
    assert.deepEqual(requestOpen(ipcRenderer, 42, ''), { ok: false, reason: 'PLUGIN_UNAVAILABLE' });
    assert.deepEqual(requestOpen(ipcRenderer, 42, null), { ok: false, reason: 'PLUGIN_UNAVAILABLE' });
});

test('requestOpen reports a throwing sendTo call without propagating', () => {
    const ipcRenderer = {
        sendTo() {
            throw new Error('gone');
        }
    };
    assert.deepEqual(requestOpen(ipcRenderer, 42, 'plugin-id'), { ok: false, reason: 'SEND_FAILED' });
});

test('manifest keeps the window entry, wires the ZIP inspector entry, and packages it', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
    assert.equal(manifest.main.url, 'index.html');
    assert.ok(manifest.preview && manifest.preview.zip && manifest.preview.zip.inspector);
    const inspector = manifest.preview.zip.inspector;
    assert.equal(inspector.path, 'inspector.html');
    assert.equal(inspector.multiSelect, false);
    assert.equal(Number.isInteger(inspector.height), true);
    for (const file of [inspector.path, 'css/inspector.css', 'js/inspector-entry.js']) {
        assert.equal(fs.existsSync(path.join(root, file)), true, file + ' should exist');
    }
    const html = fs.readFileSync(path.join(root, inspector.path), 'utf8');
    assert.match(html, /http-equiv="Content-Security-Policy"/);
    assert.match(html, /id="openReaderBtn"/);
    assert.match(html, /src="js\/inspector-entry\.js"/);
    const packager = fs.readFileSync(path.join(root, 'scripts', 'package-release.mjs'), 'utf8');
    assert.match(packager, /['"]inspector\.html['"]/);
});
