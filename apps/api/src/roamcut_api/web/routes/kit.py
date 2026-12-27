# RoamCut. Author: Ajay Reddy Gopu
"""Checked follower counts for media kits."""

import re
from datetime import UTC, datetime
from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from roamcut_api.providers.ports import Channel, SocialPort
from roamcut_api.shared.errors import Refused
from roamcut_api.web.services import PersonDep, Services, ServicesDep

router = APIRouter(tags=["kit"])
# Each network is also the name of its job in providers.toml.
type Network = Literal["youtube", "instagram"]
NETWORKS: tuple[Network, ...] = ("youtube", "instagram")
NAMES: dict[Network, str] = {"youtube": "YouTube", "instagram": "Instagram"}


class ChannelRequest(BaseModel):
    """A channel, as an @name or a link that ends in one."""

    channel: str = Field(min_length=2, max_length=200)


@router.post("/v1/kit/channels/{network}")
async def link_channel(
    network: Network, body: ChannelRequest, person: PersonDep, services: ServicesDep
) -> dict[str, Any]:
    """Link a channel once its description contains the caller's media kit link."""
    name = re.search(r"(?:^|[@/])([\w.\-]{2,60})/?$", body.channel.strip())
    if not name:
        raise HTTPException(422, "Type the channel's @name")
    rows = await services.supabase.read(
        person, "profiles", id=f"eq.{person.id}", select="handle,media_kit_public"
    )
    handle = rows[0].get("handle") if rows else None
    if not handle:
        raise HTTPException(409, "Save your link name first")

    async def find(source: SocialPort) -> Channel | None:
        return await source.find(name[1])

    channel = await services.registry.run(network, find)
    if not channel:
        hint = ". It must be a creator or business account" if network == "instagram" else ""
        raise HTTPException(404, f"We could not find that on {NAMES[network]}{hint}")
    # Without this proof, anyone could show off somebody else's channel.
    if not re.search(rf"/c/{re.escape(handle)}(?![a-z0-9_])", channel.about, re.IGNORECASE):
        raise HTTPException(409, f"Add {services.web_url}/c/{handle} to that profile first")
    if channel.followers is None:
        raise HTTPException(409, "That follower count is hidden. Show it first")
    try:
        await save_channel(services, person.id, network, channel)
    except Refused as error:
        raise HTTPException(409, "That channel is linked to another account") from error
    return {"title": channel.title, "followers": channel.followers}


@router.delete("/v1/kit/channels/{network}", status_code=204)
async def unlink_channel(network: Network, person: PersonDep, services: ServicesDep) -> None:
    """Forget a linked channel and its count."""
    await save_channel(services, person.id, network, None)


async def save_channel(
    services: Services, owner: str, network: Network, channel: Channel | None
) -> None:
    """Store a checked count, or remove it when the channel has gone or hides its count."""
    if channel is None or channel.followers is None:
        await services.supabase.remove(
            None, "linked_channels", user_id=f"eq.{owner}", network=f"eq.{network}"
        )
        return
    row = {
        "user_id": owner,
        "network": network,
        "channel_id": channel.id,
        "handle": channel.handle[:60],
        "title": channel.title[:200],
        "followers": channel.followers,
        "checked_at": datetime.now(UTC).isoformat(),
    }
    await services.supabase.upsert("linked_channels", row, "user_id,network")
