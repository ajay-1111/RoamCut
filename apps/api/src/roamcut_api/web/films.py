# RoamCut. Author: Ajay Reddy Gopu
"""Makes queued films in the background, one at a time on each server."""

import asyncio
import hashlib
from collections.abc import Awaitable, Callable
from dataclasses import replace
from functools import lru_cache
from typing import Any

from fontTools.ttLib import TTFont  # type: ignore[import-untyped]

from roamcut_api.core.beats import make_beat
from roamcut_api.core.films import (
    SHAPES,
    SPARE,
    Design,
    QuoteDesign,
    SceneDesign,
    caption_times,
    join_lines,
    scene_length,
    slack,
)
from roamcut_api.core.moods import MOODS
from roamcut_api.providers.ffmpeg import FONT
from roamcut_api.providers.ports import (
    CutoutPort,
    Extra,
    FilmPlan,
    FilmPort,
    FindSubject,
    Made,
    Quote,
    Shot,
    Spoken,
    VoicePort,
    Words,
    Written,
)
from roamcut_api.shared.errors import ProviderError, ProviderRejected
from roamcut_api.web.services import Services, log

EVERY_SECONDS = 3
PREVIEW_HEIGHT = 540
OUR_FAULT = "Something went wrong on our side. Try again."


async def work_forever(
    services: Services, name: str, work: Callable[[Services], Awaitable[bool]]
) -> None:
    """Work through a queue. One failure is recorded and the next job carries on."""
    while True:
        try:
            await services.refresh()
            busy = await work(services)
        except ProviderError as error:
            busy = False
            log.warning("The %s queue will try again: %s", name, error)
        except Exception:
            busy = False
            log.exception("The %s queue hit a bug", name)
        if not busy:
            await asyncio.sleep(EVERY_SECONDS)


async def make_next(services: Services) -> bool:
    """Make the next film, if there is one. A failure never uses up someone's plan."""
    waiting = await services.supabase.rpc(None, "claim_film")
    if not waiting:
        return False
    [film] = waiting
    key, seconds, trouble = None, None, None
    try:
        made = await _make(services, film)
        key = await services.add_file(film["owner_id"], "film")
        await services.save_file(key, made.video, "video/mp4")
        seconds = made.seconds
    except ProviderRejected as error:
        trouble = f"{str(error).rstrip('.')}."
    except Exception as error:
        log.exception("Film %s failed: %s", film["id"], type(error).__name__)
        trouble = OUR_FAULT
    done = {"film": film["id"], "made_key": key, "made_seconds": seconds, "trouble": trouble}
    await services.supabase.rpc(None, "finish_film", done)
    return True


async def _make(services: Services, film: dict[str, Any]) -> Made:
    """Record the voices, time each scene, then hand it all to the film maker."""
    design = Design.model_validate(film["design"])
    matrix = await services.supabase.setting("plans.matrix")
    stop_after = float(matrix["preview_seconds"]) if film["preview"] else None
    wide, high = SHAPES[film["format"]]
    short = PREVIEW_HEIGHT if stop_after else int(film["height"])
    # Encoders need even numbers.
    width = short if wide < high else short * wide // high // 2 * 2
    height = short if wide > high else short * high // wide // 2 * 2

    shots: list[Shot] = []
    total = 0.0
    credits = await _credits(services, design)
    for i, scene in enumerate(design.scenes):
        shot = await _shot(
            services, film["owner_id"], scene, design, across=26 if wide < high else 46
        )
        headline = (design.headline if i == 0 else "") or (scene.heading if design.look else "")
        extras = [
            Extra(extra.key, extra.cut, extra.focus, credits.get(extra.key, ""))
            for extra in scene.extras
        ]
        shot = replace(
            shot,
            headline=headline if can_caption(headline) else "",
            credit=credits.get(scene.key, ""),
            extras=tuple(extras),
            stamp=scene.stamp if can_caption(scene.stamp) else "",
            note=scene.note if can_caption(scene.note) else "",
            quote=_quote(scene.quote) if design.look else None,
        )
        shots.append(shot)
        total += shot.seconds
        if stop_after and total >= stop_after:
            break
    if not stop_after and total > film["paid_seconds"] * SPARE:
        raise ProviderRejected(f"The voices make it {total:.0f} seconds long. Shorten the script")

    if design.length and not stop_after:
        # Never longer than what has been paid for.
        aim = min(design.length, float(film["paid_seconds"]))
        lengths = slack([shot.seconds for shot in shots], [shot.photo for shot in shots], aim)
        shots = [replace(s, seconds=round(n, 3)) for s, n in zip(shots, lengths, strict=True)]

    plan = FilmPlan(
        width=width,
        height=height,
        shots=tuple(shots),
        bitrate=f"{(12 if design.look else 6) * max(short / 1080, 0.5) ** 2:.1f}M",
        look=design.look,
        opening=design.opening,
        beat=await asyncio.to_thread(make_beat, design.music) if design.music else None,
        stop_after=stop_after,
    )

    subject = find_subject(services)

    async def work(maker: FilmPort) -> Made:
        return await maker.make(plan, services.read_file, subject)

    return await services.registry.run("film", work)


def _quote(quote: QuoteDesign | None) -> Quote | None:
    """Pass on a paragraph, unless the font lacks one of its letters."""
    if not quote or not can_caption(" ".join(quote.model_dump().values())):
        return None
    return Quote(**quote.model_dump())


def find_subject(services: Services) -> FindSubject | None:
    """Return the photo cutter. If it has trouble, films carry on without cut-outs."""
    if not services.registry.is_ready("cutouts"):
        return None

    async def find(picture: Any, focus: float) -> Any | None:
        async def work(cutter: CutoutPort) -> Any | None:
            return await cutter.find(picture, focus)

        try:
            return await services.registry.run("cutouts", work)
        except ProviderError as error:
            log.warning("No cut-outs this time: %s", error)
            return None

    return find


async def _credits(services: Services, design: Design) -> dict[str, str]:
    """Read who took each picture we found, from our own records and never from the app."""
    keys = ",".join(f'"{key}"' for key in sorted(design.keys()))
    rows = await services.supabase.read(
        None, "files", key=f"in.({keys})", credit="neq.", select="key,credit"
    )
    return {row["key"]: row["credit"] for row in rows if can_caption(row.get("credit") or "")}


async def _shot(
    services: Services, owner: str, scene: SceneDesign, design: Design, across: int
) -> Shot:
    """Record a scene's lines and work out how long it lasts."""
    direction = MOODS[design.mood].act if design.mood else ""
    recordings = [
        await _speak(services, owner, line.voice, line.text, direction) for line in scene.lines
    ]
    speech = join_lines(recordings)
    captions: list[Words] = []
    if speech and design.captions:
        for line, (start, end) in zip(scene.lines, speech.times, strict=True):
            if can_caption(line.text):
                captions += caption_times(line.text, start, end, across)
    return Shot(
        key=scene.key,
        photo=scene.kind == "photo",
        start=scene.start,
        shown=scene.seconds,
        seconds=round(scene_length(scene.seconds, speech.seconds if speech else 0), 3),
        keep_sound=design.keep_sound,
        voice=speech.audio if speech else None,
        captions=tuple(captions),
        fill=scene.fill,
        focus=scene.focus,
        cut=scene.cut,
        circle=scene.circle,
    )


async def _speak(services: Services, owner: str, voice: str, text: str, direction: str) -> bytes:
    """Record one line, or reuse it: changing one line must not pay for all the others."""
    name = hashlib.sha256(f"{owner}\n{voice}\n{direction}\n{text}".encode()).hexdigest()
    key = f"voice/{name}.wav"
    if await services.supabase.read(None, "files", key=f"eq.{key}", select="key"):
        try:
            return await services.read_file(key)
        except ProviderRejected:
            log.warning("A saved voice had gone, so it is recorded again")

    async def record(reader: VoicePort) -> Spoken:
        return await reader.speak(voice, text, direction)

    spoken: Spoken = await services.registry.run("voice", record)
    cost = Written({}, voice, input_tokens=spoken.letters, cost_micros=spoken.cost_micros)
    await services.record_cost(owner, "voice", cost)
    await services.supabase.upsert("files", {"key": key, "owner_id": owner, "kind": "voice"}, "key")
    await services.save_file(key, spoken.audio, "audio/wav")
    return spoken.audio


@lru_cache(maxsize=1)
def _letters() -> frozenset[int]:
    """Every letter the caption font can draw."""
    with TTFont(FONT) as font:
        return frozenset(font.getBestCmap())


def can_caption(text: str) -> bool:
    """Say whether the caption font has every letter, so no caption shows empty boxes."""
    return all(ord(letter) in _letters() for letter in text if not letter.isspace())
