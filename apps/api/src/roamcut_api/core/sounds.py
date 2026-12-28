# RoamCut. Author: Ajay Reddy Gopu
"""Small sounds for paper, stamps and pins. Made from arithmetic, so there is nothing to license."""

from functools import lru_cache
from typing import Any, Literal

import numpy as np

RATE = 48_000
type Sound = Literal["whoosh", "paper", "thud", "scribble", "pop", "tick"]


def _hiss(count: int, low: float, high: float, seed: int) -> np.ndarray:
    """Noise between two pitches."""
    shape = np.fft.rfft(np.random.default_rng(seed).normal(0, 1, count))
    pitch = np.fft.rfftfreq(count, 1 / RATE)
    shape[(pitch < low) | (pitch > high)] = 0
    made = np.fft.irfft(shape, count)
    return np.asarray(made / (np.abs(made).max() or 1), np.float32)


@lru_cache(maxsize=64)
def sound(kind: Sound, variety: int = 0) -> np.ndarray:
    """Make one sound."""
    return np.asarray(_make(kind, variety), np.float32)


def _make(kind: Sound, variety: int) -> Any:
    """Work out the wave."""
    t: Any
    seed = variety % 5
    if kind == "whoosh":
        t = np.linspace(0, 1, int(RATE * 0.5), dtype=np.float32)
        swell = np.sin(np.pi * t**0.8) ** 3
        rising = _hiss(len(t), 250, 1400, seed) * (1 - t) + _hiss(len(t), 900, 5200, seed + 7) * t
        return rising * swell * 0.34
    if kind == "paper":
        t = np.linspace(0, 1, int(RATE * 0.24), dtype=np.float32)
        crackle = np.random.default_rng(seed).random(60) ** 3
        rustle = np.interp(t, np.linspace(0, 1, 60), crackle)
        slap = np.exp(-t * 26) * 0.7
        return _hiss(len(t), 1100, 8500, seed) * (rustle * np.exp(-t * 5) + slap) * 0.3
    if kind == "thud":
        t = np.arange(int(RATE * 0.36), dtype=np.float32) / RATE
        low = np.sin(2 * np.pi * (52 * t + 2.6 * (1 - np.exp(-t * 34)))) * np.exp(-t * 15)
        return low * 0.8 + _hiss(len(t), 500, 3500, seed) * np.exp(-t * 95) * 0.45
    if kind == "scribble":
        t = np.linspace(0, 1, int(RATE * 0.55), dtype=np.float32)
        strokes = 0.35 + 0.65 * np.abs(np.sin(2 * np.pi * 3.2 * t + seed))
        return _hiss(len(t), 2200, 9000, seed) * strokes * np.sin(np.pi * t) * 0.13
    if kind == "pop":
        t = np.arange(int(RATE * 0.12), dtype=np.float32) / RATE
        return np.sin(2 * np.pi * (380 + 40 * seed + 2600 * t) * t) * np.exp(-t * 38) * 0.42
    t = np.arange(int(RATE * 0.05), dtype=np.float32) / RATE
    return np.sin(2 * np.pi * 2100 * t) * np.exp(-t * 120) * 0.25
