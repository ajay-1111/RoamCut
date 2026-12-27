# RoamCut. Author: Ajay Reddy Gopu
"""The live map: places, offers and clips that vanish after 12 hours."""

import math
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from roamcut_api.core.video import CHECKIN_SECONDS, plan_cut
from roamcut_api.providers.ports import Place, PlacesPort, VideoPort
from roamcut_api.shared.errors import ProviderError
from roamcut_api.web.routes.camera import edit_clip
from roamcut_api.web.services import PersonDep, Services, ServicesDep

router = APIRouter(tags=["map"])
Latitude = Annotated[float, Query(ge=-90, le=90)]
Longitude = Annotated[float, Query(ge=-180, le=180)]


class CheckinRequest(BaseModel):
    """A clip to put on the map."""

    place_id: str = Field(max_length=60)
    key: str = Field(max_length=200)
    share_now: bool = False
    show_name: bool = False


class VenueRequest(BaseModel):
    """A place a business says it runs."""

    partner_id: str = Field(max_length=60)
    place_id: str = Field(max_length=60)


async def _spot(services: Services, place_id: str) -> str:
    """Look a place up again and store it, so its name and position are never made up."""

    async def find(source: PlacesPort) -> Place | None:
        return await source.find(place_id)

    place = await services.registry.run("places", find)
    if place is None or place.source != "openstreetmap":
        raise HTTPException(404, "We could not find that place")
    row = {
        "osm_id": place.source_id,
        "label": place.name[:160],
        "latitude": place.latitude,
        "longitude": place.longitude,
        "location_source": "OPENSTREETMAP",
    }
    return str((await services.supabase.upsert("spots", row, "osm_id"))["id"])


@router.get("/v1/places")
async def places(
    person: PersonDep,
    services: ServicesDep,
    latitude: Latitude | None = None,
    longitude: Longitude | None = None,
    words: Annotated[str | None, Query(min_length=2, max_length=120)] = None,
) -> list[Place]:
    """Find places near a point, or by name."""

    async def find(source: PlacesPort) -> list[Place]:
        if words:
            return await source.search(words)
        if latitude is None or longitude is None:
            raise HTTPException(422, "Send a position or some words")
        return await source.nearby(latitude, longitude, 250)

    return await services.registry.run("places", find)


@router.get("/v1/map")
async def live_map(
    latitude: Latitude, longitude: Longitude, person: PersonDep, services: ServicesDep
) -> dict[str, Any]:
    """Return offers and clips around a point. Clips stay anonymous unless the author agreed."""
    near = {"near_lat": latitude, "near_lng": longitude}
    offers = await services.supabase.rpc(person, "live_offers", near)
    clips = await services.supabase.rpc(person, "live_checkins", near)
    if offers:
        shown = {"campaigns": [offer["id"] for offer in offers]}
        await services.supabase.rpc(person, "record_offer_views", shown)
    return {
        "offers": offers,
        "clips": [
            {
                **{name: value for name, value in clip.items() if name != "video_key"},
                "url": await services.link(clip["video_key"], 600),
            }
            for clip in clips
        ],
    }


@router.post("/v1/checkins", status_code=201)
async def check_in(
    body: CheckinRequest, person: PersonDep, services: ServicesDep
) -> dict[str, str]:
    """Trim a clip to five seconds, remove hidden details, then put it on the map."""
    if not person.is_at_least(18):
        raise HTTPException(403, "Live map posts are for over 18s")
    spot = await _spot(services, body.place_id)
    original = await services.own_file(person, body.key, "clip")
    video = await edit_clip(services, original, plan_cut(0, CHECKIN_SECONDS))

    async def measure(editor: VideoPort) -> float:
        return await editor.seconds(video)

    seconds = await services.registry.run("video", measure)
    key = await services.new_file(person, "checkin")
    await services.save_file(key, video, "video/mp4")
    row = {
        "spot_id": spot,
        "video_key": key,
        "duration_seconds": max(min(math.floor(seconds * 10) / 10, CHECKIN_SECONDS), 0.1),
        "share_now": body.share_now,
        "show_name": body.show_name,
    }
    try:
        [saved] = await services.supabase.add(person, "vibe_checkins", row)
    except ProviderError:
        await services.drop_file(key)
        raise
    await services.drop_file(body.key)
    return {"id": saved["id"], "visible_at": saved["visible_at"]}


@router.post("/v1/venues", status_code=201)
async def claim_venue(
    body: VenueRequest, person: PersonDep, services: ServicesDep
) -> dict[str, str]:
    """Ask to manage a place. An administrator approves it before any offer can run there."""
    spot = await _spot(services, body.place_id)
    row = {"partner_id": body.partner_id, "spot_id": spot}
    [saved] = await services.supabase.add(person, "b2b_venues", row)
    return {"id": saved["id"]}
