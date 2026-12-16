#!/usr/bin/env python3
"""Draw the original demo picture book "The Quiet Lighthouse" with Pillow.

The script is fully offline and needs only Python 3.10+ and Pillow (built
with WebP support).  It rasterises six original geometric storybook pages
(five at 900x1350 and one tall page at 900x2300), writes single-page previews
to ``samples/pages/``, builds the contact sheet in ``samples/preview/`` and
packs the six pages into ``samples/eagle-zip-reader-demo.zip`` (root-level
entries, natural order 01..06), then validates everything.

Usage (from the repository root or from inside ``samples/``)::

    python samples/make_demo.py                  # draw everything + ZIP + checks
    python samples/make_demo.py --preview 1 4    # quick draft of selected pages
    python samples/make_demo.py --no-zip         # pages + contact sheet, keep ZIP
    python samples/make_demo.py --verify         # validate existing outputs only

The artwork is original, drawn entirely from geometric primitives, and is
released under the repository's MIT licence (see ``samples/README.md``).
"""

from __future__ import annotations

import argparse
import hashlib
import io
import math
import random
import re
import sys
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Sequence

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, features

# ---------------------------------------------------------------------------
# Constants and paths
# ---------------------------------------------------------------------------

HERE = Path(__file__).resolve().parent
PAGES_DIR = HERE / "pages"
PREVIEW_DIR = HERE / "preview"
ZIP_PATH = HERE / "eagle-zip-reader-demo.zip"
CONTACT_SHEET_PATH = PREVIEW_DIR / "contact-sheet.jpg"

W, H = 900, 1350
LONG_H = 2300
SS = 2  # supersampling factor for crisp vector edges and type

# A small, warm storybook palette.  Colours are written as hex strings so the
# painting code below reads like a colour script.
C = {
    "night_0": "#0A1930",
    "night_1": "#11283F",
    "night_2": "#1B3A54",
    "night_3": "#294F66",
    "sea_0": "#2C5A6E",
    "sea_1": "#1E465C",
    "sea_2": "#163A50",
    "sea_3": "#0E2A3F",
    "cream_0": "#FBF3E2",
    "cream_1": "#F6E9D2",
    "cream_2": "#EEDBBE",
    "paper": "#F7EFE1",
    "ink": "#203646",
    "ink_soft": "#49606B",
    "gold_0": "#F8E2AA",
    "gold_1": "#F2CC83",
    "gold_2": "#E9B45F",
    "coral_0": "#F2A37D",
    "coral_1": "#E78764",
    "coral_2": "#D66D54",
    "coral_3": "#BD5845",
    "rose_0": "#E9B9A8",
    "teal_0": "#7FB8AE",
    "teal_1": "#4E8F8C",
    "teal_2": "#2E6A70",
    "teal_3": "#1E4E5C",
    "teal_4": "#173B4D",
    "plum_0": "#57466B",
    "plum_1": "#3A2D50",
    "plum_2": "#2A2340",
}


def rgb(value: str | tuple[int, ...]) -> tuple[int, int, int]:
    """Return an (r, g, b) tuple from a hex string or RGB(A) tuple."""
    if isinstance(value, str):
        v = value.lstrip("#")
        return int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16)
    return tuple(value[:3])  # type: ignore[return-value]


def rgba(value: str | tuple[int, ...], alpha: int = 255) -> tuple[int, int, int, int]:
    r, g, b = rgb(value)
    return r, g, b, int(round(max(0, min(255, alpha))))


def mix(a: str | tuple[int, ...], b: str | tuple[int, ...], t: float) -> tuple[int, int, int]:
    """Blend two colours; t=0 gives a, t=1 gives b."""
    ca, cb = rgb(a), rgb(b)
    return tuple(int(round(ca[i] + (cb[i] - ca[i]) * t)) for i in range(3))  # type: ignore[return-value]


# ---------------------------------------------------------------------------
# Fonts
# ---------------------------------------------------------------------------

FONT_DIRS = [
    Path("C:/Windows/Fonts"),
    Path("/System/Library/Fonts"),
    Path("/System/Library/Fonts/Supplemental"),
    Path("/Library/Fonts"),
    Path.home() / "Library/Fonts",
    Path("/usr/share/fonts"),
    Path("/usr/local/share/fonts"),
    Path("/usr/share/fonts/truetype"),
    Path.home() / ".fonts",
    Path.home() / ".local/share/fonts",
]

SERIF_CANDIDATES = [
    "georgia.ttf", "Georgia.ttf",
    "LiberationSerif-Regular.ttf", "Times New Roman.ttf", "times.ttf",
    "DejaVuSerif.ttf", "NotoSerif-Regular.ttf",
]
SERIF_ITALIC_CANDIDATES = [
    "georgiai.ttf", "Georgia Italic.ttf", "Georgia-Italic.ttf",
    "LiberationSerif-Italic.ttf", "Times New Roman Italic.ttf", "timesi.ttf",
    "DejaVuSerif-Italic.ttf",
]
SANS_CANDIDATES = [
    "bahnschrift.ttf", "segoeui.ttf", "Segoe UI.ttf",
    "Avenir Next.ttc", "Helvetica.ttc", "Arial.ttf",
    "LiberationSans-Regular.ttf", "DejaVuSans.ttf",
]
# CJK serif fonts, in order of preference.  Variable Noto fonts are given a
# weight below; the other faces are used with their default weight.
CJK_CANDIDATES = [
    "NotoSerifSC-VF.ttf", "NotoSerifSC-Regular.otf", "NotoSerifCJK-Regular.ttc",
    "NotoSerifCJKsc-Regular.otf", "SourceHanSerifSC-Regular.otf",
    "STSONG.TTF", "Songti.ttc", "simsun.ttc",
    "msyh.ttc", "NotoSansSC-VF.ttf", "NotoSansCJK-Regular.ttc", "PingFang.ttc",
]
CJK_VARIABLE = {"notoserifsc-vf.ttf", "notosanssc-vf.ttf"}


class FontBook:
    """Locate system fonts once and return cached supersampled FreeType fonts."""

    def __init__(self) -> None:
        self._index: dict[str, Path] | None = None
        self._cache: dict[tuple, ImageFont.FreeTypeFont] = {}
        self.cjk_path: Path | None = None
        self._cjk_probed = False
        self.missing: list[str] = []

    def _build_index(self) -> dict[str, Path]:
        if self._index is not None:
            return self._index
        index: dict[str, Path] = {}
        for folder in FONT_DIRS:
            if not folder.is_dir():
                continue
            try:
                for path in folder.rglob("*"):
                    if path.suffix.lower() in {".ttf", ".ttc", ".otf"} and path.is_file():
                        index.setdefault(path.name.lower(), path)
            except OSError:
                continue
        self._index = index
        return index

    def _find(self, candidates: Sequence[str]) -> Path | None:
        index = self._build_index()
        for name in candidates:
            hit = index.get(name.lower())
            if hit is not None:
                return hit
        return None

    def _load(self, key: tuple, path: Path | None, size: int, weight: int | None = None):
        cache_key = key + (size, weight)
        if cache_key in self._cache:
            return self._cache[cache_key]
        if path is None:
            font = ImageFont.load_default(size=int(round(size * SS)))
        else:
            font = ImageFont.truetype(str(path), int(round(size * SS)))
            if weight is not None:
                try:
                    axes = font.get_variation_axes()
                    if axes:
                        values = []
                        for axis in axes:
                            if axis.get("name") in (b"Weight", "Weight"):
                                values.append(weight)
                            else:
                                values.append(axis.get("default", 400))
                        font.set_variation_by_axes(values)
                except Exception:  # pragma: no cover - depends on font build
                    pass
        self._cache[cache_key] = font
        return font

    def serif(self, size: int, italic: bool = False) -> ImageFont.FreeTypeFont:
        cands = SERIF_ITALIC_CANDIDATES if italic else SERIF_CANDIDATES
        path = self._find(cands)
        if path is None and italic:
            path = self._find(SERIF_CANDIDATES)
        if path is None and "serif" not in self.missing:
            self.missing.append("serif")
        return self._load(("serif", italic), path, size)

    def sans(self, size: int) -> ImageFont.FreeTypeFont:
        path = self._find(SANS_CANDIDATES)
        if path is None and "sans" not in self.missing:
            self.missing.append("sans")
        return self._load(("sans",), path, size)

    def cjk_path_for(self) -> Path | None:
        if not self._cjk_probed:
            self.cjk_path = self._find(CJK_CANDIDATES)
            self._cjk_probed = True
        return self.cjk_path

    def cjk(self, size: int, weight: int = 600) -> ImageFont.FreeTypeFont | None:
        path = self.cjk_path_for()
        if path is None:
            return None
        use_weight = weight if path.name.lower() in CJK_VARIABLE else None
        return self._load(("cjk",), path, size, use_weight)


FB = FontBook()


def text_fits(text: str) -> bool:
    """True when at least the Chinese font (or a leaf glyph) is available."""
    return FB.cjk_path_for() is not None


# ---------------------------------------------------------------------------
# Small mathematical helpers
# ---------------------------------------------------------------------------


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def bezier(p0, p1, p2, p3, n: int = 28) -> list[tuple[float, float]]:
    """Sample a cubic Bezier curve."""
    out = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        x = u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0]
        y = u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]
        out.append((x, y))
    return out


def bezier_chain(*segments: Sequence[tuple[float, float]], n: int = 24) -> list[tuple[float, float]]:
    """Join cubic Bezier segments given as (p0, p1, p2, p3)."""
    pts: list[tuple[float, float]] = []
    for seg in segments:
        curve = bezier(seg[0], seg[1], seg[2], seg[3], n)
        if pts:
            curve = curve[1:]
        pts.extend(curve)
    return pts


def arc_pts(cx: float, cy: float, rx: float, ry: float, a0: float, a1: float, n: int = 40):
    """Points along an ellipse arc (degrees, 0 = right, clockwise on screen)."""
    out = []
    for i in range(n + 1):
        a = math.radians(lerp(a0, a1, i / n))
        out.append((cx + rx * math.cos(a), cy + ry * math.sin(a)))
    return out


def wave_pts(y: float, amp: float, wavelength: float, phase: float, x0: float, x1: float, step: float = 5.0):
    pts = []
    x = x0
    while x <= x1:
        pts.append((x, y + amp * math.sin(2 * math.pi * x / wavelength + phase)))
        x += step
    return pts


# ---------------------------------------------------------------------------
# Masks, gradients and grain
# ---------------------------------------------------------------------------


def arch_mask(w: int, h: int, x0: float, y0: float, x1: float, y1: float,
              top_radius: float, bottom_radius: float) -> Image.Image:
    mask = Image.new("L", (w * SS, h * SS), 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle(
        (x0 * SS, y0 * SS, x1 * SS, y1 * SS),
        corners=(top_radius * SS, top_radius * SS, bottom_radius * SS, bottom_radius * SS),
        fill=255,
    )
    return mask


def circle_mask(w: int, h: int, cx: float, cy: float, r: float) -> Image.Image:
    mask = Image.new("L", (w * SS, h * SS), 0)
    ImageDraw.Draw(mask).ellipse(
        ((cx - r) * SS, (cy - r) * SS, (cx + r) * SS, (cy + r) * SS), fill=255
    )
    return mask


def rounded_mask(w: int, h: int, box: Sequence[float], radius: float) -> Image.Image:
    mask = Image.new("L", (w * SS, h * SS), 0)
    x0, y0, x1, y1 = box
    ImageDraw.Draw(mask).rounded_rectangle(
        (x0 * SS, y0 * SS, x1 * SS, y1 * SS), radius=radius * SS, fill=255
    )
    return mask


def polygon_mask(w: int, h: int, pts: Sequence[tuple[float, float]]) -> Image.Image:
    mask = Image.new("L", (w * SS, h * SS), 0)
    ImageDraw.Draw(mask).polygon([(x * SS, y * SS) for x, y in pts], fill=255)
    return mask


def gradient_image(width_px: int, height_px: int, stops: Sequence[tuple[float, str | tuple[int, ...]]]) -> Image.Image:
    """Vertical RGB gradient of the given pixel size."""
    stops = sorted(stops, key=lambda s: s[0])
    strip = Image.new("RGB", (1, max(1, height_px)))
    pixels = []
    for y in range(max(1, height_px)):
        t = y / max(1, height_px - 1)
        if t <= stops[0][0]:
            col = rgb(stops[0][1])
        elif t >= stops[-1][0]:
            col = rgb(stops[-1][1])
        else:
            for i in range(len(stops) - 1):
                p0, c0 = stops[i]
                p1, c1 = stops[i + 1]
                if p0 <= t <= p1:
                    col = mix(c0, c1, (t - p0) / max(1e-9, p1 - p0))
                    break
            else:  # pragma: no cover
                col = rgb(stops[-1][1])
        pixels.append(col)
    strip.putdata(pixels)
    return strip.resize((max(1, width_px), max(1, height_px)), Image.BILINEAR)


def apply_paper_grain(img: Image.Image, strength: float, seed: int) -> Image.Image:
    """Add a light, deterministic film/paper grain to an RGB image."""
    if strength <= 0:
        return img
    w, h = img.size
    rng = random.Random(seed)
    noise = Image.frombytes("L", (w, h), rng.randbytes(w * h)).convert("RGB")
    over = ImageChops.overlay(img, noise)
    return Image.blend(img, over, strength)


# ---------------------------------------------------------------------------
# The painting surface
# ---------------------------------------------------------------------------


class Page:
    """A supersampled RGB painting surface addressed in final-page units."""

    def __init__(self, width: int, height: int, background: str | tuple[int, ...] = "#000000") -> None:
        self.w = width
        self.h = height
        self.s = SS
        self.img = Image.new("RGB", (width * SS, height * SS), rgb(background))
        # RGBA mode makes ImageDraw alpha-blend fills onto the RGB surface.
        self.draw = ImageDraw.Draw(self.img, "RGBA")
        self.texts: list[tuple[str, float, float, float, float]] = []

    # -- low level ---------------------------------------------------------
    def _p(self, pts: Iterable[tuple[float, float]]) -> list[tuple[float, float]]:
        s = self.s
        return [(x * s, y * s) for x, y in pts]

    def layer(self) -> "Page":
        """A transparent, same-size layer (drawn with raw colours, no blending)."""
        lay = Page.__new__(Page)
        lay.w, lay.h, lay.s = self.w, self.h, self.s
        lay.img = Image.new("RGBA", (self.w * self.s, self.h * self.s), (0, 0, 0, 0))
        lay.draw = ImageDraw.Draw(lay.img)
        lay.texts = []
        return lay

    def paste_layer(self, layer: "Page", mask: Image.Image | None = None) -> None:
        """Alpha-composite an RGBA layer onto this RGB page, optionally masked."""
        src = layer.img
        if mask is None:
            self.img.paste(src, (0, 0), src)
        else:
            alpha = ImageChops.multiply(src.getchannel("A"), mask)
            self.img.paste(src.convert("RGB"), (0, 0), alpha)

    def paste_masked_rgb(self, other: "Page", mask: Image.Image) -> None:
        """Paste an opaque RGB page through an L mask (used for framed scenes)."""
        self.img.paste(other.img, (0, 0), mask)

    def blit_tile(self, tile: Image.Image, x_px: int, y_px: int) -> None:
        """Paste an RGBA tile given in supersampled pixel coordinates, with clipping."""
        x0 = max(0, x_px)
        y0 = max(0, y_px)
        x1 = min(self.img.width, x_px + tile.width)
        y1 = min(self.img.height, y_px + tile.height)
        if x1 <= x0 or y1 <= y0:
            return
        crop = tile.crop((x0 - x_px, y0 - y_px, x1 - x_px, y1 - y_px))
        self.img.paste(crop, (x0, y0), crop)

    # -- fills -------------------------------------------------------------
    def gradient(self, x0: float, y0: float, x1: float, y1: float,
                 stops: Sequence[tuple[float, str | tuple[int, ...]]]) -> None:
        """Paint a vertical gradient into the page rectangle."""
        x0i = int(round(x0 * self.s))
        y0i = int(round(y0 * self.s))
        x1i = int(round(x1 * self.s))
        y1i = int(round(y1 * self.s))
        x0i, y0i = max(0, x0i), max(0, y0i)
        x1i, y1i = min(self.img.width, x1i), min(self.img.height, y1i)
        if x1i <= x0i or y1i <= y0i:
            return
        grad = gradient_image(x1i - x0i, y1i - y0i, stops)
        self.img.paste(grad, (x0i, y0i))

    def rect(self, x0: float, y0: float, x1: float, y1: float,
             fill: str | tuple[int, ...] | None = None, radius: float = 0,
             outline: str | tuple[int, ...] | None = None, width: float = 1,
             alpha: int = 255) -> None:
        box = (x0 * self.s, y0 * self.s, x1 * self.s, y1 * self.s)
        f = rgba(fill, alpha) if fill is not None else None
        o = rgba(outline, alpha) if outline is not None else None
        if radius > 0:
            self.draw.rounded_rectangle(box, radius=radius * self.s, fill=f, outline=o,
                                        width=max(1, int(round(width * self.s))))
        else:
            self.draw.rectangle(box, fill=f, outline=o, width=max(1, int(round(width * self.s))))

    def ellipse(self, cx: float, cy: float, rx: float, ry: float,
                fill: str | tuple[int, ...] | None = None,
                outline: str | tuple[int, ...] | None = None,
                width: float = 1, alpha: int = 255) -> None:
        box = ((cx - rx) * self.s, (cy - ry) * self.s, (cx + rx) * self.s, (cy + ry) * self.s)
        f = rgba(fill, alpha) if fill is not None else None
        o = rgba(outline, alpha) if outline is not None else None
        self.draw.ellipse(box, fill=f, outline=o, width=max(1, int(round(width * self.s))))

    def circle(self, cx: float, cy: float, r: float, fill=None, outline=None,
               width: float = 1, alpha: int = 255) -> None:
        self.ellipse(cx, cy, r, r, fill=fill, outline=outline, width=width, alpha=alpha)

    def poly(self, pts: Sequence[tuple[float, float]], fill: str | tuple[int, ...] | None = None,
             outline: str | tuple[int, ...] | None = None, width: float = 1,
             alpha: int = 255) -> None:
        f = rgba(fill, alpha) if fill is not None else None
        o = rgba(outline, alpha) if outline is not None else None
        self.draw.polygon(self._p(pts), fill=f, outline=o, width=max(1, int(round(width * self.s))))

    def line(self, pts: Sequence[tuple[float, float]], fill: str | tuple[int, ...],
             width: float = 2, alpha: int = 255, joint: str = "curve") -> None:
        self.draw.line(self._p(pts), fill=rgba(fill, alpha), width=max(1, int(round(width * self.s))),
                       joint=joint)

    def arc(self, cx: float, cy: float, rx: float, ry: float, start: float, end: float,
            fill: str | tuple[int, ...], width: float = 2, alpha: int = 255) -> None:
        box = ((cx - rx) * self.s, (cy - ry) * self.s, (cx + rx) * self.s, (cy + ry) * self.s)
        self.draw.arc(box, start=start, end=end, fill=rgba(fill, alpha),
                      width=max(1, int(round(width * self.s))))

    def chord(self, cx: float, cy: float, rx: float, ry: float, start: float, end: float,
              fill: str | tuple[int, ...], alpha: int = 255) -> None:
        box = ((cx - rx) * self.s, (cy - ry) * self.s, (cx + rx) * self.s, (cy + ry) * self.s)
        self.draw.chord(box, start=start, end=end, fill=rgba(fill, alpha))

    def pie(self, cx: float, cy: float, rx: float, ry: float, start: float, end: float,
            fill: str | tuple[int, ...], alpha: int = 255) -> None:
        box = ((cx - rx) * self.s, (cy - ry) * self.s, (cx + rx) * self.s, (cy + ry) * self.s)
        self.draw.pieslice(box, start=start, end=end, fill=rgba(fill, alpha))

    # -- decorative helpers ------------------------------------------------
    def wave_band(self, y: float, amp: float, wavelength: float, phase: float, color,
                  bottom: float | None = None, alpha: int = 255, x0: float = -24,
                  x1: float | None = None, step: float = 5) -> None:
        x1 = self.w + 24 if x1 is None else x1
        bottom = self.h + 24 if bottom is None else bottom
        pts = wave_pts(y, amp, wavelength, phase, x0, x1, step)
        pts += [(x1, bottom), (x0, bottom)]
        self.poly(pts, fill=color, alpha=alpha)

    def wave_line(self, y: float, amp: float, wavelength: float, phase: float,
                  color, x0: float, x1: float, width: float = 2.5,
                  alpha: int = 255, step: float = 5) -> None:
        self.line(wave_pts(y, amp, wavelength, phase, x0, x1, step), fill=color,
                  width=width, alpha=alpha)

    def wave_strip(self, y: float, amp: float, wavelength: float, phase: float,
                   thickness: float, color, alpha: int = 255, x0: float = -24,
                   x1: float | None = None, step: float = 5,
                   amp2: float | None = None, phase2: float | None = None) -> None:
        """A ribbon of water with a wavy top and bottom (draws over a gradient)."""
        x1 = self.w + 24 if x1 is None else x1
        top = wave_pts(y, amp, wavelength, phase, x0, x1, step)
        bot = wave_pts(y + thickness, amp if amp2 is None else amp2, wavelength,
                       phase if phase2 is None else phase2, x0, x1, step)
        self.poly(top + list(reversed(bot)), fill=color, alpha=alpha)

    def star4(self, cx: float, cy: float, r: float, color, alpha: int = 255,
              inner: float = 0.22, rot: float = 0.0) -> None:
        pts = []
        for i in range(8):
            ang = rot + i * math.pi / 4 - math.pi / 2
            rr = r if i % 2 == 0 else r * inner
            pts.append((cx + rr * math.cos(ang), cy + rr * math.sin(ang)))
        self.poly(pts, fill=color, alpha=alpha)

    def sparkle(self, cx: float, cy: float, r: float, color, alpha: int = 255) -> None:
        """A four-point star with a tiny bright centre."""
        self.star4(cx, cy, r, color, alpha=alpha, inner=0.18)
        self.circle(cx, cy, max(0.7, r * 0.16), fill="#FFFFFF", alpha=min(255, alpha + 20))

    def glow(self, cx: float, cy: float, r: float, color, alpha: int = 180,
             sigma: float | None = None) -> None:
        """Soft radial glow, built from a blurred tile and composited onto the page."""
        if sigma is None:
            sigma = r * 0.42
        pad = sigma * 3 + 4
        size = int(math.ceil(2 * (r + pad)))
        tile = Image.new("RGBA", (size * self.s, size * self.s), (0, 0, 0, 0))
        d = ImageDraw.Draw(tile)
        p = pad * self.s
        rr = r * self.s
        d.ellipse((p, p, p + 2 * rr, p + 2 * rr), fill=rgba(color, alpha))
        tile = tile.filter(ImageFilter.GaussianBlur(sigma * self.s))
        self.blit_tile(tile, int(round((cx - r - pad) * self.s)), int(round((cy - r - pad) * self.s)))

    def beam(self, ox: float, oy: float, angle_a: float, angle_b: float, length: float,
             color, alpha0: int, alpha1: int, steps: int = 56, blur: float = 5.0) -> None:
        """A fading fan of light from (ox, oy), between two screen angles (degrees)."""
        layer = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        cr, cg, cb = rgb(color)
        aa, ab = math.radians(angle_a), math.radians(angle_b)
        for i in range(steps):
            t0 = i / steps
            t1 = (i + 1) / steps
            a = alpha0 + (alpha1 - alpha0) * (i + 0.5) / steps
            quad = [
                ((ox + math.cos(aa) * length * t0) * self.s, (oy + math.sin(aa) * length * t0) * self.s),
                ((ox + math.cos(ab) * length * t0) * self.s, (oy + math.sin(ab) * length * t0) * self.s),
                ((ox + math.cos(ab) * length * t1) * self.s, (oy + math.sin(ab) * length * t1) * self.s),
                ((ox + math.cos(aa) * length * t1) * self.s, (oy + math.sin(aa) * length * t1) * self.s),
            ]
            d.polygon(quad, fill=(cr, cg, cb, int(round(max(0, min(255, a))))))
        if blur > 0:
            layer = layer.filter(ImageFilter.GaussianBlur(blur * self.s))
        self.img.paste(layer, (0, 0), layer)

    # -- typography --------------------------------------------------------
    def text(self, x: float, y: float, text: str, font: ImageFont.FreeTypeFont, fill,
             anchor: str = "l", tracking: float = 0.0, alpha: int = 255) -> float:
        """Draw text at baseline (x, y) in page units; returns its width."""
        col = fill if isinstance(fill, tuple) and len(fill) == 4 else rgba(fill, alpha)
        s = self.s
        track_px = tracking * s
        y_px = y * s
        if tracking:
            advances = [font.getlength(ch) for ch in text]
            total_px = sum(advances) + track_px * max(0, len(text) - 1)
        else:
            advances = []
            total_px = font.getlength(text)
        if anchor == "c":
            cursor_px = x * s - total_px / 2
        elif anchor == "r":
            cursor_px = x * s - total_px
        else:
            cursor_px = x * s
        start_px = cursor_px
        bbox = None
        if tracking:
            for ch, adv in zip(text, advances):
                self.draw.text((cursor_px, y_px), ch, font=font, fill=col, anchor="ls")
                cb = font.getbbox(ch, anchor="ls")
                if cb:
                    bb = (cursor_px + cb[0], y_px + cb[1], cursor_px + cb[2], y_px + cb[3])
                    bbox = bb if bbox is None else (min(bbox[0], bb[0]), min(bbox[1], bb[1]),
                                                    max(bbox[2], bb[2]), max(bbox[3], bb[3]))
                cursor_px += adv + track_px
        else:
            self.draw.text((cursor_px, y_px), text, font=font, fill=col, anchor="ls")
            cb = font.getbbox(text, anchor="ls")
            if cb:
                bbox = (cursor_px + cb[0], y_px + cb[1], cursor_px + cb[2], y_px + cb[3])
        if bbox is not None:
            self.texts.append((text, bbox[0] / s, bbox[1] / s, bbox[2] / s, bbox[3] / s))
        return total_px / s

    def sans_text(self, x: float, y: float, text: str, size: float, fill,
                  anchor: str = "l", tracking: float = 0.0, alpha: int = 255) -> float:
        return self.text(x, y, text, FB.sans(int(round(size))), fill, anchor=anchor,
                         tracking=tracking, alpha=alpha)

    def serif_text(self, x: float, y: float, text: str, size: float, fill,
                   italic: bool = False, anchor: str = "l", tracking: float = 0.0,
                   alpha: int = 255) -> float:
        return self.text(x, y, text, FB.serif(int(round(size)), italic=italic), fill,
                         anchor=anchor, tracking=tracking, alpha=alpha)

    def cjk_text(self, x: float, y: float, text: str, size: float, weight: int,
                 fill, anchor: str = "l", tracking: float = 0.0, alpha: int = 255) -> float | None:
        """Draw Chinese text; silently skipped when no CJK font is installed."""
        font = FB.cjk(int(round(size)), weight=weight)
        if font is None:
            return None
        return self.text(x, y, text, font, fill, anchor=anchor, tracking=tracking, alpha=alpha)

    # -- finishing ---------------------------------------------------------
    def downsample(self) -> Image.Image:
        return self.img.resize((self.w, self.h), Image.LANCZOS)

    def assert_text_safe(self, margin_x: float = 56, margin_y: float = 26) -> None:
        bad = []
        for text, x0, y0, x1, y1 in self.texts:
            if x0 < margin_x - 0.6 or x1 > self.w - margin_x + 0.6 or y0 < margin_y - 0.6 or y1 > self.h - margin_y + 0.6:
                bad.append((text, round(x0, 1), round(y0, 1), round(x1, 1), round(y1, 1)))
        if bad:
            raise RuntimeError(f"Text outside safe margins on {self.w}x{self.h} page: {bad}")


# ---------------------------------------------------------------------------
# Reusable illustration pieces
# ---------------------------------------------------------------------------


def draw_lighthouse(p: Page, cx: float, base_y: float, height: float, base_halfw: float,
                    palette: dict, bands: int = 6, glow_strength: float = 1.0,
                    railing: bool = True, detail: bool = True) -> dict:
    """Draw a tapered, banded geometric lighthouse standing on ``base_y``.

    Returns a few anchor coordinates (lantern centre, apex) for beams.
    """
    top_hw = base_halfw * 0.56
    roof_hw = top_hw * 0.94
    lantern_hw = top_hw * 0.66
    gallery_hw = top_hw * 1.32
    roof_h = height * 0.135
    lantern_h = height * 0.12
    gallery_h = max(8.0, height * 0.028)
    gallery_gap = height * 0.008

    apex_y = base_y - height
    roof_base_y = apex_y + roof_h
    lantern_top = roof_base_y
    lantern_bot = lantern_top + lantern_h
    gallery_y = lantern_bot + gallery_gap
    tower_top = gallery_y + gallery_h
    lantern_cy = (lantern_top + lantern_bot) / 2

    trim = palette["trim"]
    trim_light = palette.get("trim_light", trim)

    def hw_at(y: float) -> float:
        t = clamp((y - tower_top) / max(1e-9, base_y - tower_top), 0.0, 1.0)
        return lerp(top_hw, base_halfw, t)

    # --- tower, built from alternating bands ------------------------------
    span = base_y - tower_top
    edges = [tower_top + span * i / bands for i in range(bands + 1)]
    for i in range(bands):
        y0, y1 = edges[i], edges[i + 1]
        color = palette["body"] if i % 2 == 0 else palette["band"]
        # bottom band is i=0 (cream), alternating upward; topmost band is coral.
        self_pts = [
            (cx - hw_at(y0), y0), (cx + hw_at(y0), y0),
            (cx + hw_at(y1), y1), (cx - hw_at(y1), y1),
        ]
        p.poly(self_pts, fill=color)

    # cylindrical shading: a cool strip at the right, a light strip at the left
    shade = palette.get("shade", "#0A1D33")
    p.poly([(cx + hw_at(tower_top) * 0.55, tower_top), (cx + top_hw, tower_top),
            (cx + base_halfw, base_y), (cx + base_halfw * 0.55, base_y)],
           fill=shade, alpha=palette.get("shade_alpha", 42))
    p.poly([(cx - hw_at(tower_top) * 0.92, tower_top), (cx - hw_at(tower_top) * 0.62, tower_top),
            (cx - base_halfw * 0.82, base_y), (cx - base_halfw * 0.66, base_y)],
           fill="#FFF6DF", alpha=32)

    # --- plinth -----------------------------------------------------------
    p.rect(cx - base_halfw - 9, base_y - 11, cx + base_halfw + 9, base_y + 11,
           fill=trim, radius=6)
    p.rect(cx - base_halfw - 5, base_y - 11, cx + base_halfw + 5, base_y - 6,
           fill=trim_light, radius=3, alpha=150)

    # --- windows and door -------------------------------------------------
    if detail:
        win_w = max(7.0, base_halfw * 0.24)
        win_h = win_w * 1.55
        for frac in (0.30, 0.58):
            wy = tower_top + span * frac
            p.glow(cx, wy, win_w * 2.6, palette["glass"], alpha=int(120 * glow_strength), sigma=win_w * 1.8)
            p.circle(cx, wy - win_h / 2 + win_w / 2, win_w / 2, fill=palette["glass"])
            p.rect(cx - win_w / 2, wy - win_h / 2 + win_w / 2, cx + win_w / 2, wy + win_h / 2,
                   fill=palette["glass"], radius=win_w * 0.16)
            p.circle(cx, wy - win_h / 2 + win_w / 2, win_w / 2,
                     outline=trim, width=max(1.6, win_w * 0.13))
            p.rect(cx - win_w / 2, wy - win_h / 2 + win_w / 2, cx + win_w / 2, wy + win_h / 2,
                   outline=trim, radius=win_w * 0.16, width=max(1.6, win_w * 0.13))
            p.line([(cx, wy - win_h / 2 + win_w * 0.25), (cx, wy + win_h / 2)], fill=trim,
                   width=max(1.2, win_w * 0.10))
            p.line([(cx - win_w / 2, wy + win_h * 0.08), (cx + win_w / 2, wy + win_h * 0.08)],
                   fill=trim, width=max(1.2, win_w * 0.10))

        # arched door at the base
        door_w = base_halfw * 0.44
        door_h = door_w * 1.95
        door_top = base_y - door_h
        p.circle(cx, door_top + door_w / 2, door_w / 2, fill=palette["door"])
        p.rect(cx - door_w / 2, door_top + door_w / 2, cx + door_w / 2, base_y,
               fill=palette["door"])
        p.circle(cx, door_top + door_w / 2, door_w / 2, outline=palette["body"],
                 width=max(2.0, door_w * 0.10))
        p.line([(cx - door_w / 2, door_top + door_w / 2), (cx - door_w / 2, base_y)],
               fill=palette["body"], width=max(2.0, door_w * 0.10))
        p.line([(cx + door_w / 2, door_top + door_w / 2), (cx + door_w / 2, base_y)],
               fill=palette["body"], width=max(2.0, door_w * 0.10))
        p.rect(cx - door_w * 0.2, door_top + door_w * 0.45, cx + door_w * 0.2,
               door_top + door_w * 0.85, fill=palette["glass"], radius=door_w * 0.18)
        p.circle(cx + door_w * 0.24, door_top + door_w * 1.35, max(1.6, door_w * 0.07),
                 fill=palette["glass"])

    # --- gallery & railing ------------------------------------------------
    p.rect(cx - gallery_hw, gallery_y, cx + gallery_hw, gallery_y + gallery_h,
           fill=trim, radius=gallery_h * 0.42)
    p.rect(cx - gallery_hw + 3, gallery_y + 1, cx + gallery_hw - 3, gallery_y + gallery_h * 0.34,
           fill=trim_light, radius=gallery_h * 0.2, alpha=165)
    if railing:
        rail_y = gallery_y - height * 0.085
        post_offsets = [-(gallery_hw - 4), -(lantern_hw + height * 0.016),
                        lantern_hw + height * 0.016, gallery_hw - 4]
        p.line([(cx - gallery_hw + 3, rail_y), (cx + gallery_hw - 3, rail_y)],
               fill=trim, width=max(2.2, height * 0.008))
        for off in post_offsets:
            p.line([(cx + off, rail_y), (cx + off, gallery_y + 1)], fill=trim,
                   width=max(2.0, height * 0.0075))

    # --- lantern room -----------------------------------------------------
    l_x0, l_x1 = cx - lantern_hw, cx + lantern_hw
    p.glow(cx, lantern_cy, height * 0.16, palette["glass"], alpha=int(170 * glow_strength),
           sigma=height * 0.085)
    p.rect(l_x0, lantern_top, l_x1, lantern_bot, fill=trim, radius=min(lantern_hw * 0.25, 7))
    inset = max(3.0, lantern_hw * 0.16)
    p.rect(l_x0 + inset, lantern_top + inset, l_x1 - inset, lantern_bot - inset * 0.8,
           fill=palette["glass"], radius=min(lantern_hw * 0.14, 4))
    p.rect(l_x0 + inset, lantern_top + inset, l_x1 - inset, lantern_top + inset + lantern_h * 0.22,
           fill="#FFF4D0", radius=3, alpha=150)
    for off in (-lantern_hw * 0.34, lantern_hw * 0.34):
        p.line([(cx + off, lantern_top + inset), (cx + off, lantern_bot - inset * 0.8)],
               fill=trim, width=max(1.8, height * 0.006))
    p.line([(l_x0 + inset, lantern_cy + lantern_h * 0.05), (l_x1 - inset, lantern_cy + lantern_h * 0.05)],
           fill=trim, width=max(1.6, height * 0.0052))
    # bright lamp core
    p.circle(cx, lantern_cy + lantern_h * 0.02, lantern_h * 0.17, fill="#FFF7DC", alpha=235)
    p.glow(cx, lantern_cy, height * 0.055, "#FFF3C8", alpha=min(255, int(190 * glow_strength)),
           sigma=height * 0.03)

    # --- roof and finial --------------------------------------------------
    p.poly([(cx - roof_hw, roof_base_y), (cx, apex_y), (cx, roof_base_y)],
           fill=palette["roof_light"])
    p.poly([(cx, apex_y), (cx + roof_hw, roof_base_y), (cx, roof_base_y)],
           fill=palette["roof"])
    p.rect(cx - roof_hw - 5, roof_base_y - 5, cx + roof_hw + 5, roof_base_y + 7,
           fill=palette["roof_dark"], radius=5)
    p.line([(cx, apex_y), (cx, apex_y - height * 0.035)], fill=palette["finial"],
           width=max(2.0, height * 0.008))
    p.circle(cx, apex_y - height * 0.043, max(3.0, height * 0.012), fill=palette["finial"])
    p.glow(cx, apex_y - height * 0.043, height * 0.04, palette["finial"], alpha=100,
           sigma=height * 0.025)

    return {"lantern": (cx, lantern_cy), "apex_y": apex_y, "gallery_y": gallery_y,
            "roof_base_y": roof_base_y, "tower_top": tower_top}


LIGHTHOUSE_NIGHT = {
    "body": C["cream_1"],
    "band": C["coral_1"],
    "shade": "#0A1D33",
    "shade_alpha": 34,
    "trim": "#1B3C50",
    "trim_light": "#3E6878",
    "glass": "#FFD98A",
    "door": "#17374B",
    "roof": C["coral_2"],
    "roof_light": C["coral_0"],
    "roof_dark": C["coral_3"],
    "finial": C["gold_1"],
}

LIGHTHOUSE_DAWN = {
    "body": "#EED7B5",
    "band": "#C7745E",
    "shade": "#3B2A45",
    "shade_alpha": 46,
    "trim": "#2A3B50",
    "trim_light": "#486176",
    "glass": "#FFD786",
    "door": "#26384C",
    "roof": "#B9604D",
    "roof_light": "#D98468",
    "roof_dark": "#9E4B3E",
    "finial": "#F2C77C",
}


def draw_cottage(p: Page, cx: float, base_y: float, width: float, wall_h: float,
                 roof_h: float, palette: dict, lit: bool = True, smoke: bool = False) -> None:
    """A small cosy keeper's cottage with a gable roof and a lit window."""
    x0, x1 = cx - width / 2, cx + width / 2
    wall_top = base_y - wall_h
    trim = palette["trim"]
    # chimney behind the roof
    ch_x = cx + width * 0.24
    p.rect(ch_x - width * 0.055, wall_top - roof_h * 0.75, ch_x + width * 0.055,
           wall_top - roof_h * 0.12, fill=palette["roof_dark"], radius=3)
    p.rect(ch_x - width * 0.075, wall_top - roof_h * 0.82, ch_x + width * 0.075,
           wall_top - roof_h * 0.72, fill=palette["roof_dark"], radius=3)
    # walls
    p.rect(x0, wall_top, x1, base_y, fill=palette["body"], radius=width * 0.045)
    p.rect(x1 - width * 0.20, wall_top, x1, base_y, fill=palette["shade"],
           alpha=palette.get("shade_alpha", 34), radius=width * 0.045)
    p.rect(x0, base_y - wall_h * 0.13, x1, base_y, fill=palette["roof_dark"],
           radius=width * 0.03, alpha=150)
    # roof
    apex = (cx, wall_top - roof_h)
    eave_l = (x0 - width * 0.10, wall_top + wall_h * 0.10)
    eave_r = (x1 + width * 0.10, wall_top + wall_h * 0.10)
    p.poly([eave_l, apex, (cx, wall_top + wall_h * 0.10)], fill=palette["roof_light"])
    p.poly([apex, eave_r, (cx, wall_top + wall_h * 0.10)], fill=palette["roof"])
    p.line([eave_l, apex, eave_r], fill=palette["roof_dark"], width=max(3.0, width * 0.035))
    # door (right) and glowing window (left)
    door_w = width * 0.20
    dx = cx + width * 0.20
    door_top = base_y - wall_h * 0.56
    p.circle(dx, door_top + door_w / 2, door_w / 2, fill=palette["door"])
    p.rect(dx - door_w / 2, door_top + door_w / 2, dx + door_w / 2, base_y, fill=palette["door"])
    p.circle(dx + door_w * 0.22, door_top + door_w * 0.95, max(1.5, door_w * 0.06), fill=palette["glass"])
    wx = cx - width * 0.17
    wy = wall_top + wall_h * 0.48
    win_w = width * 0.27
    win_h = wall_h * 0.36
    if lit:
        p.glow(wx, wy, win_w * 1.7, palette["glass"], alpha=150, sigma=win_w * 1.1)
    p.rect(wx - win_w / 2, wy - win_h / 2, wx + win_w / 2, wy + win_h / 2,
           fill=palette["glass"] if lit else trim, radius=win_w * 0.14)
    p.rect(wx - win_w / 2, wy - win_h / 2, wx + win_w / 2, wy + win_h / 2,
           outline=trim, radius=win_w * 0.14, width=max(2.2, width * 0.028))
    p.line([(wx, wy - win_h / 2), (wx, wy + win_h / 2)], fill=trim, width=max(1.8, width * 0.022))
    p.line([(wx - win_w / 2, wy), (wx + win_w / 2, wy)], fill=trim, width=max(1.8, width * 0.022))
    # tiny attic round window
    p.circle(cx, wall_top - roof_h * 0.26, width * 0.07, fill=palette["glass"] if lit else trim,
             outline=trim, width=max(2.0, width * 0.024))
    if smoke:
        for i, (sx, sy, sr, sa) in enumerate([
            (ch_x + width * 0.01, wall_top - roof_h * 0.98, width * 0.042, 105),
            (ch_x + width * 0.08, wall_top - roof_h * 1.18, width * 0.060, 84),
            (ch_x + width * 0.03, wall_top - roof_h * 1.42, width * 0.078, 60),
            (ch_x + width * 0.13, wall_top - roof_h * 1.70, width * 0.094, 38),
        ]):
            p.circle(sx, sy, sr, fill="#F4DDC0", alpha=sa)


def draw_grass(p: Page, x: float, y: float, size: float, color, alpha: int = 255,
               blades: int = 3) -> None:
    """A small tuft of geometric grass blades."""
    for i in range(blades):
        t = i - (blades - 1) / 2
        angle = math.radians(t * 22)
        tip = (x + math.sin(angle) * size * 1.25 + t * size * 0.30, y - math.cos(angle) * size * 1.5)
        base_l = (x + t * size * 0.34 - size * 0.16, y)
        base_r = (x + t * size * 0.34 + size * 0.18, y)
        p.poly([base_l, tip, base_r], fill=color, alpha=alpha)


def draw_bird(p: Page, x: float, y: float, size: float, color, width: float = 3.0,
              alpha: int = 255, flap: float = 0.55) -> None:
    """A simple two-arc gull."""
    left = bezier((x - size, y - size * flap * 0.4), (x - size * 0.62, y - size * flap),
                  (x - size * 0.22, y - size * flap * 0.72), (x, y), n=18)
    right = bezier((x, y), (x + size * 0.22, y - size * flap * 0.72),
                   (x + size * 0.62, y - size * flap), (x + size, y - size * flap * 0.4), n=18)
    p.line(left + right[1:], fill=color, width=width, alpha=alpha)


def draw_leaf(p: Page, bx: float, by: float, tx: float, ty: float, width: float,
              color, alpha: int = 255, vein: str | None = None) -> None:
    """A pointed leaf drawn as two mirrored Bezier curves."""
    dx, dy = tx - bx, ty - by
    length = math.hypot(dx, dy) or 1.0
    nx, ny = -dy / length, dx / length
    c1 = (bx + dx * 0.30 + nx * width, by + dy * 0.30 + ny * width)
    c2 = (bx + dx * 0.72 + nx * width * 0.72, by + dy * 0.72 + ny * width * 0.72)
    c3 = (bx + dx * 0.72 - nx * width * 0.72, by + dy * 0.72 - ny * width * 0.72)
    c4 = (bx + dx * 0.30 - nx * width, by + dy * 0.30 - ny * width)
    pts = bezier((bx, by), c1, c2, (tx, ty), 22) + bezier((tx, ty), c3, c4, (bx, by), 22)[1:]
    p.poly(pts, fill=color, alpha=alpha)
    if vein is not None:
        p.line([(bx, by), (tx, ty)], fill=vein, width=1.8, alpha=min(255, int(alpha * 0.8)))


def draw_note(p: Page, x: float, y: float, scale: float, color, alpha: int = 255,
              double: bool = False) -> None:
    """A small hand-built eighth note (two note-heads when ``double``)."""
    def one(ex: float, ey: float, stem_h: float) -> None:
        # tilted oval note head
        head = Image.new("RGBA", (int(60 * scale * SS), int(52 * scale * SS)), (0, 0, 0, 0))
        d = ImageDraw.Draw(head)
        d.ellipse((6 * scale * SS, 26 * scale * SS, 50 * scale * SS, 44 * scale * SS),
                  fill=rgba(color, alpha))
        rotated = head.rotate(18, resample=Image.BICUBIC, expand=True)
        p.blit_tile(rotated, int((ex - 18 * scale) * SS), int((ey - 16 * scale) * SS))
        p.line([(ex + 15 * scale, ey + 1 * scale), (ex + 15 * scale, ey - stem_h)],
               fill=color, width=max(2.5, 3.4 * scale), alpha=alpha)
        # flag
        flag = bezier((ex + 15 * scale, ey - stem_h),
                      (ex + 30 * scale, ey - stem_h + 8 * scale),
                      (ex + 36 * scale, ey - stem_h + 22 * scale),
                      (ex + 28 * scale, ey - stem_h + 38 * scale), n=16)
        p.line(flag, fill=color, width=max(2.2, 3.0 * scale), alpha=alpha)

    if double:
        one(x, y, 42 * scale)
        one(x + 34 * scale, y - 6 * scale, 42 * scale)
        p.line([(x + 15 * scale, y - 42 * scale), (x + 49 * scale, y - 48 * scale)],
               fill=color, width=max(3.0, 4.2 * scale), alpha=alpha)
    else:
        one(x, y, 42 * scale)


def draw_waves_foreground(p: Page, base: float, color, amp: float = 10, wavelength: float = 230,
                          phase: float = 0.0, bottom: float | None = None, alpha: int = 255,
                          highlight: str | None = None, highlight_alpha: int = 90,
                          highlight_segments: Sequence[tuple[float, float]] | None = None) -> None:
    p.wave_band(base, amp, wavelength, phase, color, bottom=bottom, alpha=alpha)
    if highlight is not None:
        segs = highlight_segments or [(-20, p.w + 20)]
        for x0, x1 in segs:
            p.wave_line(base + amp + 8, amp * 0.72, wavelength, phase, highlight,
                        x0, x1, width=2.4, alpha=highlight_alpha)


def draw_moon_reflection(p: Page, cx: float, y0: float, y1: float, color, alpha_start: int = 135,
                         alpha_end: int = 18, width_max: float = 128, width_min: float = 26) -> None:
    """A ladder of soft, rounded glitter bars reflecting the moon on water."""
    rng = random.Random(41)
    y = y0
    i = 0
    while y < y1:
        t = (y - y0) / max(1.0, y1 - y0)
        w = lerp(width_max, width_min, t) * rng.uniform(0.42, 1.00)
        h = lerp(6.5, 3.6, t)
        a = lerp(alpha_start, alpha_end, t)
        offset = rng.uniform(-0.18, 0.18) * w
        p.rect(cx + offset - w / 2, y, cx + offset + w / 2, y + h, fill=color,
               radius=h / 2, alpha=int(a))
        if i % 3 == 1:
            gw = w * rng.uniform(0.14, 0.22)
            for side in (-1, 1):
                gx = cx + side * (w * 0.5 + rng.uniform(10, 24))
                p.rect(gx - gw / 2, y + 1, gx + gw / 2, y + h - 0.5, fill=color,
                       radius=h / 2, alpha=max(0, int(a * 0.62)))
        y += lerp(17.0, 12.0, t) + rng.uniform(-1.0, 3.0)
        i += 1


def draw_sailboat(p: Page, cx: float, water_y: float, scale: float = 1.0,
                  hull: str = C["coral_1"], hull_dark: str = C["coral_2"],
                  sail_main: str = C["cream_1"], sail_main_shade: str = "#F1DCB8",
                  sail_jib: str = "#EBBE86", mast: str = C["cream_2"],
                  flag: str = C["coral_2"], lantern: bool = True,
                  lantern_alpha: int = 160, reflection: bool = True,
                  reflection_color: str = C["gold_1"]) -> None:
    """A small geometric sailboat with a bow lantern and glittering reflection."""
    s = scale

    # curved hull
    hull_bottom = bezier((cx - 78 * s, water_y), (cx - 56 * s, water_y + 28 * s),
                         (cx + 44 * s, water_y + 32 * s), (cx + 78 * s, water_y + 2 * s), n=24)
    hull_pts = hull_bottom + [(cx + 64 * s, water_y + 2 * s), (cx - 66 * s, water_y + 2 * s)]
    p.poly(hull_pts, fill=hull)
    p.line(bezier((cx - 74 * s, water_y + 3 * s), (cx - 52 * s, water_y + 25 * s),
                  (cx + 42 * s, water_y + 28 * s), (cx + 74 * s, water_y + 4 * s), n=24),
           fill=hull_dark, width=4.0 * s, alpha=200)
    p.line([(cx - 70 * s, water_y + 2 * s), (cx + 72 * s, water_y + 2 * s)],
           fill=sail_main, width=3.4 * s)

    # mast
    p.line([(cx, water_y + 2 * s), (cx, water_y - 108 * s)], fill=mast, width=3.6 * s)

    # main sail (right of the mast) with a soft shaded facet
    p.poly([(cx + 6 * s, water_y - 104 * s), (cx + 6 * s, water_y - 7 * s),
            (cx + 62 * s, water_y - 7 * s)], fill=sail_main)
    p.poly([(cx + 6 * s, water_y - 104 * s), (cx + 6 * s, water_y - 48 * s),
            (cx + 40 * s, water_y - 48 * s)], fill=sail_main_shade, alpha=140)
    # jib (left of the mast)
    p.poly([(cx - 7 * s, water_y - 86 * s), (cx - 7 * s, water_y - 7 * s),
            (cx - 58 * s, water_y - 7 * s)], fill=sail_jib)

    # pennant and finial
    p.line([(cx, water_y - 108 * s), (cx - 22 * s, water_y - 96 * s), (cx, water_y - 84 * s)],
           fill=flag, width=3.0 * s)
    p.circle(cx, water_y - 110 * s, 3.6 * s, fill=C["gold_1"])

    # bow lantern
    if lantern:
        lx, ly = cx + 66 * s, water_y - 17 * s
        p.glow(lx, ly, 34 * s, C["gold_1"], alpha=lantern_alpha, sigma=14 * s)
        p.line([(cx + 66 * s, water_y - 2 * s), (lx, ly + 4 * s)], fill=mast, width=2.2 * s)
        p.circle(lx, ly, 5.2 * s, fill="#FFE4A3")
        p.circle(lx, ly, 3.0 * s, fill="#FFF7DC")

    if reflection:
        for i, (w, a) in enumerate([(52, 120), (38, 95), (26, 70), (16, 45)]):
            p.rect(cx - w / 2 * s + 10 * s, water_y + 36 * s + i * 13 * s,
                   cx + w / 2 * s + 10 * s, water_y + 40 * s + i * 13 * s,
                   fill=reflection_color, radius=2.5 * s, alpha=a)


def draw_fish(p: Page, x: float, y: float, size: float, color, alpha: int = 220,
              facing: str = "left", eye: str = "#F7E9D0") -> None:
    """A tiny geometric fish: a leaf-shaped body, tail wedge and an eye."""
    d = -1 if facing == "left" else 1
    p.ellipse(x, y, size, size * 0.52, fill=color, alpha=alpha)
    p.poly([(x - d * size * 0.72, y),
            (x - d * size * 1.58, y - size * 0.52),
            (x - d * size * 1.58, y + size * 0.52)], fill=color, alpha=alpha)
    p.arc(x, y, size * 0.62, size * 0.30, 15, 165, fill="#F5E4C8",
          width=max(1.2, size * 0.11), alpha=int(alpha * 0.45))
    p.circle(x + d * size * 0.52, y - size * 0.12, max(1.1, size * 0.11), fill=eye, alpha=alpha)
    p.circle(x + d * size * 0.55, y - size * 0.12, max(0.6, size * 0.055), fill="#14324A",
             alpha=min(255, alpha + 20))


def draw_kelp(p: Page, base_x: float, base_y: float, height: float, color,
              leaf_color: str | None = None, alpha: int = 225, sway: float = 20,
              leaves: int = 4, width: float = 4.6) -> None:
    """A slender kelp ribbon with alternating leaves, anchored at (base_x, base_y)."""
    top = (base_x + sway, base_y - height)
    stem = bezier((base_x, base_y), (base_x - sway * 0.9, base_y - height * 0.34),
                  (base_x + sway * 1.0, base_y - height * 0.68), top, n=28)
    p.line(stem, fill=color, width=width, alpha=alpha)
    for i in range(leaves):
        frac = 0.20 + 0.68 * i / max(1, leaves - 1)
        idx = int(frac * (len(stem) - 1))
        bx, by = stem[idx]
        side = -1 if i % 2 == 0 else 1
        lx = bx + side * (26 + 4 * (i % 2))
        ly = by - 34 - 3 * i
        draw_leaf(p, bx, by, lx, ly, 9.5, leaf_color or color, alpha=alpha,
                  vein="#1F4F5B")


def draw_footer(p: Page, index: int, total: int, fill, alpha: int = 215,
                left_label: str = "THE QUIET LIGHTHOUSE", y: float | None = None) -> None:
    """Consistent small footer: left series label, centred star, right page number."""
    yy = p.h - 38 if y is None else y
    p.sans_text(72, yy, left_label, 14.5, fill, tracking=3.6, alpha=alpha)
    p.sans_text(p.w - 72, yy, f"{index:02d} / {total:02d}", 14.5, fill, anchor="r",
                tracking=2.2, alpha=alpha)
    p.star4(p.w / 2, yy - 5.0, 5.2, fill, alpha=min(255, alpha), inner=0.26)


# ---------------------------------------------------------------------------
# Page 1 - Cover: "The Quiet Lighthouse"
# ---------------------------------------------------------------------------


def page_cover() -> Page:
    p = Page(W, H, C["night_0"])
    rng = random.Random(1101)

    # ---- sky and sea gradients ------------------------------------------
    p.gradient(0, 0, W, 985, [
        (0.00, "#09172B"), (0.32, "#10263F"), (0.60, "#1A3853"),
        (0.84, "#274D64"), (1.00, "#356176"),
    ])
    p.gradient(0, 960, W, H, [
        (0.00, "#2B586D"), (0.22, "#204B62"), (0.56, "#183D54"), (1.00, "#0E293E"),
    ])

    # ---- stars -----------------------------------------------------------
    dots = []
    for _ in range(150):
        x = rng.uniform(22, W - 22)
        y = rng.uniform(22, 935)
        if x < 690 and y < 560:
            continue
        if math.hypot(x - 738, y - 208) < 112:
            continue
        dots.append((x, y, rng.uniform(0.6, 1.9), rng.randint(95, 205)))
    for x, y, r, a in dots:
        p.circle(x, y, r, fill=C["cream_0"], alpha=a)
    sparkles = [(640, 116, 8.0), (846, 322, 6.5), (602, 440, 4.6), (822, 560, 5.0),
                (486, 612, 5.4), (126, 588, 6.2), (858, 448, 3.8), (548, 536, 3.6)]
    for x, y, r in sparkles:
        p.sparkle(x, y, r, C["gold_0"], alpha=235)
    # a few distant dust motes in the lower sky
    for _ in range(26):
        x = rng.uniform(40, 860)
        y = rng.uniform(590, 940)
        p.circle(x, y, rng.uniform(0.6, 1.5), fill=C["gold_0"], alpha=rng.randint(50, 120))

    # ---- moon ------------------------------------------------------------
    mx, my, mr = 738, 208, 76
    p.glow(mx, my, 150, C["gold_1"], alpha=100, sigma=66)
    p.circle(mx, my, mr + 44, outline=C["gold_0"], width=1.8, alpha=34)
    p.circle(mx, my, mr + 28, outline=C["gold_0"], width=2.2, alpha=52)
    p.circle(mx, my, mr, fill="#F7E3B3")
    p.circle(mx - 12, my - 8, mr - 10, fill="#FBF0D0", alpha=120)
    # soft geometric craters
    for dx, dy, cr, ca in [(-22, -20, 14, 130), (24, 9, 10, 105), (-9, 27, 6.5, 100),
                           (33, -27, 5.5, 90), (-40, 14, 4.5, 85), (8, -44, 3.8, 80)]:
        p.circle(mx + dx, my + dy, cr, fill="#E8C58A", alpha=ca)
    p.arc(mx, my, mr - 5, mr - 5, 196, 258, fill="#FFF7DD", width=3.2, alpha=200)
    p.sparkle(mx + 78, my - 60, 7.0, C["gold_0"], alpha=225)
    p.sparkle(mx - 94, my - 32, 4.6, C["gold_0"], alpha=200)

    # ---- beams -----------------------------------------------------------
    beam_origin = (292, 669)
    p.beam(*beam_origin, -16.0, 10.0, 780, (255, 196, 116), 64, 0, steps=70, blur=7.0)
    p.beam(*beam_origin, -7.0, 3.5, 740, (255, 223, 158), 72, 0, steps=64, blur=4.5)
    p.beam(*beam_origin, 168.0, 194.0, 270, (255, 196, 116), 44, 0, steps=36, blur=6.0)
    # a little drifting star dust inside the main beam
    for _ in range(16):
        t = rng.uniform(0.16, 0.92)
        ang = math.radians(rng.uniform(-11, 6))
        bx = beam_origin[0] + math.cos(ang) * 740 * t
        by = beam_origin[1] + math.sin(ang) * 740 * t
        p.circle(bx, by, rng.uniform(0.8, 2.1), fill="#FFF0C6", alpha=int(lerp(140, 30, t)))

    # ---- far sea texture -------------------------------------------------
    p.wave_band(966, 6, 180, 0.4, "#2B596E")
    p.wave_band(1000, 8, 240, 1.8, "#214E64")
    p.wave_line(993, 6, 180, 0.4, C["teal_0"], 40, 860, width=2.2, alpha=60)
    p.wave_line(1034, 7, 230, 2.2, C["teal_0"], 80, 830, width=2.2, alpha=45)
    draw_moon_reflection(p, 738, 986, 1238, C["gold_1"], alpha_start=130, alpha_end=10,
                         width_max=126, width_min=24)

    # ---- rocky islet -----------------------------------------------------
    rock = [(42, 1190), (68, 1146), (116, 1114), (176, 1098), (232, 1104),
            (292, 1116), (352, 1110), (420, 1098), (482, 1104), (532, 1126),
            (570, 1158), (596, 1186), (575, 1216), (64, 1216)]
    p.poly(rock, fill="#14364B")
    p.poly([(70, 1160), (118, 1122), (180, 1106), (240, 1112), (292, 1124),
            (292, 1160), (150, 1190), (86, 1190)], fill="#1F4B62", alpha=200)
    p.poly([(330, 1120), (420, 1108), (490, 1114), (548, 1140), (580, 1178),
            (540, 1200), (360, 1200)], fill="#194157", alpha=220)
    p.poly([(64, 1192), (596, 1188), (575, 1216), (64, 1216)], fill="#0F2B3F", alpha=220)
    # grass tufts and tiny flowers on the rock
    for gx, gy, gs, ga in [(102, 1120, 15, 230), (160, 1102, 13, 220), (206, 1108, 11, 210),
                            (478, 1110, 13, 220), (534, 1132, 15, 225), (572, 1160, 12, 200)]:
        draw_grass(p, gx, gy, gs, "#5C9C92", alpha=ga, blades=3)
    for fx, fy, fc in [(124, 1110, C["coral_0"]), (186, 1098, C["gold_0"]), (510, 1108, C["coral_0"]),
                       (550, 1148, C["gold_0"]), (94, 1144, C["gold_0"])]:
        p.circle(fx, fy, 2.2, fill=fc, alpha=235)

    # ---- lighthouse ------------------------------------------------------
    geo = draw_lighthouse(p, 292, 1120, 560, 84, LIGHTHOUSE_NIGHT, bands=6, glow_strength=1.0)
    # lantern bloom accents
    lx, ly = geo["lantern"]
    p.sparkle(lx, ly, 11, "#FFF2C6", alpha=220)

    # ---- keeper's cottage ------------------------------------------------
    draw_cottage(p, 436, 1104, 122, 88, 62, LIGHTHOUSE_NIGHT, lit=True, smoke=True)
    # little stepping stones leading down from the door
    for i, (sx, sy, sr) in enumerate([(380, 1128, 8), (345, 1144, 7), (310, 1160, 6)]):
        p.ellipse(sx, sy, sr * 1.5, sr * 0.55, fill=C["cream_2"], alpha=95 - i * 14)

    # ---- little sailboat -------------------------------------------------
    bx, by = 728, 1022
    p.glow(792, 1012, 34, C["gold_1"], alpha=130, sigma=14)
    # hull
    hull = bezier((bx - 78, by), (bx - 56, by + 28), (bx + 44, by + 32), (bx + 78, by + 2), n=24)
    hull += [(bx + 64, by + 2), (bx - 66, by + 2)]
    p.poly(hull, fill=C["coral_1"])
    p.line(bezier((bx - 74, by + 3), (bx - 52, by + 25), (bx + 42, by + 28), (bx + 74, by + 4), n=24),
           fill=C["coral_2"], width=4.0, alpha=200)
    p.line([(bx - 70, by + 2), (bx + 72, by + 2)], fill=C["cream_1"], width=3.4)
    # mast and sails
    p.line([(bx, by + 2), (bx, by - 108)], fill=C["cream_2"], width=3.6)
    p.poly([(bx + 6, by - 104), (bx + 6, by - 7), (bx + 62, by - 7)], fill=C["cream_1"])
    p.poly([(bx + 6, by - 104), (bx + 6, by - 48), (bx + 40, by - 48)], fill="#F1DCB8", alpha=140)
    p.poly([(bx - 7, by - 86), (bx - 7, by - 7), (bx - 58, by - 7)], fill="#EBBE86")
    p.line([(bx, by - 108), (bx - 22, by - 96), (bx, by - 84)], fill=C["coral_2"], width=3.0)
    p.circle(bx, by - 110, 3.6, fill=C["gold_0"])
    # tiny bow lantern
    p.circle(bx + 66, by - 2, 4.4, fill=C["gold_0"])
    p.line([(bx + 66, by - 2), (bx + 66, by - 14)], fill=C["cream_2"], width=2.2)
    p.circle(bx + 66, by - 17, 5.2, fill="#FFE4A3")
    p.glow(bx + 66, by - 17, 26, C["gold_1"], alpha=160, sigma=11)
    # its reflection
    for i, (w, a) in enumerate([(52, 120), (38, 95), (26, 70), (16, 45)]):
        p.rect(bx - w / 2 + 10, by + 36 + i * 13, bx + w / 2 + 10, by + 40 + i * 13,
               fill=C["gold_0"], radius=2.5, alpha=a)

    # ---- foreground waves ------------------------------------------------
    p.wave_band(1150, 10, 250, 0.7, "#184158")
    p.wave_line(1158, 8, 250, 0.7, C["teal_0"], 300, 900, width=2.4, alpha=58)
    p.wave_band(1210, 14, 300, 2.1, "#12364D")
    p.wave_line(1220, 11, 300, 2.1, C["teal_0"], 20, 330, width=2.4, alpha=48)
    p.wave_line(1222, 11, 300, 2.1, C["teal_0"], 560, 890, width=2.4, alpha=48)
    p.wave_band(1280, 12, 260, 0.2, "#0D2B41")
    p.wave_line(1290, 9, 260, 0.2, C["teal_0"], 60, 500, width=2.2, alpha=42)
    p.wave_line(1294, 9, 260, 0.2, C["teal_0"], 600, 880, width=2.2, alpha=36)
    # foam curls
    for cx, cy, r in [(148, 1156, 15), (594, 1158, 13), (840, 1212, 16), (214, 1214, 12)]:
        p.arc(cx, cy, r, r * 0.62, 190, 320, fill=C["cream_1"], width=2.6, alpha=95)
    # scattered glints
    for gx, gy, gr, ga in [(110, 1250, 2.2, 130), (476, 1230, 2.6, 110), (846, 1170, 2.4, 140),
                           (642, 1270, 2.0, 100), (352, 1318, 1.8, 90)]:
        p.circle(gx, gy, gr, fill=C["gold_0"], alpha=ga)

    # ---- cover typography ------------------------------------------------
    p.sans_text(80, 84, "AN ORIGINAL PICTURE BOOK", 19, "#EBCB93", tracking=4.4, alpha=240)
    p.star4(80 - 22, 77, 4.4, "#EBCB93", alpha=205)
    p.serif_text(74, 192, "The Quiet", 104, "#F8ECD8", italic=True)
    p.serif_text(70, 304, "Lighthouse", 112, "#F8ECD8")
    p.rect(82, 344, 138, 348.4, fill=C["coral_0"], radius=2.2)
    p.cjk_text(82, 402, "安静灯塔", 48, 520, "#F0CC92", tracking=14)
    p.serif_text(82, 460, "A story told by one small light.", 29, "#EAD9BE", italic=True, alpha=235)

    draw_footer(p, 1, 6, "#EAD7B8", alpha=205)
    p.assert_text_safe()
    return p


# ---------------------------------------------------------------------------
# Page 2 - "The Moon Keeps Watch"
# ---------------------------------------------------------------------------


def page_moon() -> Page:
    p = Page(W, H, C["paper"])
    rng = random.Random(2202)

    # warm paper ground
    p.gradient(0, 0, W, H, [(0.0, "#FCF6EA"), (0.5, "#F8F0E2"), (1.0, "#F2E9D7")])

    # ---- framed night scene inside a tall arch ---------------------------
    outer = (86, 326, 814, 1148)
    inner = (97, 337, 803, 1137)

    # soft warm shadow under the frame
    shadow = p.layer()
    shadow.draw.rounded_rectangle(
        (outer[0] * SS, (outer[1] + 10) * SS, outer[2] * SS, (outer[3] + 10) * SS),
        corners=(364 * SS, 364 * SS, 30 * SS, 30 * SS), fill=(84, 64, 44, 82),
    )
    shadow.img = shadow.img.filter(ImageFilter.GaussianBlur(8 * SS))
    p.paste_layer(shadow)

    p.draw.rounded_rectangle(
        (outer[0] * SS, outer[1] * SS, outer[2] * SS, outer[3] * SS),
        corners=(364 * SS, 364 * SS, 30 * SS, 30 * SS), fill=rgba("#2A5360"),
    )

    scene = Page(W, H, "#0C1C32")
    scene.gradient(0, 0, W, 845, [
        (0.00, "#0B1B30"), (0.18, "#122B45"), (0.42, "#1D3D58"),
        (0.64, "#345A70"), (0.82, "#6C677D"), (0.93, "#B27F84"), (1.00, "#E6A687"),
    ])
    scene.gradient(0, 836, W, H, [
        (0.00, "#3F5F74"), (0.14, "#2B5068"), (0.45, "#1F425A"),
        (0.75, "#16354C"), (1.00, "#0F2A40"),
    ])

    # stars
    mx, my, mr = 575, 585, 112
    for _ in range(64):
        x = rng.uniform(112, 788)
        y = rng.uniform(352, 772)
        if math.hypot(x - mx, y - my) < mr + 42:
            continue
        scene.circle(x, y, rng.uniform(0.6, 1.8), fill=C["cream_0"], alpha=rng.randint(95, 210))
    for x, y, r in [(150, 432, 7.0), (302, 404, 4.6), (366, 538, 4.4), (738, 408, 6.2),
                    (768, 566, 4.4), (448, 468, 4.0), (238, 558, 4.6), (652, 458, 4.0),
                    (688, 662, 3.6)]:
        scene.sparkle(x, y, r, C["gold_0"], alpha=232)
    # a gentle shooting star
    scene.line([(132, 390), (212, 433)], fill=C["gold_0"], width=2.0, alpha=155)
    scene.sparkle(214, 434, 5.4, C["gold_0"], alpha=235)

    # high, thin clouds
    for x0, y0, x1, y1, col, a in [
        (114, 744, 262, 756, "#6C6480", 108), (138, 732, 214, 744, "#7A6B85", 86),
        (674, 746, 790, 758, "#6C6480", 105), (704, 734, 762, 746, "#7A6B85", 84),
        (330, 706, 410, 716, "#8A6B80", 70),
    ]:
        scene.rect(x0, y0, x1, y1, fill=col, radius=(y1 - y0) / 2, alpha=a)

    # the moon
    scene.glow(mx, my, 236, "#F2CD8C", alpha=112, sigma=98)
    scene.circle(mx, my, mr + 52, outline=C["gold_0"], width=2.0, alpha=52)
    scene.circle(mx, my, mr + 84, outline=C["gold_0"], width=1.7, alpha=30)
    scene.circle(mx, my, mr, fill="#F8E5B6")
    scene.circle(mx - 18, my - 12, mr - 14, fill="#FCF2D6", alpha=130)
    for dx, dy, cr, ca in [(-32, -30, 19, 135), (36, 11, 14, 108), (-15, 42, 9, 105),
                           (52, -36, 8, 92), (-63, 18, 6.5, 88), (12, -66, 5.5, 82),
                           (68, 42, 4.2, 76)]:
        scene.circle(mx + dx, my + dy, cr, fill="#E9C68B", alpha=ca)
    scene.arc(mx, my, mr - 6, mr - 6, 196, 258, fill="#FFF8DF", width=4.0, alpha=210)
    scene.sparkle(mx + 104, my - 92, 7.0, C["gold_0"], alpha=225)

    # horizon and long reflection
    scene.wave_band(841, 4, 150, 0.3, "#49687C")
    scene.wave_band(858, 6, 200, 1.4, "#2D5369")
    scene.wave_line(838, 3, 170, 0.2, "#F6C8A2", 110, 790, width=2.6, alpha=135)
    scene.wave_line(862, 5, 200, 1.4, C["teal_0"], 140, 520, width=2.0, alpha=58)
    scene.wave_line(868, 6, 220, 2.4, C["teal_0"], 600, 790, width=2.0, alpha=50)
    draw_moon_reflection(scene, mx, 862, 1108, "#F3D295", alpha_start=158, alpha_end=10,
                         width_max=176, width_min=28)

    # tiny far-away boat on the horizon
    scene.poly([(368, 852), (368, 866), (383, 866)], fill=C["cream_2"], alpha=175)
    scene.poly([(364, 858), (364, 866), (352, 866)], fill=C["coral_0"], alpha=165)
    scene.line([(350, 867), (386, 867)], fill="#1A3B50", width=3.2, alpha=235)
    scene.line([(368, 833), (368, 866)], fill=C["cream_2"], width=1.8, alpha=200)
    scene.rect(355, 870, 381, 873, fill=C["gold_0"], radius=1.5, alpha=80)

    # beams from the little lighthouse on the left
    beam_o = (212, 710)
    scene.beam(*beam_o, -1.0, 14.0, 560, (255, 196, 116), 68, 0, steps=54, blur=5.5)
    scene.beam(*beam_o, 2.5, 9.5, 540, (255, 223, 158), 66, 0, steps=48, blur=4.0)
    scene.beam(*beam_o, 168.0, 194.0, 150, (255, 196, 116), 42, 0, steps=28, blur=4.0)
    for _ in range(10):
        t = rng.uniform(0.16, 0.9)
        ang = math.radians(rng.uniform(1, 11))
        scene.circle(beam_o[0] + math.cos(ang) * 540 * t,
                     beam_o[1] + math.sin(ang) * 540 * t,
                     rng.uniform(0.7, 1.8), fill="#FFF0C6", alpha=int(lerp(135, 30, t)))

    # rocky islet and lighthouse
    rock = [(86, 976), (96, 944), (122, 918), (160, 900), (204, 888), (250, 890),
            (292, 904), (324, 928), (352, 954), (382, 984), (350, 1002), (120, 1002)]
    scene.poly(rock, fill="#113247")
    scene.poly([(100, 950), (126, 922), (162, 904), (204, 893), (250, 895), (250, 934),
                (164, 972), (104, 970)], fill="#1F4C63", alpha=195)
    scene.poly([(252, 896), (292, 909), (324, 932), (352, 958), (382, 986), (348, 1000),
                (252, 1000)], fill="#0D2A3F", alpha=210)
    for gx, gy, gs, ga in [(112, 944, 12, 220), (164, 904, 10, 210), (236, 896, 9, 200),
                            (302, 922, 10, 210), (340, 954, 12, 210), (372, 980, 10, 195)]:
        draw_grass(scene, gx, gy, gs, "#5C9C92", alpha=ga, blades=3)
    for fx, fy, fc in [(144, 920, C["coral_0"]), (216, 890, C["gold_0"]), (316, 936, C["coral_0"]),
                       (362, 968, C["gold_0"]), (108, 960, C["gold_0"])]:
        scene.circle(fx, fy, 1.9, fill=fc, alpha=230)

    draw_lighthouse(scene, 212, 892, 226, 34, LIGHTHOUSE_NIGHT, bands=5, glow_strength=0.9)
    draw_cottage(scene, 286, 902, 58, 42, 30, LIGHTHOUSE_NIGHT, lit=True, smoke=True)
    for sx, sy, sr in [(318, 938, 5.0), (334, 956, 4.4), (352, 972, 3.8)]:
        scene.ellipse(sx, sy, sr * 1.5, sr * 0.55, fill=C["cream_2"], alpha=88)

    # layered sea waves
    scene.wave_band(950, 7, 170, 0.4, "#1D445A")
    scene.wave_line(957, 6, 170, 0.4, C["teal_0"], 110, 790, width=2.3, alpha=58)
    scene.wave_band(1002, 10, 230, 1.3, "#183D53")
    scene.wave_line(1011, 8, 230, 1.3, C["teal_0"], 110, 380, width=2.3, alpha=54)
    scene.wave_line(1012, 8, 230, 1.3, C["teal_0"], 520, 800, width=2.3, alpha=54)
    scene.wave_band(1055, 10, 260, 2.1, "#123448")
    scene.wave_line(1063, 8, 260, 2.1, C["teal_0"], 100, 330, width=2.2, alpha=48)
    scene.wave_line(1066, 8, 260, 2.1, C["teal_0"], 560, 800, width=2.2, alpha=44)
    scene.wave_band(1102, 9, 220, 0.6, "#0E2B40")
    scene.wave_line(1109, 7, 220, 0.6, C["teal_0"], 120, 790, width=2.0, alpha=38)

    # little lantern glints beneath the lighthouse
    for i, (w, a) in enumerate([(30, 100), (22, 75), (15, 52), (10, 32)]):
        scene.rect(212 - w / 2, 954 + i * 12, 212 + w / 2, 957.5 + i * 12,
                   fill=C["gold_1"], radius=1.8, alpha=a)

    # sailboat riding the moon's reflection
    draw_sailboat(scene, 664, 966, scale=0.62, lantern_alpha=165,
                  reflection_color="#E8C17D")

    # foam curls and glints
    for cx, cy, r, a in [(140, 994, 14, 92), (386, 1030, 13, 86), (760, 1018, 14, 84),
                          (262, 1082, 12, 74), (660, 1092, 12, 68), (452, 1118, 11, 60),
                          (560, 1012, 10, 70)]:
        scene.arc(cx, cy, r, r * 0.62, 192, 322, fill=C["cream_1"], width=2.4, alpha=a)
    for gx, gy, gr, ga in [(160, 1040, 2.0, 125), (510, 1010, 2.2, 100), (724, 1086, 2.0, 115),
                           (330, 1124, 1.8, 85), (600, 1120, 1.8, 80), (176, 1108, 1.8, 70)]:
        scene.circle(gx, gy, gr, fill=C["gold_0"], alpha=ga)

    inner_mask = arch_mask(W, H, inner[0], inner[1], inner[2], inner[3], 353, 22)
    p.paste_masked_rgb(scene, inner_mask)

    # fine gold pinstripe inside the dark frame
    p.draw.rounded_rectangle(
        (92 * SS, 332 * SS, 808 * SS, 1142 * SS),
        corners=(358 * SS, 358 * SS, 26 * SS, 26 * SS),
        outline=rgba("#E1C08A", 180), width=int(round(2.0 * SS)),
    )

    # ---- typography ------------------------------------------------------
    p.star4(62, 79, 4.4, C["coral_1"], alpha=225)
    p.sans_text(80, 86, "CHAPTER TWO", 19, "#AD6A50", tracking=4.6, alpha=245)

    p.serif_text(74, 192, "The Moon", 94, "#1D3445", italic=True)
    p.cjk_text(556, 185, "月亮守夜", 40, 540, "#C4684D", tracking=9)
    p.serif_text(74, 284, "Keeps Watch", 94, "#1D3445")

    # crescent emblem + a little constellation to balance the right side
    p.circle(801, 166, 24, fill=C["gold_1"])
    p.circle(813, 157, 23.5, fill="#F9F1E3")
    p.star4(775, 167, 4.8, C["coral_1"], alpha=225, inner=0.24)
    con = [(696, 250), (744, 222), (792, 254), (812, 298)]
    p.line(con, fill="#CBA076", width=1.6, alpha=125)
    for i, (x, y) in enumerate(con):
        p.circle(x, y, 4.2 if i == 1 else 3.2, fill=C["coral_1"] if i % 2 == 0 else "#D4A66F",
                 alpha=230)

    # star ornament over the arch
    p.star4(450, 315, 6.6, C["coral_1"], alpha=230, inner=0.24)
    p.circle(412, 318, 1.8, fill=C["coral_1"], alpha=140)
    p.circle(488, 318, 1.8, fill=C["coral_1"], alpha=140)

    # caption and footer
    p.serif_text(450, 1202, "Some nights, the sea just listens.", 31, "#2B4350",
                 italic=True, anchor="c")
    p.cjk_text(450, 1245, "有些夜晚，海只是在听。", 23, 460, "#7C6A57",
               anchor="c", tracking=4)
    draw_footer(p, 2, 6, "#3B535F", alpha=205)
    p.assert_text_safe()
    return p


# ---------------------------------------------------------------------------
# Page 3 - "The Keeper's Light" (the cosy room)
# ---------------------------------------------------------------------------


def page_keeper() -> Page:
    p = Page(W, H, "#F3E4CC")
    rng = random.Random(3303)

    # ---- warm wall, terracotta floor, teal skirting ----------------------
    p.gradient(0, 0, W, 1090, [
        (0.00, "#FBF0DA"), (0.38, "#F3E3C9"), (0.76, "#EDD7B8"), (1.00, "#E6CCA9"),
    ])
    p.gradient(0, 1080, W, H, [
        (0.00, "#D28A64"), (0.35, "#C97B59"), (0.72, "#BB6C4F"), (1.00, "#A95C43"),
    ])
    p.rect(0, 1060, W, 1084, fill="#28505A")
    p.rect(0, 1060, W, 1065, fill="#44717C", alpha=190)
    p.rect(0, 1084, W, 1092, fill="#7A3E2C", alpha=85)

    # soft ambient warmth on the wall (lamp side is stronger, added later)
    p.glow(620, 600, 300, "#CFE0D8", alpha=46, sigma=150)

    # ---- window: a round porthole on the night sea -----------------------
    wcx, wcy, wr = 618, 610, 203
    wsh = p.layer()
    wsh.draw.ellipse(((wcx - 207) * SS, (wcy - 197) * SS, (wcx + 207) * SS, (wcy + 219) * SS),
                     fill=(96, 62, 38, 88))
    wsh.img = wsh.img.filter(ImageFilter.GaussianBlur(12 * SS))
    p.paste_layer(wsh)

    p.circle(wcx, wcy, wr, fill="#234C59")
    p.circle(wcx, wcy, 187, fill="#F5E6CB")

    win = Page(W, H, "#10243C")
    win.gradient(0, 0, W, 700, [
        (0.00, "#0E2038"), (0.35, "#16324C"), (0.66, "#284B63"),
        (0.86, "#526078"), (1.00, "#8A6B7A"),
    ])
    win.gradient(0, 660, W, H, [
        (0.00, "#35586E"), (0.30, "#234A61"), (0.68, "#193B52"), (1.00, "#102D44"),
    ])
    # stars in the porthole sky
    for _ in range(30):
        x = rng.uniform(460, 790)
        y = rng.uniform(442, 650)
        if math.hypot(x - 682, y - 535) < 58:
            continue
        win.circle(x, y, rng.uniform(0.6, 1.7), fill=C["cream_0"], alpha=rng.randint(100, 210))
    for x, y, r in [(528, 482, 5.0), (574, 560, 4.4), (736, 476, 4.6), (752, 606, 3.8),
                    (490, 598, 3.6)]:
        win.sparkle(x, y, r, C["gold_0"], alpha=232)
    # moon
    win.glow(682, 535, 88, "#F2CD8C", alpha=115, sigma=38)
    win.circle(682, 535, 48, outline=C["gold_0"], width=1.8, alpha=52)
    win.circle(682, 535, 36, fill="#F8E5B6")
    win.circle(674, 528, 29, fill="#FCF2D6", alpha=120)
    for dx, dy, cr in [(-10, -8, 6.2), (12, 5, 4.6), (2, 14, 3.2)]:
        win.circle(682 + dx, 535 + dy, cr, fill="#E9C68B", alpha=130)
    # thin cloud
    win.rect(520, 628, 616, 638, fill="#7B6A82", radius=5, alpha=100)
    win.rect(700, 626, 770, 636, fill="#7B6A82", radius=5, alpha=90)
    # sea, horizon reflection and a far sailboat
    win.wave_band(664, 3, 120, 0.3, "#4C6B7E")
    win.wave_band(674, 4, 160, 1.4, "#31566C")
    win.wave_line(661, 2.5, 130, 0.2, "#F6C8A2", 470, 780, width=2.0, alpha=120)
    draw_moon_reflection(win, 682, 678, 764, "#F3D295", alpha_start=150, alpha_end=20,
                         width_max=96, width_min=22)
    win.wave_band(704, 6, 170, 0.8, "#1C4158")
    win.wave_band(736, 6, 190, 2.0, "#15364C")
    win.wave_band(766, 5, 160, 0.4, "#102D43")
    win.wave_line(712, 5, 170, 0.8, C["teal_0"], 450, 620, width=2.0, alpha=55)
    win.wave_line(744, 5, 190, 2.0, C["teal_0"], 600, 785, width=2.0, alpha=48)
    # tiny boat
    win.poly([(552, 680), (552, 697), (570, 697)], fill=C["cream_2"], alpha=200)
    win.poly([(548, 686), (548, 697), (534, 697)], fill=C["coral_0"], alpha=180)
    win.line([(532, 698), (574, 698)], fill="#153349", width=3.0, alpha=235)
    win.line([(552, 672), (552, 697)], fill=C["cream_2"], width=1.8, alpha=200)
    # soft glass reflections
    win.arc(wcx, wcy, 144, 144, 196, 248, fill=C["cream_0"], width=9.0, alpha=42)
    win.arc(wcx, wcy, 118, 118, 204, 226, fill=C["cream_0"], width=4.0, alpha=30)
    p.paste_masked_rgb(win, circle_mask(W, H, wcx, wcy, 175))

    # porthole rim details
    p.circle(wcx, wcy, 187, outline="#D9C5A2", width=2.4, alpha=150)
    p.arc(wcx, wcy, wr - 3, wr - 3, 198, 262, fill="#4F7C87", width=3.2, alpha=160)
    for i in range(12):
        ang = math.radians(i * 30 + 15)
        p.circle(wcx + math.cos(ang) * 195, wcy + math.sin(ang) * 195, 2.6,
                 fill="#E8D5B2", alpha=165)

    # sill and brackets
    s_sh = p.layer()
    s_sh.draw.rounded_rectangle((404 * SS, 840 * SS, 842 * SS, 880 * SS), radius=14 * SS,
                                fill=(86, 54, 36, 82))
    s_sh.img = s_sh.img.filter(ImageFilter.GaussianBlur(8 * SS))
    p.paste_layer(s_sh)
    p.rect(438, 836, 470, 866, fill="#1D414E", radius=6)
    p.rect(766, 836, 798, 866, fill="#1D414E", radius=6)
    p.rect(398, 808, 838, 838, fill="#234C59", radius=9)
    p.rect(406, 808, 830, 815, fill="#46727D", radius=4, alpha=220)

    # ---- sleeping cat on a coral cushion --------------------------------
    p.rect(516, 802, 714, 824, fill="#D57258", radius=10)
    p.rect(524, 804, 706, 810, fill="#EE9476", radius=4, alpha=170)
    p.circle(518, 817, 5.0, fill="#E5B877")
    p.circle(712, 817, 5.0, fill="#E5B877")
    cat = "#2B3649"
    cat_hi = "#4A5B70"
    # curled tail
    tail = bezier((542, 790), (516, 786), (506, 806), (524, 816), n=20) + \
        bezier((524, 816), (532, 820), (542, 818), (548, 814), n=10)[1:]
    p.line(tail, fill=cat, width=9.5)
    p.circle(542, 790, 4.7, fill=cat)
    p.circle(548, 814, 4.7, fill=cat)
    # body
    p.ellipse(596, 786, 64, 28, fill=cat)
    p.arc(596, 786, 52, 20, 200, 296, fill=cat_hi, width=3.4, alpha=170)
    for sx0, sy0, sx1, sy1 in [(566, 764, 570, 780), (584, 759, 586, 776), (602, 760, 603, 775)]:
        curve = bezier((sx0, sy0), (sx1 - 4, sy0 + 6), (sx1 - 1, sy0 + 12), (sx1, sy1), n=12)
        p.line(curve, fill=cat_hi, width=3.6, alpha=170)
    # front paws
    p.ellipse(622, 807, 12, 6.5, fill="#36455A")
    p.ellipse(648, 808, 11, 6.0, fill="#36455A")
    p.line([(624, 810), (624, 813)], fill="#F1D8B8", width=1.6, alpha=140)
    p.line([(631, 810), (631, 813)], fill="#F1D8B8", width=1.6, alpha=140)
    # head and ears
    p.poly([(644, 771), (646, 747), (663, 762)], fill=cat)
    p.poly([(664, 761), (681, 745), (686, 770)], fill=cat)
    p.poly([(648, 767), (650, 754), (659, 763)], fill="#D98B75", alpha=190)
    p.poly([(670, 762), (679, 752), (682, 766)], fill="#D98B75", alpha=190)
    p.circle(663, 784, 26, fill=cat)
    p.arc(651, 785, 5.0, 3.4, 22, 158, fill="#F7E3C5", width=2.2)
    p.arc(673, 785, 5.0, 3.4, 22, 158, fill="#F7E3C5", width=2.2)
    p.poly([(660, 791), (666, 791), (663, 795)], fill="#E9A28B")
    p.arc(663, 797, 4.6, 3.2, 25, 155, fill="#F1D8B8", width=1.6, alpha=200)
    for wy, ex in [(790, 628), (795, 626), (800, 630)]:
        p.line([(646, wy), (ex, wy - 1.5)], fill="#F1D8B8", width=1.4, alpha=130)
        p.line([(680, wy), (698, wy - 1.5)], fill="#F1D8B8", width=1.4, alpha=130)
    p.star4(663, 773, 4.6, "#F0DBB8", alpha=170, inner=0.24)
    # little sleep marks
    p.sans_text(700, 746, "z", 18, "#F6E3C2", alpha=205)
    p.sans_text(718, 723, "z", 24, "#F6E3C2", alpha=170)

    # a tiny potted herb on the right of the sill
    p.rect(786, 782, 822, 810, fill="#D97A5D", radius=6)
    p.rect(782, 780, 826, 790, fill="#E88D6C", radius=4)
    draw_leaf(p, 802, 782, 780, 712, 13, "#5E9483", vein="#3F746A")
    draw_leaf(p, 806, 782, 806, 692, 14, "#7FAE94", vein="#4C8075")
    draw_leaf(p, 810, 782, 834, 708, 13, "#3F7C78", vein="#2C6263")
    draw_leaf(p, 800, 784, 766, 740, 10, "#8FB89D", vein="#5E9483")
    p.line([(806, 782), (806, 700)], fill="#3F746A", width=2.4, alpha=190)
    p.line([(802, 784), (780, 716)], fill="#3F746A", width=2.2, alpha=180)
    p.line([(810, 784), (832, 712)], fill="#2F6663", width=2.2, alpha=180)

    # ---- framed little whale print on the wall --------------------------
    p.line([(201, 462), (110, 486)], fill="#8C6A4C", width=2.0, alpha=150)
    p.line([(201, 462), (294, 486)], fill="#8C6A4C", width=2.0, alpha=150)
    p.circle(201, 461, 4.6, fill="#D9A85F")
    p.circle(199.6, 459.6, 1.8, fill="#F7E4BC", alpha=200)
    fsh = p.layer()
    fsh.draw.rounded_rectangle(((106) * SS, 486 * SS, 300 * SS, 702 * SS), radius=14 * SS,
                               fill=(96, 58, 36, 92))
    fsh.img = fsh.img.filter(ImageFilter.GaussianBlur(8 * SS))
    p.paste_layer(fsh)
    p.rect(104, 478, 300, 694, fill="#C17A5B", radius=13)
    p.rect(109, 482, 295, 488, fill="#D89372", radius=4, alpha=150)
    p.rect(116, 490, 288, 682, fill="#F6EAD3", radius=7)
    p.rect(132, 506, 272, 666, fill="#285B6A", radius=8)
    # stars and moon in the tiny print
    for sx, sy, sr, sa in [(154, 526, 1.8, 190), (178, 548, 1.4, 160), (238, 574, 1.6, 180),
                            (254, 528, 1.4, 160), (198, 524, 1.2, 140), (268, 612, 1.4, 150)]:
        p.circle(sx, sy, sr, fill=C["gold_0"], alpha=sa)
    p.circle(240, 540, 15, fill=C["gold_1"])
    p.circle(246, 535, 13.4, fill="#285B6A")
    p.star4(166, 542, 5.0, C["gold_0"], alpha=230)
    # tiny whale in the print
    p.ellipse(199, 611, 39, 19, fill="#F4E2C1")
    p.ellipse(208, 620, 29, 10, fill="#E7CFA8", alpha=160)
    p.poly([(234, 608), (250, 591), (261, 599), (245, 614), (262, 628), (252, 636), (236, 619)],
           fill="#F4E2C1")
    p.arc(164, 611, 8, 7, 130, 230, fill="#E7CFA8", width=2.4, alpha=200)
    p.circle(176, 607, 2.4, fill="#285B6A")
    p.arc(174, 615, 8, 5, 20, 120, fill="#285B6A", width=1.8, alpha=200)
    # a little spout and waves
    p.circle(190, 585, 2.6, fill="#F4E2C1", alpha=225)
    p.circle(183, 577, 2.0, fill="#F4E2C1", alpha=205)
    p.circle(198, 575, 1.8, fill="#F4E2C1", alpha=190)
    for wy, wc, wa in [(643, "#6AA6A2", 150), (652, "#4F8F92", 170)]:
        p.wave_line(wy, 3.0, 44, 0.8, wc, 148, 258, width=2.4, alpha=wa)
    # small brass label plate under the print
    p.rect(180, 668, 222, 676, fill="#D9B47C", radius=3, alpha=190)

    # ---- woven oval rug on the floor ------------------------------------
    rcx, rcy = 438, 1214
    p.ellipse(rcx, rcy + 8, 322, 76, fill="#733B2B", alpha=70)
    for rx, ry, col in [(316, 74, "#245460"), (298, 66, "#F1E1C7"), (279, 59, "#D27A5C"),
                         (256, 51, "#2F6571"), (232, 44, "#EBCFA9"), (206, 37, "#2A5B67")]:
        p.ellipse(rcx, rcy, rx, ry, fill=col)
    # simple geometric diamonds along the rug's centre
    for dx, col in [(-128, "#E7B36A"), (-64, "#F1E1C7"), (0, "#E7B36A"), (64, "#F1E1C7"),
                    (128, "#E7B36A")]:
        cx0 = rcx + dx
        p.poly([(cx0, rcy - 15), (cx0 + 13, rcy), (cx0, rcy + 15), (cx0 - 13, rcy)], fill=col)
        p.poly([(cx0, rcy - 6), (cx0 + 5, rcy), (cx0, rcy + 6), (cx0 - 5, rcy)], fill="#C76E54")
    # fringe tassels at both ends
    for side in (-1, 1):
        for k in range(-3, 4):
            x = rcx + side * (322 + 12 + abs(k) * 1.0)
            y = rcy + k * 12
            p.line([(x, y), (x + side * 15, y + k * 2.2)], fill="#F1E1C7", width=2.6, alpha=205)

    # slippers and a sealed letter on the rug
    for sx, sy, rot in [(612, 1204, 1), (646, 1217, 1)]:
        p.ellipse(sx, sy, 25, 12, fill="#D87B5F")
        p.ellipse(sx + 7, sy - 1.5, 14, 5.4, fill="#F2DDC1", alpha=225)
        p.arc(sx, sy, 22, 10, 205, 330, fill="#B75F49", width=2.4, alpha=160)
        p.circle(sx - 14, sy - 3, 2.0, fill="#F2C57A", alpha=220)
    p.rect(274, 1213, 354, 1247, fill="#FBF1DD", radius=4)
    p.rect(274, 1213, 354, 1247, outline="#D9B98E", radius=4, width=1.6, alpha=180)
    p.line([(276, 1215), (314, 1232), (352, 1215)], fill="#D9B98E", width=1.8, alpha=200)
    p.circle(314, 1231, 7.0, fill="#D8765A")
    p.star4(314, 1231, 4.0, "#F9E7C8", alpha=220, inner=0.24)
    p.line([(286, 1222), (304, 1222)], fill="#B8A78A", width=1.6, alpha=120)
    p.line([(324, 1222), (342, 1222)], fill="#B8A78A", width=1.6, alpha=120)

    # ---- writing desk ----------------------------------------------------
    p.rect(96, 1108, 128, 1146, fill="#224B56", radius=7)
    p.rect(430, 1108, 462, 1146, fill="#224B56", radius=7)
    p.rect(86, 928, 470, 1112, fill="#376973", radius=9)
    p.rect(86, 928, 470, 946, fill="#244C58", radius=8)
    p.rect(102, 964, 454, 998, fill="#2C5965", radius=6, alpha=210)
    p.rect(100, 1012, 456, 1086, fill="#D77B5D", radius=8)
    p.rect(108, 1018, 448, 1080, outline="#F1D5B6", radius=5, width=1.8, alpha=130)
    p.circle(278, 1049, 8.0, fill="#F3C77C")
    p.circle(275.5, 1046.5, 2.6, fill="#FFF1CC", alpha=220)
    p.line([(98, 935), (458, 935)], fill="#5A8790", width=2.0, alpha=110)
    p.rect(70, 898, 486, 930, fill="#254F5B", radius=10)
    p.rect(76, 898, 480, 904, fill="#4C7783", radius=4, alpha=225)
    p.rect(72, 926, 484, 938, fill="#163A46", radius=5, alpha=110)

    # ---- warm lamp light and objects on the desk -------------------------
    p.glow(150, 842, 200, "#FFD98F", alpha=110, sigma=86)
    p.poly([(120, 842), (180, 842), (258, 900), (66, 900)], fill="#FFE2A3", alpha=34)
    # lamp
    p.rect(120, 890, 182, 904, fill="#C07F50", radius=7)
    p.rect(124, 890, 178, 895, fill="#E0A66E", radius=3, alpha=190)
    p.line([(151, 892), (151, 842)], fill="#B06E45", width=5.0)
    p.poly([(112, 780), (190, 780), (177, 842), (125, 842)], fill="#F3C272")
    p.poly([(112, 780), (151, 780), (151, 842), (125, 842)], fill="#F9D594", alpha=190)
    p.rect(122, 836, 180, 845, fill="#D48856", radius=4)
    p.rect(118, 776, 184, 786, fill="#DA9560", radius=5)
    p.ellipse(151, 843, 15, 6.5, fill="#FFF2C4", alpha=235)
    p.glow(151, 846, 46, "#FFE8B0", alpha=190, sigma=20)
    p.circle(182, 808, 2.6, fill="#E1AA6F")
    p.line([(182, 810), (182, 828)], fill="#C8854E", width=2.0)
    p.circle(182, 831, 3.4, fill="#F2C57A")

    # books
    p.rect(212, 886, 332, 904, fill="#3C7A7C", radius=4)
    p.rect(216, 889, 224, 901, fill="#EBCFA9", radius=2, alpha=200)
    p.rect(228, 870, 324, 887, fill="#D77B5D", radius=4)
    p.rect(232, 873, 240, 884, fill="#F5E3C8", radius=2, alpha=200)
    p.rect(246, 855, 312, 871, fill="#EFC37B", radius=4)
    p.rect(250, 858, 257, 868, fill="#A86B43", radius=2, alpha=180)
    p.star4(283, 863, 4.6, "#C76E54", alpha=210, inner=0.24)
    # mug and steam
    p.rect(372, 876, 408, 904, fill="#FBF1DD", radius=6)
    p.rect(372, 886, 408, 895, fill="#E08964", radius=2)
    p.arc(409, 890, 9, 9, -82, 82, fill="#FBF1DD", width=4.2)
    p.ellipse(390, 876, 18, 4.2, fill="#8E5A45")
    for sx0, sy0, sw in [(383, 870, 4), (397, 870, -4)]:
        curve = bezier((sx0, sy0), (sx0 + sw, sy0 - 10), (sx0 - sw, sy0 - 19),
                       (sx0 + sw * 0.4, sy0 - 30), n=18)
        p.line(curve, fill="#C6A27E", width=2.5, alpha=145)
    # little flower in a bud vase
    p.line([(450, 886), (450, 850)], fill="#5E8C77", width=2.8)
    draw_leaf(p, 450, 878, 472, 862, 6.5, "#7FAE94", vein="#4C8075")
    draw_leaf(p, 450, 872, 430, 858, 6.0, "#5E9483", vein="#3F746A")
    p.ellipse(450, 890, 12, 15, fill="#E7C292")
    p.ellipse(447, 886, 5, 8, fill="#F6E0BD", alpha=170)
    p.circle(450, 846, 9.0, fill="#EF9A78")
    for k in range(5):
        ang = math.radians(k * 72 - 90)
        p.circle(450 + math.cos(ang) * 9.5, 846 + math.sin(ang) * 9.5, 5.6, fill="#F2A989")
    p.circle(450, 846, 4.2, fill="#F4C775")

    # ---- tall floor plant on the right -----------------------------------
    stems = [
        ((832, 1172), (748, 958)),
        ((834, 1172), (800, 944)),
        ((836, 1172), (836, 916)),
        ((838, 1172), (884, 962)),
        ((840, 1172), (894, 1010)),
    ]
    leaf_colors = [("#3F7C78", "#2C6263"), ("#5E9483", "#3F746A"), ("#7FAE94", "#4C8075"),
                   ("#4E8A80", "#366F6A"), ("#6D9C88", "#4A7D70")]
    for (base, tip), (col, vein) in zip(stems, leaf_colors):
        curve = bezier(base, ((base[0] + tip[0]) / 2 + 6, (base[1] + tip[1]) / 2),
                       ((base[0] + tip[0]) / 2 + 10, (base[1] + tip[1]) / 2 + 30), tip, n=22)
        p.line(curve, fill=vein, width=4.0, alpha=235)
        draw_leaf(p, tip[0], tip[1],
                  tip[0] + (42 if tip[0] < 850 else 34), tip[1] + 58,
                  22, col, vein=vein)
        draw_leaf(p, tip[0], tip[1],
                  tip[0] - (36 if tip[0] > 800 else 26), tip[1] + 56,
                  20, col, alpha=235)
    # pot
    p.ellipse(830, 1282, 48, 9, fill="#6E3728", alpha=75)
    p.poly([(794, 1190), (868, 1190), (856, 1278), (806, 1278)], fill="#CB7055")
    p.poly([(794, 1190), (824, 1190), (818, 1278), (806, 1278)], fill="#DA8468", alpha=190)
    p.rect(788, 1174, 874, 1196, fill="#DB8667", radius=8)
    p.rect(794, 1174, 868, 1180, fill="#F0A281", radius=4, alpha=180)
    p.rect(803, 1220, 858, 1228, fill="#F4E2C6", radius=4, alpha=200)
    p.star4(830, 1249, 8.0, "#F4E2C6", alpha=200, inner=0.26)
    p.rect(812, 1260, 848, 1268, fill="#E7B878", radius=4, alpha=180)
    # a few small leaves tucked at the pot rim
    draw_leaf(p, 800, 1180, 764, 1140, 13, "#6D9C88", vein="#4A7D70")
    draw_leaf(p, 862, 1180, 894, 1140, 13, "#3F7C78", vein="#2C6263")
    draw_leaf(p, 838, 1180, 858, 1132, 13, "#8FB39A", vein="#5E9483")

    # ---- typography ------------------------------------------------------
    p.star4(312, 77, 4.2, C["coral_1"], alpha=215)
    p.star4(588, 77, 4.2, C["coral_1"], alpha=215)
    p.sans_text(450, 84, "CHAPTER THREE", 19, "#A96A52", anchor="c", tracking=4.6, alpha=245)
    p.serif_text(450, 178, "The Keeper's Light", 84, "#1D3442", anchor="c")
    p.cjk_text(450, 243, "守灯的人", 40, 540, "#C3654A", anchor="c", tracking=12)
    p.rect(394, 272, 432, 275.2, fill="#D09A6B", radius=1.5, alpha=185)
    p.star4(450, 273.5, 5.2, C["coral_1"], alpha=220, inner=0.24)
    p.rect(468, 272, 506, 275.2, fill="#D09A6B", radius=1.5, alpha=185)
    p.serif_text(450, 313, "She keeps one small flame awake,", 27, "#40545F",
                 italic=True, anchor="c")
    p.serif_text(450, 349, "so the dark has somewhere to rest.", 27, "#40545F",
                 italic=True, anchor="c")

    draw_footer(p, 3, 6, "#F9EBD5", alpha=220)
    p.assert_text_safe()
    return p


# ---------------------------------------------------------------------------
# Page 4 - "The Long Way Home" (the 900x2300 tall page)
# ---------------------------------------------------------------------------


def page_long() -> Page:
    p = Page(W, LONG_H, "#08162B")
    rng = random.Random(4404)
    horizon = 1140

    # ---- sky and sea, from first star to deep water ----------------------
    p.gradient(0, 0, W, horizon + 2, [
        (0.00, "#08162B"), (0.24, "#10263F"), (0.52, "#1A3853"),
        (0.78, "#2A5067"), (0.93, "#436E7C"), (1.00, "#5A8188"),
    ])
    p.gradient(0, horizon, W, LONG_H, [
        (0.00, "#2C5A6E"), (0.08, "#225168"), (0.18, "#1C495F"),
        (0.30, "#163F56"), (0.45, "#12364D"), (0.62, "#0F2F46"),
        (0.78, "#0C263D"), (0.90, "#091F34"), (1.00, "#071A2C"),
    ])

    # ---- stars in the upper sky ------------------------------------------
    for _ in range(150):
        x = rng.uniform(22, W - 22)
        y = rng.uniform(22, 1105)
        if x < 680 and y < 510:
            continue
        if math.hypot(x - 724, y - 232) < 106:
            continue
        p.circle(x, y, rng.uniform(0.6, 1.9), fill=C["cream_0"], alpha=rng.randint(90, 205))
    for x, y, r in [(654, 112, 8.4), (850, 330, 6.6), (592, 378, 4.8), (680, 500, 4.6),
                    (828, 540, 5.2), (124, 636, 6.4), (860, 700, 4.8), (762, 902, 5.0),
                    (516, 884, 4.6), (138, 866, 5.0), (826, 1042, 4.4), (432, 112, 4.6)]:
        p.sparkle(x, y, r, C["gold_0"], alpha=232)
    for _ in range(26):
        x = rng.uniform(40, 860)
        y = rng.uniform(560, 1090)
        p.circle(x, y, rng.uniform(0.6, 1.4), fill=C["gold_0"], alpha=rng.randint(45, 110))

    # ---- moon ------------------------------------------------------------
    mx, my, mr = 724, 232, 76
    p.glow(mx, my, 150, C["gold_1"], alpha=102, sigma=66)
    p.circle(mx, my, mr + 44, outline=C["gold_0"], width=1.8, alpha=34)
    p.circle(mx, my, mr + 28, outline=C["gold_0"], width=2.2, alpha=52)
    p.circle(mx, my, mr, fill="#F7E3B3")
    p.circle(mx - 12, my - 8, mr - 10, fill="#FBF0D0", alpha=120)
    for dx, dy, cr, ca in [(-22, -20, 14, 130), (24, 9, 10, 105), (-9, 27, 6.5, 100),
                           (33, -27, 5.5, 90), (-40, 14, 4.5, 85), (8, -44, 3.8, 80)]:
        p.circle(mx + dx, my + dy, cr, fill="#E8C58A", alpha=ca)
    p.arc(mx, my, mr - 5, mr - 5, 196, 258, fill="#FFF7DD", width=3.2, alpha=200)
    p.sparkle(mx + 76, my - 58, 6.8, C["gold_0"], alpha=225)

    # ---- lighthouse beams ------------------------------------------------
    beam_o = (292, 667)
    p.beam(*beam_o, -15.0, 9.5, 900, (255, 196, 116), 70, 0, steps=72, blur=7.0)
    p.beam(*beam_o, -6.0, 3.5, 840, (255, 223, 158), 74, 0, steps=64, blur=4.5)
    p.beam(*beam_o, 168.0, 194.0, 280, (255, 196, 116), 44, 0, steps=36, blur=6.0)
    for _ in range(20):
        t = rng.uniform(0.14, 0.92)
        ang = math.radians(rng.uniform(-10, 6))
        bx = beam_o[0] + math.cos(ang) * 820 * t
        by = beam_o[1] + math.sin(ang) * 820 * t
        p.circle(bx, by, rng.uniform(0.8, 2.1), fill="#FFF0C6", alpha=int(lerp(140, 30, t)))

    # ---- horizon waves ---------------------------------------------------
    p.wave_strip(1142, 4.5, 160, 0.3, 9, "#3E6B7D")
    p.wave_strip(1152, 5.5, 200, 1.6, 12, "#2E5D72")
    p.wave_line(1150, 4.5, 160, 0.3, C["teal_0"], 30, 870, width=2.2, alpha=65)
    p.wave_line(1160, 5.5, 200, 1.6, C["teal_0"], 110, 560, width=2.0, alpha=45)

    # ---- rocky islet, lighthouse and cottage -----------------------------
    rock = [(22, 1204), (44, 1166), (82, 1132), (130, 1110), (186, 1097), (244, 1092),
            (296, 1104), (360, 1112), (424, 1095), (492, 1089), (548, 1103), (592, 1128),
            (622, 1160), (644, 1190), (618, 1226), (530, 1244), (112, 1244), (52, 1222)]
    p.poly(rock, fill="#103045")
    p.poly([(60, 1160), (90, 1136), (134, 1116), (188, 1103), (244, 1097), (292, 1109),
            (296, 1140), (200, 1178), (110, 1212), (68, 1198)], fill="#1E4B62", alpha=195)
    p.poly([(306, 1118), (360, 1118), (424, 1101), (492, 1095), (548, 1109), (586, 1132),
            (590, 1162), (496, 1172), (360, 1162)], fill="#19445B", alpha=215)
    p.poly([(52, 1222), (618, 1226), (644, 1192), (620, 1230), (530, 1244), (112, 1244),
            (60, 1218)], fill="#0B263B", alpha=220)
    for gx, gy, gs, ga in [(82, 1140, 16, 230), (140, 1118, 14, 225), (206, 1102, 12, 215),
                            (240, 1108, 10, 200), (520, 1102, 13, 220), (574, 1124, 14, 225),
                            (616, 1152, 16, 220), (634, 1184, 12, 200), (62, 1180, 13, 210),
                            (470, 1112, 10, 190)]:
        draw_grass(p, gx, gy, gs, "#5C9C92", alpha=ga, blades=3)
    for fx, fy, fc in [(112, 1124, C["coral_0"]), (176, 1102, C["gold_0"]), (504, 1100, C["coral_0"]),
                       (554, 1122, C["gold_0"]), (600, 1148, C["coral_0"]), (74, 1160, C["gold_0"]),
                       (652, 1194, C["gold_0"])]:
        p.circle(fx, fy, 2.2, fill=fc, alpha=235)

    draw_lighthouse(p, 292, 1118, 560, 84, LIGHTHOUSE_NIGHT, bands=6, glow_strength=1.0)
    p.sparkle(292, 667, 11, "#FFF2C6", alpha=220)
    draw_cottage(p, 446, 1110, 148, 102, 68, LIGHTHOUSE_NIGHT, lit=True, smoke=True)
    for sx, sy, sr in [(492, 1140, 8.5), (524, 1160, 7.5), (548, 1180, 6.5), (574, 1196, 5.5)]:
        p.ellipse(sx, sy, sr * 1.6, sr * 0.55, fill=C["cream_2"], alpha=95)

    # ---- foreground wave ribbons -----------------------------------------
    p.wave_strip(1178, 8, 230, 0.5, 18, "#1F4A60")
    p.wave_line(1188, 7, 230, 0.5, C["teal_0"], 34, 640, width=2.2, alpha=52)
    p.wave_strip(1212, 10, 260, 1.6, 22, "#1A4058")
    p.wave_strip(1252, 11, 300, 2.7, 26, "#163B52")
    p.wave_line(1262, 9, 300, 2.7, C["teal_0"], 60, 880, width=2.2, alpha=44)
    p.wave_strip(1300, 9, 260, 0.7, 28, "#13374D", alpha=240)
    p.wave_line(1310, 8, 260, 0.7, C["teal_0"], 100, 770, width=2.0, alpha=36)

    # ---- moon glitter, sailboat and foam ---------------------------------
    draw_moon_reflection(p, 724, 1186, 1352, C["gold_1"], alpha_start=150, alpha_end=10,
                         width_max=158, width_min=28)
    draw_sailboat(p, 716, 1208, scale=0.9, lantern_alpha=165)
    for cx, cy, r, a in [(124, 1192, 15, 95), (548, 1206, 13, 88), (300, 1224, 12, 80),
                          (840, 1268, 14, 82), (160, 1278, 12, 66), (600, 1310, 11, 58)]:
        p.arc(cx, cy, r, r * 0.62, 192, 322, fill=C["cream_1"], width=2.4, alpha=a)
    for gx, gy, gr, ga in [(110, 1240, 2.0, 120), (470, 1238, 2.2, 100), (850, 1216, 2.2, 130),
                           (360, 1296, 1.9, 90), (792, 1322, 1.9, 80)]:
        p.circle(gx, gy, gr, fill=C["gold_0"], alpha=ga)

    # ---- shafts of light reaching down into the sea ----------------------
    p.beam(230, 1245, 76, 89, 720, (158, 214, 206), 30, 0, steps=36, blur=16)
    p.beam(420, 1245, 82, 96, 770, (158, 214, 206), 28, 0, steps=36, blur=16)
    p.beam(624, 1245, 83, 97, 720, (158, 214, 206), 26, 0, steps=36, blur=16)
    p.beam(792, 1245, 78, 90, 670, (158, 214, 206), 26, 0, steps=36, blur=16)

    # ---- mid-page verse --------------------------------------------------
    p.serif_text(450, 1372, "the long way home is made of small lights.", 35, "#F3E3C9",
                 italic=True, anchor="c", alpha=238)
    p.cjk_text(450, 1420, "回家的长路，由一盏盏小灯组成。", 26, 470, "#EBC68F",
               anchor="c", tracking=4, alpha=235)

    # ---- glow behind the whale -------------------------------------------
    p.glow(438, 1672, 430, "#4F9AA2", alpha=54, sigma=185)

    # ---- the great whale (facing left, carrying a little constellation) ---
    whale_segs = [
        ((132, 1712), (128, 1640), (184, 1562), (314, 1538)),
        ((314, 1538), (432, 1518), (566, 1548), (660, 1620)),
        ((660, 1620), (706, 1590), (754, 1560), (802, 1522)),
        ((802, 1522), (840, 1548), (840, 1586), (798, 1612)),
        ((798, 1612), (784, 1622), (772, 1630), (762, 1638)),
        ((762, 1638), (794, 1664), (814, 1708), (782, 1738)),
        ((782, 1738), (744, 1712), (704, 1700), (654, 1716)),
        ((654, 1716), (640, 1798), (548, 1840), (420, 1842)),
        ((420, 1842), (272, 1844), (158, 1800), (132, 1712)),
    ]
    whale_outline = bezier_chain(*whale_segs, n=26)
    whale_mask = polygon_mask(W, LONG_H, whale_outline)

    detail = Page(W, LONG_H, "#0C233A")
    # soft rim light along the back
    detail.ellipse(420, 1598, 258, 70, fill="#1A3F58", alpha=110)
    detail.line(bezier((192, 1624), (252, 1568), (392, 1532), (540, 1554), n=30),
                fill="#3D748A", width=5.0, alpha=110)
    # lighter belly and throat pleats
    detail.ellipse(432, 1842, 280, 84, fill="#1D4A64", alpha=210)
    detail.ellipse(426, 1856, 240, 58, fill="#275B73", alpha=95)
    for k in range(4):
        yb = 1794 + k * 13
        curve = bezier((250 + k * 10, yb - 4), (340, yb + 26), (500, yb + 30),
                       (606 - k * 12, yb + 2), n=24)
        detail.line(curve, fill="#4B889C", width=3.6, alpha=118)
    # constellation of stars on the whale's back
    con = [(318, 1614), (386, 1584), (452, 1606), (524, 1630), (582, 1670)]
    detail.line(con, fill="#E9C77F", width=1.9, alpha=105)
    for i, (x, y) in enumerate(con):
        detail.sparkle(x, y, 6.2 if i == 0 else 4.8, "#F8E7BE", alpha=225)
    for x, y, r, a in [(238, 1656, 3.6, 205), (290, 1690, 2.8, 170), (350, 1698, 2.6, 160),
                        (480, 1696, 3.0, 180), (562, 1608, 3.2, 190), (612, 1726, 3.0, 175),
                        (430, 1668, 2.4, 150), (268, 1738, 2.2, 140), (706, 1602, 3.4, 185),
                        (744, 1584, 2.4, 160), (800, 1574, 2.6, 170), (806, 1700, 2.4, 150)]:
        detail.circle(x, y, r, fill="#F6E3BC", alpha=a)
    p.paste_masked_rgb(detail, whale_mask)

    # pectoral fin sweeping down from the whale's side
    fin = bezier((300, 1728), (330, 1792), (394, 1862), (468, 1898), n=26) + \
        bezier((468, 1898), (452, 1838), (410, 1774), (380, 1716), n=26)[1:]
    p.poly(fin, fill="#123852")
    p.line(bezier((306, 1740), (340, 1806), (400, 1868), (458, 1894), n=24),
           fill="#3D7890", width=4.0, alpha=125)
    for dx, dy, dr in [(444, 1868, 2.4), (458, 1880, 2.0), (432, 1852, 1.8)]:
        p.circle(dx, dy, dr, fill="#F5E3BC", alpha=190)

    # face: a closed eye, a coral cheek and a small smile
    p.line(bezier((206, 1690), (218, 1707), (240, 1707), (253, 1692), n=22),
           fill="#F5E4C6", width=5.0, alpha=240)
    p.circle(190, 1717, 7.5, fill="#E79A7C", alpha=160)
    p.line(bezier((136, 1736), (152, 1750), (174, 1755), (190, 1749), n=20),
           fill="#4A8296", width=3.8, alpha=195)
    p.line(bezier((190, 1749), (197, 1746), (202, 1740), (204, 1734), n=12),
           fill="#4A8296", width=3.4, alpha=185)

    # bubbles rising from the blowhole
    for bx, by, br, ba in [(298, 1508, 7.5, 185), (280, 1486, 4.6, 160), (304, 1466, 10.5, 190),
                            (272, 1450, 4.0, 145), (324, 1492, 3.6, 150), (346, 1474, 5.0, 140)]:
        p.circle(bx, by, br, fill="#9CD3CC", alpha=28)
        p.circle(bx, by, br, outline="#BFE3DC", width=2.4, alpha=ba)
    p.sparkle(304, 1466, 4.8, "#F8E2A4", alpha=220)
    for bx, by, br, ba in [(376, 1564, 3.0, 90), (420, 1488, 4.2, 100), (676, 1478, 3.4, 95),
                           (708, 1806, 4.6, 100), (720, 1784, 2.6, 90), (160, 1480, 3.0, 85),
                           (200, 1470, 2.2, 75)]:
        p.circle(bx, by, br, outline="#A6D6CF", width=2.0, alpha=ba)

    # small fish companions
    draw_fish(p, 104, 1518, 11.5, "#E9BD76", alpha=205)
    draw_fish(p, 134, 1542, 8.6, "#F0CD8C", alpha=190)
    draw_fish(p, 86, 1550, 7.0, "#DCA76A", alpha=175)
    draw_fish(p, 164, 1566, 6.4, "#EBC88B", alpha=165)
    draw_fish(p, 770, 1810, 10.0, "#E8A184", alpha=195, facing="right")
    draw_fish(p, 802, 1834, 7.4, "#F0BA9E", alpha=175, facing="right")
    draw_fish(p, 746, 1806, 6.2, "#E8A184", alpha=160, facing="right")

    # ---- kelp forest at the edges of the sea floor -----------------------
    draw_kelp(p, 80, 2104, 206, "#2F6E6C", "#3F857E", alpha=215, sway=16, leaves=4)
    draw_kelp(p, 128, 2108, 162, "#3C7A73", "#54958A", alpha=205, sway=14, leaves=4)
    draw_kelp(p, 52, 2108, 130, "#275C62", "#33777A", alpha=200, sway=12, leaves=3)
    draw_kelp(p, 824, 2106, 200, "#2F6E6C", "#3F857E", alpha=215, sway=-18, leaves=4)
    draw_kelp(p, 858, 2110, 152, "#3C7A73", "#54958A", alpha=205, sway=-14, leaves=4)
    draw_kelp(p, 776, 2110, 118, "#275C62", "#33777A", alpha=200, sway=-12, leaves=3)

    # ---- sea floor -------------------------------------------------------
    p.wave_band(2078, 16, 430, 0.5, "#0B2439")
    p.wave_line(2090, 12, 430, 0.5, "#1E4C61", 60, 840, width=2.6, alpha=75)
    p.wave_band(2132, 20, 360, 1.8, "#091F33")
    p.wave_line(2148, 15, 360, 1.8, "#173F55", 90, 820, width=2.4, alpha=62)
    p.wave_band(2190, 14, 310, 0.4, "#07192B")
    for rx0, ry0, rw, rh, rc, ra in [(148, 2076, 54, 18, "#14354B", 220), (710, 2072, 64, 20, "#14354B", 220),
                                      (226, 2106, 30, 11, "#1A4055", 200), (656, 2110, 26, 10, "#1A4055", 190)]:
        p.ellipse(rx0, ry0, rw, rh, fill=rc, alpha=ra)
        p.arc(rx0, ry0, rw * 0.8, rh * 0.8, 200, 330, fill="#2E6070", width=3.0, alpha=120)

    # ---- the little star resting at the bottom of the sea ----------------
    p.glow(450, 1998, 156, "#F5D18B", alpha=104, sigma=66)
    p.circle(450, 1992, 84, outline="#F1CF8C", width=1.8, alpha=40)
    p.circle(450, 1992, 58, outline="#F1CF8C", width=2.0, alpha=58)
    # star trail from the whale's fin
    for tx, ty, tr, ta in [(520, 1894, 2.8, 150), (538, 1918, 2.3, 130), (528, 1942, 2.0, 110),
                           (498, 1960, 2.2, 95)]:
        p.star4(tx, ty, tr, "#F4D592", alpha=ta, inner=0.24)
    # nest rock
    p.ellipse(450, 2030, 98, 24, fill="#0A2237")
    p.arc(450, 2028, 88, 19, 196, 332, fill="#23516A", width=3.4, alpha=150)
    p.ellipse(402, 2032, 22, 7, fill="#12344B", alpha=220)
    p.ellipse(500, 2034, 18, 6, fill="#12344B", alpha=220)
    # coral sprigs around the star
    for bx, by, ang, ln, col in [(386, 2018, -105, 34, "#D97E63"), (396, 2022, -75, 28, "#E89B7E"),
                                  (514, 2020, -78, 32, "#D97E63"), (504, 2024, -108, 26, "#E89B7E")]:
        a = math.radians(ang)
        tx, ty = bx + math.cos(a) * ln, by + math.sin(a) * ln
        p.line([(bx, by), (tx, ty)], fill=col, width=4.2)
        p.circle(tx, ty, 4.4, fill=col)
        p.circle(bx + math.cos(a) * ln * 0.55 + 6, by + math.sin(a) * ln * 0.55, 3.2, fill=col, alpha=220)
    # the star itself
    p.star4(450, 1992, 37, "#F8DF9E", alpha=245, inner=0.30)
    p.star4(450, 1992, 24, "#FFF0C2", alpha=255, inner=0.34)
    p.circle(450, 1992, 9, fill="#FFF9E6")
    p.glow(450, 1992, 44, "#FFF1C9", alpha=130, sigma=20)
    for sx, sy, sr in [(392, 1958, 5.2), (508, 1964, 4.6), (506, 2028, 3.6), (404, 2024, 4.0),
                        (470, 1938, 3.4), (544, 1998, 3.0), (360, 1990, 3.2)]:
        p.sparkle(sx, sy, sr, C["gold_0"], alpha=225)

    # ---- closing lines and footer ----------------------------------------
    p.serif_text(450, 2122, "and every light finds its way home.", 40, "#F6E8CF",
                 italic=True, anchor="c", alpha=240)
    p.cjk_text(450, 2178, "每一盏小灯，都会找到回家的路。", 27, 470, "#EEC98E",
               anchor="c", tracking=4, alpha=232)
    draw_footer(p, 4, 6, "#EAD7B8", alpha=205, y=LONG_H - 38)

    # ---- title block -----------------------------------------------------
    p.sans_text(80, 84, "CHAPTER FOUR · A TALL PAGE", 19, "#EBCB93", tracking=4.2, alpha=240)
    p.star4(80 - 22, 77, 4.4, "#EBCB93", alpha=205)
    p.serif_text(72, 196, "The Long", 104, "#F8ECD8", italic=True)
    p.serif_text(68, 304, "Way Home", 104, "#F8ECD8")
    p.rect(82, 344, 138, 348.4, fill=C["coral_0"], radius=2.2)
    p.cjk_text(82, 402, "慢慢回家", 48, 520, "#F0CC92", tracking=16)
    p.serif_text(82, 462, "Some journeys take their time.", 29, "#EAD9BE",
                 italic=True, alpha=235)

    p.assert_text_safe()
    return p


# ---------------------------------------------------------------------------
# Page 5 - "The Whale's Song" (twilight at the surface)
# ---------------------------------------------------------------------------


def page_song() -> Page:
    p = Page(W, H, "#241F3F")
    rng = random.Random(5505)
    horizon = 824

    # ---- twilight sky and darkening sea ----------------------------------
    p.gradient(0, 0, W, horizon + 2, [
        (0.00, "#221D3D"), (0.22, "#3B2D53"), (0.45, "#5D3F61"),
        (0.64, "#8A5368"), (0.80, "#BC7074"), (0.92, "#E2967E"), (1.00, "#F0B088"),
    ])
    p.gradient(0, horizon, W, H, [
        (0.00, "#B77C7C"), (0.06, "#8A6377"), (0.13, "#55506C"),
        (0.22, "#34445F"), (0.35, "#273956"), (0.55, "#1D304B"),
        (0.78, "#172840"), (1.00, "#102137"),
    ])
    p.glow(442, 824, 290, "#FFC899", alpha=78, sigma=78)

    # ---- stars -----------------------------------------------------------
    for _ in range(86):
        x = rng.uniform(20, W - 20)
        y = rng.uniform(20, 720)
        if x < 690 and y < 360:
            continue
        if math.hypot(x - 802, y - 140) < 62:
            continue
        p.circle(x, y, rng.uniform(0.6, 1.8), fill=C["cream_0"], alpha=rng.randint(80, 200))
    for x, y, r in [(648, 102, 7.6), (852, 302, 6.0), (598, 388, 4.8), (868, 442, 4.6),
                    (124, 366, 5.2), (64, 532, 4.6), (704, 476, 4.2), (572, 508, 4.0),
                    (844, 592, 3.8)]:
        p.sparkle(x, y, r, C["gold_0"], alpha=230)
    for _ in range(18):
        x = rng.uniform(40, 860)
        y = rng.uniform(390, 740)
        p.circle(x, y, rng.uniform(0.6, 1.3), fill=C["gold_0"], alpha=rng.randint(45, 110))

    # crescent moon
    p.glow(802, 140, 72, C["gold_1"], alpha=95, sigma=32)
    p.circle(802, 140, 28, outline=C["gold_0"], width=1.8, alpha=46)
    p.circle(802, 140, 27, fill="#F7DDA2")
    p.circle(814, 131, 26.5, fill="#362A4E")
    p.sparkle(754, 108, 5.6, C["gold_0"], alpha=225)
    p.sparkle(846, 188, 3.8, C["gold_0"], alpha=195)

    # thin high clouds
    for x0, y0, x1, y1, col, a in [
        (96, 762, 268, 775, "#E6A48F", 82), (132, 748, 212, 760, "#EDB49C", 64),
        (614, 744, 764, 756, "#E6A48F", 74), (668, 731, 730, 742, "#EDB49C", 56),
        (772, 782, 880, 793, "#F0B69E", 70),
    ]:
        p.rect(x0, y0, x1, y1, fill=col, radius=(y1 - y0) / 2, alpha=a)

    # ---- horizon: far waves, tiny boat, first reflection ----------------
    p.wave_line(825, 2.6, 150, 0.3, "#FFE0B8", 24, 876, width=2.4, alpha=135)
    p.wave_strip(830, 4, 190, 0.6, 9, "#C3897E")
    p.wave_strip(843, 5, 210, 1.7, 12, "#8A6377")
    p.wave_line(850, 4, 210, 1.7, "#F3C4A6", 100, 800, width=2.0, alpha=62)
    # tiny distant boat, barely there
    p.poly([(244, 836), (244, 854), (260, 854)], fill="#3B3550", alpha=215)
    p.poly([(240, 844), (240, 854), (226, 854)], fill="#3B3550", alpha=195)
    p.line([(222, 856), (264, 855)], fill="#2F2B47", width=3.2, alpha=225)
    p.line([(244, 830), (244, 854)], fill="#3B3550", width=1.8, alpha=205)
    draw_moon_reflection(p, 448, 836, 918, "#F6C59E", alpha_start=95, alpha_end=12,
                         width_max=156, width_min=72)

    # ---- the surfacing whale (facing right toward the little boat) --------
    base_segs = [
        ((132, 1712), (128, 1640), (184, 1562), (314, 1538)),
        ((314, 1538), (432, 1518), (566, 1548), (660, 1620)),
        ((660, 1620), (706, 1590), (754, 1560), (802, 1522)),
        ((802, 1522), (840, 1548), (840, 1586), (798, 1612)),
        ((798, 1612), (784, 1622), (772, 1630), (762, 1638)),
        ((762, 1638), (794, 1664), (814, 1708), (782, 1738)),
        ((782, 1738), (744, 1712), (704, 1700), (654, 1716)),
        ((654, 1716), (640, 1798), (548, 1840), (420, 1842)),
        ((420, 1842), (272, 1844), (158, 1800), (132, 1712)),
    ]

    def tw(pt: tuple[float, float]) -> tuple[float, float]:
        return (380 + (450 - pt[0]) * 0.78, 970 + (pt[1] - 1700) * 0.82)

    segs = [tuple(tw(pt) for pt in seg) for seg in base_segs]
    outline = bezier_chain(*segs, n=26)
    wm = polygon_mask(W, H, outline)

    det = Page(W, H, "#15253D")
    det.ellipse(480, 876, 82, 44, fill="#233A57", alpha=95)
    det.line(bezier((220, 906), (272, 862), (390, 828), (500, 842), n=30),
             fill="#445A79", width=5.0, alpha=115)
    det.line(bezier((252, 888), (330, 846), (430, 834), (506, 850), n=30),
             fill="#C58D86", width=3.0, alpha=100)
    con = [(248, 884), (312, 862), (380, 850), (448, 850), (510, 864)]
    det.line(con, fill="#EBCB86", width=1.9, alpha=108)
    for i, (x, y) in enumerate(con):
        det.sparkle(x, y, 6.4 if i == 2 else 4.8, "#F9E8BF", alpha=225)
    for x, y, r, a in [(118, 842, 4.0, 205), (94, 872, 2.8, 170), (136, 902, 3.2, 185),
                        (150, 940, 2.6, 165), (116, 974, 2.4, 150), (286, 912, 2.4, 150),
                        (344, 894, 2.6, 160), (478, 878, 2.6, 155), (540, 886, 2.8, 170),
                        (580, 936, 2.4, 150), (200, 932, 2.2, 140)]:
        det.circle(x, y, r, fill="#F7E4C0", alpha=a)
    # hide the submerged part of the whale behind the foreground waterline
    water_mask = Image.new("L", (W * SS, H * SS), 255)
    water_poly = wave_pts(988, 9, 230, 0.3, -24, W + 24, 5) + \
        [(W + 24, H + 24), (-24, H + 24)]
    ImageDraw.Draw(water_mask).polygon([(x * SS, y * SS) for x, y in water_poly], fill=0)
    p.paste_masked_rgb(det, ImageChops.multiply(wm, water_mask))

    # face: closed eye, coral cheek, gentle smile
    p.line(bezier((550, 900), (558, 912), (573, 913), (583, 901), n=20),
           fill="#F8E7CF", width=4.8, alpha=240)
    p.circle(592, 927, 7.2, fill="#E89A7E", alpha=175)
    p.line(bezier((622, 948), (606, 962), (584, 969), (568, 962), n=20),
           fill="#7BA1B1", width=3.6, alpha=200)
    p.line(bezier((568, 962), (563, 958), (561, 953), (562, 947), n=12),
           fill="#7BA1B1", width=3.2, alpha=185)
    # blowhole
    p.arc(488, 844, 14, 5, 190, 350, fill="#3B5877", width=3.4, alpha=210)

    # ---- layered waves in front of the whale -----------------------------
    p.wave_strip(984, 9, 230, 0.3, 18, "#2C405F")
    p.wave_strip(1006, 11, 260, 1.4, 22, "#243754")
    p.wave_line(996, 8, 230, 0.3, "#E9C2B3", 40, 860, width=2.2, alpha=62)
    p.wave_strip(1048, 13, 280, 2.6, 26, "#1D304B")
    p.wave_line(1059, 10, 280, 2.6, "#E9C2B3", 80, 500, width=2.2, alpha=48)
    p.wave_line(1061, 10, 280, 2.6, "#E9C2B3", 590, 870, width=2.2, alpha=44)
    p.wave_strip(1100, 12, 300, 0.7, 28, "#192A43")
    p.wave_line(1110, 10, 300, 0.7, "#D8B3B0", 20, 380, width=2.2, alpha=42)
    p.wave_strip(1160, 14, 320, 1.9, 30, "#15243B")
    p.wave_line(1172, 11, 320, 1.9, "#D8B3B0", 430, 880, width=2.2, alpha=38)
    p.wave_strip(1224, 12, 280, 0.2, 34, "#112035")
    p.wave_band(1284, 10, 260, 1.1, "#0D1A2E")
    p.wave_line(1294, 8, 260, 1.1, "#C9A8B2", 60, 500, width=2.0, alpha=32)

    # ripples spreading from the whale
    for rx, ry, a in [(302, 20, 56), (366, 29, 42), (436, 39, 28)]:
        p.ellipse(382, 1002, rx, ry, outline="#F5D3BA", width=2.6, alpha=a)
    # foam curls along the waterline
    for cx, cy, r, a in [(150, 996, 15, 105), (236, 1010, 12, 95), (468, 1006, 14, 105),
                          (606, 998, 13, 100), (336, 1044, 12, 80), (700, 1042, 12, 78),
                          (112, 1080, 12, 68)]:
        p.arc(cx, cy, r, r * 0.62, 192, 322, fill="#F8DFC7", width=2.6, alpha=a)

    # ---- the little listening boat ---------------------------------------
    draw_sailboat(p, 794, 988, scale=0.68, lantern_alpha=170,
                  reflection_color="#F4CA8B")

    # ---- the song: a spout of stars and a few drifting notes -------------
    def stream(p0, p1, p2, p3, r0: float, r1: float, n: int = 13) -> None:
        for i in range(n):
            t = i / (n - 1)
            x = (1 - t) ** 3 * p0[0] + 3 * (1 - t) ** 2 * t * p1[0] + 3 * (1 - t) * t * t * p2[0] + t**3 * p3[0]
            y = (1 - t) ** 3 * p0[1] + 3 * (1 - t) ** 2 * t * p1[1] + 3 * (1 - t) * t * t * p2[1] + t**3 * p3[1]
            rr = lerp(r0, r1, t)
            p.circle(x, y, rr, fill="#F5DFC2", alpha=int(lerp(185, 70, t)))

    stream((484, 842), (464, 780), (430, 720), (420, 668), 8.0, 3.0)
    stream((490, 842), (480, 760), (494, 680), (494, 612), 8.5, 3.0)
    stream((496, 842), (528, 782), (558, 722), (574, 660), 8.0, 3.0)

    for sx, sy, sr, sa in [(420, 660, 8.0, 240), (494, 600, 9.0, 240), (578, 650, 7.6, 235),
                            (456, 606, 4.8, 220), (536, 640, 5.2, 220), (394, 704, 4.2, 200),
                            (604, 704, 4.4, 205), (470, 566, 3.6, 190), (552, 592, 4.0, 200),
                            (620, 662, 3.2, 180), (386, 748, 3.0, 180), (530, 716, 3.2, 180)]:
        p.sparkle(sx, sy, sr, C["gold_0"] if sa > 205 else "#F8E7C2", alpha=sa)
    for dx, dy, dr, da in [(448, 722, 2.6, 180), (520, 764, 3.0, 170), (410, 690, 2.4, 160),
                            (552, 676, 2.8, 170), (478, 648, 2.4, 160), (600, 624, 2.2, 150),
                            (370, 670, 2.4, 150), (536, 550, 2.6, 150), (428, 580, 2.2, 150)]:
        p.circle(dx, dy, dr, fill=C["gold_0"], alpha=da)

    draw_note(p, 610, 610, 0.78, "#F8D99F", alpha=225)
    draw_note(p, 574, 540, 0.88, "#F6CE8D", alpha=215)
    draw_note(p, 446, 520, 0.70, "#F3C4A0", alpha=205)
    # small sound arcs beside the notes
    p.arc(700, 562, 26, 26, 300, 420, fill="#F6D7A8", width=2.6, alpha=120)
    p.arc(700, 562, 40, 40, 300, 420, fill="#F6D7A8", width=2.4, alpha=80)
    p.arc(498, 490, 24, 24, 200, 320, fill="#F6D7A8", width=2.6, alpha=110)

    # a few far glints on the water
    for gx, gy, gr, ga in [(126, 1120, 2.0, 105), (710, 1158, 2.2, 95), (252, 1200, 1.8, 85),
                           (846, 1136, 2.0, 95), (496, 1232, 1.8, 80)]:
        p.circle(gx, gy, gr, fill=C["gold_0"], alpha=ga)

    # ---- typography ------------------------------------------------------
    p.star4(60, 77, 4.4, C["gold_0"], alpha=215)
    p.sans_text(80, 84, "CHAPTER FIVE", 19, "#F0C991", tracking=4.6, alpha=242)
    p.serif_text(74, 190, "The Whale's Song", 84, "#FBEFD8", italic=True)
    p.cjk_text(80, 250, "鲸鱼之歌", 42, 540, "#F4CC8B", tracking=12)
    p.serif_text(80, 308, "Low and slow, like a heartbeat under the sea.", 28,
                 "#F7E2CC", italic=True, alpha=238)

    draw_footer(p, 5, 6, "#F3DFC8", alpha=210)
    p.assert_text_safe()
    return p


# ---------------------------------------------------------------------------
# Page 6 - "Good Morning, Little Light" (sunrise finale)
# ---------------------------------------------------------------------------


def page_dawn() -> Page:
    p = Page(W, H, "#FDF4E2")
    rng = random.Random(6606)
    horizon = 928

    # ---- sunrise sky ------------------------------------------------------
    p.gradient(0, 0, W, horizon + 2, [
        (0.00, "#FDF5E4"), (0.20, "#FBE9CD"), (0.42, "#F9D7B0"),
        (0.62, "#F7C197"), (0.80, "#F3A980"), (0.93, "#EF9672"), (1.00, "#EA8868"),
    ])

    # ---- sunrise glow, rays, halo rings and sun disc ----------------------
    sun_x, sun_y = 415, 942
    p.glow(sun_x, sun_y, 286, "#FFE7B6", alpha=128, sigma=104)
    for a0, a1 in [(-157, -148), (-138, -128), (-118, -107), (-98, -87),
                   (-78, -67), (-58, -47), (-38, -28), (-171, -165), (-15, -9)]:
        p.beam(sun_x, sun_y, a0, a1, 446, (255, 246, 214), 58, 0, steps=26, blur=11)
    for rr, wd, al in [(224, 2.2, 88), (294, 2.2, 58), (368, 2.0, 34)]:
        p.circle(sun_x, sun_y, rr, outline="#FFF1D0", width=wd, alpha=al)
    p.circle(sun_x, sun_y, 158, fill="#F9C179")
    p.circle(sun_x, sun_y, 146, fill="#FCD18A")
    p.circle(sun_x, sun_y, 124, fill="#FFE0A0")
    p.circle(sun_x, sun_y - 4, 96, fill="#FFF0C4", alpha=155)
    p.arc(sun_x, sun_y, 158, 158, 190, 290, fill="#FFF6DC", width=3.6, alpha=185)
    p.sparkle(230, 760, 6.4, "#FFF3D2", alpha=225)
    p.sparkle(636, 782, 5.0, "#FFF3D2", alpha=205)

    # ---- soft clouds and morning gulls -------------------------------------
    for x0, y0, x1, y1, col, al in [
        (82, 612, 254, 632, "#FFF5E3", 188), (112, 590, 202, 614, "#FFF5E3", 178),
        (98, 632, 240, 638, "#EFC09F", 100),
        (646, 592, 822, 612, "#FFF5E3", 182), (688, 570, 770, 596, "#FFF5E3", 172),
        (662, 612, 808, 618, "#EFC09F", 92),
        (72, 762, 190, 776, "#FFF0DA", 160), (92, 750, 146, 764, "#FFF0DA", 140),
    ]:
        p.rect(x0, y0, x1, y1, fill=col, radius=(y1 - y0) / 2, alpha=al)
    for bx, by, bs, ba in [(606, 518, 15, 205), (652, 484, 12, 190), (706, 526, 14, 200),
                            (762, 470, 11, 180), (550, 556, 10, 175), (824, 506, 8, 160)]:
        draw_bird(p, bx, by, bs, "#3C4A5B", width=3.0, alpha=ba)

    # ---- sea --------------------------------------------------------------
    p.gradient(0, horizon, W, H, [
        (0.00, "#5C9A98"), (0.10, "#458289"), (0.28, "#2F6A76"),
        (0.52, "#235566"), (0.78, "#1A4357"), (1.00, "#123348"),
    ])
    p.glow(420, 934, 250, "#FFD590", alpha=112, sigma=66)
    p.wave_line(929, 3.2, 160, 0.4, "#FFE4AE", 18, 880, width=2.8, alpha=165)
    p.wave_strip(934, 5, 170, 0.2, 8, "#6EA8A1", alpha=235)
    p.wave_strip(954, 7, 220, 1.3, 14, "#4C898D")
    p.wave_strip(986, 9, 260, 2.5, 18, "#36737D")
    p.wave_line(944, 5, 220, 1.3, "#FBE2B6", 80, 540, width=2.0, alpha=80)
    p.wave_line(994, 8, 260, 2.5, "#FBE2B6", 560, 880, width=2.0, alpha=70)

    # a whale's tail waving goodbye on the horizon
    draw_leaf(p, 618, 914, 580, 872, 11, "#1B4658", vein="#123B4D")
    draw_leaf(p, 618, 914, 662, 868, 11, "#1B4658", vein="#123B4D")
    p.poly([(608, 934), (626, 934), (623, 906), (614, 906)], fill="#1B4658")
    p.arc(584, 936, 18, 5, 195, 340, fill="#FBE6C2", width=2.4, alpha=140)
    p.arc(650, 935, 17, 5, 200, 345, fill="#FBE6C2", width=2.4, alpha=140)
    for dx, dy, dr in [(600, 860, 2.2), (642, 856, 2.0), (618, 846, 1.8), (572, 882, 1.6)]:
        p.circle(dx, dy, dr, fill="#FBE6C2", alpha=185)

    # ---- lighthouse island at the right -----------------------------------
    rock = [(598, 1116), (612, 1082), (640, 1056), (676, 1040), (716, 1032), (758, 1030),
            (800, 1038), (838, 1058), (864, 1086), (880, 1118), (856, 1148), (644, 1148),
            (612, 1134)]
    p.poly(rock, fill="#1C4658")
    p.poly([(612, 1082), (640, 1058), (676, 1042), (716, 1036), (742, 1050), (720, 1090),
            (646, 1120), (610, 1108)], fill="#2F6573", alpha=190)
    p.poly([(760, 1032), (800, 1040), (838, 1060), (862, 1088), (878, 1118), (858, 1136),
            (780, 1120), (742, 1070)], fill="#153A4D", alpha=210)
    for gx, gy, gs, ga in [(622, 1082, 13, 225), (666, 1052, 12, 220), (840, 1066, 12, 215),
                            (862, 1096, 13, 210), (614, 1116, 12, 205), (886, 1124, 11, 195)]:
        draw_grass(p, gx, gy, gs, "#7FAE94", alpha=ga, blades=3)
    for fx, fy, fc in [(648, 1070, "#F2A47F"), (680, 1046, "#F8DD9B"), (830, 1076, "#F2A47F"),
                       (852, 1112, "#F8DD9B"), (636, 1110, "#F8DD9B")]:
        p.circle(fx, fy, 2.2, fill=fc, alpha=235)

    # lighthouse palette for sunrise: a warm dark silhouette with coral bands
    sunrise_palette = {
        "body": "#2E4356",
        "band": "#C47660",
        "shade": "#182B3D",
        "shade_alpha": 55,
        "trim": "#1B2F42",
        "trim_light": "#4A6376",
        "glass": "#FFD98A",
        "door": "#192C3E",
        "roof": "#24384B",
        "roof_light": "#3B5569",
        "roof_dark": "#182A3B",
        "finial": "#F2C77C",
    }
    p.beam(728, 819, 171.0, 193.0, 400, (255, 230, 184), 50, 0, steps=36, blur=6.0)
    p.beam(728, 819, -7.0, 8.0, 200, (255, 230, 184), 34, 0, steps=24, blur=5.0)
    draw_lighthouse(p, 728, 1042, 268, 42, sunrise_palette, bands=6, glow_strength=1.05)
    p.sparkle(728, 819, 9.0, "#FFF2C6", alpha=225)
    draw_cottage(p, 648, 1050, 84, 58, 40, LIGHTHOUSE_DAWN, lit=True, smoke=True)
    for sx, sy, sr in [(678, 1066, 5.6), (700, 1080, 4.8), (720, 1096, 4.0)]:
        p.ellipse(sx, sy, sr * 1.6, sr * 0.55, fill="#F4E2C6", alpha=105)

    # ---- foreground wave ribbons ------------------------------------------
    p.wave_strip(1088, 11, 280, 0.8, 22, "#28606F")
    p.wave_line(1099, 9, 280, 0.8, "#FBE2B6", 40, 620, width=2.2, alpha=70)
    p.wave_strip(1130, 12, 300, 1.9, 26, "#1F505F")
    p.wave_line(1142, 10, 300, 1.9, "#FBE2B6", 420, 880, width=2.2, alpha=60)
    p.wave_strip(1188, 12, 310, 0.3, 28, "#194455")
    p.wave_line(1198, 10, 310, 0.3, "#FBE2B6", 60, 480, width=2.2, alpha=52)
    p.wave_strip(1245, 11, 280, 1.4, 30, "#14394C")
    p.wave_line(1256, 9, 280, 1.4, "#FBE2B6", 520, 880, width=2.2, alpha=46)
    p.wave_band(1296, 9, 260, 0.5, "#103044")
    p.wave_line(1306, 8, 260, 0.5, "#FBE2B6", 80, 520, width=2.0, alpha=40)

    # ---- golden path of the sun on the water ------------------------------
    draw_moon_reflection(p, 415, 938, 1238, "#FAD58C", alpha_start=190, alpha_end=16,
                         width_max=188, width_min=32)
    for gx, gy, gw, ga in [(330, 1010, 34, 70), (508, 1044, 28, 62), (360, 1120, 26, 58),
                           (480, 1150, 30, 52), (390, 1212, 28, 46), (446, 1278, 24, 40)]:
        p.rect(gx - gw / 2, gy, gx + gw / 2, gy + 5, fill="#FFE1A0", radius=2.5, alpha=ga)

    # ---- boat sailing into the morning ------------------------------------
    draw_sailboat(p, 250, 1006, scale=0.72, hull="#D8755C", hull_dark="#BD5C47",
                  sail_main="#FFF7E6", sail_main_shade="#F5E2C4", sail_jib="#F6D28E",
                  mast="#F5E6CE", flag="#D8755C", lantern=True, lantern_alpha=115,
                  reflection=True, reflection_color="#F8D28C")
    # a couple of gulls low over the water (small reflections of flight)
    draw_bird(p, 164, 960, 9, "#2A4658", width=2.4, alpha=190)
    draw_bird(p, 196, 938, 7, "#2A4658", width=2.2, alpha=170)

    # foam curls and glints
    for cx, cy, r, a in [(144, 1034, 14, 100), (322, 1054, 13, 95), (574, 1044, 13, 95),
                          (818, 1100, 14, 90), (476, 1104, 12, 85), (700, 1180, 12, 75),
                          (202, 1168, 13, 78), (632, 1244, 12, 70), (310, 1290, 11, 62)]:
        p.arc(cx, cy, r, r * 0.62, 192, 322, fill="#FFF1D8", width=2.6, alpha=a)
    for gx, gy, gr, ga in [(96, 1096, 2.2, 140), (558, 1136, 2.2, 120), (862, 1074, 2.0, 130),
                           (760, 1216, 2.0, 110), (360, 1250, 1.9, 100), (520, 1290, 1.8, 90)]:
        p.circle(gx, gy, gr, fill="#FFF0C6", alpha=ga)

    # ---- closing ornaments ------------------------------------------------
    p.sans_text(450, 1252, "THE END", 16, "#F8ECD8", anchor="c", tracking=6.4, alpha=225)
    p.star4(372, 1247, 5.0, "#F8ECD8", alpha=205, inner=0.24)
    p.star4(528, 1247, 5.0, "#F8ECD8", alpha=205, inner=0.24)

    # ---- typography -------------------------------------------------------
    p.star4(60, 77, 4.4, C["coral_1"], alpha=225)
    p.sans_text(80, 84, "EPILOGUE · SIX OF SIX", 19, "#B96E52", tracking=4.4, alpha=245)
    p.serif_text(74, 196, "Good Morning,", 96, "#223B4B", italic=True)
    p.serif_text(70, 296, "Little Light", 96, "#223B4B")
    p.rect(82, 336, 138, 340.4, fill=C["coral_1"], radius=2.2)
    p.cjk_text(82, 394, "早安，小灯", 44, 540, "#C15F45", tracking=10)
    p.serif_text(82, 452, "and the night let go, gently.", 31, "#2D4553",
                 italic=True, alpha=240)

    draw_footer(p, 6, 6, "#F8ECD8", alpha=225)
    p.assert_text_safe()
    return p


# ---------------------------------------------------------------------------
# Page registry
# ---------------------------------------------------------------------------

# Formats are mixed on purpose: PNG (lossless cover), JPEG and WebP, so the
# demo exercises every image type the reader supports.  Page 4 is the tall
# 900x2300 page used to demonstrate "fit width" scrolling and wheel paging.
PAGE_SPECS: list[dict] = [
    {"index": 1, "file": "01_cover.png", "render": page_cover, "size": (W, H),
     "fmt": "PNG", "quality": None, "grain": 0.020, "seed": 101,
     "title": "The Quiet Lighthouse", "title_zh": "安静灯塔"},
    {"index": 2, "file": "02_the_moon_keeps_watch.jpg", "render": page_moon, "size": (W, H),
     "fmt": "JPEG", "quality": 94, "grain": 0.08, "seed": 202,
     "title": "The Moon Keeps Watch", "title_zh": "月亮守夜"},
    {"index": 3, "file": "03_the_keepers_light.webp", "render": page_keeper, "size": (W, H),
     "fmt": "WEBP", "quality": 94, "grain": 0.08, "seed": 303,
     "title": "The Keeper's Light", "title_zh": "守灯的人"},
    {"index": 4, "file": "04_the_long_way_home.webp", "render": page_long, "size": (W, LONG_H),
     "fmt": "WEBP", "quality": 94, "grain": 0.08, "seed": 404,
     "title": "The Long Way Home", "title_zh": "慢慢回家"},
    {"index": 5, "file": "05_the_whales_song.jpg", "render": page_song, "size": (W, H),
     "fmt": "JPEG", "quality": 94, "grain": 0.08, "seed": 505,
     "title": "The Whale's Song", "title_zh": "鲸鱼之歌"},
    {"index": 6, "file": "06_good_morning_little_light.webp", "render": page_dawn, "size": (W, H),
     "fmt": "WEBP", "quality": 94, "grain": 0.05, "seed": 606,
     "title": "Good Morning, Little Light", "title_zh": "早安，小灯"},
]

ZIP_DT = (2026, 12, 16, 0, 0, 0)  # fixed timestamp so rebuilds are reproducible
ALLOWED_EXTENSIONS = (".png", ".jpg", ".jpeg", ".webp")
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def display_path(path: Path) -> str:
    """Show a path relative to the repository root when possible."""
    try:
        return path.resolve().relative_to(HERE.parent).as_posix()
    except ValueError:
        return path.as_posix()


def natural_key(name: str):
    """Natural ordering key matching the reader's page order."""
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", name)]


def render_page(spec: dict) -> Image.Image:
    """Draw one page (supersampled), downsample it and add a light paper grain."""
    page: Page = spec["render"]()
    out = page.downsample()
    grain = float(spec.get("grain", 0.0))
    if grain > 0:
        out = apply_paper_grain(out, grain, int(spec.get("seed", 1)))
    return out


def save_page(img: Image.Image, path: Path, fmt: str, quality: int | None = 92) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if fmt == "PNG":
        img.save(path, "PNG", optimize=True)
    elif fmt == "JPEG":
        img.save(path, "JPEG", quality=int(quality or 92), subsampling=0,
                 optimize=True, progressive=True)
    elif fmt == "WEBP":
        img.save(path, "WEBP", quality=int(quality or 92), method=6)
    else:
        raise ValueError(f"Unsupported format {fmt}")


def clean_stale_pages() -> None:
    """Remove old preview renders that are no longer part of the book."""
    expected = {s["file"] for s in PAGE_SPECS}
    for path in sorted(PAGES_DIR.iterdir()):
        if (path.is_file() and re.match(r"^\d{2}_.*\.(?:png|jpe?g|webp)$", path.name, re.I)
                and path.name not in expected):
            path.unlink()
            print(f"removed stale preview: {display_path(path)}")


# ---------------------------------------------------------------------------
# ZIP builder and validation
# ---------------------------------------------------------------------------


def build_zip() -> Path:
    """Pack exactly the six pages, at the ZIP root, in natural 01..06 order."""
    if ZIP_PATH.exists():
        ZIP_PATH.unlink()
    with zipfile.ZipFile(ZIP_PATH, "w") as zf:
        for spec in PAGE_SPECS:
            data = (PAGES_DIR / spec["file"]).read_bytes()
            info = zipfile.ZipInfo(spec["file"], date_time=ZIP_DT)
            info.create_system = 0
            info.external_attr = 0o100644 << 16
            if spec["fmt"] == "PNG":
                info.compress_type = zipfile.ZIP_DEFLATED
                zf.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
            else:
                info.compress_type = zipfile.ZIP_STORED
                zf.writestr(info, data, compress_type=zipfile.ZIP_STORED)
    return ZIP_PATH


def _validate_image_bytes(data: bytes, expected_fmt: str, expected_size: Sequence[int],
                          label: str) -> None:
    if expected_fmt == "PNG":
        if not data.startswith(PNG_MAGIC):
            raise RuntimeError(f"{label}: missing PNG signature")
    elif expected_fmt == "JPEG":
        if not data.startswith(b"\xff\xd8\xff"):
            raise RuntimeError(f"{label}: missing JPEG signature")
    elif expected_fmt == "WEBP":
        if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
            raise RuntimeError(f"{label}: missing RIFF/WEBP signature")
    else:
        raise RuntimeError(f"{label}: unknown format {expected_fmt}")

    # First pass verifies container integrity, second pass fully decodes pixels.
    with Image.open(io.BytesIO(data)) as im:
        if im.format != expected_fmt:
            raise RuntimeError(f"{label}: decoded as {im.format}, expected {expected_fmt}")
        if tuple(im.size) != tuple(expected_size):
            raise RuntimeError(f"{label}: size {im.size}, expected {tuple(expected_size)}")
        im.verify()
    with Image.open(io.BytesIO(data)) as im:
        im.load()
        if im.mode != "RGB":
            raise RuntimeError(f"{label}: mode {im.mode}, expected RGB")
        if im.getbbox() is None:
            raise RuntimeError(f"{label}: image is blank")


def validate_outputs() -> dict:
    """Independent checks of pages, ZIP CRCs, ordering and contents."""
    if not ZIP_PATH.is_file():
        raise RuntimeError(f"ZIP not found: {ZIP_PATH} — run `python samples/make_demo.py` first")
    rows: list[dict] = []
    expected_names = [s["file"] for s in PAGE_SPECS]

    # 1. loose preview pages
    for spec in PAGE_SPECS:
        path = PAGES_DIR / spec["file"]
        if not path.is_file():
            raise RuntimeError(f"missing page file: {path}")
        data = path.read_bytes()
        _validate_image_bytes(data, spec["fmt"], spec["size"], display_path(path))
        rows.append({"spec": spec, "bytes": len(data)})

    # 2. archive structure and contents
    with zipfile.ZipFile(ZIP_PATH) as zf:
        bad = zf.testzip()
        if bad is not None:
            raise RuntimeError(f"ZIP CRC failure in entry: {bad}")
        infos = zf.infolist()
        names = [i.filename for i in infos]
        if names != expected_names:
            raise RuntimeError(f"ZIP entries/order mismatch:\n got {names}\n expected {expected_names}")
        if names != sorted(names, key=natural_key):
            raise RuntimeError("ZIP entries are not in natural order")
        if len(names) != 6:
            raise RuntimeError(f"expected 6 ZIP entries, found {len(names)}")
        for info in infos:
            name = info.filename
            if info.is_dir():
                raise RuntimeError(f"unexpected directory entry: {name}")
            if "/" in name or "\\" in name:
                raise RuntimeError(f"page is not at ZIP root: {name}")
            if name.startswith(".") or name.startswith("._") or "__MACOSX" in name:
                raise RuntimeError(f"unexpected junk entry: {name}")
            if not name.lower().endswith(ALLOWED_EXTENSIONS):
                raise RuntimeError(f"unsupported image extension in ZIP: {name}")
            if info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                raise RuntimeError(f"unexpected compression method for {name}")
        for spec, info, row in zip(PAGE_SPECS, infos, rows):
            data = zf.read(info)
            if data != (PAGES_DIR / spec["file"]).read_bytes():
                raise RuntimeError(f"ZIP entry differs from preview page: {spec['file']}")
            _validate_image_bytes(data, spec["fmt"], spec["size"], f"zip:{spec['file']}")
            row.update({"zip_compressed": info.compress_size, "zip_uncompressed": info.file_size,
                        "zip_method": "deflate" if info.compress_type == zipfile.ZIP_DEFLATED else "store"})

    zip_bytes = ZIP_PATH.stat().st_size
    digest = hashlib.sha256(ZIP_PATH.read_bytes()).hexdigest()
    return {"rows": rows, "zip_bytes": zip_bytes, "sha256": digest,
            "entries": len(expected_names), "natural_order": names}


def print_summary(summary: dict) -> None:
    rows = summary["rows"]
    print("\nThe Quiet Lighthouse - build & validation summary")
    print("-" * 88)
    print(f"{'#':<3}{'file':<38}{'dimensions':<13}{'format':<7}{'bytes':>9}")
    for r in rows:
        s = r["spec"]
        print(f"{s['index']:<3}{s['file']:<38}{s['size'][0]}x{s['size'][1]:<8}{s['fmt']:<7}"
              f"{r['bytes']:>9,}")
    zb = summary["zip_bytes"]
    print("-" * 88)
    print(f"ZIP: {display_path(ZIP_PATH)}  ({zb:,} bytes / {zb / 1048576:.2f} MiB)")
    print(f"SHA-256: {summary['sha256']}")
    print(f"Entries: {summary['entries']} at ZIP root, natural order: "
          f"{summary['natural_order'][0]} ... {summary['natural_order'][-1]}")
    print("Checks passed: Pillow decode + dimensions; ZIP CRC (testzip); contents/order; "
          "no junk entries.")
    if not (2 * 1024 * 1024 <= zb <= 4 * 1024 * 1024):
        print("NOTE: ZIP is outside the 2-4 MiB sweet spot; adjust grain/quality if needed.")
    else:
        print("Size check: inside the intended 2-4 MiB range.")
    print(f"Contact sheet: {display_path(CONTACT_SHEET_PATH)}")
    if FB.missing:
        print("Font fallback used for: " + ", ".join(sorted(set(FB.missing))))
    if FB.cjk_path_for() is None:
        print("Chinese font not found: Chinese lines were skipped (see README).")


# ---------------------------------------------------------------------------
# Contact sheet preview
# ---------------------------------------------------------------------------


def _rounded_mask_1x(w: int, h: int, radius: int) -> Image.Image:
    m = Image.new("L", (w * 2, h * 2), 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, w * 2 - 1, h * 2 - 1), radius=radius * 2, fill=255)
    return m.resize((w, h), Image.LANCZOS)


def build_contact_sheet() -> Path:
    """An overview strip of all six pages on a warm paper board (not packed in the ZIP)."""
    BW, BH = 1800, 900
    board = Page(BW, BH, "#F5EDDF")
    board.gradient(0, 0, BW, BH, [(0.0, "#FAF4E9"), (0.55, "#F4ECDD"), (1.0, "#EEE3D1")])

    board.sans_text(70, 54, "THE QUIET LIGHTHOUSE · ORIGINAL DEMO PAGES", 15, "#AE6F54",
                    tracking=4.2, alpha=240)
    board.sans_text(1730, 54, "SIX ORIGINAL PAGES  ·  PNG / JPEG / WEBP", 14, "#5C6668",
                    anchor="r", tracking=2.8, alpha=225)
    board.rect(70, 82, 1730, 83.4, fill="#D8C7AE", alpha=200)

    # ---- left title block (fills the space above the short pages) ---------
    board.serif_text(68, 190, "The Quiet Lighthouse", 68, "#1F3645", italic=True)
    board.cjk_text(74, 244, "安静灯塔", 32, 520, "#C4684D", tracking=8)
    board.serif_text(74, 300, "An original geometric picture book in six quiet pages.", 25,
                     "#40545F", italic=True)
    board.serif_text(74, 334, "Drawn offline with Python and Pillow - no stock art, no network.", 25,
                     "#40545F", italic=True)
    board.sans_text(74, 388, "PALETTE", 11.5, "#AE6F54", tracking=2.8, alpha=230)
    for k, col in enumerate(["#0F2138", "#2C5A6E", "#E78764", "#F2CC83", "#F4E6CD",
                              "#D8A6A0", "#5E3F61", "#285B6A"]):
        board.circle(166 + k * 30, 384, 10.2, fill=col)
        board.circle(166 + k * 30, 384, 10.2, outline="#B8A88F", width=1.0, alpha=130)
    # a little constellation bridging toward the tall page
    con = [(790, 190), (852, 232), (806, 286), (862, 326)]
    board.line(con, fill="#C99B70", width=1.8, alpha=120)
    for i, (x, y) in enumerate(con):
        board.star4(x, y, 5.0 if i in (1, 2) else 3.6,
                    C["coral_1"] if i % 2 == 0 else "#D4A66F", alpha=225, inner=0.24)

    # ---- right block: notes about the tall page and formats ---------------
    board.sans_text(1730, 184, "FEATURED TALL PAGE", 12.5, "#AE6F54", anchor="r",
                    tracking=2.8, alpha=235)
    board.serif_text(1730, 224, "Page 04, The Long Way Home,", 25, "#1F3645", italic=True,
                     anchor="r")
    board.serif_text(1730, 258, "is 900 × 2300 px — made for fit-width", 25, "#1F3645",
                     italic=True, anchor="r")
    board.serif_text(1730, 292, "scrolling, with room to linger.", 25, "#1F3645",
                     italic=True, anchor="r")
    board.rect(1490, 316, 1730, 317.2, fill="#D8C7AE", alpha=180)
    board.sans_text(1730, 344, "5 × 900 × 1350  +  1 × 900 × 2300  ·  SIX PAGES", 12,
                    "#5C6668", anchor="r", tracking=2.0, alpha=220)
    board.sans_text(1730, 370, "Rebuild in one command: python samples/make_demo.py", 12,
                    "#5C6668", anchor="r", tracking=1.0, alpha=210)
    board.sans_text(1730, 396, "Original artwork released under the repository's MIT licence.", 12,
                    "#5C6668", anchor="r", tracking=1.0, alpha=210)

    thumb_w, gap, left = 250, 32, 70
    tall_h = round(thumb_w * LONG_H / W)       # 639
    short_h = round(thumb_w * H / W)           # 375
    bottom = 803
    positions: list[tuple[int, int, int]] = []
    for i, spec in enumerate(PAGE_SPECS):
        x = left + i * (thumb_w + gap)
        h = tall_h if spec["size"][1] == LONG_H else short_h
        y = bottom - h
        positions.append((x, y, h))

        # soft drop shadow
        pad = 26
        tile = Image.new("RGBA", ((thumb_w + 2 * pad) * SS, (h + 2 * pad) * SS), (0, 0, 0, 0))
        td = ImageDraw.Draw(tile)
        td.rounded_rectangle((pad * SS, pad * SS, (pad + thumb_w) * SS, (pad + h) * SS),
                             radius=8 * SS, fill=(84, 58, 36, 96))
        tile = tile.filter(ImageFilter.GaussianBlur(8 * SS))
        board.blit_tile(tile, int((x - pad) * SS), int((y + 9 - pad) * SS))

        # captions: number + Chinese title, then an English title fitted to the column
        board.sans_text(x, 836, f"{spec['index']:02d}", 12, "#B06A50", tracking=2.4, alpha=235)
        board.cjk_text(x + 29, 836, spec["title_zh"], 13, 500, "#8A6C58", tracking=2, alpha=230)
        title = spec["title"]
        size = 20
        while size > 13 and FB.serif(size, italic=True).getlength(title) / SS > thumb_w:
            size -= 1
        board.serif_text(x, 864, title, size, "#223B4B", italic=True)

    out = board.downsample()
    out = apply_paper_grain(out, 0.035, 9001)
    for spec, (x, y, h) in zip(PAGE_SPECS, positions):
        with Image.open(PAGES_DIR / spec["file"]) as im:
            thumb = im.convert("RGB").resize((thumb_w, h), Image.LANCZOS)
        out.paste(thumb, (x, y), _rounded_mask_1x(thumb_w, h, 7))

    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    out.save(CONTACT_SHEET_PATH, "JPEG", quality=90, subsampling=0, optimize=True, progressive=True)
    return CONTACT_SHEET_PATH


# ---------------------------------------------------------------------------
# Command line
# ---------------------------------------------------------------------------


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Draw the original Quiet Lighthouse demo picture book with Pillow.")
    parser.add_argument("--preview", nargs="*", type=int, metavar="N",
                        help="quick draft: render only the selected page numbers (no ZIP/contact sheet)")
    parser.add_argument("--no-zip", action="store_true",
                        help="render pages and contact sheet, but do not rebuild or validate the ZIP")
    parser.add_argument("--verify", action="store_true",
                        help="only validate the existing pages and ZIP, without drawing")
    args = parser.parse_args(argv)

    if not features.check("webp"):
        print("ERROR: this Pillow build has no WebP support; pages 03/04/06 cannot be written.",
              file=sys.stderr)
        return 2

    if args.verify:
        summary = validate_outputs()
        print_summary(summary)
        return 0

    PAGES_DIR.mkdir(parents=True, exist_ok=True)
    if args.preview is not None:
        wanted = set(args.preview) if args.preview else {s["index"] for s in PAGE_SPECS}
        unknown = sorted(wanted - {s["index"] for s in PAGE_SPECS})
        if unknown:
            parser.error(f"unknown page number(s): {unknown}")
        for spec in PAGE_SPECS:
            if spec["index"] not in wanted:
                continue
            img = render_page(spec)
            path = PAGES_DIR / spec["file"]
            save_page(img, path, spec["fmt"], spec["quality"])
            print(f"draft {spec['index']:02d} {path.name}: {img.size[0]}x{img.size[1]}, "
                  f"{path.stat().st_size:,} bytes")
        return 0

    clean_stale_pages()
    for spec in PAGE_SPECS:
        img = render_page(spec)
        path = PAGES_DIR / spec["file"]
        save_page(img, path, spec["fmt"], spec["quality"])
        print(f"painted {spec['index']:02d} {spec['file']}: {img.size[0]}x{img.size[1]}, "
              f"{path.stat().st_size:,} bytes, grain={spec['grain']}")

    sheet = build_contact_sheet()
    print(f"contact sheet: {display_path(sheet)} ({sheet.stat().st_size:,} bytes)")

    if args.no_zip:
        print("--no-zip given: kept existing ZIP (if any) untouched.")
        return 0

    build_zip()
    summary = validate_outputs()
    print_summary(summary)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
