# RoamCut. Author: Ajay Reddy Gopu
"""Plans queued films in the background: looks, looks things up, writes, then checks."""

import asyncio
import json
from dataclasses import asdict, dataclass, replace
from itertools import zip_longest
from typing import Any

from roamcut_api.core.directions import (
    CHECKER,
    CHECKER_SCHEMA,
    EDITOR,
    EDITOR_SCHEMA,
    SCHEMA,
    SCOUT,
    SCOUT_SCHEMA,
    Brief,
    Direction,
    Here,
    Problem,
    Shown,
    ask_for_change,
    read_answer,
    spoken_claims,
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
    PicturesPort,
    Shot,
    StudiesPort,
    VideoPort,
    Written,
)
from roamcut_api.shared.errors import ProviderError, ProviderRejected
from roamcut_api.shared.tools import SharedTools
from roamcut_api.web.films import OUR_FAULT, can_caption, find_subject
from roamcut_api.web.services import Services, log

TRIES = 3
SEARCHES_AT_ONCE = 3
SMALLEST_SIDE = 1200
STUDIES_EACH = 3
# How many pictures are looked at, how many go to the editor at once, and how many are kept.
MOST_LOOKED_AT, TRAY, MOST_KEPT = 80, 20, 18
GOOD_ENOUGH = 6
MADE_BY = "Made with AI by RoamCut."


async def direct_next(services: Services) -> bool:
    """Plan the next film, if someone is waiting. A failure never uses up their plan."""
    waiting = await services.supabase.rpc(None, "claim_direction")
    if not waiting:
        return False
    [job] = waiting
    result, found, trouble = None, None, None
    brief = Brief.model_validate(job["brief"])
    try:
        work = _change(services, job, brief) if job.get("wish") else _direct(services, job, brief)
        result, found = await work
    except ProviderRejected as error:
        trouble = f"{str(error).rstrip('.')}."
    except Exception as error:
        log.exception("Direction %s failed: %s", job["id"], type(error).__name__)
        trouble = OUR_FAULT
    done = {"direction": job["id"], "answer": result, "trouble": trouble, "research": found}
    await services.supabase.rpc(None, "finish_direction", done)
    return True


type Done = tuple[dict[str, Any], dict[str, Any]]


async def _direct(services: Services, job: dict[str, Any], brief: Brief) -> Done:
    """Go from a brief to a film that is ready to make."""
    owner = job["owner_id"]
    shown = [await _look(services, upload.key, upload.kind == "photo") for upload in brief.uploads]
    search = await _scout(services, owner, brief, shown)
    facts, found = await asyncio.gather(
        _read_up(services, brief, search),
        _find_pictures(services, owner, brief, search) if brief.find_pictures else _nothing(),
    )
    shown += found
    if not shown:
        raise ProviderRejected(
            "We found no free pictures of that. Add your own, or try the name of a landmark"
        )
    return await _finish(services, owner, brief, facts, shown)


async def _change(services: Services, job: dict[str, Any], brief: Brief) -> Done:
    """Change a film that is already written, using what was read and seen the first time."""
    owner, wish = job["owner_id"], job["wish"]
    rows = await services.supabase.read(
        None, "direction_research", direction_id=f"eq.{job['edits_of']}", select="found"
    )
    if not rows:
        raise ProviderRejected("That film is too old to change. Write it again")
    before = rows[0]["found"]
    facts = [Fact(**fact) for fact in before["facts"]]
    script = before["script"]
    # The maker's own words count as a source, and may change the style or the mood.
    notes = f"{before['notes']}\n{wish}".strip()
    fresh = brief.model_copy(update={"notes": notes, "look": None, "mood": None})
    shown, script = await _look_again(services, before["pictures"], script)
    if brief.find_pictures:
        search = await _scout(services, owner, fresh, shown)
        known = {picture.url for picture in shown}
        new = await _find_pictures(services, owner, fresh, search)
        shown += [picture for picture in new if picture.url not in known][:MOST_KEPT]
    if not shown:
        raise ProviderRejected("The pictures have gone. Write the film again")
    answer, found = await _finish(services, owner, fresh, facts, shown, wish, script)
    # The director's reply about the change takes the place of its filming tip.
    return {**answer, "reply": answer["tip"], "tip": before.get("tip", "")}, found


async def _look_again(
    services: Services, pictures: list[dict[str, Any]], script: dict[str, Any]
) -> tuple[list[Shown], dict[str, Any]]:
    """Fetch the pictures again. The rest move up when some have gone."""

    async def one(row: dict[str, Any]) -> Shown | None:
        about = {**row, "frames": ()}
        try:
            if row["key"]:
                again = await _look(services, row["key"], not row["seconds"])
                return Shown(**{**about, "frames": again.frames})
            return Shown(**{**about, "frames": ((0.0, await _fetch(services, row["small"])),)})
        except ProviderError as error:
            log.warning("A picture could not be looked at again: %s", error)
            return None

    looked = [await one(row) for row in pictures]
    places: dict[int, int] = {}
    kept: list[Shown] = []
    for number, picture in enumerate(looked, start=1):
        if picture:
            kept.append(picture)
            places[number] = len(kept)
    script = json.loads(json.dumps(script))
    for scene in script.get("scenes") or []:
        # A number that is not in the list makes the writer choose another picture.
        scene["picture"] = places.get(scene.get("picture"), 0)
        scene["extras"] = [
            {**extra, "picture": places[extra["picture"]]}
            for extra in scene.get("extras") or []
            if extra.get("picture") in places
        ]
    script["cover_picture"] = places.get(script.get("cover_picture", 1), 1)
    return kept, script


async def _finish(
    services: Services,
    owner: str,
    brief: Brief,
    facts: list[Fact],
    shown: list[Shown],
    wish: str = "",
    script: dict[str, Any] | None = None,
) -> Done:
    """Write the film, keep its pictures and make its thumbnail."""
    offered = [
        {name: value for name, value in vars(picture).items() if name != "frames"}
        for picture in shown
    ]
    plan, doubts, written = await _write(services, owner, brief, facts, shown, wish, script)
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
    post += f"\n\n{MADE_BY}"
    found = {
        "facts": [asdict(fact) for fact in facts],
        "pictures": offered,
        "notes": brief.notes,
        "script": written,
        "tip": plan.tip,
    }
    answer = {
        "title": plan.title,
        "format": brief.format,
        "hooks": plan.hooks,
        "covers": plan.covers,
        "cover_scene": plan.cover_scene,
        "thumbnail_key": thumbnail,
        "speakers": plan.speakers,
        "voices": plan.voices,
        "mood": plan.design.mood,
        "design": plan.design.model_dump(),
        "post": post,
        "tip": plan.tip,
        "sources": [{"title": facts[i].title, "url": facts[i].url} for i in plan.used],
        "credits": credits,
        # Lines that the fact checker was still unsure about, for the maker to look at.
        "doubts": doubts,
    }
    return answer, found


async def _look(services: Services, key: str, photo: bool) -> Shown:
    """See what one of the maker's own files shows."""
    look = await _frames(services, await services.read_file(key), photo)
    return Shown("One of the maker's own", look.seconds, look.frames, key=key)


async def _frames(services: Services, file: bytes, photo: bool) -> Look:
    """Take small pictures of a file."""

    async def work(editor: VideoPort) -> Look:
        return await editor.look(file, photo)

    return await services.registry.run("video", work)


async def _nothing() -> list[Shown]:
    """Stand in for a search that nobody wanted."""
    return []


@dataclass(frozen=True)
class Search:
    """What to look for."""

    articles: list[str]
    pictures: list[str]
    studies: list[str]


async def _scout(services: Services, owner: str, brief: Brief, shown: list[Shown]) -> Search:
    """Turn a brief into searches. Without the scout, search for exactly what was asked."""
    plain = Search(list(brief.places), list(brief.places), [])
    if not services.registry.is_ready("scout"):
        return plain
    frames = [picture.frames[len(picture.frames) // 2][1] for picture in shown[:6]]
    request = {"type": brief.kind, "places": brief.places, "notes": brief.notes}

    async def ask(writer: AiPort) -> Written:
        text = json.dumps(request, ensure_ascii=False)
        return await writer.write(SCOUT, text, SCOUT_SCHEMA, frames)

    try:
        written = await services.registry.run("scout", ask)
    except ProviderError as error:
        log.warning("Searching without a scout: %s", error)
        return plain
    await services.record_cost(owner, "direction", written)

    def names(key: str, most: int) -> list[str]:
        """Read a list of searches, however it arrived."""
        found = written.data.get(key)
        if not isinstance(found, list):
            return []
        return [name.strip()[:80] for name in found if isinstance(name, str) and name.strip()][
            :most
        ]

    articles = list(dict.fromkeys([*brief.places, *names("articles", 5)]))[:6]
    pictures = list(dict.fromkeys([*(brief.places or articles[:3]), *names("pictures", 8)]))[:11]
    return Search(articles, pictures, names("studies", 2) if brief.find_studies else [])


async def _read_up(services: Services, brief: Brief, search: Search) -> list[Fact]:
    """Read articles and studies. A film can be made without facts, so trouble is not fatal."""

    async def article(topic: str) -> list[Fact]:
        async def read(source: FactsPort) -> Fact | None:
            return await source.article(topic)

        try:
            found = await services.registry.run("facts", read)
        except ProviderError as error:
            log.warning("Planning without some facts: %s", error)
            return []
        return [found] if found else []

    async def studies(topic: str) -> list[Fact]:
        async def find(source: StudiesPort) -> list[Fact]:
            return await source.find(topic, STUDIES_EACH)

        try:
            return [
                fact for part in await services.registry.gather("studies", find) for fact in part
            ]
        except ProviderError as error:
            log.warning("Planning without research: %s", error)
            return []

    groups = [await article(topic) for topic in search.articles]
    groups += [await studies(topic) for topic in search.studies]
    return list({fact.url: fact for group in groups for fact in group}.values())


async def _find_pictures(
    services: Services, owner: str, brief: Brief, search: Search
) -> list[Shown]:
    """Search every library for every idea, look at what comes back and keep the best."""
    slots = asyncio.Semaphore(SEARCHES_AT_ONCE)

    async def look_for(words: str, count: int, here: Here | None = None) -> list[Shown]:
        async def one_library(library: PicturesPort) -> list[Shown]:
            kept = []
            for picture in await (
                library.near(here.latitude, here.longitude, count)
                if here
                else library.find(words, count)
            ):
                # Small photos look soft on a phone, let alone a television.
                if picture.width and min(picture.width, picture.height) < SMALLEST_SIDE:
                    continue
                try:
                    small = await library.fetch(picture.small_url)
                except ProviderError:
                    continue
                about = f"{words}. {picture.title}. {picture.about}"[:400]
                kept.append(
                    Shown(
                        about, 0, ((0.0, small),), url=picture.url, credit=picture.credit,
                        page=picture.page, small=picture.small_url, focus=None,
                    )
                )  # fmt: skip
            return kept

        async with slots:
            try:
                parts = await services.registry.gather("pictures", one_library)
            except ProviderError as error:
                log.warning("No free pictures of %s this time: %s", words, error)
                return []
        # One from each library in turn, so that no single one fills the film.
        return [shown for row in zip_longest(*parts) for shown in row if shown]

    main = set(brief.places or search.articles)
    searches = [look_for(words, 12 if words in main else 5) for words in search.pictures]
    if brief.here:
        searches.insert(0, look_for("Taken near the maker", 20, brief.here))
    lists = await asyncio.gather(*searches)
    mixed = [shown for row in zip_longest(*lists) for shown in row if shown]
    different = await asyncio.to_thread(_without_twins, mixed)
    return await _edit(services, owner, brief, different[:MOST_LOOKED_AT])


def _without_twins(pictures: list[Shown]) -> list[Shown]:
    """Drop pictures that look the same as an earlier one, and any that cannot be opened."""
    kept: list[Shown] = []
    marks: list[int] = []
    for shown in pictures:
        mark = SharedTools.picture_mark(shown.frames[0][1])
        if mark is None or any((mark ^ other).bit_count() <= 6 for other in marks):
            continue
        marks.append(mark)
        kept.append(shown)
    return kept


async def _edit(services: Services, owner: str, brief: Brief, pictures: list[Shown]) -> list[Shown]:
    """Let the picture editor judge every picture, a tray at a time, and keep the best."""
    if not pictures or not services.registry.is_ready("picture_editor"):
        return pictures[:MOST_KEPT]
    film = {"type": brief.kind, "places": brief.places, "notes": brief.notes}

    async def judge(tray: list[Shown]) -> list[tuple[float, Shown]]:
        listed = [{"number": n, "found_as": shown.about} for n, shown in enumerate(tray, start=1)]
        text = json.dumps({"film": film, "pictures": listed}, ensure_ascii=False)
        frames = [shown.frames[0][1] for shown in tray]

        async def ask(editor: AiPort) -> Written:
            return await editor.write(EDITOR, text, EDITOR_SCHEMA, frames)

        try:
            written = await services.registry.run("picture_editor", ask)
        except ProviderError as error:
            log.warning("Some pictures were not judged: %s", error)
            return [(5, shown) for shown in tray]
        await services.record_cost(owner, "direction", written)
        judged = []
        for row in written.data.get("pictures") or []:
            try:
                shown, score = tray[int(row["number"]) - 1], float(row["score"])
                about = f"{str(row['shows'])[:160]} (Found as: {shown.about[:200]})"
                focus = min(max(float(row["focus"]), 0), 1)
            except (KeyError, IndexError, TypeError, ValueError):
                continue
            real = bool(row.get("real", True))
            better = replace(shown, about=about, focus=focus, cut=bool(row.get("cut")), real=real)
            # Photographs come first. Paintings stay on offer for the time before cameras.
            judged.append((score if real else score - 2, better))
        return judged

    trays = [pictures[n : n + TRAY] for n in range(0, len(pictures), TRAY)]
    judged = [pair for tray in await asyncio.gather(*map(judge, trays)) for pair in tray]
    judged.sort(key=lambda pair: -pair[0])
    good = [shown for score, shown in judged if score >= GOOD_ENOUGH]
    # With nothing good, a few middling ones are better than no film at all.
    return (good or [shown for score, shown in judged if score > 3])[:MOST_KEPT]


async def _write(
    services: Services,
    owner: str,
    brief: Brief,
    facts: list[Fact],
    shown: list[Shown],
    wish: str = "",
    script: dict[str, Any] | None = None,
) -> tuple[Direction, list[str], dict[str, Any]]:
    """Ask for a film, or a change to one, sending back anything that does not hold up.

    Returns the film, any last doubts, and the script as it was written."""
    instructions, material, images = write_request(brief, facts, shown)
    if script:
        material += ask_for_change(wish, script)
    asked = material
    good: tuple[Direction, list[str], dict[str, Any]] | None = None
    for attempt in range(TRIES):

        async def ask(writer: AiPort, asked: str = asked) -> Written:
            return await writer.write(instructions, asked, SCHEMA, images)

        # Small changes go to a cheaper writer first. The best one steps in if that fails.
        cheap = bool(script) and attempt == 0 and services.registry.is_ready("reviser")
        written = await services.registry.run("reviser" if cheap else "director", ask)
        await services.record_cost(owner, "direction", written)
        try:
            plan = read_answer(written.data, brief, facts, shown)
            doubts = await _check(services, owner, plan, facts, brief)
            # Somebody who asks for a shorter film may have one.
            wrong = doubts + ([plan.short] if plan.short and not script else [])
            if not wrong:
                return plan, [], written.data
            if good is None or len(doubts) <= len(good[1]):
                good = (plan, doubts, written.data)
            raise Problem(" ".join(wrong))
        except Problem as problem:
            log.info("The director was asked to try again: %s", problem)
            last = json.dumps(written.data, ensure_ascii=False)[:20_000]
            asked = (
                f"{material}\n\nYour last answer was refused. {problem}\n"
                f"Put that right and answer in full again.\n{last}"
            )
    if good:
        return good
    raise ProviderRejected("We could not write a film that we could stand behind. Add more notes")


async def _check(
    services: Services, owner: str, plan: Direction, facts: list[Fact], brief: Brief
) -> list[str]:
    """Have a different model read the script against its sources."""
    if not services.registry.is_ready("fact_checker"):
        return []

    async def ask(checker: AiPort) -> Written:
        return await checker.write(CHECKER, spoken_claims(plan, facts, brief), CHECKER_SCHEMA)

    try:
        written = await services.registry.run("fact_checker", ask)
    except ProviderError as error:
        log.warning("The script was not checked a second time: %s", error)
        return []
    await services.record_cost(owner, "direction", written)
    found = written.data.get("problems")
    rows = [row for row in found if isinstance(row, dict)] if isinstance(found, list) else []
    return [f"“{str(row.get('line'))[:200]}”: {str(row.get('why'))[:300]}" for row in rows[:6]]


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
            photo = await _fetch(services, picture.url)
            keys[at] = await services.add_file(owner, "photo", picture.credit)
            await services.save_file(keys[at], photo, "image/jpeg")
        part.key = keys[at]
    return list(dict.fromkeys(shown[at].credit for at in keys if shown[at].credit))


async def _fetch(services: Services, url: str) -> bytes:
    """Download a chosen picture at full size from the library it came from."""

    async def fetch(library: PicturesPort) -> list[bytes]:
        return [await library.fetch(url)] if library.owns(url) else []

    found = [photo for part in await services.registry.gather("pictures", fetch) for photo in part]
    if not found:
        raise ProviderRejected("One of the pictures has gone. Try again")
    return found[0]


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
