# RoamCut. Author: Ajay Reddy Gopu
"""Reels and vlogs made from several clips and photos, and the voices that narrate them."""

import base64
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from roamcut_api.core.films import Design, Format, Title, estimate
from roamcut_api.providers.ports import Spoken, VoicePort
from roamcut_api.shared.errors import ProviderError
from roamcut_api.web.services import PersonDep, Services, ServicesDep, log

router = APIRouter(tags=["films"])


class FilmRequest(BaseModel):
    """A film to make, or a change to one."""

    film_id: UUID | None = None
    # The plan it was made from, so that it can be changed in words later.
    direction_id: UUID | None = None
    title: Title
    format: Format
    design: Design
    # "preview" makes the opening seconds, which are free for everyone.
    make: Literal["preview", "film"]


class SampleRequest(BaseModel):
    """A voice to listen to."""

    voice: str = Field(max_length=60)


def voice_reader(services: Services) -> VoicePort:
    """Return the voice provider in use."""
    reader: VoicePort = services.registry.build("voice", services.registry.jobs["voice"].active)
    return reader


@router.get("/v1/voices")
async def voices(person: PersonDep, services: ServicesDep) -> dict[str, Any]:
    """List languages and voices. Empty while voices are switched off."""
    if not services.registry.is_ready("voice"):
        return {"languages": [], "voices": []}
    reader = voice_reader(services)
    languages = [{"code": c, "name": about["name"]} for c, about in reader.languages.items()]
    return {"languages": languages, "voices": reader.voices()}


@router.post("/v1/voices/sample")
async def sample(body: SampleRequest, person: PersonDep, services: ServicesDep) -> dict[str, str]:
    """Play a voice. Each sentence is recorded once and then reused for everyone."""
    await check_age(person, services)
    if body.voice not in services.voice_samples:
        reader = voice_reader(services)
        voice = next((v for v in reader.voices() if v.id == body.voice), None)
        if not voice:
            raise HTTPException(404, "That voice is not available")

        async def record(source: VoicePort) -> Spoken:
            return await source.speak(voice.id, source.languages[voice.language]["sample"])

        spoken = await services.registry.run("voice", record)
        services.voice_samples[body.voice] = base64.b64encode(spoken.audio).decode()
    return {"wav_base64": services.voice_samples[body.voice]}


@router.post("/v1/films", status_code=202)
async def make(body: FilmRequest, person: PersonDep, services: ServicesDep) -> dict[str, Any]:
    """Queue a film or its preview. The database decides whether the plan covers it."""
    design = body.design
    if design.letters():
        await check_age(person, services)
        if not services.registry.is_ready("voice"):
            raise HTTPException(503, "Voices are not switched on yet")
        known = {voice.id for voice in voice_reader(services).voices()}
        if any(line.voice not in known for scene in design.scenes for line in scene.lines):
            raise HTTPException(422, "Choose a voice for every line")
    await check_files(design.keys(), person, services)
    await _check_quotes(design, person, services)
    seconds = estimate(design)
    details = {
        "owner": person.id,
        "film": str(body.film_id) if body.film_id else None,
        "film_title": body.title,
        "kind": body.format,
        "film_design": design.model_dump(),
        "film_seconds": seconds,
        "only_preview": body.make == "preview",
    }
    # Run by the server, because the length above must be one that it worked out itself.
    film = await services.supabase.rpc(None, "queue_film", details)
    if body.direction_id:
        mine = await services.supabase.read(
            person,
            "directions",
            id=f"eq.{body.direction_id}",
            owner_id=f"eq.{person.id}",
            select="id",
        )
        if mine:
            source = {"direction_id": str(body.direction_id)}
            await services.supabase.change(None, "films", source, id=f"eq.{film}")
    return {"id": film, "seconds": seconds}


@router.post("/v1/films/{film_id}/kept")
async def kept(film_id: UUID, person: PersonDep, services: ServicesDep) -> dict[str, int]:
    """Delete our copies of a film and its pictures, once its owner's phone has them."""
    keys = await services.supabase.rpc(
        None, "keep_on_phone", {"owner": person.id, "film": str(film_id)}
    )
    for key in keys:
        try:
            await services.erase_file(key)
        except ProviderError as error:
            # Housekeeping deletes it within days, whatever happens here.
            log.warning("A file will be deleted later: %s", error)
    return {"deleted": len(keys)}


async def _check_quotes(design: Design, person: PersonDep, services: Services) -> None:
    """Only allow paragraphs that we copied from a source for this person ourselves."""
    wanted = [scene.quote.model_dump() for scene in design.scenes if scene.quote]
    if not wanted:
        return
    rows = await services.supabase.read(
        person,
        "directions",
        owner_id=f"eq.{person.id}",
        status="eq.READY",
        select="answer",
        order="created_at.desc",
        limit="60",
    )
    ours = [
        scene["quote"]
        for row in rows
        for scene in row["answer"]["design"]["scenes"]
        if scene.get("quote")
    ]
    if any(quote not in ours for quote in wanted):
        raise HTTPException(422, "Quotes can be removed, but not changed")


async def check_files(keys: set[str], person: PersonDep, services: Services) -> None:
    """Make sure every clip and photo belongs to the caller."""
    rows = await services.supabase.read(
        person,
        "files",
        owner_id=f"eq.{person.id}",
        kind="in.(clip,photo)",
        select="key,on_phone_at",
        order="created_at.desc",
        limit="1000",
    )
    if any(row.get("on_phone_at") for row in rows if row["key"] in keys):
        raise HTTPException(
            409,
            "Those pictures were deleted once their film was finished. Start a new film with them",
        )
    if not keys <= {row["key"] for row in rows}:
        raise HTTPException(404, "One of the clips has gone. Add it again")


async def check_age(person: PersonDep, services: Services) -> None:
    """Voices follow the same age rule as other AI, which comes from Google's terms."""
    if not person.is_at_least(int(await services.supabase.setting("ai.minimum_age") or 18)):
        raise HTTPException(403, "AI voices are for over 18s")
