# RoamCut. Author: Ajay Reddy Gopu
"""Films made in a style: cut-outs, headings, pins and thread, laid out and moved by hand."""

import asyncio
import io
import math
import subprocess
import tempfile
import wave
from collections.abc import Callable, Iterator, Sequence
from dataclasses import dataclass, field, replace
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

from roamcut_api.core.looks import LOOKS, Look
from roamcut_api.core.sounds import RATE, Sound, sound
from roamcut_api.providers import paper
from roamcut_api.providers.film import FRAMES, MADE_BY, FfmpegFilms
from roamcut_api.providers.paper import Art, Sprite
from roamcut_api.providers.ports import FilmPlan, FindSubject, LoadFile, Made, Quote, Shot
from roamcut_api.shared.errors import ProviderRejected

LARGEST_PHOTO = 4600
# Seconds that the camera takes to reach the next scene.
MOVES = {"pan": 0.62, "whip": 0.34, "fade": 0.7, "zoom": 0.5}
# Scenes lie on one large table, and the camera takes these steps between them.
PATH = ((1.0, 0.0), (0.0, 1.0), (1.0, 0.0), (0.0, -1.0))
THREAD = (176, 26, 32)
# Seconds for one picture to melt into another in the same scene.
SWAP = 0.35


@dataclass
class Item:
    """Something on the page, with when and how it arrives."""

    sprite: Sprite
    x: float
    y: float
    angle: float = 0
    depth: float = 1
    at: float = 0
    how: str = "drop"
    lift: float = 1
    # For a clip: gives the picture for a moment.
    film: Callable[[float], Sprite | None] | None = None
    # When it goes, for a label that belongs to a picture which is replaced.
    until: float = math.inf


@dataclass
class Page:
    """One scene, laid out. Positions are measured from its middle."""

    seconds: float
    items: list[Item] = field(default_factory=list)
    # A picture that fills the screen.
    full: Art | None = None
    # More pictures that take its place, and when.
    more: list[tuple[float, Art]] = field(default_factory=list)
    film: Callable[[float], Art | None] | None = None
    # Where the thread is pinned, and a ring of marker pen: middle, size and when.
    pin: tuple[float, float] = (0, 0)
    ring: tuple[float, float, float, float] | None = None
    strings: list[tuple[tuple[float, float], tuple[float, float], float]] = field(
        default_factory=list
    )
    captions: list[tuple[float, float, list[tuple[str, float, float]]]] = field(
        default_factory=list
    )
    sounds: list[tuple[float, Sound]] = field(default_factory=list)
    # When the camera moves in or out, which is as a new sentence starts.
    turns: list[float] = field(default_factory=list)
    credit: str = ""


def ease(t: float) -> float:
    """Start and stop gently."""
    t = min(max(t, 0), 1)
    return t * t * t * (t * (6 * t - 15) + 10)


def settle(t: float) -> float:
    """Arrive quickly, go a little too far, then settle."""
    t = min(max(t, 0), 1)
    return 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2


class StyledFilms(FfmpegFilms):
    """Draws each frame of a styled film, then hands the frames to FFmpeg."""

    async def make(
        self, plan: FilmPlan, load: LoadFile, subject: FindSubject | None = None
    ) -> Made:
        """Lay out every scene, film the table that they lie on, and mix the sound."""
        if not plan.look:
            return await super().make(plan, load, subject)
        with tempfile.TemporaryDirectory() as name:
            folder = Path(name)
            studio = _Studio(plan, LOOKS[plan.look], self._ffmpeg, folder)
            pages = []
            for i, shot in enumerate(plan.shots):
                photos = [await self._open(folder, i, shot, load)]
                paper_ = studio.on_paper(shot)
                masks = [await self._subject(photos[0], shot.cut and paper_, shot.focus, subject)]
                for extra in shot.extras:
                    data = await load(extra.key)
                    photos.append(await asyncio.to_thread(read_photo, data))
                    cut = extra.cut and paper_
                    masks.append(await self._subject(photos[-1], cut, extra.focus, subject))
                pages.append(await asyncio.to_thread(studio.lay_out, i, shot, photos, masks))
            clips = [await self._clip_sound(folder, i, s) for i, s in enumerate(plan.shots)]
            result = folder / "film.mp4"
            audio = folder / "sound.wav"
            await asyncio.to_thread(studio.mix, pages, clips, audio)
            await asyncio.to_thread(studio.film, pages, audio, result, self._seconds_allowed)
            seconds = await self._length(result)
            return Made(await asyncio.to_thread(result.read_bytes), round(seconds, 2))

    async def _open(self, folder: Path, i: int, shot: Shot, load: LoadFile) -> Art:
        """Read a photo, or the first frame of a clip."""
        data = await load(shot.key)
        if shot.photo:
            return await asyncio.to_thread(read_photo, data)
        source = folder / f"clip-{i}"
        await asyncio.to_thread(source.write_bytes, data)
        if shot.start >= await self._length(source):
            raise ProviderRejected(f"Scene {i + 1} starts after its clip ends")
        # fmt: off
        still = await self._run(
            self._ffmpeg, "-v", "error", "-nostdin", "-protocol_whitelist", "file,pipe",
            "-ss", f"{shot.start:.3f}", "-i", str(source), "-frames:v", "1",
            "-f", "image2", "-c:v", "mjpeg", "-q:v", "2", "pipe:1",
        )
        # fmt: on
        return await asyncio.to_thread(read_photo, still)

    @staticmethod
    async def _subject(
        photo: Art, wanted: bool, focus: float, subject: FindSubject | None
    ) -> Art | None:
        """Find what to cut out, on a smaller copy because that is all it needs."""
        if not wanted or subject is None:
            return None
        scale = min(1400 / max(photo.shape[:2]), 1)
        small = cv2.resize(photo, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        mask = await subject(small, focus)
        if mask is None:
            return None
        return cv2.resize(mask, (photo.shape[1], photo.shape[0]), interpolation=cv2.INTER_CUBIC)

    async def _clip_sound(self, folder: Path, i: int, shot: Shot) -> np.ndarray | None:
        """Take the sound of a clip, where there is some to keep."""
        source = folder / f"clip-{i}"
        if shot.photo or not shot.keep_sound or not await self._has_sound(source):
            return None
        # fmt: off
        raw = await self._run(
            self._ffmpeg, "-v", "error", "-nostdin", "-protocol_whitelist", "file,pipe",
            "-ss", f"{shot.start:.3f}", "-t", f"{shot.shown:.3f}", "-i", str(source), "-vn",
            "-ac", "1", "-ar", str(RATE), "-f", "f32le", "pipe:1",
        )
        # fmt: on
        return np.frombuffer(raw, np.float32)

    async def cover(
        self,
        file: bytes,
        shot: Shot,
        width: int,
        height: int,
        look: str | None = None,
        subject: FindSubject | None = None,
        others: Sequence[bytes] = (),
    ) -> bytes:
        """Make a thumbnail in a style, at whatever size is asked for."""
        if not look:
            return await super().cover(file, shot, width, height)
        if shot.photo:
            photo = await asyncio.to_thread(read_photo, file)
        else:

            async def load(key: str) -> bytes:
                return file

            with tempfile.TemporaryDirectory() as name:
                photo = await self._open(Path(name), 0, shot, load)
        photos = [photo, *[await asyncio.to_thread(read_photo, other) for other in others]]
        wanted = [(shot.cut, shot.focus), *((extra.cut, extra.focus) for extra in shot.extras)]
        masks = [
            await self._subject(picture, cut, focus, subject)
            for picture, (cut, focus) in zip(photos, wanted, strict=True)
        ]
        plan = FilmPlan(width, height, (shot,), look=look)
        studio = _Studio(plan, LOOKS[look], self._ffmpeg, Path())
        return await asyncio.to_thread(studio.cover, shot, photos, masks)


def read_photo(data: bytes) -> Art:
    """Open a photo the right way up, in ordinary colours, and no larger than is useful."""
    try:
        with Image.open(io.BytesIO(data)) as image:
            image.draft("RGB", (LARGEST_PHOTO, LARGEST_PHOTO))
            turned = ImageOps.exif_transpose(image).convert("RGB")
            turned.thumbnail((LARGEST_PHOTO, LARGEST_PHOTO), Image.Resampling.LANCZOS)
            return np.array(turned)
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        raise ProviderRejected("One of the photos could not be read") from error


class _Studio:
    """Everything that stays the same through one film."""

    def __init__(self, plan: FilmPlan, look: Look, ffmpeg: str, folder: Path) -> None:
        self.plan, self.look = plan, look
        self.w, self.h = plan.width, plan.height
        self.tall = self.h > self.w
        self.unit = min(self.w, self.h) / 1080
        self._ffmpeg, self._folder = ffmpeg, folder
        self._table: Art | None = None
        self._veil: Art | None = None
        self._notes: dict[str, Sprite] = {}
        # A thumbnail is one still, so its pictures can be larger and lower.
        self.still = False
        self._pin = paper.pin(int(46 * self.unit), look.accent)
        # Film grain and darker corners, made once.
        chance = np.random.default_rng(3)
        self._grain = [
            cv2.merge([chance.normal(128, 26, (self.h, self.w)).clip(0, 255).astype(np.uint8)] * 3)
            for _ in range(3)
        ]
        y, x = np.mgrid[-1 : 1 : self.h * 1j, -1 : 1 : self.w * 1j].astype(np.float32)
        dark = 1 - np.clip(np.hypot(x, y) - 0.72, 0, 1) * 0.52
        self._corners = cv2.merge([(dark * 255).astype(np.uint8)] * 3)

    # --- Laying out a scene ---

    def on_paper(self, shot: Shot) -> bool:
        """Say whether a scene is made of paper. Otherwise its real photos fill the screen."""
        if self.look.paper == "black":
            return False
        return shot.cut or (self.still and bool(shot.extras))

    def lay_out(self, i: int, shot: Shot, photos: list[Art], masks: list[Art | None]) -> Page:
        """Decide where everything in a scene goes and when it arrives."""
        look, page = self.look, Page(shot.seconds)
        photos = [paper.grade(photo, look) for photo in photos]
        page.credit = ", ".join(
            dict.fromkeys(c for c in (shot.credit, *(e.credit for e in shot.extras)) if c)
        )
        focuses = [shot.focus, *(extra.focus for extra in shot.extras)]
        if shot.quote and not self.still:
            self._paragraph(page, i, shot, shot.quote, photos, masks, focuses)
            shot = replace(shot, stamp="", note="", circle=None)
        elif not self.on_paper(shot):
            self._fill_screen(page, i, shot, photos, focuses)
        elif len(photos) == 1:
            self._one_piece(page, i, shot, photos[0], masks[0])
        else:
            self._several(page, i, shot, photos, masks, focuses)
        if i == 0:
            # The first frame must already have something to see.
            for item in page.items:
                item.at -= 0.3
        self._words(page, i, shot)
        page.captions = split_captions(shot, 21 if self.tall else 34)
        page.turns = [t for t in sentence_starts(shot)[1:] if 1.2 < t < shot.seconds - 0.8]
        return page

    def _spot(self, x: float, y: float) -> tuple[float, float]:
        """Turn a place on the screen, from 0 to 1, into a distance from the middle."""
        return (x - 0.5) * self.w, (y - 0.5) * self.h

    def _reader(self, i: int, shot: Shot, size: tuple[int, int]) -> Callable[[float], Art | None]:
        """Play a clip, filled to a size. Frames are read in order as the film is drawn."""
        w, h = size
        look = (
            f"fps={FRAMES},scale={w}:{h}:force_original_aspect_ratio=increase,"
            f"crop={w}:{h}:'min(max(iw*{shot.focus:.3f}-ow/2,0),iw-ow)':'(ih-oh)*0.42'"
        )
        # fmt: off
        command = [
            self._ffmpeg, "-v", "error", "-nostdin", "-protocol_whitelist", "file,pipe",
            "-ss", f"{shot.start:.3f}", "-t", f"{shot.shown + 0.1:.3f}",
            "-i", str(self._folder / f"clip-{i}"),
            "-vf", look, "-an", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
        ]
        # fmt: on
        process: subprocess.Popen[bytes] | None = None
        done, last = 0, None

        def read(t: float) -> Art | None:
            nonlocal process, done, last
            if process is None:
                process = subprocess.Popen(command, stdout=subprocess.PIPE)  # noqa: S603
            assert process.stdout  # noqa: S101 - asked for just above
            while done <= t * FRAMES:
                data = process.stdout.read(w * h * 3)
                done += 1
                if len(data) == w * h * 3:
                    last = paper.grade(np.frombuffer(data, np.uint8).reshape(h, w, 3), self.look)
                else:
                    break
            return last

        return read

    def _fill_screen(
        self, page: Page, i: int, shot: Shot, photos: list[Art], focuses: list[float]
    ) -> None:
        """Fill the screen with one real picture after another, in step with the voice."""
        photo = photos[0]
        w, h = int(self.w * 1.16), int(self.h * 1.16)
        page.full = paper.fit(photo, w, h, shot.focus)
        if not shot.photo:
            page.film = self._reader(i, shot, (self.w, self.h))
        starts = sentence_starts(shot)[-len(photos) :]
        for n in range(1, len(photos) if not self.still else 1):
            at = shot.seconds * n / len(photos)
            # A new sentence is the natural moment for a new picture.
            if len(starts) == len(photos) and 1 < starts[n] < shot.seconds - 1:
                at = starts[n] - 0.1
            page.more.append((at, paper.fit(photos[n], w, h, focuses[n])))
        page.pin = self._spot(0.5, 0.5)
        if shot.circle and self.look.line != "none":
            x, y = self._on_photo(photo, shot, (w, h), *shot.circle)
            page.ring = (x, y, 0.13 * min(self.w, self.h), 0.9)
            page.sounds.append((0.9, "scribble"))

    @staticmethod
    def _on_photo(
        photo: Art, shot: Shot, size: tuple[int, int], x: float, y: float
    ) -> tuple[float, float]:
        """Find where a spot on a photo ends up once the photo has been cropped to a size."""
        scale = max(size[0] / photo.shape[1], size[1] / photo.shape[0])
        wide, high = photo.shape[1] * scale, photo.shape[0] * scale
        left = np.clip(wide * shot.focus - size[0] / 2, 0, wide - size[0])
        top = (high - size[1]) * 0.42
        return float(wide * x - left - size[0] / 2), float(high * y - top - size[1] / 2)

    def _one_piece(self, page: Page, i: int, shot: Shot, photo: Art, mask: Art | None) -> None:
        """One picture on the page. A cut-out stands in front of a faded print of its own photo."""
        w, h = self.w, self.h
        turn = (-2.6, 2.2, -1.4, 3.0)[i % 4]
        spot = (
            self._spot(0.5, 0.6 if self.still else 0.485) if self.tall else self._spot(0.66, 0.44)
        )
        wide, high = (
            (w * 0.96, h * (0.66 if self.still else 0.49)) if self.tall else (w * 0.56, h * 0.68)
        )
        made = None
        if mask is not None and shot.photo:
            room = (
                (int(w * 0.98), int(h * (0.72 if self.still else 0.56)))
                if self.tall
                else (int(w * 0.56), int(h * 0.8))
            )
            made = paper.scissors(photo, mask, room, self.look)
        print_ = paper.fit(photo, int(wide), int(high), shot.focus)
        if made:
            grey = cv2.cvtColor(cv2.cvtColor(print_, cv2.COLOR_RGB2GRAY), cv2.COLOR_GRAY2RGB)
            soft = cv2.GaussianBlur(grey, (0, 0), 3 * self.unit)
            tone = np.full_like(soft, (176, 160, 138) if self.look.paper == "kraft" else 150)
            print_ = cv2.addWeighted(soft, 0.5, tone, 0.42, 0)
        if self.look.frame == "torn":
            # Another sheet peeks out from underneath.
            scrap = paper.scrap(int(wide * 0.72), int(high * 0.62), i)
            side = 1 if i % 2 else -1
            under = (spot[0] - side * wide * 0.2, spot[1] + high * 0.30)
            page.items.append(Item(scrap, *under, turn - side * 9, 0.96, 0, "drop", 0.8))
        back = Item(paper.frame(print_, self.look, i), *spot, turn, 1, 0.05)
        if not shot.photo:
            back.film = self._framed_clip(i, shot, (int(wide), int(high)))
        page.items.append(back)
        page.sounds.append((0.12, "paper"))
        if made:
            # Something cut along the ground sits on the foot of its print. The rest floats.
            grounded = mask is not None and (mask[-4:] > 110).mean() > 0.6
            rise = (high - made.size[1]) / 2 if grounded else -h * 0.015
            tilt = turn if grounded else -turn * 0.5
            page.items.append(Item(made, spot[0], spot[1] + rise, tilt, 1.14, 0.34, "rise", 1.9))
            page.sounds.append((0.42, "whoosh"))
        page.pin = (spot[0] + wide * 0.40 * (1 if i % 2 else -1), spot[1] - high * 0.44)
        if shot.circle:
            size = (int(wide), int(high))
            x, y = self._on_photo(photo, shot, size, *shot.circle)
            if made and mask is not None:
                x, y = self._on_cutting(mask, made, *shot.circle)
                y += (high - made.size[1]) / 2 if (mask[-4:] > 110).mean() > 0.6 else -h * 0.015
            page.ring = (spot[0] + x, spot[1] + y, 0.12 * min(w, h), 0.95)
            page.sounds.append((0.95, "scribble"))

    @staticmethod
    def _on_cutting(mask: Art, made: Sprite, x: float, y: float) -> tuple[float, float]:
        """Find where a spot on a photo is once its subject has been cut out."""
        ys, xs = np.where(mask[::4, ::4] > 110)
        pad = 0.04 * max(mask.shape)
        x0, x1 = max(xs.min() * 4 - pad, 0), min(xs.max() * 4 + pad, mask.shape[1])
        y0, y1 = max(ys.min() * 4 - pad, 0), min(ys.max() * 4 + pad, mask.shape[0])
        wide, high = made.size
        across = (mask.shape[1] * x - x0) / (x1 - x0) - 0.5
        down = (mask.shape[0] * y - y0) / (y1 - y0) - 0.5
        return float(np.clip(across, -0.5, 0.5) * wide), float(np.clip(down, -0.5, 0.5) * high)

    def _paragraph(
        self,
        page: Page,
        i: int,
        shot: Shot,
        quote: Quote,
        photos: list[Art],
        masks: list[Art | None],
        focuses: list[float],
    ) -> None:
        """A picture with a paragraph from its source, and a highlighter that follows the voice."""
        w, h = self.w, self.h
        side = 1 if i % 2 else -1
        if not self.on_paper(shot):
            # The cutting lies over the real picture.
            self._fill_screen(page, i, shot, photos, focuses)
            place = self._spot(0.5, 0.52)
            wide, most = (
                (int(w * 0.92), int(h * 0.4)) if self.tall else (int(w * 0.62), int(h * 0.6))
            )
            self._cutting(page, i, shot, quote, place, wide, most)
            return
        if self.tall:
            spot, size = self._spot(0.5, 0.345), (int(w * 0.86), int(h * 0.30))
            place, wide, most = self._spot(0.5, 0.625), int(w * 0.94), int(h * 0.36)
        else:
            spot, size = self._spot(0.2, 0.66), (int(w * 0.32), int(h * 0.40))
            place, wide, most = self._spot(0.68, 0.46), int(w * 0.6), int(h * 0.76)
        made = None
        if masks[0] is not None and shot.photo:
            made = paper.scissors(photos[0], masks[0], (size[0], int(size[1] * 1.2)), self.look)
        art = made or paper.frame(paper.fit(photos[0], *size, shot.focus), self.look, i)
        back = Item(art, *spot, 2.0 * side, 1, 0.05, "rise" if made else "drop")
        if not shot.photo:
            back.film = self._framed_clip(i, shot, size)
        page.items.append(back)
        page.sounds.append((0.12, "paper"))
        self._cutting(page, i, shot, quote, place, wide, most)
        page.pin = (spot[0] - size[0] * 0.36 * side, spot[1] - size[1] * 0.42)

    def _cutting(
        self,
        page: Page,
        i: int,
        shot: Shot,
        quote: Quote,
        place: tuple[float, float],
        wide: int,
        most: int,
    ) -> None:
        """Lay down a paragraph, and highlight its words as they are read."""
        sheet = paper.cutting(quote, wide, most, self.look, i)
        said = sentence_starts(shot)
        # It starts once the paper has landed and the voice has reached the point.
        start = max(said[0] if said else 0, 0.45) + 0.55
        length = min(max(shot.seconds * 0.38, 1.0), 2.8)
        steps: dict[int, Sprite] = {}

        def picture(t: float) -> Sprite:
            step = round(ease((t - start) / length) * 60)
            if step not in steps:
                steps.clear()
                steps[step] = sheet.marked(step / 60)
            return steps[step]

        angle = (-0.9 if i % 2 else 0.9) if self.look.steps < 30 else 0
        page.items.append(Item(sheet.sprite, *place, angle, 1.2, 0.3, "drop", 1.8, picture))
        page.sounds += [(0.4, "paper"), (start, "scribble")]

    def _several(
        self,
        page: Page,
        i: int,
        shot: Shot,
        photos: list[Art],
        masks: list[Art | None],
        focuses: list[float],
    ) -> None:
        """Two or three pictures that arrive in turn, joined by a line."""
        w, h = self.w, self.h
        flip = -1 if i % 2 else 1
        cuttings = [
            paper.scissors(photo, mask, (int(w * 0.6), int(h * 0.55)), self.look)
            if mask is not None and (n or shot.photo)
            else None
            for n, (photo, mask) in enumerate(zip(photos, masks, strict=True))
        ]
        tall_ones = [made for made in cuttings if made and made.size[1] > made.size[0] * 1.15]
        if self.tall and len(photos) == 2 and len(tall_ones) == 2:
            # Two tall cut-outs stand side by side.
            spots = [(0.27, 0.52), (0.71, 0.53)]
            sizes = [(0.52, 0.54), (0.56, 0.5)]
            if self.still:
                spots, sizes = [(0.28, 0.62), (0.70, 0.64)], [(0.56, 0.62), (0.62, 0.56)]
        elif self.tall and len(photos) == 2:
            spots = [(0.5 - 0.07 * flip, 0.37), (0.5 + 0.08 * flip, 0.625)]
            sizes = [(0.80, 0.31), (0.77, 0.28)]
        elif self.tall and len(photos) == 3 and len(tall_ones) == 2:
            # Two tall cut-outs stand in front of a wide print.
            order = sorted(range(3), key=lambda n: any(cuttings[n] is made for made in tall_ones))
            photos, masks = [photos[n] for n in order], [masks[n] for n in order]
            focuses, cuttings = [focuses[n] for n in order], [cuttings[n] for n in order]
            low = 0.08 if self.still else 0
            spots = [(0.5, 0.56 + low), (0.26, 0.49 + low), (0.70, 0.52 + low)]
            sizes = [(0.95, 0.36 + low), (0.52, 0.56 + low / 2), (0.60, 0.48 + low / 2)]
        elif self.tall:
            off = 0.15 * flip
            down = 0.055 if i == 0 else 0
            spots = [(0.5 - off, 0.36 + down), (0.5 + off, 0.505 + down * 0.8), (0.5 - off, 0.665)]
            sizes = [(0.62, 0.225), (0.62, 0.225), (0.64, 0.215)]
        else:
            spots = [(0.31, 0.47), (0.70, 0.45), (0.52, 0.66)]
            sizes = [(0.42, 0.56), (0.42, 0.52), (0.28, 0.36)]
        gap = min(shot.seconds * 0.75 / len(photos), 2.4)
        # Each picture lands as its own sentence starts, where there are enough sentences.
        cues = sentence_starts(shot)[-len(photos) :]
        before: tuple[float, float] | None = None
        for n, (photo, mask, focus) in enumerate(
            zip(photos[:3], masks[:3], focuses[:3], strict=True)
        ):
            x, y = self._spot(*spots[n])
            wide, high = int(sizes[n][0] * w), int(sizes[n][1] * h)
            at = cues[n] - 0.1 if len(cues) == len(photos) and i == 0 else 0.05 + n * gap
            if n == 0:
                at = 0.05
            made = None
            if cuttings[n] and mask is not None:
                made = paper.scissors(photo, mask, (wide, int(high * 1.15)), self.look)
            turn = (-3.4, 3.0, -2.0)[n] * flip
            sprite = made or paper.frame(paper.fit(photo, wide, high, focus), self.look, i * 3 + n)
            item = Item(sprite, x, y, turn, 1 + n * 0.05, at)
            if made:
                item.angle, item.how, item.lift = turn * 0.4, "rise", 1.7
            if n == 0 and not shot.photo:
                item.film = self._framed_clip(i, shot, (wide, high))
            page.items.append(item)
            page.sounds.append((max(at, 0) + 0.08, "paper"))
            wide, high = sprite.size
            corner = (x + wide * 0.36 * flip * (1 if n % 2 == 0 else -1), y - high * 0.42)
            if made:
                corner = (x, y - high * 0.40)
            if before:
                page.strings.append((before, corner, at + 0.35))
            before = corner
            if n == 0:
                page.pin = corner

    def _framed_clip(
        self, i: int, shot: Shot, size: tuple[int, int]
    ) -> Callable[[float], Sprite | None]:
        """Play a clip inside a paper frame."""
        read = self._reader(i, shot, size)

        def picture(t: float) -> Sprite | None:
            art = read(t)
            return None if art is None else paper.frame(art, self.look, i)

        return picture

    def _words(self, page: Page, i: int, shot: Shot) -> None:
        """Add the heading, one row after another, and any stamp."""
        look = self.look
        photo = page.full is not None or look.paper in ("black", "grid")
        if shot.headline:
            text = shot.headline.upper() if look.upper else shot.headline
            first = i == 0
            if self.tall:
                space = (self.w * 0.86, self.h * (0.24 if first else 0.17))
                middle = self._spot(0.5, 0.17 if first else 0.15)
            elif page.full is not None:
                space, middle = (self.w * 0.6, self.h * 0.34), self._spot(0.35, 0.3)
            else:
                space, middle = (self.w * 0.31, self.h * 0.42), self._spot(0.19, 0.31)
                if len(shot.extras):
                    space, middle = (self.w * 0.7, self.h * 0.13), self._spot(0.5, 0.1)
            rows, size = paper.rows_for(
                paper.font_for(look.heading, text), text, *space, 3 if first or not self.tall else 2
            )
            size = min(size, int(self.w * (0.17 if self.tall else 0.085)))
            step = size * (1.28 if look.plate in ("strip", "tag", "burst") else 1.02)
            for n, row in enumerate(rows):
                sprite = paper.heading_row(row, size, look, n, photo)
                x = middle[0] + (n - (len(rows) - 1) / 2) * size * (0.22 if look.steps < 30 else 0)
                y = middle[1] + (n - (len(rows) - 1) / 2) * step
                angle = (-1.8, 1.2, -0.8)[n % 3] if look.steps < 30 else 0
                at = (0.1 if first else 0.3) + n * 0.16
                how = (
                    {"slam": "slam", "flash": "slam"}.get(self.plan.opening, "slide")
                    if first
                    else "slide"
                )
                how = "write" if look.plate == "none" and how == "slide" else how
                lift = 1.2 if look.plate != "none" else 0.6
                page.items.append(Item(sprite, x, y, angle, 1.2, at, how, lift))
                page.sounds.append((at + 0.06, "thud" if how == "slam" else "tick"))
        if shot.note:
            size = int(min(self.w, self.h) * 0.036)
            sprite = paper.typed(shot.note, size, look, 25 if self.tall else 24, i)
            left = bool(i % 2)
            x, y = self._spot(0.31 if left else 0.69, 0.715) if self.tall else self._spot(0.2, 0.68)
            at = min(0.8, shot.seconds * 0.3)
            angle = (2.4 if left else -2.2) if look.steps < 30 else 0
            until = page.more[0][0] + SWAP / 2 if page.more else math.inf
            page.items.append(Item(sprite, x, y, angle, 1.22, at, "slide", 1.3, until=until))
            page.sounds.append((at + 0.08, "paper"))
        if shot.stamp:
            size = int(min(self.w, self.h) * (0.105 if len(shot.stamp) < 8 else 0.07))
            sprite = paper.stamp(shot.stamp, size, look, photo or page.full is not None)
            x, y = self._spot(0.79 if i % 2 else 0.22, 0.70) if self.tall else self._spot(0.2, 0.84)
            at = min(1.0, shot.seconds * 0.35)
            page.items.append(Item(sprite, x, y, -8 if look.steps < 30 else 0, 1.24, at, "slam", 0))
            page.sounds.append((at + 0.1, "thud"))

    # --- Filming ---

    def film(self, pages: list[Page], audio: Path, result: Path, allowed: float) -> None:
        """Draw every frame and send it straight to FFmpeg, so none is kept."""
        plan = self.plan
        total = sum(page.seconds for page in pages)
        total = min(total, plan.stop_after or total)
        # fmt: off
        command = [
            self._ffmpeg, "-v", "error", "-nostdin", "-y",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{self.w}x{self.h}", "-r", str(FRAMES),
            "-i", "pipe:0", "-i", str(audio),
            "-af", "loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000",
            "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-profile:v", "high",
            "-maxrate", plan.bitrate, "-bufsize", plan.bitrate, "-g", str(FRAMES * 2),
            "-c:a", "aac", "-b:a", "192k", "-t", f"{total:.3f}", "-movflags", "+faststart",
            "-map_metadata", "-1", *MADE_BY, str(result),
        ]
        # fmt: on
        process = subprocess.Popen(command, stdin=subprocess.PIPE)  # noqa: S603
        assert process.stdin  # noqa: S101 - asked for just above
        try:
            for frame in self.frames(pages, round(total * FRAMES)):
                process.stdin.write(frame.data)
            process.stdin.close()
            code = process.wait(allowed)
        except BrokenPipeError:
            code = 1
        finally:
            if process.poll() is None:
                process.kill()
        if code:
            raise ProviderRejected("The film could not be put together")

    def frames(self, pages: list[Page], count: int) -> Iterator[Art]:
        """Draw each frame in turn."""
        starts = [0.0]
        for page in pages:
            starts.append(starts[-1] + page.seconds)
        at = 0
        for n in range(count):
            t = n / FRAMES
            while at < len(pages) - 1 and t >= starts[at + 1]:
                at += 1
            canvas = self._moment(pages, starts, at, t)
            canvas = cv2.multiply(canvas, self._corners, scale=1 / 255)
            level = 0.03
            grain = self._grain[(n // 2) % len(self._grain)]
            canvas = cv2.addWeighted(canvas, 1, grain, level, -128 * level)
            self._captions(canvas, pages[at], t - starts[at])
            left = starts[-1] - t
            if left < 0.4 and count >= starts[-1] * FRAMES - 1:
                canvas = cv2.convertScaleAbs(canvas, alpha=max(left / 0.4, 0))
            yield canvas

    def _moment(self, pages: list[Page], starts: list[float], at: int, t: float) -> Art:
        """Draw the table as the camera sees it, including any move to the next scene."""
        move, half = self.look.move, MOVES[self.look.move] / 2
        here = t - starts[at]
        if at == 0 and self.plan.opening == "flash" and t < self._flash_length(pages):
            return self._flash(pages, t)
        going = at + 1 < len(pages) and t > starts[at + 1] - half
        coming = at > 0 and here < half
        if not going and not coming:
            return self._draw([(pages[at], here, at, (0.0, 0.0), 1.0)])
        a = at if going else at - 1
        part = ease((t - starts[a + 1] + half) / (half * 2))
        old, new = pages[a], pages[a + 1]
        old_t, new_t = t - starts[a], t - starts[a + 1]
        if move in ("pan", "whip"):
            dx, dy = PATH[a % len(PATH)] if move == "pan" else (1.0 if a % 2 else -1.0, 0.0)
            step = (dx * self.w * 1.06, dy * self.h * 1.06)
            canvas = self._draw(
                [
                    (old, old_t, a, (-step[0] * part, -step[1] * part), 1.0),
                    (new, new_t, a + 1, (step[0] * (1 - part), step[1] * (1 - part)), 1.0),
                ],
                (step, part),
            )
            if move == "whip":
                blur = int(abs(math.sin(math.pi * part)) * 90 * self.unit)
                canvas = cv2.blur(canvas, (blur, 1)) if blur > 1 else canvas
            return canvas
        first = self._draw([(old, old_t, a, (0, 0), 1 + part * (0.5 if move == "zoom" else 0.04))])
        second = self._draw(
            [(new, new_t, a + 1, (0, 0), 1 + (part - 1) * (0.25 if move == "zoom" else -0.05))]
        )
        mixed = cv2.addWeighted(first, 1 - part, second, part, 0)
        if self.look.paper == "ivory":
            # Light spills in as one memory becomes the next.
            glow = math.sin(math.pi * part) * 0.5
            mixed = cv2.addWeighted(mixed, 1, np.full_like(mixed, (255, 196, 168)), glow * 0.55, 0)
        return mixed

    def _flash_length(self, pages: list[Page]) -> float:
        """How long the burst of pictures at the start lasts."""
        return min(len(pages), 8) * 0.1

    def _flash(self, pages: list[Page], t: float) -> Art:
        """Show a glimpse of every scene, one after another."""
        n = min(int(t / 0.1), len(pages) - 1)
        page = pages[n]
        return self._draw([(page, page.seconds, n, (0, 0), 1.12 + 0.6 * (t % 0.1))], heading=False)

    def _draw(
        self,
        views: list[tuple[Page, float, int, tuple[float, float], float]],
        journey: tuple[tuple[float, float], float] | None = None,
        heading: bool = True,
    ) -> Art:
        """Draw one or two scenes, each moved by the camera, and the thread between them."""
        canvas = self._surface(views[0][2], views[0][3], views[0][4])
        middles = []
        for page, t, i, (dx, dy), zoom in views:
            slow = 1 + 0.05 * min(max(t / page.seconds, 0), 1.1)
            push = slow + 0.12 * self._closer(page, t)
            middle = (self.w / 2 + dx, self.h / 2 + dy)
            middles.append((middle, zoom * push))
            if page.full is not None:
                self._filled(canvas, page, t, i, middle, zoom)
            for item in page.items:
                if item.depth < 1.2:
                    self._item(canvas, item, t, middle, zoom, push)
            if heading:
                self._strings(canvas, page, t, middle, zoom * push)
                self._ring(canvas, page, t, middle, zoom * push)
        if journey and self.look.line != "none":
            (old, new) = views
            if old[0].full is None and new[0].full is None:
                a = self._at(old[0].pin, *middles[0])
                b = self._at(new[0].pin, *middles[1])
                self._line(canvas, a, b, min(journey[1] * 1.5, 1))
        # Words go on last, so that thread runs behind them.
        for (page, t, _, (dx, dy), zoom), (middle, _) in zip(views, middles, strict=True):
            # They stay put when the camera moves in, so a heading is never cut off.
            slow = 1 + 0.03 * min(max(t / page.seconds, 0), 1.1)
            for item in page.items:
                if heading and item.depth >= 1.2:
                    self._item(canvas, item, t, middle, zoom, slow)
            if page.credit and abs(dx) + abs(dy) < 2 * self.unit:
                self._credit(canvas, page.credit)
        return canvas

    @staticmethod
    def _at(
        spot: tuple[float, float], middle: tuple[float, float], zoom: float
    ) -> tuple[float, float]:
        """Where a spot on a page is on the screen."""
        return middle[0] + spot[0] * zoom, middle[1] + spot[1] * zoom

    def _closer(self, page: Page, t: float) -> float:
        """How far the camera has moved in, from 0 to 1. It goes in and out with the sentences."""
        near = 0.0
        for n, turn in enumerate(page.turns):
            if t < turn:
                break
            aim = 1.0 - n % 2
            near += (aim - near) * ease((t - turn) / 0.45)
        # Back out before leaving.
        return near * (1 - ease((t - page.seconds + 0.55) / 0.5))

    def _surface(self, i: int, move: tuple[float, float], zoom: float) -> Art:
        """The table itself, which slides past as the camera moves."""
        if self._table is None:
            extra = 1.3
            self._table = paper.background(self.look, int(self.w * extra), int(self.h * extra), 11)
        wide, high = self._table.shape[1], self._table.shape[0]
        room = (wide - self.w, high - self.h)
        # The same sheet, from a different corner each time, meeting itself in the middle.
        home = ((i % 2) * room[0], ((i // 2) % 2) * room[1])
        x = home[0] - move[0] / (self.w * 1.06) * (room[0] if i % 2 == 0 else -room[0])
        y = home[1] - move[1] / (self.h * 1.06) * (room[1] if (i // 2) % 2 == 0 else -room[1])
        matrix = np.array([[zoom, 0, -x * zoom], [0, zoom, -y * zoom]], np.float64)
        return cv2.warpAffine(
            self._table,
            matrix,
            (self.w, self.h),
            flags=cv2.INTER_LINEAR,
            borderMode=cv2.BORDER_REFLECT,
        )

    def _filled(
        self, canvas: Art, page: Page, t: float, i: int, middle: tuple[float, float], zoom: float
    ) -> None:
        """Draw the picture that fills the screen, moving slowly, or melting into the next."""
        assert page.full is not None  # noqa: S101 - checked by the caller
        closer = self._closer(page, t)
        turns = [(0.0, page.full), *page.more]
        now = max(n for n, (at, _) in enumerate(turns) if at <= max(t, 0))
        for n in range(max(now - 1, 0), now + 1):
            at, art = turns[n]
            seen = ease((t - at) / SWAP) if n else 1.0
            if n < now and t - turns[now][0] >= SWAP:
                continue
            until = turns[n + 1][0] if n + 1 < len(turns) else page.seconds
            part = min(max((t - at) / (until - at), 0), 1.2)
            slide = (part - 0.5) * 0.05 * self.w * (1 if (i + n) % 2 else -1)
            grow = (1 + 0.05 * part + 0.12 * closer) * zoom
            if page.film and not n:
                still = page.film(max(t, 0))
                if still is not None:
                    art, slide, grow = still, 0, max(1.0, zoom)
            flat = np.full(art.shape[:2], 255, np.uint8)
            base = Sprite(art, flat, flat[:2, :2])
            place = paper.place(base, middle[0] + slide, middle[1], grow)
            paper.lay(canvas, base, place, seen, 0)
        # Darken the top and foot, where the words go.
        if page.items or page.captions:
            down = round(middle[1] - self.h / 2)
            across = round(middle[0] - self.w / 2)
            spare = int(self.w * 0.08)
            x0, x1 = max(across - spare, 0), min(across + self.w + spare, self.w)
            if x1 > x0:
                top = max(int(down - self.h * 0.08), 0)
                foot = min(int(down + self.h * 1.08), self.h)
                veil = self._shade()[self.h - down + top : self.h - down + foot, x0:x1]
                part_ = canvas[top:foot, x0:x1]
                canvas[top:foot, x0:x1] = cv2.multiply(part_, veil, scale=1 / 255)

    def _shade(self) -> Art:
        """A veil that is darker at the top and foot, and carries on above and below the screen."""
        if self._veil is None:
            y = np.linspace(-1, 2, self.h * 3, dtype=np.float32)
            top, foot = np.clip(1 - y / 0.36, 0, 1) ** 1.3, np.clip((y - 0.62) / 0.38, 0, 1)
            column = ((1 - 0.62 * top - 0.5 * foot) * 255).astype(np.uint8)[:, None]
            self._veil = cv2.merge([np.repeat(column, self.w, 1)] * 3)
        return self._veil

    def _item(
        self,
        canvas: Art,
        item: Item,
        t: float,
        middle: tuple[float, float],
        zoom: float,
        push: float,
    ) -> None:
        """Draw one thing as it arrives, and after that as it lies there."""
        # Stop motion: paper moves a few times a second, though the camera is always smooth.
        steps = self.look.steps
        now = t if steps >= 30 else math.floor(t * steps) / steps
        since = now - item.at
        if since < 0 or t >= item.until:
            return
        sprite = item.sprite
        if item.film:
            sprite = item.film(max(t, 0)) or sprite
        fast = 0.3 if item.how in ("slam", "slide") else 0.46
        p = settle(since / fast) if self.look.move != "fade" else ease(since / (fast * 2))
        scale, angle, alpha, x, y, lift, squash = (
            1.0,
            item.angle,
            1.0,
            item.x,
            item.y,
            item.lift,
            1.0,
        )
        gone = 1 - p
        if item.how == "drop":
            scale, angle, lift = 1 + gone * 0.35, angle + gone * 9, lift * (1 + max(gone, 0) * 4)
            y += gone * self.h * 0.10
            alpha = min(since / 0.05 + 0.6, 1)
        elif item.how == "rise":
            y += gone * self.h * 0.42
            angle -= gone * 7
            alpha = min(since / 0.08 + 0.2, 1)
        elif item.how == "slam":
            scale, alpha = 1 + max(gone, 0) * 0.8, min(since / 0.1 + 0.15, 1)
        elif item.how == "slide":
            x -= gone * self.w * 0.7
        else:
            alpha, y = ease(since / 0.7), y + (1 - ease(since / 0.7)) * self.h * 0.012
        # Paper is never quite still.
        if steps < 30 and since > fast:
            beat = int(now * 4) + int(item.x)
            angle += ((beat * 37) % 7 - 3) * 0.055
        else:
            y += math.sin(t * 1.1 + item.x) * 1.6 * self.unit * item.depth
        grow = 1 + (push - 1) * item.depth
        spot = (middle[0] + x * zoom * grow, middle[1] + y * zoom * grow)
        shift = (item.depth - 1) * 0.35
        spot = (
            spot[0] + (middle[0] - self.w / 2) * shift,
            spot[1] + (middle[1] - self.h / 2) * shift,
        )
        paper.lay(
            canvas,
            sprite,
            paper.place(sprite, *spot, scale * zoom * grow, angle, squash),
            alpha,
            lift,
        )

    def _line(
        self, canvas: Art, a: tuple[float, float], b: tuple[float, float], part: float
    ) -> None:
        """Draw thread, a dotted route or a wire between two points, up to some part of it."""
        if part <= 0:
            return
        far = math.hypot(b[0] - a[0], b[1] - a[1])
        sag = far * (
            0.05 if self.look.line == "thread" else 0.12 if self.look.line == "route" else 0
        )
        steps = np.linspace(0, part, 60)
        points = np.stack(
            [
                a[0] + (b[0] - a[0]) * steps,
                a[1] + (b[1] - a[1]) * steps + sag * 4 * steps * (1 - steps),
            ],
            1,
        )
        thick = max(int(7 * self.unit), 2)
        # Thirty-seconds of a pixel, so the line glides.
        fine = np.round(points * 32).astype(np.int32)[:, None]
        if self.look.line == "thread":
            shadow = canvas.copy()
            move = np.array([[int(5 * 32 * self.unit), int(10 * 32 * self.unit)]])
            cv2.polylines(shadow, [fine + move], False, (40, 30, 24), thick, cv2.LINE_AA, 5)
            cv2.addWeighted(shadow, 0.35, canvas, 0.65, 0, canvas)
            cv2.polylines(canvas, [fine], False, THREAD, thick, cv2.LINE_AA, 5)
            cv2.polylines(
                canvas, [fine - 40], False, (226, 82, 78), max(thick // 3, 1), cv2.LINE_AA, 5
            )
        elif self.look.line == "route":
            count = max(int(far / (34 * self.unit)), 2)
            for s in np.linspace(0, 1, count):
                if s <= part:
                    at = (
                        int((a[0] + (b[0] - a[0]) * s) * 32),
                        int((a[1] + (b[1] - a[1]) * s + sag * 4 * s * (1 - s)) * 32),
                    )
                    cv2.circle(
                        canvas, at, int(8 * self.unit * 32), self.look.accent, -1, cv2.LINE_AA, 5
                    )
        else:
            cv2.polylines(
                canvas, [fine], False, self.look.accent, max(thick // 2, 1), cv2.LINE_AA, 5
            )
        for spot, seen in ((a, True), (b, part >= 0.98)):
            if seen:
                paper.lay(canvas, self._pin, paper.place(self._pin, *spot), 1, 0.7)

    def _strings(
        self, canvas: Art, page: Page, t: float, middle: tuple[float, float], zoom: float
    ) -> None:
        """Join the pictures inside a scene."""
        if self.look.line == "none":
            return
        for a, b, at in page.strings:
            self._line(
                canvas, self._at(a, middle, zoom), self._at(b, middle, zoom), ease((t - at) / 0.5)
            )
        if not page.strings and page.full is None and t > 0.5:
            paper.lay(
                canvas, self._pin, paper.place(self._pin, *self._at(page.pin, middle, zoom)), 1, 0.7
            )

    def _ring(
        self, canvas: Art, page: Page, t: float, middle: tuple[float, float], zoom: float
    ) -> None:
        """Draw round something with a marker pen."""
        if not page.ring or t < page.ring[3]:
            return
        x, y, size, at = page.ring
        part = ease((t - at) / 0.6)
        turn = np.linspace(-2.2, -2.2 + 2 * math.pi * 1.12 * part, 90)
        wobble = 1 + 0.05 * np.sin(turn * 2.3) + 0.03 * turn / 6
        spot = self._at((x, y), middle, zoom)
        points = np.stack(
            [spot[0] + np.cos(turn) * size * 1.12 * wobble, spot[1] + np.sin(turn) * size * wobble],
            1,
        )
        fine = np.round(points * 32).astype(np.int32)[:, None]
        thick = max(int(9 * self.unit), 2)
        cv2.polylines(canvas, [fine], False, self.look.accent, thick, cv2.LINE_AA, 5)

    def _credit(self, canvas: Art, text: str) -> None:
        """Name whoever took the pictures, small and at the very edge."""
        if text not in self._notes:
            size = int(19 * self.unit)
            while size > 9 and paper.measure("plain", size, f"Photos: {text}") > self.w * 0.92:
                size -= 1
            self._notes[text] = paper.word(
                f"Photos: {text}", size, "plain", (255, 255, 255), (20, 16, 14), 2
            )
        note = self._notes[text]
        spot = (self.w * 0.03 + note.size[0] / 2, self.h * (0.985 if self.tall else 0.975))
        paper.lay(canvas, note, paper.place(note, *spot), 0.8, 0)

    def _captions(self, canvas: Art, page: Page, t: float) -> None:
        """Show a few words at a time, and light up the one being said."""
        look = self.look
        now = next((c for c in page.captions if c[0] <= t < c[1]), None)
        if not now:
            return
        name = "DMSerifDisplay-Regular" if look.heading == "GreatVibes-Regular" else look.heading
        size = int(min(self.w, self.h) * (0.078 if self.tall else 0.062))
        thick = max(int(size * 0.075), 2)
        words = [(w.upper() if look.upper else w, a, b) for w, a, b in now[2]]
        name = paper.font_for(name, " ".join(w for w, _, _ in words))
        gap = size * 0.24
        while sum(paper.measure(name, size, w) + gap for w, _, _ in words) > self.w * 0.9:
            size = int(size * 0.94)
            gap = size * 0.24
        widths = [paper.measure(name, size, w) for w, _, _ in words]
        x = self.w / 2 - (sum(widths) + gap * (len(words) - 1)) / 2
        y = self.h * (0.83 if self.tall else 0.91)
        rise = settle((t - now[0]) / 0.18)
        for (text, start, end), wide in zip(words, widths, strict=True):
            said = start <= t < end
            tone = (255, 255, 255)
            if said:
                tone = (255, 92, 84) if look.accent[0] > 150 else (120, 196, 255)
            sprite = paper.word(text, size, name, tone, (18, 14, 14), thick)
            scale = (0.86 + 0.14 * rise) * (1.07 if said else 1)
            paper.lay(canvas, sprite, paper.place(sprite, x + wide / 2, y, scale), 1, 0.4)
            x += wide + gap

    # --- Sound ---

    def mix(self, pages: list[Page], clips: list[np.ndarray | None], file: Path) -> None:
        """Mix voices, clip sound, small effects and music, with music low while people speak."""
        total = sum(page.seconds for page in pages) + 1
        out = np.zeros(int(total * RATE), np.float32)
        quiet_until = 0
        level = np.ones_like(out) * 0.5
        spoken = any(shot.voice for shot in self.plan.shots)

        def add(track: np.ndarray, at: float, loud: float) -> None:
            start = max(int(at * RATE), 0)
            piece = track[: max(len(out) - start, 0)]
            out[start : start + len(piece)] += piece * loud

        at = 0.0
        if self.plan.opening == "flash":
            for n in range(min(len(pages), 8)):
                add(sound("tick", n), n * 0.1, 1.2)
        for i, (page, shot, own) in enumerate(zip(pages, self.plan.shots, clips, strict=True)):
            if own is not None:
                add(own, at, 0.2 if shot.voice else 0.9)
            if shot.voice:
                voice = _read_wav(shot.voice)
                add(voice, at, 1.15)
                start, end = int(at * RATE), int(at * RATE) + len(voice)
                # The music stays down between scenes, so it never swells into a short breath.
                level[quiet_until if start - quiet_until < RATE else start : end] = 0.2
                quiet_until = end
            quiet = 0.62 if spoken else 0.9
            for when, kind in page.sounds:
                if when < page.seconds:
                    add(sound(kind, i), at + when, quiet)
            if i:
                add(sound("whoosh", i), at - 0.3, quiet * 0.9)
            at += page.seconds
        if self.plan.beat:
            beat = _read_wav(self.plan.beat)
            music = np.tile(beat, math.ceil(len(out) / len(beat)))[: len(out)]
            # Ease the music down and up again instead of switching it.
            width = int(RATE * 0.35)
            smooth = np.convolve(level[::200], np.ones(width // 200) / (width // 200), "same")
            out += music * np.interp(np.arange(len(out)), np.arange(len(smooth)) * 200, smooth)
        out = np.tanh(out * 0.9)
        with wave.open(str(file), "wb") as made:
            made.setnchannels(1)
            made.setsampwidth(2)
            made.setframerate(RATE)
            made.writeframes((out * 32000).astype("<i2").tobytes())

    # --- Thumbnails ---

    def cover(self, shot: Shot, photos: list[Art], masks: list[Art | None]) -> bytes:
        """Make one still, at full size, as a JPEG."""
        self.still = True
        page = self.lay_out(0, replace(shot, seconds=4), photos, masks)
        page.credit = ""
        for item in page.items:
            item.at = -9
        canvas = self._draw([(page, 1.0, 0, (0.0, 0.0), 1.0)])
        canvas = cv2.multiply(canvas, self._corners, scale=1 / 255)
        done, data = cv2.imencode(".jpg", canvas[:, :, ::-1], [cv2.IMWRITE_JPEG_QUALITY, 92])
        if not done:
            raise ProviderRejected("The thumbnail could not be made")
        return bytes(data)


def _read_wav(data: bytes) -> np.ndarray:
    """Read a recording as one channel at the film's rate."""
    with wave.open(io.BytesIO(data)) as file:
        raw = np.frombuffer(file.readframes(file.getnframes()), "<i2").astype(np.float32) / 32768
        raw = raw.reshape(-1, file.getnchannels()).mean(1)
        rate = file.getframerate()
    want = int(len(raw) * RATE / rate)
    return np.interp(np.linspace(0, len(raw), want, False), np.arange(len(raw)), raw).astype(
        np.float32
    )


def sentence_starts(shot: Shot) -> list[float]:
    """List when each sentence in a scene starts."""
    starts, fresh = [], True
    for caption in shot.captions:
        words = caption.text.split()
        letters, at = sum(len(w) + 1 for w in words), caption.start
        for word in words:
            if fresh:
                starts.append(at)
            at += (caption.end - caption.start) * (len(word) + 1) / letters
            fresh = word[-1] in ".?!"
    return starts


def split_captions(
    shot: Shot, across: int
) -> list[tuple[float, float, list[tuple[str, float, float]]]]:
    """Break captions into a few words at a time, and work out when each word is said."""
    pages = []
    for caption in shot.captions:
        words = caption.text.split()
        letters = sum(len(w) + 1 for w in words)
        at = caption.start
        row: list[tuple[str, float, float]] = []
        for word in words:
            until = at + (caption.end - caption.start) * (len(word) + 1) / letters
            if row and sum(len(part[0]) + 1 for part in row) + len(word) > across:
                pages.append((row[0][1], at, row))
                row = []
            row.append((word, at, until))
            at = until
            if word[-1] in ".?!":
                pages.append((row[0][1], at, row))
                row = []
        if row:
            pages.append((row[0][1], at, row))
    return pages
