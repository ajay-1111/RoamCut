# RoamCut. Author: Ajay Reddy Gopu
"""Paper, scissors and ink: the drawing that styled films are made from.

Pictures are RGB arrays. A Sprite is something cut out and ready to lay on the page."""

import math
import textwrap
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from fontTools.ttLib import TTFont  # type: ignore[import-untyped]
from PIL import Image, ImageDraw, ImageFont

from roamcut_api.core.looks import Colour, Look
from roamcut_api.providers.ports import Quote

FONTS = Path(__file__).parent.parent / "assets" / "fonts"
PLAIN = FONTS.parent / "InstrumentSans_600SemiBold.ttf"
type Art = Any


@dataclass
class Sprite:
    """A cut-out picture. Its colours are already multiplied by its mask."""

    art: Art
    mask: Art
    # A soft copy of the mask, four times smaller, for the shadow underneath.
    shade: Art

    @property
    def size(self) -> tuple[int, int]:
        """Width and height."""
        return self.art.shape[1], self.art.shape[0]


def cut(art: Art, mask: Art) -> Sprite:
    """Turn a picture and a mask into a sprite."""
    three = cv2.merge([mask, mask, mask])
    pad = 12
    small = cv2.resize(mask, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    small = cv2.copyMakeBorder(small, pad, pad, pad, pad, cv2.BORDER_CONSTANT)
    shade = cv2.GaussianBlur(small, (0, 0), max(art.shape[1] / 260, 1.5))
    return Sprite(cv2.multiply(art, three, scale=1 / 255), mask, shade)


def lay(canvas: Art, sprite: Sprite, matrix: Art, alpha: float = 1, lift: float = 1) -> None:
    """Put a sprite on the canvas with a 2 by 3 matrix. `lift` is its height off the page."""
    if alpha <= 0.01:
        return
    if lift > 0:
        unit = canvas.shape[1] / 1080
        shift = np.array([[1, 0, 7 * unit * lift], [0, 1, 13 * unit * lift]], np.float64)
        grow = np.array([[4, 0, -48], [0, 4, -48], [0, 0, 1]], np.float64)
        under = shift @ np.vstack([matrix @ grow, [0, 0, 1]])
        _paint(canvas, None, sprite.shade, under, alpha * 0.42)
    _paint(canvas, sprite.art, sprite.mask, matrix, alpha)


def _paint(canvas: Art, art: Art | None, mask: Art, matrix: Art, alpha: float) -> None:
    """Blend one layer into the part of the canvas that it covers."""
    high, wide = mask.shape[:2]
    corners = matrix @ np.array([[0, wide, wide, 0], [0, 0, high, high], [1, 1, 1, 1]], np.float64)
    left, top = np.floor(corners.min(1)).astype(int) - 1
    right, foot = np.ceil(corners.max(1)).astype(int) + 1
    left, top = max(left, 0), max(top, 0)
    right, foot = min(right, canvas.shape[1]), min(foot, canvas.shape[0])
    if right <= left or foot <= top:
        return
    moved = matrix.copy()
    moved[:, 2] -= (left, top)
    size = (int(right - left), int(foot - top))
    cover = cv2.warpAffine(mask, moved, size, flags=cv2.INTER_LINEAR)
    if alpha < 0.99:
        cover = cv2.convertScaleAbs(cover, alpha=alpha)
    part = canvas[top:foot, left:right]
    kept = cv2.multiply(part, cv2.merge([255 - cover] * 3), scale=1 / 255)
    if art is not None:
        above = cv2.warpAffine(art, moved, size, flags=cv2.INTER_LINEAR)
        if alpha < 0.99:
            above = cv2.convertScaleAbs(above, alpha=alpha)
        kept = cv2.add(kept, above)
    canvas[top:foot, left:right] = kept


def place(
    sprite: Sprite, x: float, y: float, scale: float = 1, angle: float = 0, squash: float = 1
) -> Art:
    """Make the matrix that puts a sprite's middle at a point."""
    wide, high = sprite.size
    turn = math.radians(angle)
    c, s = math.cos(turn) * scale, math.sin(turn) * scale
    a = np.array([[c * squash, -s], [s * squash, c]], np.float64)
    move = np.array([x, y]) - a @ np.array([wide / 2, high / 2])
    return np.hstack([a, move[:, None]])


# --- Photos ---------------------------------------------------------------------------


def grade(art: Art, look: Look) -> Art:
    """Give a photo the colours of its style."""
    saturation, contrast, warmth = look.grade
    grey = cv2.cvtColor(cv2.cvtColor(art, cv2.COLOR_RGB2GRAY), cv2.COLOR_GRAY2RGB)
    mixed = cv2.addWeighted(art, saturation, grey, 1 - saturation, 0)
    steps = np.arange(256, dtype=np.float32)
    curve = (steps - 128) * contrast + 130
    tables = [np.clip(curve * w, 0, 255).astype(np.uint8) for w in (warmth, 1, 2 - warmth)]
    return cv2.LUT(mixed, cv2.merge([t[None] for t in tables]))


def fit(art: Art, wide: int, high: int, focus: float = 0.5) -> Art:
    """Crop and resize a picture to fill a space, keeping its subject in view and sharp."""
    scale = max(wide / art.shape[1], high / art.shape[0])
    across, down = min(wide / scale, art.shape[1]), min(high / scale, art.shape[0])
    left = int(np.clip(art.shape[1] * focus - across / 2, 0, art.shape[1] - across))
    top = int((art.shape[0] - down) * 0.42)
    part = art[top : top + max(int(down), 1), left : left + max(int(across), 1)]
    how = cv2.INTER_AREA if scale < 1 else cv2.INTER_LANCZOS4
    made = cv2.resize(part, (wide, high), interpolation=how)
    soft = cv2.GaussianBlur(made, (0, 0), 1.1 if scale < 1 else 1.8)
    return cv2.addWeighted(made, 1.35, soft, -0.35, 0)


def _ripple(length: int, size: float, seed: int, detail: int = 3) -> Art:
    """A wandering line, like the edge of torn paper."""
    chance = np.random.default_rng(seed)
    line = np.zeros(length, np.float32)
    for step in range(detail):
        points = max(int(length / (90 / 3**step)), 3)
        rough = chance.normal(0, size / 2**step, points).astype(np.float32)
        line += cv2.resize(rough[None], (length, 1), interpolation=cv2.INTER_CUBIC)[0]
    return np.abs(line)


def _torn_mask(wide: int, high: int, edge: float, seed: int, inset: float) -> Art:
    """A rectangle whose four sides are torn."""
    top, foot = (_ripple(wide, edge, seed + n) + inset for n in (1, 2))
    left, right = (_ripple(high, edge, seed + n) + inset for n in (3, 4))
    y, x = np.arange(high, dtype=np.float32)[:, None], np.arange(wide, dtype=np.float32)[None]
    inside = (y > top[None]) & (y < high - foot[None])
    inside &= (x > left[:, None]) & (x < wide - right[:, None])
    return cv2.GaussianBlur(inside.astype(np.uint8) * 255, (3, 3), 0)


def _over(base: Art, art: Art, mask: Art) -> Art:
    """Lay one picture over another of the same size."""
    m = cv2.merge([mask] * 3)
    return cv2.add(cv2.multiply(base, 255 - m, scale=1 / 255), cv2.multiply(art, m, scale=1 / 255))


def frame(art: Art, look: Look, seed: int) -> Sprite:
    """Give a photo the edge its style uses: torn, taped, printed, stuck or plain."""
    high, wide = art.shape[:2]
    unit = max(wide, high) / 1000
    white = np.array([250, 247, 240], np.uint8)
    if look.frame == "torn":
        paper = _fibres(wide, high, (247, 243, 234), 5, seed)
        inner = _torn_mask(wide, high, 5 * unit, seed, 15 * unit)
        outer = _torn_mask(wide, high, 6 * unit, seed + 9, 2)
        return cut(_over(paper, art, inner), outer)
    if look.frame in ("polaroid", "print"):
        side = int((34 if look.frame == "polaroid" else 20) * unit)
        foot = side * 4 if look.frame == "polaroid" else side
        whole = cv2.copyMakeBorder(
            art, side, foot, side, side, cv2.BORDER_CONSTANT, value=white.tolist()
        )
        mask = np.full(whole.shape[:2], 255, np.uint8)
        mask[[0, -1]] = 0
        mask[:, [0, -1]] = 0
        if look.frame == "polaroid":
            tape = np.array([238, 222, 206], np.uint8)
            across, down = int(wide * 0.26), int(side * 1.5)
            x = (whole.shape[1] - across) // 2
            whole[:down, x : x + across] = (whole[:down, x : x + across] * 0.3 + tape * 0.7).astype(
                np.uint8
            )
        return cut(whole, mask)
    if look.frame == "sticker":
        side = int(24 * unit)
        whole = cv2.copyMakeBorder(
            art, side, side, side, side, cv2.BORDER_CONSTANT, value=(255,) * 3
        )
        mask = np.zeros(whole.shape[:2], np.uint8)
        _rounded(mask, side * 2, 255)
        cv2.rectangle(
            whole, (side, side), (side + wide, side + high), look.ink, max(int(5 * unit), 2)
        )
        return cut(whole, mask)
    if look.frame == "ticks":
        side = int(26 * unit)
        whole = cv2.copyMakeBorder(
            art, side, side, side, side, cv2.BORDER_CONSTANT, value=look.accent
        )
        mask = np.zeros(whole.shape[:2], np.uint8)
        mask[side:-side, side:-side] = 255
        arm, thick = int(70 * unit), max(int(5 * unit), 2)
        for x, dx in ((0, arm), (whole.shape[1] - 1, -arm)):
            for y, dy in ((0, arm), (whole.shape[0] - 1, -arm)):
                cv2.line(mask, (x, y), (x + dx, y), 255, thick * 2)
                cv2.line(mask, (x, y), (x, y + dy), 255, thick * 2)
        return cut(whole, mask)
    return cut(art, np.full((high, wide), 255, np.uint8))


def scissors(art: Art, mask: Art, size: tuple[int, int], look: Look) -> Sprite | None:
    """Cut a subject out with scissors: a little of its surroundings stays, with a white edge."""
    ys, xs = np.where(cv2.resize(mask, None, fx=0.25, fy=0.25) > 110)
    if not len(xs):
        return None
    pad = 0.04 * max(mask.shape)
    x0, x1 = max(int(xs.min() * 4 - pad), 0), min(int(xs.max() * 4 + pad), mask.shape[1])
    y0, y1 = max(int(ys.min() * 4 - pad), 0), min(int(ys.max() * 4 + pad), mask.shape[0])
    scale = min(size[0] / (x1 - x0), size[1] / (y1 - y0))
    wide, high = max(int((x1 - x0) * scale), 8), max(int((y1 - y0) * scale), 8)
    how = cv2.INTER_AREA if scale < 1 else cv2.INTER_LANCZOS4
    part = cv2.resize(art[y0:y1, x0:x1], (wide, high), interpolation=how)
    soft = cv2.GaussianBlur(part, (0, 0), 1.2)
    part = cv2.addWeighted(part, 1.4, soft, -0.4, 0)
    shape = cv2.resize(mask[y0:y1, x0:x1], (wide, high))
    unit = max(wide, high) / 1000
    edge = max(int(13 * unit), 3)
    # The subject may touch the photo's edge, so leave room for the white border all round.
    part = cv2.copyMakeBorder(part, edge, edge, edge, edge, cv2.BORDER_REPLICATE)
    shape = cv2.copyMakeBorder(shape, edge, edge, edge, edge, cv2.BORDER_CONSTANT)
    # Scissors cannot follow every spoke, so close small gaps and round the corners.
    near = max(int(34 * unit) | 1, 3)
    shape = cv2.morphologyEx((shape > 110).astype(np.uint8) * 255, cv2.MORPH_CLOSE, _round(near))
    shape = _smooth(shape, 7 * unit)
    outer = _smooth(cv2.dilate(shape, _round(edge * 2 - 1)), 4 * unit)
    inner = cv2.dilate(shape, _round(max(edge // 2, 3)))
    if (mask[-4:] > 110).mean() > 0.6:
        # It runs off the foot of the photo, so tear it there.
        torn = _torn_mask(part.shape[1], part.shape[0], 5 * unit, 21, 2)
        outer = cv2.min(outer, torn)
    white = _fibres(part.shape[1], part.shape[0], (250, 247, 240), 3, 5)
    if look.frame == "ticks":
        white[:] = look.accent
    return cut(_over(white, part, cv2.GaussianBlur(inner, (3, 3), 0)), outer)


def _round(size: int) -> Art:
    """A round brush."""
    size = max(size, 1)
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size))


def _smooth(mask: Art, amount: float) -> Art:
    """Round off a mask's outline, keeping a clean edge."""
    soft = cv2.GaussianBlur(mask, (0, 0), max(amount, 0.8))
    return np.clip((soft.astype(np.float32) - 116) * 11, 0, 255).astype(np.uint8)


def _rounded(mask: Art, radius: int, value: int) -> None:
    """Fill a rounded rectangle."""
    high, wide = mask.shape
    radius = min(radius, high // 2 - 1, wide // 2 - 1)
    cv2.rectangle(mask, (radius, 0), (wide - radius, high), value, -1)
    cv2.rectangle(mask, (0, radius), (wide, high - radius), value, -1)
    for x in (radius, wide - radius - 1):
        for y in (radius, high - radius - 1):
            cv2.circle(mask, (x, y), radius, value, -1, cv2.LINE_AA)


# --- Paper ----------------------------------------------------------------------------


def _fibres(wide: int, high: int, base: Colour, strength: float, seed: int) -> Art:
    """Plain paper: a base colour with soft clouds and fine grain."""
    chance = np.random.default_rng(seed)
    cloud = np.zeros((high, wide), np.float32)
    for across, level in ((5, 1.0), (24, 0.6), (wide // 3, 0.55), (wide, 0.5)):
        rough = chance.normal(0, 1, (max(across * high // wide, 2), max(across, 2)))
        cloud += level * cv2.resize(
            rough.astype(np.float32), (wide, high), interpolation=cv2.INTER_CUBIC
        )
    paper = np.array(base, np.float32) + (cloud * strength)[..., None]
    return np.clip(paper, 0, 255).astype(np.uint8)


def background(look: Look, wide: int, high: int, seed: int) -> Art:
    """Make the surface that everything lies on."""
    chance = np.random.default_rng(seed)
    unit = min(wide, high) / 1080
    if look.paper == "kraft":
        paper = _fibres(wide, high, (222, 205, 176), 6.5, seed)
        marks = np.zeros((high, wide), np.float32)
        for _ in range(int(900 * wide * high / (1080 * 1920) / unit**2)):
            x, y, turn = chance.uniform(0, wide), chance.uniform(0, high), chance.uniform(0, 6.3)
            size = chance.uniform(5, 26) * unit
            end = (int(x + math.cos(turn) * size), int(y + math.sin(turn) * size))
            cv2.line(marks, (int(x), int(y)), end, float(chance.uniform(-15, 13)), 1, cv2.LINE_AA)
        # Folded twice, long ago.
        for at, across in ((wide * 0.5, False), (high * 0.34, True), (high * 0.67, True)):
            length = wide if across else high
            bend = _ripple(length, 1.2 * unit, int(at)) + at
            points = np.stack([np.arange(length), bend] if across else [bend, np.arange(length)], 1)
            line = points.astype(np.int32)[:, None]
            cv2.polylines(marks, [line], False, -20, max(int(3 * unit), 1), cv2.LINE_AA)
            cv2.polylines(
                marks, [line + int(3 * unit)], False, 18, max(int(2 * unit), 1), cv2.LINE_AA
            )
        marks = cv2.GaussianBlur(marks, (0, 0), 0.8 * unit)
        return np.clip(paper + marks[..., None], 0, 255).astype(np.uint8)
    if look.paper == "ivory":
        paper = _fibres(wide, high, (246, 234, 226), 3, seed)
        glow = np.zeros((high // 8, wide // 8, 3), np.float32)
        for _ in range(9):
            middle = (int(chance.uniform(0, wide / 8)), int(chance.uniform(0, high / 8)))
            tone = [(255, 176, 160), (255, 214, 190), (240, 150, 160)][int(chance.integers(3))]
            cv2.circle(glow, middle, int(chance.uniform(9, 24) * unit), tone, -1, cv2.LINE_AA)
        glow = cv2.resize(cv2.GaussianBlur(glow, (0, 0), 7 * unit), (wide, high))
        tint = (glow.max(2, keepdims=True) - glow) * 0.42
        return np.clip(paper - tint, 0, 255).astype(np.uint8)
    if look.paper == "dots":
        y, x = np.mgrid[0:high, 0:wide].astype(np.float32)
        turn = np.arctan2(y - high * 0.45, x - wide / 2)
        rays = np.sin(turn * 14) > 0
        paper = np.where(rays[..., None], (92, 176, 250), (66, 152, 240)).astype(np.float32)
        step = 30 * unit
        far = np.hypot((x % step) - step / 2, (y % step) - step / 2)
        size = step * 0.46 * np.clip(y / high - 0.25, 0, 1)
        dots = np.clip(size - far + 0.5, 0, 1)[..., None]
        return np.clip(paper * (1 - dots) + np.array((255, 255, 255)) * dots, 0, 255).astype(
            np.uint8
        )
    if look.paper == "map":
        paper = _fibres(wide, high, (232, 240, 246), 2.4, seed)
        hills = np.zeros((high, wide), np.float32)
        for count, level in ((4, 1.0), (9, 0.4)):
            rough = chance.normal(0, 1, (count * 2, count)).astype(np.float32)
            hills += level * cv2.resize(rough, (wide, high), interpolation=cv2.INTER_CUBIC)
        paper[hills < -0.75] = (188, 218, 240)
        paper = cv2.GaussianBlur(paper, (0, 0), 0.8 * unit)
        for height in np.arange(-0.6, 2.4, 0.22):
            lines, _ = cv2.findContours(
                (hills > height).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE
            )
            cv2.drawContours(paper, lines, -1, (196, 212, 224), max(int(2 * unit), 1), cv2.LINE_AA)
        return paper
    if look.paper == "grid":
        paper = _fibres(wide, high, (12, 34, 66), 2.6, seed)
        for gap, tone, thick in ((45, (22, 50, 90), 1), (225, (36, 74, 124), 2)):
            step = gap * unit
            for n in range(int(max(wide, high) / step) + 1):
                at = int(n * step)
                width = max(int(thick * unit), 1)
                cv2.line(paper, (at, 0), (at, high), tone, width)
                cv2.line(paper, (0, at), (wide, at), tone, width)
        return paper
    return _fibres(wide, high, (16, 16, 18), 1.2, seed)


# --- Lettering ------------------------------------------------------------------------


@lru_cache(maxsize=256)
def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    """Open a font at a size."""
    file = FONTS / f"{name}.ttf"
    return ImageFont.truetype(str(file if file.exists() else PLAIN), size)


@lru_cache(maxsize=16)
def _drawable(name: str) -> frozenset[int]:
    """Every letter that a font has."""
    with TTFont(FONTS / f"{name}.ttf") as face:
        return frozenset(face.getBestCmap())


def font_for(name: str, text: str) -> str:
    """Use the style's font, or our plain one where it lacks a letter."""
    if all(ord(c) in _drawable(name) for c in text if not c.isspace()):
        return name
    return "plain"


def measure(name: str, size: int, text: str) -> float:
    """How wide some words are."""
    return float(font(name, size).getlength(text))


def rows_for(name: str, text: str, wide: float, high: float, most: int) -> tuple[list[str], int]:
    """Break words into rows, finding the largest size that fits a space."""
    words = text.split()
    best: tuple[list[str], int] = ([text], 0)
    for count in range(1, min(most, len(words)) + 1):
        for rows in _splits(words, count):
            longest = max(measure(name, 100, row) for row in rows)
            size = int(min(wide / longest * 100, high / (count * 1.06)))
            if size > best[1]:
                best = (rows, size)
    return best


def _splits(words: list[str], rows: int) -> list[list[str]]:
    """Every way to share words between rows, keeping their order."""
    if rows == 1:
        return [[" ".join(words)]]
    found = []
    for first in range(1, len(words) - rows + 2):
        rest = _splits(words[first:], rows - 1)
        found += [[" ".join(words[:first]), *others] for others in rest]
    return found


def letters(
    name: str, size: int, text: str, ink: Colour, pad: int = 0, level: bool = False
) -> tuple[Art, Art]:
    """Draw words. `level` makes every word equally tall, so that a row of them lines up."""
    face = font(name, max(size, 6))
    left, top, right, foot = face.getbbox(text)
    if level:
        _, top, _, foot = face.getbbox("Hgp")
    pad = max(pad, 3)
    mask = Image.new("L", (int(right - left) + pad * 2, int(foot - top) + pad * 2))
    ImageDraw.Draw(mask).text((pad - left, pad - top), text, font=face, fill=255)
    drawn = np.array(mask)
    return np.full((*drawn.shape, 3), ink, np.uint8), drawn


def heading_row(text: str, size: int, look: Look, row: int, on_photo: bool) -> Sprite:
    """Draw one row of a heading on its strip, tag or burst, or straight on the page."""
    name = font_for(look.heading, text)
    if look.plate == "strip":
        pad = int(size * 0.2)
        light = row % 2 == 0
        ink, base = (look.second, look.ink) if light else (look.second, look.accent)
        art, mask = letters(name, size, text, ink, pad)
        high, wide = mask.shape
        paper = _fibres(wide, high, base, 4, row + size)
        return cut(_over(paper, art, mask), _torn_mask(wide, high, size * 0.018, row * 7 + size, 1))
    if look.plate == "tag":
        pad = int(size * 0.2)
        base = look.accent if row % 2 == 0 else look.ink
        art, mask = letters(name, size, text, look.second, pad)
        plate = np.zeros(mask.shape, np.uint8)
        _rounded(plate, int(size * 0.12), 255)
        return cut(_over(np.full_like(art, base), art, mask), plate)
    if look.plate == "burst":
        edge = max(int(size * 0.085), 3)
        ink = look.accent if row % 2 == 0 else look.second
        art, mask = letters(name, size, text, ink, edge * 3)
        dark = cv2.dilate(mask, _round(edge * 2 + 1))
        light = cv2.dilate(dark, _round(edge + 1))
        base = np.full_like(art, look.ink)
        whole = _over(np.full_like(art, 255), base, dark)
        return cut(_over(whole, art, mask), light)
    if on_photo:
        return cut(*letters(name, size, text, (255, 255, 255), int(size * 0.12)))
    # A soft light behind the words keeps them readable where they cross a dark picture.
    art, mask = letters(name, size, text, look.ink, int(size * 0.3))
    light = cv2.dilate(mask, _round(int(size * 0.07) | 1))
    light = cv2.GaussianBlur(light, (0, 0), size * 0.06)
    light = cv2.max(cv2.multiply(light, 1.5), mask)
    return cut(_over(np.full_like(art, look.second), art, mask), light)


def scrap(wide: int, high: int, seed: int) -> Sprite:
    """A torn sheet of squared or lined paper, to go under a picture."""
    sheet = _fibres(
        wide, high, ((236, 232, 220), (205, 184, 150), (228, 234, 236))[seed % 3], 4, seed
    )
    step = max(wide // 22, 8)
    for at in range(step, high, step):
        cv2.line(sheet, (0, at), (wide, at), (176, 188, 200), max(wide // 500, 1), cv2.LINE_AA)
    if seed % 3 != 1:
        for at in range(step, wide, step):
            cv2.line(sheet, (at, 0), (at, high), (176, 188, 200), max(wide // 500, 1), cv2.LINE_AA)
    return cut(sheet, _torn_mask(wide, high, wide * 0.008, seed + 40, 2))


def stamp(text: str, size: int, look: Look, on_photo: bool = False) -> Sprite:
    """A rubber stamp with uneven ink, or a neat label for the calmer styles."""
    pad = int(size * 0.34)
    name = font_for(look.heading if look.plate == "strip" else look.label, text)
    art, mask = letters(name, size, text.upper() if look.upper else text, look.accent, pad)
    high, wide = mask.shape
    if look.plate in ("strip", "burst"):
        thick = max(int(size * 0.07), 2)
        cv2.rectangle(mask, (thick, thick), (wide - thick, high - thick), 255, thick)
        cv2.rectangle(mask, (thick * 3, thick * 3), (wide - thick * 3, high - thick * 3), 255, 1)
        chance = np.random.default_rng(size)
        rough = chance.normal(0, 1, (high // 3 + 1, wide // 3 + 1)).astype(np.float32)
        worn = cv2.resize(rough, (wide, high), interpolation=cv2.INTER_LINEAR)
        ink = np.clip((worn + 1.7) * 200, 40, 235) / 255
        inked = (mask * ink).astype(np.uint8)
        if on_photo:
            # Red ink would be lost on a photo, so stamp a torn slip of paper.
            slip = _fibres(wide, high, (248, 243, 230), 3, size)
            return cut(_over(slip, art, inked), _torn_mask(wide, high, size * 0.02, size, 1))
        return cut(art, inked)
    plate = np.zeros_like(mask)
    _rounded(plate, high // 2, 255)
    white = np.full_like(art, look.accent)
    art[:] = (255, 255, 255)
    return cut(_over(white, art, mask), plate)


def typed(text: str, size: int, look: Look, across: int, seed: int) -> Sprite:
    """A few typed or handwritten rows on a small card."""
    name = font_for(look.label, text)
    rows = textwrap.wrap(text, across)
    pad = int(size * 0.8)
    wide = int(max(measure(name, size, row) for row in rows)) + pad * 2
    step = int(size * 1.32)
    high = step * len(rows) + pad * 2 - int(size * 0.3)
    dark = look.paper in ("grid", "black")
    base = (22, 52, 92) if look.paper == "grid" else (24, 24, 28) if dark else (252, 248, 238)
    ink = (236, 244, 255) if dark else look.ink
    page = Image.new("L", (wide, high))
    pen = ImageDraw.Draw(page)
    for n, row in enumerate(rows):
        pen.text((pad, pad - size * 0.12 + n * step), row, font=font(name, size), fill=235)
    card = _fibres(wide, high, base, 2.5, seed + 3)
    whole = _over(card, np.full_like(card, ink), np.array(page))
    cv2.rectangle(whole, (0, 0), (max(size // 5, 3), high), look.accent, -1)
    if look.frame == "torn":
        return cut(whole, _torn_mask(wide, high, size * 0.05, seed, 2))
    return cut(whole, np.full((high, wide), 255, np.uint8))


@dataclass
class Cutting:
    """A paragraph on paper, and the boxes that a highlighter runs along."""

    sprite: Sprite
    boxes: list[tuple[int, int, int, int]]
    ink: Colour

    def marked(self, part: float) -> Sprite:
        """The paper with the highlighter some of the way along."""
        left = sum(x1 - x0 for x0, _, x1, _ in self.boxes) * min(max(part, 0), 1)
        if left <= 0:
            return self.sprite
        art = self.sprite.art.copy()
        for x0, y0, x1, y1 in self.boxes:
            reach = min(x1 - x0, left)
            if reach <= 1:
                break
            left -= reach
            high = y1 - y0
            # A felt tip never starts or stops quite straight.
            slope = high * 0.14
            shape = np.array(
                [
                    [x0 - slope, y0],
                    [x0 + reach + slope, y0 + 2],
                    [x0 + reach, y1],
                    [x0 - slope / 2, y1 - 2],
                ]
            )
            mask = np.zeros(art.shape[:2], np.uint8)
            fine = np.round(shape * 32).astype(np.int32)[:, None]
            cv2.fillPoly(mask, [fine], 255, cv2.LINE_AA, 5)
            top, foot = max(y0 - 4, 0), min(y1 + 4, art.shape[0])
            tone = np.full_like(art[top:foot], self.ink)
            inked = cv2.multiply(art[top:foot], tone, scale=1 / 255)
            art[top:foot] = _over(art[top:foot], inked, mask[top:foot])
        return Sprite(art, self.sprite.mask, self.sprite.shade)


def cutting(quote: Quote, wide: int, most: int, look: Look, seed: int) -> Cutting:
    """Set a paragraph as it might look on a page, in clear type, and tear it out."""
    dark, soft = (24, 22, 24), (120, 116, 112)
    size = int(wide * 0.052)
    while True:
        pad, small = int(size * 1.15), int(size * 0.66)
        room = wide - pad * 2
        step = int(size * 1.42)
        title = textwrap.wrap(quote.title, max(int(room / (size * 0.62)), 10))[:2]
        head = pad + int(small * 1.7) + len(title) * int(size * 1.25) + int(size * 0.9)
        words = [(w, soft) for w in quote.before.split()]
        first = len(words)
        words += [(w, dark) for w in quote.text.split()]
        last = len(words)
        words += [(w, soft) for w in quote.after.split()]
        rows: list[list[tuple[int, float, float]]] = [[]]
        x, gap = 0.0, measure("PTSerif-Regular", size, " ")
        for n, (text, _) in enumerate(words):
            length = measure("PTSerif-Regular", size, text)
            if rows[-1] and x + length > room:
                rows.append([])
                x = 0.0
            rows[-1].append((n, x, length))
            x += length + gap
        high = head + step * len(rows) + pad
        if high <= most or size <= 14:
            break
        size = int(size * 0.95)
    sheet = _fibres(wide, high, (250, 247, 239), 2.2, seed)
    page = Image.fromarray(sheet)
    pen = ImageDraw.Draw(page)
    at = pad
    pen.text((pad, at), quote.publisher, font=font("PTSerif-Bold", small), fill=look.accent)
    at += int(small * 1.7)
    for row in title:
        pen.text((pad, at), row, font=font("PTSerif-Bold", size), fill=dark)
        at += int(size * 1.25)
    pen.line(
        (pad, at + size * 0.28, wide - pad, at + size * 0.28),
        fill=(170, 164, 156),
        width=max(size // 18, 1),
    )
    marked = _find_words([w for w, _ in words[first:last]], quote.highlight.split(), first)
    boxes = []
    for r, line in enumerate(rows):
        y = head + r * step
        for n, x, _ in line:
            text, ink = words[n]
            pen.text((pad + x, y), text, font=font("PTSerif-Regular", size), fill=ink)
        hit = [(x, x + length) for n, x, length in line if n in marked]
        if hit:
            left, right = int(pad + hit[0][0] - size * 0.12), int(pad + hit[-1][1] + size * 0.12)
            boxes.append((left, int(y + size * 0.02), right, int(y + size * 1.26)))
    tone = tuple(int(c * 0.54 + 255 * 0.46) for c in look.accent)
    whole = cut(np.array(page), _torn_mask(wide, high, wide * 0.006, seed + 70, 2))
    return Cutting(whole, boxes, (tone[0], tone[1], tone[2]))


def _find_words(words: list[str], wanted: list[str], first: int) -> set[int]:
    """Find a run of words inside a longer run, ignoring punctuation at the ends."""
    plain = [w.strip(".,;:!?()[]\"'“”‘’") for w in words]
    aim = [w.strip(".,;:!?()[]\"'“”‘’") for w in wanted]
    for at in range(len(plain) - len(aim) + 1):
        if plain[at : at + len(aim)] == aim:
            return set(range(first + at, first + at + len(aim)))
    return set()


@lru_cache(maxsize=4096)
def word(text: str, size: int, name: str, ink: Colour, edge: Colour, thick: int) -> Sprite:
    """One caption word with a dark edge, so it reads on any picture."""
    art, mask = letters(name, size, text, ink, thick * 2 + 2, level=True)
    around = cv2.dilate(mask, _round(thick * 2 + 1))
    around = cv2.GaussianBlur(around, (3, 3), 0)
    return cut(_over(np.full_like(art, edge), art, mask), around)


def pin(size: int, tone: Colour) -> Sprite:
    """The head of a drawing pin, lit from the top left."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size * 2 - 1
    far = np.hypot(x, y)
    light = np.clip(1.12 - np.hypot(x + 0.35, y + 0.4) * 0.62, 0.25, 1.3)[..., None]
    art = np.clip(
        np.array(tone, np.float32) * light
        + 255 * np.clip(0.2 - np.hypot(x + 0.36, y + 0.42), 0, 1)[..., None] * 4,
        0,
        255,
    )
    return cut(
        art.astype(np.uint8), (np.clip((0.96 - far) * size / 3, 0, 1) * 255).astype(np.uint8)
    )
