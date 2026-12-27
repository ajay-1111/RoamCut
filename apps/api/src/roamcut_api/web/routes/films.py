# RoamCut. Author: Ajay Reddy Gopu
"""Reels and vlogs made from several clips and photos, and the voices that narrate them."""

import base64
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from roamcut_api.core.films import Design, Format, Title, estimate
from roamcut_api.providers.ports import Spoken, VoicePort
from roamcut_api.web.services import PersonDep, Services, ServicesDep

router = APIRouter(tags=["films"])


class FilmRequest(BaseModel):
    """A film to make, or a change to one."""

    film_id: UUID | None = None
    title: Title
    format: Format
    design: Design
    # "preview" makes the opening seconds, which are free for everyone.
    make: Literal["preview", "film"]


class SampleRequest(BaseModel):
    """A voice to listen to."""

    voice: str = Field(max_length=60)


def _reader(services: Services) -> VoicePort:
    """Return the voice provider in use."""
    reader: VoicePort = services.registry.build("voice", services.registry.jobs["voice"].active)
    return reader


@router.get("/v1/voices")
async def voices(person: PersonDep, services: ServicesDep) -> dict[str, Any]:
    """List languages and voices. Empty while voices are switched off."""
    if not services.registry.is_ready("voice"):
        return {"languages": [], "voices": []}
    reader = _reader(services)
    languages = [{"code": c, "name": about["name"]} for c, about in reader.languages.items()]
    return {"languages": languages, "voices": reader.voices()}


@router.post("/v1/voices/sample")
async def sample(body: SampleRequest, person: PersonDep, services: ServicesDep) -> dict[str, str]:
    """Play a voice. Each sentence is recorded once and then reused for everyone."""
    await _check_age(person, services)
    if body.voice not in services.voice_samples:
        reader = _reader(services)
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
        await _check_age(person, services)
        if not services.registry.is_ready("voice"):
            raise HTTPException(503, "Voices are not switched on yet")
        known = {voice.id for voice in _reader(services).voices()}
        if any(line.voice not in known for scene in design.scenes for line in scene.lines):
            raise HTTPException(422, "Choose a voice for every line")
    await _check_files(design, person, services)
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
    return {"id": film, "seconds": seconds}


async def _check_files(design: Design, person: PersonDep, services: Services) -> None:
    """Make sure every clip and photo belongs to the caller."""
    keys = {scene.key for scene in design.scenes}
    rows = await services.supabase.read(
        person,
        "files",
        owner_id=f"eq.{person.id}",
        kind="in.(clip,photo)",
        select="key",
        order="created_at.desc",
        limit="1000",
    )
    if not keys <= {row["key"] for row in rows}:
        raise HTTPException(404, "One of the clips has gone. Add it again")


async def _check_age(person: PersonDep, services: Services) -> None:
    """Voices follow the same age rule as other AI, which comes from Google's terms."""
    if not person.is_at_least(int(await services.supabase.setting("ai.minimum_age") or 18)):
        raise HTTPException(403, "AI voices are for over 18s")
