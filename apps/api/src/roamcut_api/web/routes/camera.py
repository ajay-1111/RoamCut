# RoamCut. Author: Ajay Reddy Gopu
"""Facts, scripts, uploads and clip editing."""

import asyncio
from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from roamcut_api.core.beats import Style, make_beat
from roamcut_api.core.stories import Scene, look_around, look_up, write_story
from roamcut_api.core.video import plan_cut
from roamcut_api.providers.ports import Cut, FilesPort, VideoPort
from roamcut_api.shared.errors import Refused
from roamcut_api.web.services import PersonDep, Services, ServicesDep, read_jpeg
from roamcut_api.web.supabase import Person

router = APIRouter(tags=["camera"])
UPLOADS_A_DAY = 80


class StoryRequest(BaseModel):
    """Where someone is standing and, optionally, what the camera sees."""

    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    heading: float | None = Field(default=None, ge=0, le=360)
    image_jpeg_base64: str | None = Field(default=None, max_length=2_000_000)


class ScriptRequest(BaseModel):
    """A topic to write about."""

    topic: str = Field(min_length=3, max_length=120)


class UploadRequest(BaseModel):
    """What the phone wants to upload."""

    kind: Literal["clip", "photo", "wardrobe"]


class BackRequest(BaseModel):
    """Files that were deleted here because the phone has them."""

    keys: list[Annotated[str, Field(pattern=r"^(clip|photo)/[0-9a-f]{32}\.[a-z0-9]{3,4}$")]] = (
        Field(min_length=1, max_length=200)
    )
    sent: bool = False


class CutRequest(BaseModel):
    """How to edit one of your clips."""

    key: str = Field(max_length=200)
    start: float = Field(ge=0, le=600)
    end: float = Field(gt=0, le=600)
    caption: str | None = Field(default=None, max_length=120)
    muted: bool = False
    bpm: int | None = Field(default=None, ge=40, le=220)
    # One of RoamCut's own beats, played at the script's tempo when there is one.
    beat: Style | None = None
    beat_bpm: int | None = Field(default=None, ge=60, le=180)


async def edit_clip(services: Services, video: bytes, cut: Cut) -> bytes:
    """Run one edit with whichever editor is switched on."""

    async def work(editor: VideoPort) -> bytes:
        return await editor.edit(video, cut)

    return await services.registry.run("video", work)


@router.post("/v1/stories")
async def film(body: StoryRequest, person: PersonDep, services: ServicesDep) -> Any:
    """Write a script from sourced facts. People who cannot use AI still get the facts."""
    image = read_jpeg(body.image_jpeg_base64) if body.image_jpeg_base64 else None
    if not await services.supabase.rpc(person, "can_use_location"):
        raise HTTPException(403, "Location is switched off for this account")
    try:
        scene = await look_around(services.registry, body.latitude, body.longitude, body.heading)
    except LookupError as error:
        raise HTTPException(404, "We found no sourced facts here. Try a landmark") from error
    return await _write(services, person, scene, image)


@router.post("/v1/scripts")
async def script(body: ScriptRequest, person: PersonDep, services: ServicesDep) -> Any:
    """Write a script about any topic, for creators who are not out filming."""
    try:
        scene = await look_up(services.registry, body.topic)
    except LookupError as error:
        raise HTTPException(404, "We found no sourced facts. Try other words") from error
    return await _write(services, person, scene, None)


async def _write(services: Services, person: Person, scene: Scene, image: bytes | None) -> Any:
    """Add a script to the facts, or say why there is only the facts."""
    answer: dict[str, Any] = {"facts": scene.facts, "light": scene.light}
    try:
        left = await services.take_ai_request(person)
    except Refused as error:
        return {**answer, "story": None, "requests_left": 0, "note": str(error)}
    story, written = await write_story(services.registry, scene, image)
    await services.record_ai(person, "script" if scene.light is None else "story", written)
    return {**answer, "story": story, "requests_left": left, "note": None}


@router.post("/v1/uploads")
async def upload(body: UploadRequest, person: PersonDep, services: ServicesDep) -> dict[str, str]:
    """Give the phone a place to send one file. The file never passes through this server."""
    today = await services.supabase.read(
        person,
        "files",
        owner_id=f"eq.{person.id}",
        created_at=f"gte.{date.today().isoformat()}",
        select="key",
    )
    if len(today) >= UPLOADS_A_DAY:
        raise HTTPException(429, "That is a lot of uploads for one day. Try again tomorrow")
    key = await services.new_file(person, body.kind)

    async def sign(files: FilesPort) -> str:
        return await files.upload_url(key, 900)

    return {"key": key, "url": await services.registry.run("files", sign)}


@router.get("/v1/files")
async def file_link(key: str, person: PersonDep, services: ServicesDep) -> dict[str, str]:
    """Open one of your own files."""
    rows = await services.supabase.read(
        person, "files", key=f"eq.{key}", owner_id=f"eq.{person.id}", select="key,on_phone_at"
    )
    if not rows:
        raise HTTPException(404, "We could not find that file")
    if rows[0].get("on_phone_at"):
        raise HTTPException(410, "That is only on the phone that saved it")
    return {"url": await services.link(key)}


@router.post("/v1/files/back")
async def back(body: BackRequest, person: PersonDep, services: ServicesDep) -> list[dict[str, str]]:
    """Say which files the phone has to lend us again, with a place to send each one.

    Once they have been sent, the phone asks again with `sent` and the list is empty."""
    rows = await services.supabase.read(
        person,
        "files",
        key=f"in.({','.join(body.keys)})",
        owner_id=f"eq.{person.id}",
        on_phone_at="not.is.null",
        select="key",
    )
    if body.sent:
        for row in rows:
            found = f"eq.{row['key']}"
            await services.supabase.change(None, "files", {"on_phone_at": None}, key=found)
        return []

    async def sign(key: str) -> dict[str, str]:
        async def place(files: FilesPort) -> str:
            return await files.upload_url(key, 900)

        return {"key": key, "url": await services.registry.run("files", place)}

    return [await sign(row["key"]) for row in rows]


@router.post("/v1/clips/edit")
async def edit(body: CutRequest, person: PersonDep, services: ServicesDep) -> dict[str, Any]:
    """Trim and caption a clip. The original stays as it was."""
    beat = None
    if body.beat:
        beat = await asyncio.to_thread(make_beat, body.beat, body.beat_bpm)
    try:
        cut = plan_cut(body.start, body.end, body.caption, body.muted, body.bpm, beat)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    result = await edit_clip(services, await services.own_file(person, body.key, "clip"), cut)
    key = await services.new_file(person, "clip")
    await services.save_file(key, result, "video/mp4")
    return {"key": key, "url": await services.link(key), "seconds": cut.seconds}
