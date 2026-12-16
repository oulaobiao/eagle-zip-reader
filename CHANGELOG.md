# Changelog

All notable changes to Eagle ZIP Comic Reader are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [0.2.0] - 2026-12-16

First public release.

### Added

- Wheel and trackpad page turning in both reading modes.
  - **Fit page:** a mouse-wheel notch turns to the next or previous page; a trackpad gesture turns at most one page, so momentum cannot skip pages.
  - **Fit width:** the wheel scrolls a tall page natively first. Continuing down at the bottom turns to the next page at its top; continuing up at the top turns to the previous page at its bottom. Pages that fit in the view are turned directly.
  - Scroll boundaries never wrap around. Modifier-key combinations, horizontal-dominant gestures, and wheel events over the toolbar or footer are ignored.
  - After a fit-width boundary turn, remaining momentum from the same trackpad gesture is suppressed so the new page is not scrolled away before it can be read from its top (or from the previous page's bottom). Wheel input is ignored while a page is still loading or being positioned, preventing a slow page load from being skipped by another notch.
- A pure, dependency-free wheel-turn state machine (`js/wheel-turn-gate.js`) with 12 deterministic tests covering delta normalization, trackpad momentum, rapid discrete notches, direction changes, native-scroll bypass, and reset.
- An original six-page demo picture book, *The Quiet Lighthouse / 安静灯塔*, with a reproducible Pillow generator (`samples/`). The tall fourth page demonstrates fit-width scrolling and boundary page turns.
- Public-project documentation: Chinese and English READMEs, contribution guide, security policy, issue forms, and pull request template.
- GitHub Actions CI for Node.js 20, 22, and 24, plus a release packaging script (`npm run package`).

### Changed

- Version bumped to `0.2.0` in the Eagle manifest and `package.json`.
- The behavior of the wheel in fit-width mode is now part of page navigation rather than scroll-only.
- Tests require Node.js 20 or newer; there are still no runtime dependencies and no build step.

### Security

- No changes to the local-only, read-only design: no network requests, no extraction to disk, and no modification of ZIP files or Eagle items.

## [0.1.0] - 2026-12-16

Initial local prototype, used as the base for the first public release.

### Added

- Eagle window plugin that reads the selected `.zip` item and opens a standalone reader.
- On-demand ZIP / ZIP64 reading with store and deflate support, CRC-32 validation, natural page ordering, UTF-8/GBK filename handling, and metadata filtering.
- JPG/JPEG/PNG/WebP page display; fit page and fit width; previous/next page; page-number jump; fullscreen; local resume progress and "start over".
- Safety limits for entry count, central-directory size, and per-page compressed/uncompressed size.
- Error states for missing, multiple, or non-ZIP selections, corrupt/encrypted/multi-disk archives, missing images, and damaged pages.
- ZIP core test suite (5 tests) and the initial interface and documentation.
