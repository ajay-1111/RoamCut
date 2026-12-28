# RoamCut. Author: Ajay Reddy Gopu
"""How a film is put together: its scenes, how long they last and what is said when."""

import io
import re
import textwrap
import wave
from dataclasses import dataclass
from typing import Annotated, Literal

import numpy as np
from pydantic import BaseModel, ConfigDict, Field, model_validator

from roamcut_api.core.beats import Style
from roamcut_api.core.looks import LookName
from roamcut_api.core.moods import MOODS, MoodName
from roamcut_api.providers.ports import Words

type Opening = Literal["slam", "flash", "drop"]
type Format = Literal["REEL", "VLOG"]

# Ordinary speech. Used to estimate a film before any voice is paid for.
LETTERS_A_SECOND = 14.5
# A figure is one letter to write but several to say, and a comma or full stop is a breath.
SLOW = 4
# Quiet before the first line, between lines and after the last. Together they are one short
# breath, so the voice carries on from scene to scene and nobody is left waiting.
LEAD, GAP, TAIL = 0.08, 0.2, 0.1
# How long the last picture stays once everything has been said.
ENDING = 0.8
# Quiet inside a recording: what is left at each end, and the longest pause within a line.
EDGE, LONGEST_PAUSE = 0.03, 0.4
# How far a real voice may run past the estimate before the film is refused.
SPARE = 1.12
SHAPES: dict[Format, tuple[int, int]] = {"REEL": (9, 16), "VLOG": (16, 9)}


type Share = Annotated[float, Field(ge=0, le=1)]


class Line(BaseModel):
    """Something said in a scene, and the voice that says it."""

    model_config = ConfigDict(extra="forbid")
    voice: str = Field(max_length=60)
    text: str = Field(min_length=1, max_length=1000)


class ExtraDesign(BaseModel):
    """Another photo in the same scene, for styled films."""

    model_config = ConfigDict(extra="forbid")
    key: str = Field(max_length=200)
    cut: bool = False
    focus: float = Field(default=0.5, ge=0, le=1)


class QuoteDesign(BaseModel):
    """A paragraph from a source. The server writes these, and people can only take them out."""

    model_config = ConfigDict(extra="forbid")
    text: str = Field(max_length=420)
    highlight: str = Field(max_length=200)
    publisher: str = Field(max_length=120)
    title: str = Field(max_length=200)
    before: str = Field(default="", max_length=200)
    after: str = Field(default="", max_length=200)


class SceneDesign(BaseModel):
    """One clip or photo, with any words spoken over it."""

    model_config = ConfigDict(extra="forbid")
    key: str = Field(max_length=200)
    kind: Literal["clip", "photo"]
    # Which part of a clip to use. A photo only has a length.
    start: float = Field(default=0, ge=0, le=3600)
    seconds: float = Field(ge=0.5, le=420)
    lines: list[Line] = Field(default=[], max_length=8)
    # Fill the frame instead of showing the whole picture, and where its subject is.
    fill: bool = False
    focus: float = Field(default=0.5, ge=0, le=1)
    # The rest is for styled films. `cut` cuts the subject out, and `circle` rings a spot on it.
    cut: bool = False
    extras: list[ExtraDesign] = Field(default=[], max_length=2)
    heading: str = Field(default="", max_length=40)
    stamp: str = Field(default="", max_length=14)
    note: str = Field(default="", max_length=80)
    circle: tuple[Share, Share] | None = None
    quote: QuoteDesign | None = None


class Design(BaseModel):
    """Everything needed to make a film."""

    model_config = ConfigDict(extra="forbid")
    scenes: list[SceneDesign] = Field(min_length=1, max_length=60)
    music: Style | None = None
    keep_sound: bool = True
    captions: bool = True
    # Large words over the opening scene.
    headline: str = Field(default="", max_length=60)
    # The style it is made in, and how it opens. Without a style, pictures simply fill the frame.
    look: LookName | None = None
    opening: Opening = "slam"
    # How it feels, which directs the voices.
    mood: MoodName | None = None

    @model_validator(mode="after")
    def _photos_start_at_zero(self) -> "Design":
        """A photo has no start, so one that claims to is a mistake."""
        if any(scene.kind == "photo" and scene.start for scene in self.scenes):
            raise ValueError("A photo has no start time")
        return self

    def keys(self) -> set[str]:
        """List every file the film uses."""
        extras = {extra.key for scene in self.scenes for extra in scene.extras}
        return extras | {scene.key for scene in self.scenes}

    def letters(self) -> int:
        """Count what the voices will read, which is what they charge for."""
        return sum(len(line.text) for scene in self.scenes for line in scene.lines)


Title = Annotated[str, Field(min_length=1, max_length=120)]


def letters_said(text: str) -> int:
    """Count how long some words take to say, in letters. "1834" takes far longer than "four"."""
    words = text.strip()
    return len(words) + SLOW * len(re.findall(r"[0-9]|[.,?!:;](?=\s)", words))


def scene_length(shown: float, spoken: float) -> float:
    """Words set the pace. A picture without any lasts as long as its maker chose."""
    return spoken + TAIL if spoken else shown


def estimate(design: Design) -> float:
    """Work out roughly how long a film will be, before its voices exist."""
    total = 0.0
    letters_a_second = LETTERS_A_SECOND * (MOODS[design.mood].pace if design.mood else 1)
    for scene in design.scenes:
        spoken = sum(letters_said(line.text) / letters_a_second for line in scene.lines)
        if scene.lines:
            spoken += LEAD + GAP * (len(scene.lines) - 1)
        total += scene_length(scene.seconds, spoken)
    return round(total, 2)


@dataclass(frozen=True)
class Speech:
    """The voices of one scene joined into one recording."""

    audio: bytes
    seconds: float
    # When each line starts and ends.
    times: tuple[tuple[float, float], ...]


def trim_quiet(recording: bytes) -> bytes:
    """Take out the silence around a recording, and shorten any long pause inside it."""
    with wave.open(io.BytesIO(recording)) as file:
        shape = file.getparams()
        raw = file.readframes(file.getnframes())
    if shape.sampwidth != 2:
        return recording
    sound = np.frombuffer(raw[: len(raw) // 2 * 2], "<i2")
    step = shape.framerate // 100 * shape.nchannels
    pieces = len(sound) // step
    if not pieces:
        return recording
    loud = np.abs(sound[: pieces * step].reshape(pieces, step).astype(np.float32)).mean(1)
    heard = np.flatnonzero(loud > np.percentile(loud, 95) * 0.03)
    if not len(heard):
        return recording
    keep = np.zeros(pieces, bool)
    edge, half = round(EDGE * 100), round(LONGEST_PAUSE * 50)
    keep[max(heard[0] - edge, 0) : heard[-1] + 1 + edge] = True
    for before, after in zip(heard, heard[1:], strict=False):
        if after - before > half * 2:
            keep[before + half : after - half] = False
    kept = sound[: pieces * step].reshape(pieces, step)[keep]
    result = io.BytesIO()
    with wave.open(result, "wb") as made:
        made.setparams(shape)
        made.writeframes(kept.tobytes())
    return result.getvalue()


def join_lines(recordings: list[bytes]) -> Speech | None:
    """Put a scene's lines one after another, with a breath between them."""
    if not recordings:
        return None
    file, times, at = io.BytesIO(), [], LEAD
    with wave.open(file, "wb") as out:
        for i, recording in enumerate(recordings):
            with wave.open(io.BytesIO(recording)) as line:
                if i == 0:
                    out.setparams(line.getparams())
                elif line.getframerate() != out.getframerate():
                    raise ValueError("The voices do not match")
                rate, size = line.getframerate(), line.getsampwidth() * line.getnchannels()
                quiet = LEAD if i == 0 else GAP
                out.writeframes(bytes(round(quiet * rate) * size))
                at += GAP if i else 0
                # A streamed header can promise more than there is, so count what arrives.
                sound = line.readframes(line.getnframes())
                out.writeframes(sound)
                length = len(sound) / size / rate
                times.append((round(at, 3), round(at + length, 3)))
                at += length
    return Speech(file.getvalue(), at, tuple(times))


def _even_rows(text: str, across: int) -> str:
    """Share words evenly between the rows they need, so no row holds one lonely word."""
    rows = textwrap.wrap(text, across)
    for narrower in range(across - 1, 0, -1):
        tighter = textwrap.wrap(text, narrower, break_long_words=False)
        if len(tighter) > len(rows) or max(map(len, tighter)) > narrower:
            break
        rows = tighter
    return "\n".join(rows)


def caption_times(text: str, start: float, end: float, across: int) -> list[Words]:
    """Share a line's words over the time it is spoken, two short rows at a time."""
    rows = textwrap.wrap(" ".join(text.split()), across)
    pages = [_even_rows(" ".join(rows[i : i + 2]), across) for i in range(0, len(rows), 2)]
    letters = sum(len(page) for page in pages)
    captions, at = [], start
    for page in pages:
        until = at + (end - start) * len(page) / letters
        captions.append(Words(page, round(at, 3), round(until, 3)))
        at = until
    return captions
