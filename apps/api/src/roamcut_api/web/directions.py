# RoamCut. Author: Ajay Reddy Gopu
"""Plans queued films in the background: looks, looks things up, writes, then checks."""

import json
from typing import Any

from roamcut_api.core.directions import (
    SCHEMA,
    SPOTTER,
    SPOTTER_SCHEMA,
    Brief,
    Direction,
    Problem,
    Shown,
    read_answer,
    write_request,
)
from roamcut_api.core.films import SHAPES, ExtraDesign, Format, SceneDesign
from roamcut_api.core.looks import LookName
from roamcut_api.providers.ports import (
    AiPort,
    Extra,
    Fact,
    FactsPort,
    FilmPort,
    Look,
    Picture,
    PicturesPort,
    Shot,
    VideoPort,
    Written,
)
from roamcut_api.shared.errors import ProviderError, ProviderRejected
from roamcut_api.web.films import OUR_FAULT, can_caption, find_subject
from roamcut_api.web.services import Services, log

TRIES = 3
MOST_FOUND = 30
LEAST_EACH, MOST_EACH = 5, 10


async def direct_next(services: Services) -> bool:
    """Plan the next film, if someone is waiting. A failure never uses up their plan."""
    waiting = await services.supabase.rpc(None, "claim_direction")
    if not waiting:
        return False
    [job] = waiting
    result, trouble = None, None
    try:
        result = await _direct(services, job["owner_id"], Brief.model_validate(job["brief"]))
    except ProviderRejected as error:
        trouble = f"{str(error).rstrip('.')}."
    except Exception as error:
        log.exception("Direction %s failed: %s", job["id"], type(error).__name__)
        trouble = OUR_FAULT
    done = {"direction": job["id"], "answer": result, "trouble": trouble}
    await services.supabase.rpc(None, "finish_direction", done)
    return True


async def _direct(services: Services, owner: str, brief: Brief) -> dict[str, Any]:
    """Go from a brief to a film that is ready to make."""
    shown = [await _look(services, upload.key, upload.kind == "photo") for upload in brief.uploads]
    if not brief.places and shown:
        brief = brief.model_copy(update={"places": await _spot(services, owner, shown)})
    facts = [fact for place in brief.places if (fact := await _read_up(services, place))]
    if brief.find_pictures:
        shown += await _find_pictures(services, brief.places)
    if not shown:
        raise ProviderRejected(
            "We found no free pictures of that. Add your own, or try the name of a landmark"
        )
    plan = await _write(services, owner, brief, facts, shown)
    credits = await _keep_pictures(services, owner, plan, shown)
    opening = plan.design.scenes[plan.cover_scene]
    thumbnail = await make_cover(
        services,
        owner,
        brief.format,
        Shot(
            key=opening.key,
            photo=opening.kind == "photo",
            start=opening.start,
            shown=0,
            seconds=0,
            headline=plan.covers[0],
            focus=opening.focus,
            cut=opening.cut,
            extras=tuple(Extra(e.key, e.cut, e.focus) for e in opening.extras),
        ),
        plan.design.look,
    )
    post = plan.post
    if credits:
        post += "\n\nPhotos: " + "; ".join(credits)
    return {
        "title": plan.title,
        "format": brief.format,
        "hooks": plan.hooks,
        "covers": plan.covers,
        "cover_scene": plan.cover_scene,
        "thumbnail_key": thumbnail,
        "speakers": plan.speakers,
        "voices": brief.voices,
        "design": plan.design.model_dump(),
        "post": post,
        "tip": plan.tip,
        "sources": [{"title": facts[i].title, "url": facts[i].url} for i in plan.used],
        "credits": credits,
    }


async def _look(services: Services, key: str, photo: bool) -> Shown:
    """See what one of the maker's own files shows."""
    look = await _frames(services, await services.read_file(key), photo)
    return Shown("One of the maker's own", look.seconds, look.frames, key=key)


async def _frames(services: Services, file: bytes, photo: bool) -> Look:
    """Take small pictures of a file."""

    async def work(editor: VideoPort) -> Look:
        return await editor.look(file, photo)

    return await services.registry.run("video", work)


async def _spot(services: Services, owner: str, shown: list[Shown]) -> list[str]:
    """Work out which landmark some pictures show, so that facts can be looked up."""
    frames = [picture.frames[len(picture.frames) // 2][1] for picture in shown[:6]]

    async def ask(writer: AiPort) -> Written:
        return await writer.write(SPOTTER, "The pictures are attached.", SPOTTER_SCHEMA, frames)

    written = await services.registry.run("director", ask)
    await services.record_cost(owner, "direction", written)
    names = written.data.get("places")
    if not isinstance(names, list):
        return []
    return [name.strip()[:80] for name in names[:3] if isinstance(name, str) and name.strip()]


async def _read_up(services: Services, place: str) -> Fact | None:
    """Read about a place. A film can still be made without facts, so trouble is not fatal."""

    async def read(source: FactsPort) -> Fact | None:
        return await source.article(place)

    try:
        return await services.registry.run("facts", read)
    except ProviderError as error:
        log.warning("Planning without facts: %s", error)
        return None


async def _find_pictures(services: Services, places: list[str]) -> list[Shown]:
    """Find free photos of each place, with small copies for the AI to look at."""
    if not places:
        return []
    each = min(max(MOST_FOUND // len(places), LEAST_EACH), MOST_EACH)
    found: list[Shown] = []
    for place in places:

        async def search(library: PicturesPort, place: str = place) -> list[tuple[Picture, bytes]]:
            kept = []
            for picture in await library.find(place, each):
                try:
                    kept.append((picture, await library.fetch(picture.small_url)))
                except ProviderRejected:
                    continue
            return kept

        try:
            pictures = await services.registry.run("pictures", search)
        except ProviderError as error:
            log.warning("No free pictures this time: %s", error)
            continue
        for picture, small in pictures:
            about = f"{place}. {picture.title}. {picture.about}"[:400]
            frames = ((0.0, small),)
            found.append(
                Shown(about, 0, frames, url=picture.url, credit=picture.credit, page=picture.page)
            )
    return found


async def _write(
    services: Services, owner: str, brief: Brief, facts: list[Fact], shown: list[Shown]
) -> Direction:
    """Ask for a film, sending back anything that does not hold up."""
    instructions, material, images = write_request(brief, facts, shown)
    asked = material
    for _ in range(TRIES):

        async def ask(writer: AiPort, asked: str = asked) -> Written:
            return await writer.write(instructions, asked, SCHEMA, images)

        written = await services.registry.run("director", ask)
        await services.record_cost(owner, "direction", written)
        try:
            return read_answer(written.data, brief, facts, shown)
        except Problem as problem:
            log.info("The director was asked to try again: %s", problem)
            last = json.dumps(written.data, ensure_ascii=False)[:20_000]
            asked = (
                f"{material}\n\nYour last answer was refused. {problem}\n"
                f"Put that right and answer in full again.\n{last}"
            )
    raise ProviderRejected("We could not write a film that we could stand behind. Add more notes")


async def _keep_pictures(
    services: Services, owner: str, plan: Direction, shown: list[Shown]
) -> list[str]:
    """Save the found photos that the film uses, and list who to credit."""
    keys: dict[int, str] = {}
    parts: list[tuple[SceneDesign | ExtraDesign, int]] = []
    for scene, at in zip(plan.design.scenes, plan.pictures, strict=True):
        parts.append((scene, at))
        parts += [(e, int(e.key[6:])) for e in scene.extras if e.key.startswith("found/")]
    for part, at in parts:
        picture = shown[at]
        if picture.key:
            continue
        if at not in keys:

            async def fetch(library: PicturesPort, url: str = picture.url) -> bytes:
                return await library.fetch(url)

            photo = await services.registry.run("pictures", fetch)
            keys[at] = await services.add_file(owner, "photo", picture.credit)
            await services.save_file(keys[at], photo, "image/jpeg")
        part.key = keys[at]
    return list(dict.fromkeys(shown[at].credit for at in keys if shown[at].credit))


async def make_cover(
    services: Services, owner: str, shape: Format, shot: Shot, look: LookName | None = None
) -> str:
    """Make a thumbnail and store it."""
    if not can_caption(shot.headline):
        raise ProviderRejected("Thumbnails can only use Latin letters for now")
    wide, high = SHAPES[shape]
    # Styled thumbnails are 4K. The apps shrink them, but big screens and prints stay sharp.
    width, height = (2160, 3840) if high > wide else (3840, 2160)
    if not look:
        width, height = (1080, 1920) if high > wide else (1280, 720)
    subject = find_subject(services)
    file = await services.read_file(shot.key)
    others = [await services.read_file(extra.key) for extra in shot.extras]

    async def work(maker: FilmPort) -> bytes:
        return await maker.cover(file, shot, width, height, look, subject, others)

    picture = await services.registry.run("film", work)
    key = await services.add_file(owner, "thumbnail")
    await services.save_file(key, picture, "image/jpeg")
    return key
