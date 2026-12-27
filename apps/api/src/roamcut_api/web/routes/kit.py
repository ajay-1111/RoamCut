# RoamCut. Author: Ajay Reddy Gopu
"""Checked follower counts for media kits."""

import re
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from roamcut_api.providers.ports import Channel, SocialPort
from roamcut_api.shared.errors import Refused
from roamcut_api.web.services import PersonDep, Services, ServicesDep

router = APIRouter(tags=["kit"])


class ChannelRequest(BaseModel):
    """A YouTube channel, as an @name or a link that contains one."""

    channel: str = Field(min_length=2, max_length=200)


@router.post("/v1/kit/youtube")
async def link_channel(
    body: ChannelRequest, person: PersonDep, services: ServicesDep
) -> dict[str, Any]:
    """Link a channel once its description contains the caller's media kit link."""
    name = re.search(r"(?:^|@)([\w.\-]{2,60})/?$", body.channel.strip())
    if not name:
        raise HTTPException(422, "Type your channel's @name")
    rows = await services.supabase.read(
        person, "profiles", id=f"eq.{person.id}", select="handle,followers"
    )
    handle = rows[0].get("handle") if rows else None
    if not handle:
        raise HTTPException(409, "Save your link name first")

    async def find(source: SocialPort) -> Channel | None:
        return await source.find(name[1])

    channel = await services.registry.run("social", find)
    if not channel:
        raise HTTPException(404, "We could not find that channel. Check the @name")
    # Without this proof, anyone could show off somebody else's channel.
    if not re.search(rf"/c/{re.escape(handle)}(?![a-z0-9_])", channel.about, re.IGNORECASE):
        raise HTTPException(409, f"Add {services.web_url}/c/{handle} to your channel description")
    if channel.followers is None:
        raise HTTPException(409, "Your subscriber count is hidden. Show it on YouTube first")
    try:
        await save_channel(services, person.id, channel)
    except Refused as error:
        raise HTTPException(409, "That channel is linked to another account") from error
    return {"name": channel.name, "followers": channel.followers}


@router.delete("/v1/kit/youtube", status_code=204)
async def unlink_channel(person: PersonDep, services: ServicesDep) -> None:
    """Forget the linked channel and its count."""
    await save_channel(services, person.id, None)


async def save_channel(services: Services, owner: str, channel: Channel | None) -> None:
    """Store a checked count, or remove it when the channel has gone or is hidden."""
    mine = {"id": f"eq.{owner}"}
    rows = await services.supabase.read(None, "profiles", **mine, select="followers")
    followers = dict(rows[0]["followers"] or {}) if rows else {}
    followers.pop("youtube", None)
    values: dict[str, Any] = {"youtube_id": None, "youtube_name": None, "youtube_at": None}
    if channel and channel.followers is not None:
        followers["youtube"] = channel.followers
        values = {
            "youtube_id": channel.id,
            "youtube_name": channel.name[:200],
            "youtube_at": datetime.now(UTC).isoformat(),
        }
    await services.supabase.change(None, "profiles", {**values, "followers": followers}, **mine)
