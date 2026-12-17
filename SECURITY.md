# Security Policy

Eagle ZIP Comic Reader is a local-first reader for `.zip` comics that runs as an Eagle window plugin. The reader treats the source ZIP as read-only; the only library write is the thumbnail cache that Eagle requests through its documented format-extension hook. This document explains how to report a security issue, which versions receive fixes, and the threat model behind the reader's design.

## Supported versions

| Version | Supported |
| --- | --- |
| 0.7.x (latest release: 0.7.0) | Yes |
| 0.6.x and earlier | No |

Security fixes target the latest release. If you are using an older version, upgrade to the latest release first. The project runs in Eagle 4.0+; the only verified runtime at release time is **Eagle 4.0.0 Build 23 on Windows**.

## Reporting a vulnerability

**Please do not report security vulnerabilities in a public issue, pull request, or discussion.**

Use GitHub's private vulnerability reporting:

1. Open the repository's [Security tab](https://github.com/oulaobiao/eagle-zip-reader/security).
2. Click **Report a vulnerability**, or use the [private report form](https://github.com/oulaobiao/eagle-zip-reader/security/advisories/new).
3. Describe the issue privately using the guidance below.

If private reporting is unavailable, open a minimal public issue asking for a private contact channel. Do not include exploit details, malicious files, or reproduction steps in that public issue.

### What to include

- Affected version(s) and, if known, the commit or release.
- Eagle version, operating system, and architecture.
- A clear description of the issue and its security impact.
- Reproduction steps, and a minimal crafted ZIP if the issue is in archive parsing or rendering. Prefer a small synthetic archive generated for the report.
- Any suggested fix or mitigation, if you have one.

Please **do not** send pages from personal libraries, personal file paths, credentials, or other private data. A synthetic ZIP that demonstrates the behavior is usually enough.

### What to expect

- We aim to acknowledge the report and evaluate it on a best-effort basis. This is a volunteer-maintained project, so there is no guaranteed response time and no bug bounty.
- For valid reports, we will work with you on a fix and disclosure and credit you unless you prefer otherwise.
- Please allow reasonable time for a fix before publicly disclosing the issue. If you plan to publish, let us know in the report so we can coordinate.

We welcome good-faith research. Please test only against libraries and archives you own or are authorized to use, avoid privacy violations and data destruction, and do not disrupt other users or services.

## Security design and threat model

The reader may open archives from untrusted sources. Its design assumes:

- **Untrusted:** the contents of the selected ZIP — filenames, directory structure, headers, sizes, compressed data, and image bytes. A crafted archive must not be able to escape the reader's limits, execute code, access unrelated files, or send data anywhere.
- **Trusted:** the Eagle application and its Plugin API, the Electron/Chromium/Node.js runtime, the operating system, and the user's own selections and library files. The plugin runs with Eagle's privileges and relies on Eagle for the window and for the path of the selected item.

### What the reader does to reduce risk

- **Read-only source and offline.** It opens the source ZIP with a read-only handle and never modifies or repacks the ZIP. It does not change Eagle item names, tags, notes, or files. The plugin code makes no network requests, sends no telemetry, and loads no remote resources.
- **Thumbnail cache write, through Eagle's documented hook.** `manifest.json` registers `preview.zip.thumbnail` (Eagle's public format-extension thumbnail mechanism). When Eagle imports a ZIP or the user runs Refresh Thumbnail, Eagle calls `js/zip-thumbnail.js` with the source ZIP path, a destination path in the item's standard library thumbnail cache (`images/<itemId>.info/<name>_thumbnail.png`), and the item object. The entry selects the first supported page using the reader's own filtering and natural ordering, performs the same bounded read, decompression, length check, CRC-32 check, and image-header validation, then writes those validated first-page bytes to that destination and returns the first page's width and height. Eagle then re-encodes the file as a WebP thumbnail and updates that item's thumbnail, dimensions, and palette. The entry rejects an archive without a usable supported first page (including malformed, encrypted, over-limit, or CRC-failing data); tested validation failures leave an existing destination untouched. No archive entry name is used as a filesystem path, and this is the only write outside the progress file.
- **No other extraction to disk.** Except for the Eagle-requested thumbnail destination above, pages are read and inflated in memory on demand and displayed through in-memory blob URLs. Large-image compressed previews (WebP Blobs generated with a canvas) are also memory-only; they are never written to disk, added to persistence, or sent over the network. Archive entry names are never used as filesystem paths.
- **Bounded parsing.** The reader reads the central directory and validates offsets and sizes before use. It enforces safety limits: at most 50,000 entries, a 64 MiB central directory, and 128 MiB per page both compressed and uncompressed. Only store (0) and deflate (8) are supported; encrypted and multi-disk archives are rejected, as are unsupported compression methods.
- **Whole-book session cache and large-image previews (v0.7.0 product decision).** After opening a ZIP, the reader reads, decompresses, and validates the book page by page in the background, and keeps raw page Blob URLs and display caches for the window session (until the book changes, the reader refreshes, the window closes, or a failed page is retried). Fit page, Double page, and Continuous share this cache; there is no per-mode viewport retention window or application page / concurrency cap. Large pages — single-page estimated decode memory `width × height × 4 >= 32 MiB` — default to compressed previews generated in memory (longest edge at most 1600 px, WebP quality 0.82); smaller pages stay original. Originals are decoded on demand (small pages, the current original, all-original), and their `pageWarm` nodes are released when the page no longer uses the original, so original bitmaps are not whole-book resident. Generating a preview still decodes the original once (preferring a reduced-size `createImageBitmap` decode) and can be costly; previews are memory-only and are never written to disk, added to persistence, or sent over the network. If a page header provides no dimensions, or preview generation / decoding still fails after retries, the reader falls back to the original; a failed original keeps the existing error / retry path. Fit-page display reuses the decoded `<img>` node of the current variant rather than decoding the same URL a second time on a separate visible image. This is an explicit trade-off: **storing the whole book's compressed data and preview caches grows with its page count and resolution and is not bounded by an application page-count limit**; a large book can consume several GB, and original decode nodes add memory while in use. Chromium may reclaim discardable decoded pixels under memory pressure (the app does not re-read the ZIP because of that), and process / system memory remains finite. The archive safety limits, page length and CRC-32 checks, and bounded image-header parser (`js/image-size.js`) remain in force; malformed headers still fall back to an estimated ratio rather than unbounded values. Current / all-original and preview-fallback state is window-session only and is not persisted. The earlier 6-page / 4-load windows are no longer the security baseline.
- **Integrity checks.** Page data is checked against its recorded length and CRC-32 before the image is decoded. Corrupt pages show an error with a retry action instead of failing the whole reader.
- **No code or markup from archives.** Only files with JPG/JPEG, PNG, or WebP extensions are treated as pages, and they are decoded only as images. Zip names and other archive content are not inserted as HTML or scripts. The page's Content-Security-Policy restricts scripts, styles, images, and other resources.
- **Restricted local storage.** The plugin's own progress file is the only data it persists: `eagle-zip-reader/progress.json` under Eagle's user-data directory. On Windows this is `%APPDATA%\Eagle\eagle-zip-reader\progress.json`. It holds local item identifiers, page position, total pages, and update time — not image data or comic content. Deleting it resets reading progress and does not affect ZIP files or the Eagle library. The thumbnail destination is Eagle-owned library cache that Eagle itself manages and can regenerate; it is not a second persistence store for the plugin.
- **No third-party runtime packages.** The reader uses Node.js built-ins and browser APIs only; ZIP parsing, decompression, CRC checking, image-header dimension parsing, and the page-turning logic are implemented in this repository.

### Out of scope

The following are outside this project's security scope:

- Vulnerabilities in Eagle itself, Electron, Chromium, Node.js, the operating system, or third-party image decoders. Please report those to the respective upstream project; if a crafted archive exposes one through this plugin, we still welcome a private report so we can document or mitigate it.
- Attacks that require the ability to run code, modify files, or read data as the same user, or to tamper with the plugin's installed files, the Eagle library, or the local progress file. The plugin does not defend against a compromised local account or a modified installation.
- Expected refusals and error messages for malformed, encrypted, multi-disk, over-limit, or unsupported archives, and memory or time costs of archives within the documented limits.
- Missing features such as encrypted ZIP support, additional archive formats, or image formats; these are product limitations, not security vulnerabilities.
- The content, licensing, or suitability of comics a user chooses to read.

### Hardening tips for users

- Download releases only from the [official GitHub repository](https://github.com/oulaobiao/eagle-zip-reader/releases). `v0.7.0` is the latest release at the time of this update and is not distributed through Eagle's Plugin Center.
- Keep Eagle and your operating system up to date.
- Review the source or the release contents if you need to open archives from sources you do not fully trust. The project is small and readable on purpose, but it is not a general-purpose sandbox or antivirus product: it runs with Eagle's permissions and is designed specifically for local image archives.

## Scope of this policy

This policy covers the code in the [eagle-zip-reader](https://github.com/oulaobiao/eagle-zip-reader) repository and the release packages built from it. It does not cover Eagle or other third-party software.
