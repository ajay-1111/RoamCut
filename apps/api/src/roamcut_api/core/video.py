# RoamCut. Author: Ajay Reddy Gopu
"""Clip timing. The editing itself is a provider's job."""

from roamcut_api.providers.ports import Cut

LONGEST_CLIP = 60.0
CHECKIN_SECONDS = 5.0


def plan_cut(
    start: float,
    end: float,
    caption: str | None = None,
    muted: bool = False,
    bpm: int | None = None,
    beat: bytes | None = None,
) -> Cut:
    """Work out a cut. With a tempo, it ends on the last whole bar so music loops cleanly."""
    seconds = min(end - start, LONGEST_CLIP)
    if bpm:
        bar = 4 * 60 / bpm
        seconds = max(int(seconds / bar + 1e-6), 1) * bar if seconds >= bar else seconds
    if start < 0 or seconds < 0.5:
        raise ValueError("Keep at least half a second")
    return Cut(start, round(seconds, 3), (caption or "").strip() or None, muted, beat)
