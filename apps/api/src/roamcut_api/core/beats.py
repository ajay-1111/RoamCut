# RoamCut. Author: Ajay Reddy Gopu
"""RoamCut's own music. Every note is worked out here, so there is nothing to license."""

import array
import io
import math
import random
import wave
from dataclasses import dataclass
from functools import lru_cache
from typing import Literal

RATE = 44_100
BARS = 4
STEPS = 16  # A bar is sixteen steps long.

type Style = Literal[
    "calm", "bright", "punchy", "pulse", "epic", "news", "tender", "mystery", "hope", "festive"
]  # fmt: skip


@dataclass(frozen=True)
class Pattern:
    """Which steps each sound plays on, and the chords underneath, as MIDI notes."""

    tempo: int
    kick: tuple[int, ...]
    clap: tuple[int, ...]
    hat: tuple[int, ...]
    chords: tuple[tuple[int, ...], ...]
    pluck: tuple[int, ...]
    pad: float
    bass: float


PATTERNS: dict[Style, Pattern] = {
    "calm": Pattern(
        84, (0, 10), (), (4, 12), ((57, 60, 64), (53, 57, 60), (48, 55, 64), (55, 59, 62)),
        (0, 6, 12), 0.5, 0.35,
    ),
    "bright": Pattern(
        108, (0, 6, 8), (4, 12), (2, 6, 10, 14),
        ((60, 64, 67), (55, 59, 62), (57, 60, 64), (53, 57, 60)), (0, 3, 6, 8, 11, 14), 0.25, 0.45,
    ),
    "punchy": Pattern(
        124, (0, 4, 8, 12), (4, 12), (2, 6, 10, 14),
        ((57, 60, 64), (57, 60, 64), (53, 57, 60), (55, 59, 62)), (2, 5, 10, 13), 0.2, 0.6,
    ),
    # Low and steady, for true stories.
    "pulse": Pattern(
        96, (0,), (), (2, 6, 10, 14), ((45, 52, 57), (45, 52, 57), (41, 48, 53), (43, 50, 55)),
        (0, 2, 4, 6, 8, 10, 12, 14), 0.75, 0.7,
    ),
    # Slow war drums under long low chords.
    "epic": Pattern(
        76, (0, 3, 6, 8, 11, 14), (8,), (),
        ((38, 45, 50), (34, 41, 46), (41, 48, 53), (36, 43, 48)),
        (), 1.0, 0.9,
    ),
    # A ticking figure that never settles.
    "news": Pattern(
        112, (0, 8), (), (0, 2, 4, 6, 8, 10, 12, 14),
        ((50, 57, 62), (50, 57, 62), (48, 55, 60), (46, 53, 58)),
        (0, 1, 3, 4, 6, 8, 9, 11, 12, 14), 0.3, 0.55,
    ),
    # Slow broken chords, like a piano in the next room.
    "tender": Pattern(
        66, (), (), (), ((53, 57, 64), (48, 55, 64), (50, 57, 65), (46, 53, 62)),
        (0, 2, 4, 6, 8, 10, 12), 0.55, 0.22,
    ),
    "mystery": Pattern(
        70, (0,), (), (7, 15), ((45, 51, 57), (44, 50, 56), (45, 51, 57), (43, 49, 55)),
        (3, 11), 0.95, 0.5,
    ),
    "hope": Pattern(
        92, (0, 10), (), (4, 12), ((53, 57, 60), (55, 59, 62), (57, 60, 64), (60, 64, 67)),
        (0, 2, 5, 8, 10, 13), 0.6, 0.4,
    ),
    "festive": Pattern(
        120, (0, 4, 8, 12), (4, 12), (2, 3, 6, 10, 11, 14),
        ((62, 66, 69), (67, 71, 74), (69, 73, 76), (62, 66, 69)), (0, 3, 4, 7, 8, 11, 12, 15),
        0.2, 0.5,
    ),
}  # fmt: skip


def hertz(note: int) -> float:
    """Turn a MIDI note into a frequency."""
    return float(440 * 2 ** ((note - 69) / 12))


def _kick() -> list[float]:
    """A drum whose pitch drops quickly."""
    sound, turn = [], 0.0
    for i in range(int(RATE * 0.28)):
        t = i / RATE
        turn += (48 + 110 * math.exp(-t * 32)) / RATE
        sound.append(math.sin(math.tau * turn) * math.exp(-t * 13))
    return sound


def _noise(seconds: float, fade: float, smooth: float) -> list[float]:
    """A burst of hiss: short for a hat, longer and duller for a clap."""
    source, last, sound = random.Random(7), 0.0, []  # noqa: S311 - it is only hiss
    for i in range(int(RATE * seconds)):
        fresh = source.uniform(-1, 1)
        last += (fresh - last) * smooth
        sound.append((fresh - last) * math.exp(-i / RATE * fade))
    return sound


def _note(note: int, seconds: float, attack: float, fade: float) -> list[float]:
    """A soft tone with two quieter overtones."""
    step = math.tau * hertz(note) / RATE
    count = int(RATE * seconds)
    sound = []
    for i in range(count):
        t = i / RATE
        level = min(t / attack, 1) * math.exp(-t * fade) * min((count - i) / (RATE * 0.02), 1)
        wave_ = math.sin(step * i) + 0.3 * math.sin(2 * step * i) + 0.1 * math.sin(3 * step * i)
        sound.append(wave_ * level)
    return sound


@lru_cache(maxsize=32)
def make_beat(style: Style, tempo: int | None = None) -> bytes:
    """Make a four-bar loop as a WAV file. Tails wrap round, so it repeats without a gap."""
    pattern = PATTERNS[style]
    step = 60 / (tempo or pattern.tempo) / 4
    length = round(BARS * STEPS * step * RATE)
    mix = array.array("d", bytes(8 * length))

    def lay(sound: list[float], at: int, level: float) -> None:
        start = round(at * step * RATE)
        for i, value in enumerate(sound):
            mix[(start + i) % length] += value * level

    kick, clap, hat = _kick(), _noise(0.16, 26, 0.35), _noise(0.05, 90, 0.75)
    for bar, chord in enumerate(pattern.chords):
        first = bar * STEPS
        for sound, steps, level in (
            (kick, pattern.kick, 0.9),
            (clap, pattern.clap, 0.4),
            (hat, pattern.hat, 0.28),
        ):
            for at in steps:
                lay(sound, first + at, level)
        for note in chord:
            lay(_note(note, STEPS * step, 0.12, 0.6), first, 0.16 * pattern.pad)
        for at in (0, 8):
            lay(_note(chord[0] - 24, 7 * step, 0.01, 2.5), first + at, 0.5 * pattern.bass)
        for n, at in enumerate(pattern.pluck):
            lay(_note(chord[n % 3] + 12, 0.5, 0.004, 9), first + at, 0.2)

    peak = max(abs(value) for value in mix)
    samples = array.array("h", (int(value / peak * 26_000) for value in mix))
    file = io.BytesIO()
    with wave.open(file, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(samples.tobytes())
    return file.getvalue()
