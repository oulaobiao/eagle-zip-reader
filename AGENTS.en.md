# AGENTS.md

[简体中文](AGENTS.md) | [English](AGENTS.en.md)

This file is the entry point for AI coding agents working in this repository. Read it first, then use the task at hand to choose the related documents; do not read every long document up front. This file is for orientation and reminders only. It does not replace the existing documentation or define new requirements.

## What to read first

- **Every change:** the sections “Code style and design constraints” and “Security and privacy invariants” in [CONTRIBUTING.md](CONTRIBUTING.md), plus the README sections relevant to the task.
- **Behavior, UI, keyboard shortcuts, and data:** the relevant subsections of [docs/basic-functions.md](docs/basic-functions.md) and [README.md](README.md). If they disagree with the current implementation, first determine whether this is a bug or stale documentation; do not silently pick one side.
- **Tests and verification claims:** [docs/testing.md](docs/testing.md) records the test environments, specific assertions, known limitations, and uncovered items.
- **Releases:** [CHANGELOG.md](CHANGELOG.md), [scripts/package-release.mjs](scripts/package-release.mjs), and [.github/workflows/ci.yml](.github/workflows/ci.yml).
- Treat [manifest.json](manifest.json) and [package.json](package.json) as the source of truth for the current version. Check `git status` before starting and preserve any uncommitted changes from the maintainer or others.

**Documentation languages:** The default user entry point is the Simplified Chinese [README.md](README.md) (the README GitHub displays by default); [README.en.md](README.en.md) is its English counterpart, and the two link to each other at the top. The interface text is Simplified Chinese only. The product baseline and test record under `docs/` are in Chinese; `CONTRIBUTING.md` and `SECURITY.md` are in English. When user-visible behavior, installation, shortcuts, limits, or data handling change, update both READMEs in sync and check whether the related Chinese records need updating as well. This guide also has a [Chinese version](AGENTS.md) and an [English version](AGENTS.en.md); keep both in sync when editing.

## Project shape

- This is an Eagle window plugin: select a ZIP item in Eagle and it opens a standalone reading window. There is no backend, account system, or telemetry.
- Current `main` is the only mainline: alongside the window entry, it adds an **Open reader** button to the right-side inspector. It reuses the existing window plugin through an undocumented internal Eagle IPC channel (`ipcRenderer.sendTo(parentID, 'open-plugin', id)`). That channel is **not in Eagle's official Plugin API documentation and is not endorsed by Eagle**; it is not a public interface. It has been tested only on Windows 11 with Eagle 4.0.0 Build 23 and may break or silently fail after an Eagle upgrade; see [docs/inspector-sidebar.md](docs/inspector-sidebar.md).
- The browser side uses classic scripts with no module bundling and has zero third-party runtime dependencies; Node.js 20+ is used only for tests and packaging. Do not introduce a bundler, transpiler, or runtime dependency without approval.
- [index.html](index.html) loads six pure-logic modules in order, then `js/app.js`. All six modules use an IIFE to expose their API as `window.<Name>Kit` and also set `module.exports` under Node; `js/app.js` is an IIFE that runs directly. When adding a module, you must also update the HTML `<script>` order, `tests/`, and the `test` and `lint:syntax` scripts in [package.json](package.json) (both are handwritten file lists, not globs).
- [inspector.html](inspector.html) loads only `js/inspector-entry.js`. That script relies on the inspector environment's injected `window.parentID` and Node integration to reuse the window plugin through Eagle's internal `open-plugin` channel; do not load it in `index.html` or make the reader depend on it.
- [js/app.js](js/app.js) is the largest file. It owns state, DOM, events, image decoding, Blob URL caching, reading progress, and Eagle API glue. It has no DOM-level unit tests; before changing it, read the loading, cancellation, and error branches of the whole flow, and afterward state the actual verification scope as described in “Verification and delivery”.

| File | Responsibility and main entry points |
| --- | --- |
| [js/zip-archive.js](js/zip-archive.js) | Read-only ZIP parsing, entry filtering, natural ordering, on-demand decompression, and CRC validation; main entry points `ZipArchive`, `selectPages` |
| [js/image-size.js](js/image-size.js) | Read width and height from PNG / JPEG / WebP file headers; does not decode whole images |
| [js/spread-layout.js](js/spread-layout.js) | Double-page pairing, First page single, group membership, and double-page geometry; main entry points `resolveSpread`, `spreadAt`, `computeSpreadGeometry` |
| [js/continuous-scroll.js](js/continuous-scroll.js) | Offset, current page, visible range, and preload planning for Continuous mode |
| [js/wheel-turn-gate.js](js/wheel-turn-gate.js) | Ordinary-wheel and trackpad page-turn decisions for Fit page / Double page; does not access the DOM |
| [js/zoom-control.js](js/zoom-control.js) | Zoom multipliers, steps, and the 50%–400% limits for Ctrl / Cmd + wheel and buttons |
| [css/app.css](css/app.css) | Themes, the three reading modes, placeholders, and scroll geometry; some dimensions are coupled to JavaScript measurement and anchor calculations |
| [inspector.html](inspector.html) | New in the current mainline: right-side inspector entry and messaging (with CSP) |
| [css/inspector.css](css/inspector.css) | New in the current mainline: inspector-entry styles |
| [js/inspector-entry.js](js/inspector-entry.js) | New in the current mainline: inspector button, internal IPC open request, and failure messages; `requestOpen` is directly `require`-able by Node tests |
| [tests/](tests/) | One `*.test.js` for each of the six reading pure modules, plus `inspector-entry.test.js`; tests use Node's built-in test runner and `require` |
| [docs/inspector-sidebar.md](docs/inspector-sidebar.md) | Current mainline inspector entry: implementation, undocumented internal-IPC risks, installation, and local Eagle verification |
| [scripts/package-release.mjs](scripts/package-release.mjs) | Build the Release ZIP from the committed `HEAD` |

When adding parsing, pairing, geometry, or state-decision logic, put it in a pure module under `js/` with tests. Keep DOM, Eagle API, persistence, and the flows that wire the modules together in `js/app.js`. Pure modules must not access `document`, `window.eagle`, or the real filesystem directly.

## Behavioral constraints that are easy to break

These are hard constraints of the current implementation, not optional refinements. The complete behavior is defined by [docs/basic-functions.md](docs/basic-functions.md) and the corresponding tests.

### Modes and positioning

- `state.fit` uses internal identifiers: `'contain'` = “Fit page” in the UI, `'double'` = “Double page”, and `'width'` = “Continuous”. Do not treat it as a setting that only controls image fitting: `'width'` also means continuous reading, and the related DOM, cache, and event branches differ.
- In Fit page and Continuous modes, `state.current` is the zero-based index of the current page; in Double page mode, `state.current` must be the **first page of the group**. Always compute double-page pairing with `resolveSpread` / `spreadAt`; do not write another parity-based pairing rule in an event handler. Jumping to the second page of a group must still normalize to the group start, and progress is saved at the group start too.
- First page single affects Double page mode only: off gives `[1,2] [3,4] …`, on gives `[1] [2,3] [4,5] …`. A lone page or a single-page group is centered and not stretched. The toggle is disabled for a one-page book. Fixed left-to-right order, automatic detection of wide crossover art, additional standalone pages, and RTL are out of scope; do not add them opportunistically.
- `state.toggleAnchor` is the “current anchor page” that keeps First page single toggling reversible. **Toggling First page single itself must not update it.** Entering Double page, changing group, jumping, Home / End, Start over, switching books or reloading, and clicking the active Double page button again update it through the existing `setFit` / `goToPage` paths. Do not recompute it from `state.current`, or `[5,6] → [6] → [5,6]` will drift.
- Mode switches, toggling First page single, clicking the active mode again, refreshing, and reopening reset zoom to 100% according to the product rules; changing page / group, page jumps, Start over, window resize, and fullscreen retain zoom as before. Mode, zoom, and First page single are window-session state, not reading-progress fields; reopening the plugin restores Fit page / 100% / First page single off. Check the product baseline and test record before changing any of this.

### Wheel and zoom

- `handleStageWheel` filters ordinary wheel input before handing it to `state.wheelGate` ([js/wheel-turn-gate.js](js/wheel-turn-gate.js)). A zoomed Fit page or Double page must scroll to the boundary before a wheel can turn the page. Do not remove the exclusions in `handleStageWheel`: Ctrl / Cmd is for zoom; `Shift` / `Alt`, mostly horizontal gestures, and loading states do not turn pages. Use the existing paths to reset `wheelGate` on navigation and mode changes, and never bypass the gate to change pages directly in a DOM handler.
- Zoom is a 50%–400% multiplier, where 100% is the **fit baseline for the current mode**, not 1:1 image pixels. Use `js/zoom-control.js` and `state.zoom`; Fit page, Double page, and Continuous each have their own layout and anchoring path, so do not change only one of them.
- Continuous-gesture zoom must keep the original pointer anchor (`state.zoomGesture` has range and timeout checks). Do not recapture the anchor from the rounded `scrollTop` on every wheel event, or 1px high-resolution steps will get stuck. In Double page mode, `captureSpreadZoomAnchor` / `applySpreadLayout` and the sizing rules for `.viewport` / `stage` work together to keep the anchor. Reuse a gesture only within the same view, the same pointer, and the time limit accepted by the existing logic; changing group, toggling the mode / First page single, button actions, plain-wheel scrolling, pointer movement, or a timeout must invalidate it. Do not widen this scope when changing zoom paths.
- After zooming in Double page mode, the reading area's padding intentionally contributes to scrollable overflow, so pointer anchors on the right / bottom remain reachable. At some zoom levels this creates roughly 6px of extra scrollbar, or about 6px of offset after a pause (R1; see [docs/testing.md](docs/testing.md)). These are documented limits, not style issues to “clean up” casually. Re-test zoom anchoring after changing geometry.

### Asynchronous loading, cache, and errors

- When opening another book, switching mode, changing group / page, or rebuilding Continuous mode, earlier image reads and decodes may still be in flight. Keep the existing `loadSeq`, `session`, `displayToken`, `fitEpoch`, `cacheEpoch`, `feedEpoch`, and `spreadEpoch` checks, and confirm that an asynchronous completion still belongs to the current book, mode, and display generation before changing the DOM, cache, or progress. Cancelling at the entry point without checking callbacks is not enough.
- Cache state lives in `state.pageCache` / `state.pagePromises`; page URLs are Blob URLs, so eviction must call `revokeObjectURL`, and an already-reused URL must not be revoked twice. Fit page retains the current page and its neighbors; Double page retains only the current group and one group on each side (at most 6 pages); Continuous has its own viewport window and concurrency limit. Do not keep the whole book unconditionally, and do not shrink these windows.
- Double page loads both pages concurrently. If one page fails, the other stays visible, the failed side reserves the successful page's natural dimensions, and **“Retry this page” re-reads only the failed side** without a full-screen loading state or losing zoom and scroll anchor. A whole-group failure keeps the full-screen error and “Retry both pages” while still allowing navigation away; only a whole-group retry resets to the group top. These are regressions that have already been fixed; do not fold side-only retry back into whole-group loading for code reuse.
- Treat ZIPs and images as untrusted input. Keep the existing bounded reads and validation, never treat archive names / content as HTML or scripts, and do not print private paths, book names, or page content. Do not weaken the CSP in [index.html](index.html), and do not add remote resources, network requests, telemetry, or automatic updates.

### Privacy and persistence

- The only file the plugin may write is `eagle-zip-reader/progress.json` under Eagle's user-data directory (a page number per Eagle item; Double page records the group start). Do not modify the ZIP, write back to Eagle items, extract pages to disk or a temporary directory, or store image content. Do not add any other form of persistence.
- Progress is written through the dirty / writing serialized path in `initProgress` / `saveCurrentProgress` / `persistProgress` to avoid concurrent writes overwriting each other. Mode, zoom, and First page single are not stored in progress. For what survives reloading the same book / switching books, refreshing, and reopening, see the product baseline and verify before changing it; do not casually “remember it too”.
- Keep the security limits bounded: at most 50,000 entries, a 64 MiB central directory, and 128 MiB per page compressed and uncompressed. Only store / deflate are supported; reject encrypted or multi-disk archives, out-of-bounds offsets, and bad CRCs. See [SECURITY.md](SECURITY.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Verification and delivery

1. Run `npm test` and `npm run lint:syntax` (Node.js 20+; do not run `npm install` unnecessarily or without permission). CI repeats both on Node 20 / 22 / 24. Add deterministic offline tests for behavior changes; do not delete or weaken failing tests to make the suite green.
2. The current 56 Node tests cover the six reading pure modules plus the inspector-entry bridge / manifest / packaging wiring, not the real DOM, the Eagle API, internal IPC, or real wheel / zoom timing. The Chrome CDP harness outside this repository and the manual Eagle checks are recorded in [docs/testing.md](docs/testing.md); the harness is not in the repository, and CI does not run it. If something was not done in Eagle, write “not tested in Eagle”, say only what you actually tested and its scope, and do not turn “tests pass” into a broader conclusion.
3. For changes to UI / Eagle flows, test in a temporary or your own Eagle library using a ZIP you are allowed to use, and record the Eagle version, OS, and checks performed. Do not use or upload private comic content. Test counts and assertion counts are handwritten in several places in the product / test docs; after adding or changing tests, check both READMEs, CONTRIBUTING, and the test record so the numbers do not contradict each other.
4. Sync user-visible changes to [README.md](README.md) and [README.en.md](README.en.md), and update [CHANGELOG.md](CHANGELOG.md) and the test record when appropriate. Follow the existing language and security rules for docs, comments, issue templates, and UI copy; the interface currently offers Simplified Chinese only. For changes to the inspector entry, packaging list, version / release status, or GitHub presentation, keep the warnings in the README top banners and [docs/inspector-sidebar.md](docs/inspector-sidebar.md) accurate: undocumented internal IPC, not recognized by the official docs, not released yet. Re-test the button and the `P` fallback before an Eagle upgrade or release.
5. Keep the version identical in `manifest.json` and `package.json`. Unless the maintainer explicitly asks, do not bump the version, commit, push, tag, or release. `npm run package` builds `dist/eagle-zip-reader-v<version>.zip` from a **committed, clean** `HEAD` with `git archive`, and includes only the manifest, HTML, logo, CSS, JS, both READMEs, the license, and CHANGELOG. Do not hand-edit `dist/` or treat it as source. Ordinary code / documentation changes do not require a new package.

When you finish, tell the maintainer which files changed, which behaviors were preserved / broken, which tests actually ran, what was manually verified, and what remains unverified. Do not extend “tests pass” beyond what they actually cover.
