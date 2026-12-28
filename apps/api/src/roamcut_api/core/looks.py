# RoamCut. Author: Ajay Reddy Gopu
"""The styles a film can be made in. Each one is only settings; the film maker does the drawing."""

from dataclasses import dataclass
from typing import Literal

type Colour = tuple[int, int, int]


@dataclass(frozen=True)
class Look:
    """One style: its paper, its lettering, how pictures are cut and how things move."""

    name: str
    about: str
    # Which subjects it suits, in words the director understands.
    suits: str
    heading: str
    label: str
    paper: Literal["kraft", "ivory", "dots", "map", "grid", "black"]
    frame: Literal["torn", "polaroid", "sticker", "print", "ticks", "clean"]
    plate: Literal["strip", "none", "burst", "tag"]
    ink: Colour
    accent: Colour
    second: Colour
    # What joins one scene to the next.
    line: Literal["thread", "route", "wire", "none"]
    move: Literal["pan", "whip", "fade", "zoom"]
    # How often paper moves in a second. 12 looks like stop motion, 30 is smooth.
    steps: int
    # Saturation, contrast, warmth.
    grade: tuple[float, float, float]
    music: Literal["calm", "bright", "punchy", "pulse"]
    upper: bool = True
    # Scenes that fill the screen, one in every so many. 1 is all of them, 0 is none.
    full_every: int = 3


LOOKS: dict[str, Look] = {
    "documentary": Look(
        "Documentary", "Paper cut-outs joined by red thread",
        "history, facts, crime, politics, legends, how things came to be",
        "Anton-Regular", "SpecialElite-Regular", "kraft", "torn", "strip",
        (30, 24, 20), (196, 32, 36), (246, 240, 228), "thread", "pan", 12, (0.86, 1.10, 1.03),
        "pulse", full_every=4,
    ),
    "romance": Look(
        "Romance", "Soft photos, handwriting and slow light",
        "love, weddings, couples, memories, family, thank-you films",
        "GreatVibes-Regular", "DMSerifDisplay-Regular", "ivory", "polaroid", "none",
        (74, 40, 44), (190, 58, 74), (255, 250, 246), "none", "fade", 30, (0.95, 0.96, 1.07),
        "calm", upper=False, full_every=2,
    ),
    "funny": Look(
        "Funny", "Comic stickers, big pops and quick jumps",
        "jokes, fails, pets, pranks, memes, silly facts",
        "Bangers-Regular", "Bangers-Regular", "dots", "sticker", "burst",
        (22, 22, 30), (228, 40, 52), (255, 255, 255), "none", "whip", 12, (1.32, 1.10, 1.0),
        "punchy", full_every=5,
    ),
    "travel": Look(
        "Travel", "A map, a route line and postcards",
        "tourism, guides, days out, hotels, food trips, road trips",
        "BebasNeue-Regular", "CaveatBrush-Regular", "map", "print", "tag",
        (20, 38, 66), (218, 52, 46), (255, 255, 255), "route", "pan", 30, (1.14, 1.05, 1.01),
        "bright", full_every=2,
    ),
    "science": Look(
        "Science", "Blueprint lines, labels and measurements",
        "science, space, nature, engineering, technology, health, numbers",
        "BebasNeue-Regular", "SpaceMono-Regular", "grid", "ticks", "none",
        (226, 238, 252), (84, 170, 255), (255, 255, 255), "wire", "zoom", 30, (0.95, 1.10, 0.97),
        "pulse", full_every=3,
    ),
    "cinema": Look(
        "Cinema", "Full-screen pictures with quiet, elegant titles",
        "promotions, luxury, property, sport, events, reviews, anything else",
        "DMSerifDisplay-Regular", "DMSerifDisplay-Regular", "black", "clean", "none",
        (255, 255, 255), (214, 58, 50), (255, 255, 255), "none", "fade", 30, (1.04, 1.12, 1.0),
        "bright", upper=False, full_every=1,
    ),
}  # fmt: skip
type LookName = Literal["documentary", "romance", "funny", "travel", "science", "cinema"]
# What each type of film looks like unless someone chooses.
USUAL: dict[str, LookName] = {
    "history": "documentary", "facts": "documentary", "legend": "documentary",
    "story": "documentary", "guide": "travel", "day": "travel", "food": "travel",
    "tips": "travel", "compare": "science", "promotion": "cinema", "review": "cinema",
    "event": "cinema",
}  # fmt: skip
