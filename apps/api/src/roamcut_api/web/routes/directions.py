# RoamCut. Author: Ajay Reddy Gopu
"""Films planned from start to finish: people pick a type and a place, and we do the rest."""

from datetime import date
from typing import Any
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from roamcut_api.core.directions import KINDS, Brief
from roamcut_api.core.films import ExtraDesign, Format
from roamcut_api.core.looks import LOOKS, LookName
from roamcut_api.providers.ports import Extra, Shot
from roamcut_api.web.directions import make_cover
from roamcut_api.web.routes.films import check_age, check_files, voice_reader
from roamcut_api.web.services import PersonDep, ServicesDep

router = APIRouter(tags=["directions"])
THUMBNAILS_A_DAY = 60


class CoverRequest(BaseModel):
    """A thumbnail to make from a clip or photo."""

    key: str = Field(max_length=200)
    at: float = Field(default=0, ge=0, le=3600)
    focus: float = Field(default=0.5, ge=0, le=1)
    words: str = Field(default="", max_length=60)
    format: Format
    look: LookName | None = None
    cut: bool = False
    extras: list[ExtraDesign] = Field(default=[], max_length=2)


class EditRequest(BaseModel):
    """What the maker wants changed, in their own words."""

    wish: str = Field(min_length=2, max_length=600)
    seconds: int | None = Field(default=None, ge=10, le=420)
    # Search for new pictures too, instead of choosing from those already found.
    new_pictures: bool = False


@router.get("/v1/directions")
async def options(person: PersonDep, services: ServicesDep) -> dict[str, Any]:
    """List the types of film, and say how many plans are left this month."""
    kinds = [{"id": k, "name": v.name, "about": v.about, "ask": v.ask} for k, v in KINDS.items()]
    looks = [{"id": k, "name": v.name, "about": v.about} for k, v in LOOKS.items()]
    left = await services.supabase.rpc(person, "directions_left")
    return {
        "ready": services.registry.is_ready("director"),
        "left": left,
        # -1 means as many as they like.
        "edits_left": await services.supabase.rpc(person, "edits_left"),
        "kinds": kinds,
        "looks": looks,
    }


@router.post("/v1/directions", status_code=202)
async def plan(body: Brief, person: PersonDep, services: ServicesDep) -> dict[str, Any]:
    """Queue a film to plan. The database decides whether the plan covers it."""
    await check_age(person, services)
    if not services.registry.is_ready("director"):
        raise HTTPException(503, "The film director is not switched on yet")
    if body.kind not in KINDS:
        raise HTTPException(422, "Choose a type of film")
    if not body.places and not body.uploads:
        raise HTTPException(422, "Name a place, or add a photo or clip")
    if not body.uploads and not body.find_pictures:
        raise HTTPException(422, "Add photos or clips, or let us find some")
    if body.voices:
        if not services.registry.is_ready("voice"):
            raise HTTPException(503, "Voices are not switched on yet")
        reader = voice_reader(services)
        known = {voice.id: voice.language for voice in reader.voices()}
        # "auto:en-GB" leaves the choice to us, once the mood of the film is known.
        known |= {f"auto:{code}": code for code in reader.languages}
        if any(voice not in known for voice in body.voices):
            raise HTTPException(422, "Choose a voice for every speaker")
        # The script has to be in the language that the voices speak.
        body.language = reader.languages[known[body.voices[0]]]["name"]
    if body.uploads:
        await check_files({upload.key for upload in body.uploads}, person, services)
    details = {"owner": person.id, "wanted": body.model_dump()}
    return {"id": await services.supabase.rpc(None, "queue_direction", details)}


@router.post("/v1/directions/{direction_id}/edits", status_code=202)
async def edit(
    direction_id: UUID, body: EditRequest, person: PersonDep, services: ServicesDep
) -> dict[str, Any]:
    """Queue a change to a planned film. The database decides whether the plan covers it."""
    await check_age(person, services)
    if not services.registry.is_ready("director"):
        raise HTTPException(503, "The film director is not switched on yet")
    rows = await services.supabase.read(
        person, "directions", id=f"eq.{direction_id}", owner_id=f"eq.{person.id}", select="brief"
    )
    if not rows:
        raise HTTPException(404, "We could not find that film")
    brief = Brief.model_validate(rows[0]["brief"])
    if brief.uploads:
        await check_files({upload.key for upload in brief.uploads}, person, services)
    # Where somebody stood is only for the first search.
    brief.here = None
    brief.find_pictures = body.new_pictures
    brief.seconds = body.seconds or brief.seconds
    details = {
        "owner": person.id,
        "source": str(direction_id),
        "wanted": brief.model_dump(),
        "wish": body.wish,
    }
    return {"id": await services.supabase.rpc(None, "queue_edit", details)}


@router.post("/v1/thumbnails")
async def thumbnail(body: CoverRequest, person: PersonDep, services: ServicesDep) -> dict[str, str]:
    """Make a thumbnail with new words on it."""
    await check_files({body.key, *(extra.key for extra in body.extras)}, person, services)
    today = await services.supabase.read(
        person,
        "files",
        owner_id=f"eq.{person.id}",
        kind="eq.thumbnail",
        created_at=f"gte.{date.today().isoformat()}",
        select="key",
    )
    if len(today) >= THUMBNAILS_A_DAY:
        raise HTTPException(429, "That is a lot of thumbnails for one day. Try again tomorrow")
    photo = body.key.startswith("photo/")
    words = " ".join(body.words.split())
    shot = Shot(
        body.key,
        photo,
        body.at,
        0,
        0,
        headline=words,
        focus=body.focus,
        cut=body.cut,
        extras=tuple(Extra(e.key, e.cut, e.focus) for e in body.extras),
    )
    key = await make_cover(services, person.id, body.format, shot, body.look)
    return {"key": key, "url": await services.link(key)}
