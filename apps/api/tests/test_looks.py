# RoamCut. Author: Ajay Reddy Gopu
"""Makes a short film and a thumbnail in every style, and checks what styles may claim."""

import json
import math
import shutil
import subprocess
from dataclasses import replace
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import pytest

from roamcut_api.core.directions import KINDS, Problem, read_answer
from roamcut_api.core.looks import LOOKS, USUAL
from roamcut_api.core.sounds import RATE, sound
from roamcut_api.providers.cutouts import OnnxCutouts
from roamcut_api.providers.paper import FONTS, cutting, font_for, rows_for
from roamcut_api.providers.ports import Extra, FilmPlan, Quote, Shot, Words
from roamcut_api.providers.registry import Registry
from roamcut_api.providers.styled import _Studio, split_captions
from roamcut_api.shared.errors import ProviderNotReady, ProviderRejected
from tests.test_directions import FACTS, SHOWN, answer, brief
from tests.test_films import recording

needs_ffmpeg = pytest.mark.skipif(not shutil.which("ffmpeg"), reason="FFmpeg is not installed")


QUOTE = Quote(
    "The bridge fell down twice in 1281.", "fell down twice", "Wikipedia", "London Bridge"
)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def media(tmp_path: Path) -> dict[str, bytes]:
    """A wide photo, a tall photo and a clip with sound."""
    source = ["-f", "lavfi", "-i", "testsrc=size=640x360:rate=15:duration=2"]
    tone = ["-f", "lavfi", "-i", "sine=duration=2"]
    made = {
        "wide.jpg": [*source, "-frames:v", "1"],
        "tall.jpg": [*source, "-vf", "transpose=1", "-frames:v", "1"],
        "clip.mp4": [*source, *tone, "-pix_fmt", "yuv420p"],
    }
    for name, how in made.items():
        subprocess.run(["ffmpeg", "-v", "error", *how, str(tmp_path / name)], check=True)
    return {name: (tmp_path / name).read_bytes() for name in made}


async def middle(picture: Any, focus: float) -> Any:
    """Pretend that the subject is always a tall box in the middle."""
    mask = np.zeros(picture.shape[:2], np.uint8)
    high, wide = mask.shape
    mask[high // 5 : high * 4 // 5, wide * 2 // 5 : wide * 3 // 5] = 255
    return mask


@pytest.mark.anyio
@needs_ffmpeg
@pytest.mark.parametrize("look", list(LOOKS))
@pytest.mark.parametrize("size", [(270, 480), (480, 270)])
async def test_every_style_makes_a_film(
    look: str, size: tuple[int, int], media: dict[str, bytes], tmp_path: Path
) -> None:
    async def load(key: str) -> bytes:
        return media[key]

    said = (Words("One burned. It's 100% true: 1834!", 0.1, 0.9),)
    voice = recording(1)
    shots = (
        Shot("wide.jpg", True, 0, 0, 1.2, voice=voice, captions=said, headline="Still here, %{x}"),
        Shot(
            "tall.jpg", True, 0, 0, 1, cut=True, headline="One", stamp="1834", note="Typed",
            circle=(0.5, 0.5), credit="Al, CC BY 2.0",
        ),
        Shot("clip.mp4", False, 0.2, 0.8, 1, headline="A clip"),
        Shot("wide.jpg", True, 0, 0, 1, extras=(Extra("tall.jpg", True), Extra("wide.jpg"))),
        Shot("wide.jpg", True, 0, 0, 0.8, cut=True, quote=QUOTE),
    )  # fmt: skip
    maker = Registry(httpx.AsyncClient(), env={}).build("film", "ffmpeg")
    plan = FilmPlan(*size, shots, look=look, opening="flash", beat=recording(1), stop_after=4.5)
    made = await maker.make(plan, load, middle)
    assert made.seconds == pytest.approx(4.5, abs=0.1)
    (tmp_path / "out.mp4").write_bytes(made.video)
    shown = ["-show_entries", "stream=codec_type,width,height", "-of", "json"]
    report = subprocess.run(  # noqa: ASYNC221 - a test may wait
        ["ffprobe", "-v", "error", *shown, str(tmp_path / "out.mp4")],
        check=True,
        capture_output=True,
    )
    [picture, audio] = json.loads(report.stdout)["streams"]
    assert ((picture["width"], picture["height"]), audio["codec_type"]) == (size, "audio")
    still = await maker.cover(
        media["wide.jpg"], shots[3], *size, look, middle, [media["tall.jpg"], media["wide.jpg"]]
    )
    assert still.startswith(b"\xff\xd8\xff")


@pytest.mark.anyio
@needs_ffmpeg
async def test_a_broken_photo_is_explained(media: dict[str, bytes]) -> None:
    async def load(key: str) -> bytes:
        return b"not a photo"

    maker = Registry(httpx.AsyncClient(), env={}).build("film", "ffmpeg")
    with pytest.raises(ProviderRejected, match="could not be read"):
        await maker.make(FilmPlan(270, 480, (Shot("a", True, 0, 0, 1),), look="travel"), load)


def test_headings_stamps_and_notes_need_sources_too() -> None:
    good = answer()
    good["scenes"][0] |= {
        "heading": "Very tall indeed",
        "stamp": "135",
        "note": "It has 1,600 seats",
    }
    good["scenes"][1] |= {"cut": True, "picture": 1}
    good["scenes"][0] |= {"picture": 2, "cut": True, "circle": {"x": 2, "y": 0.5}, "sources": [1]}
    good["look"] = "science"
    plan = read_answer(good, brief(), FACTS, SHOWN)
    first = plan.design.scenes[0]
    assert (first.heading, first.stamp, first.cut) == ("Very tall indeed", "135", False)
    assert plan.design.scenes[1].cut, "paper is for later scenes, and rare"
    assert first.circle == (1, 0.5), "a spot outside the picture moves to its edge"
    assert plan.design.look == "science"
    assert read_answer(good, brief(look="funny"), FACTS, SHOWN).design.look == "funny"
    good["scenes"][0]["stamp"] = "1999"
    with pytest.raises(Problem, match="1999"):
        read_answer(good, brief(), FACTS, SHOWN)


def test_each_type_of_film_has_a_style_with_its_fonts() -> None:
    assert set(USUAL) == set(KINDS)
    assert set(USUAL.values()) <= set(LOOKS)
    for look in LOOKS.values():
        for name in (look.heading, look.label):
            assert (FONTS / f"{name}.ttf").exists()
            assert font_for(name, "Café 1834") in (name, "plain")
    rows, size = rows_for("Anton-Regular", "Burned. Bombed. Still here.", 400, 300, 3)
    assert " ".join(rows) == "Burned. Bombed. Still here."
    assert size > 40


def test_captions_follow_the_voice_word_by_word() -> None:
    shot = Shot("a", True, 0, 0, 5, captions=(Words("One burned.\nOne was bombed badly", 1, 4),))
    pages = split_captions(shot, 21)
    assert [" ".join(w for w, _, _ in page[2]) for page in pages] == [
        "One burned.",
        "One was bombed badly",
    ]
    words = [word for page in pages for word in page[2]]
    assert (words[0][1], round(words[-1][2], 6)) == (1, 4)
    assert all(a[2] == b[1] for a, b in zip(words, words[1:], strict=False))


def test_sounds_are_short_and_never_too_loud() -> None:
    for kind in ("whoosh", "paper", "thud", "scribble", "pop", "tick"):
        made = sound(kind)  # type: ignore[arg-type]
        assert 0.02 < len(made) / RATE < 0.7
        assert 0.05 < np.abs(made).max() < 1


@pytest.mark.anyio
async def test_only_the_right_cutout_model_is_accepted() -> None:
    client = httpx.AsyncClient(
        transport=httpx.MockTransport(lambda request: httpx.Response(200, content=b"other"))
    )
    with pytest.raises(ProviderNotReady, match="not the file"):
        await Registry(client, env={}).build("cutouts", "onnx").check()
    sky = np.full((300, 400, 3), (120, 170, 230), np.uint8)
    sky[150:, :] = (90, 80, 70)
    sky[60:150, 180:220] = (150, 120, 80)
    mask = OnnxCutouts._below_sky(sky)
    assert mask is not None
    assert mask[100, 200] > 200, "the tower stays"
    assert mask[20, 50] < 50, "the sky goes"


def test_a_highlighter_runs_along_the_right_words() -> None:
    made = cutting(QUOTE, 700, 500, LOOKS["documentary"], 1)
    [box] = made.boxes
    assert box[2] - box[0] > 100
    before, half, done = (made.marked(part).art for part in (0, 0.5, 1))
    row = (box[1] + box[3]) // 2
    left, right = box[0] + 20, box[2] - 20
    assert (before[row, left] == made.sprite.art[row, left]).all()
    assert (half != before)[box[1] : box[3], box[0] : left].any()
    assert not (half != before)[box[1] : box[3], right:].any(), "it has not got there yet"
    assert (done != before)[box[1] : box[3], right:].any()


def test_real_photos_fill_the_screen_and_labels_leave_with_their_picture() -> None:
    shot = Shot("a", True, 0, 0, 6, note="An old print", extras=(Extra("b"),))
    studio = _Studio(
        FilmPlan(270, 480, (shot,), look="documentary"), LOOKS["documentary"], "", Path()
    )
    photos = [np.full((600, 800, 3), shade, np.uint8) for shade in (60, 200)]
    page = studio.lay_out(1, shot, photos, [None, None])
    assert page.full is not None
    [(at, _)] = page.more
    [note] = [item for item in page.items if item.until < math.inf]
    assert at < note.until < shot.seconds
    early, late = (studio._draw([(page, t, 1, (0, 0), 1.0)])[240, 135, 0] for t in (at - 0.2, 5.5))
    assert early < 100 < late, "the second photo takes the place of the first"
    assert studio.on_paper(replace(shot, cut=True)), "paper only where it is asked for"
