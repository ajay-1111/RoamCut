# RoamCut. Author: Ajay Reddy Gopu
"""Outfits, contract checks, and people's own data."""

import asyncio
from datetime import date, timedelta
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from roamcut_api.core.contracts import check_contract
from roamcut_api.core.wardrobe import Garment, pack, sort_clothes
from roamcut_api.providers.ports import CitiesPort, City, DayForecast, WeatherPort
from roamcut_api.shared.errors import ProviderError
from roamcut_api.web.routes.money import stop_plan
from roamcut_api.web.services import PersonDep, ServicesDep, log

router = APIRouter(tags=["life"])
FORECAST_DAYS = 15


class ClothesRequest(BaseModel):
    """Photos already uploaded, one piece of clothing in each."""

    keys: list[Annotated[str, Field(max_length=200)]] = Field(min_length=1, max_length=10)


class TripRequest(BaseModel):
    """Where and when someone is going."""

    city: str = Field(min_length=2, max_length=80)
    start: date
    days: int = Field(ge=1, le=14)


class ContractRequest(BaseModel):
    """The words of a contract. They are checked once and never stored."""

    text: str = Field(min_length=40, max_length=60_000)


@router.post("/v1/wardrobe", status_code=201)
async def add_clothes(body: ClothesRequest, person: PersonDep, services: ServicesDep) -> Any:
    """Label clothes and add them to the wardrobe."""
    photos = await asyncio.gather(*(services.own_file(person, k, "wardrobe") for k in body.keys))
    if any(not photo.startswith(b"\xff\xd8\xff") for photo in photos):
        raise HTTPException(422, "Send JPEG pictures")
    await services.take_ai_request(person)
    garments, written = await sort_clothes(services.registry, photos)
    await services.record_ai(person, "wardrobe", written)
    rows = [
        {
            "image_key": key,
            "category": garment.category,
            "colours": garment.colours,
            "warmth": garment.warmth,
            "waterproof": garment.waterproof,
        }
        for key, garment in zip(body.keys, garments, strict=True)
    ]
    return await services.supabase.add(person, "wardrobe_items", rows)


@router.delete("/v1/wardrobe/{item}", status_code=204)
async def remove_clothes(item: str, person: PersonDep, services: ServicesDep) -> None:
    """Remove one piece of clothing and its photo."""
    rows = await services.supabase.read(
        person, "wardrobe_items", id=f"eq.{item}", user_id=f"eq.{person.id}", select="image_key"
    )
    if not rows:
        raise HTTPException(404, "That is not in your wardrobe")
    await services.supabase.remove(person, "wardrobe_items", id=f"eq.{item}")
    await services.drop_file(rows[0]["image_key"])


@router.post("/v1/outfits")
async def outfits(body: TripRequest, person: PersonDep, services: ServicesDep) -> dict[str, Any]:
    """Plan an outfit for each day of a trip, using the forecast."""
    last = body.start + timedelta(days=body.days - 1)
    today = date.today()
    if body.start < today or last > today + timedelta(days=FORECAST_DAYS):
        raise HTTPException(422, "Forecasts reach about two weeks ahead. Choose nearer dates")

    async def look_up(source: CitiesPort) -> list[City]:
        return await source.find(body.city)

    found = await services.registry.run("cities", look_up)
    if not found:
        raise HTTPException(404, "We could not find that place. Check the spelling")
    city = found[0]

    async def read(source: WeatherPort) -> list[DayForecast]:
        return await source.days(
            city.latitude, city.longitude, body.start.isoformat(), last.isoformat()
        )

    forecast = await services.registry.run("weather", read)
    rows = await services.supabase.read(
        person, "wardrobe_items", user_id=f"eq.{person.id}", select="*"
    )
    garments = [
        Garment(r["category"] or "OTHER", r["colours"], r["warmth"] or 2, r["waterproof"], r["id"])
        for r in rows
    ]
    return {"city": city, "days": pack(garments, forecast)}


@router.post("/v1/contracts/check")
async def contract(body: ContractRequest, person: PersonDep, services: ServicesDep) -> Any:
    """Point out clauses worth a second look."""
    await services.take_ai_request(person)
    warnings, written = await check_contract(services.registry, body.text)
    await services.record_ai(person, "contract", written)
    return {"warnings": warnings}


@router.get("/v1/me/export")
async def export(person: PersonDep, services: ServicesDep) -> Any:
    """Return everything RoamCut holds about the caller."""
    return await services.supabase.rpc(person, "export_my_data")


@router.delete("/v1/me", status_code=204)
async def delete_me(person: PersonDep, services: ServicesDep) -> None:
    """Delete the caller's account, files and records. This cannot be undone."""
    database = services.supabase
    if await database.read(person, "b2b_partners", owner_id=f"eq.{person.id}", select="id"):
        raise HTTPException(409, "You own a business here. Ask support to close it first")
    for plan in await database.read(person, "subscriptions", active="is.true", select="*"):
        # Must work, or a deleted account would still be charged every month.
        await stop_plan(services, plan)
    files = await database.read(person, "files", owner_id=f"eq.{person.id}", select="key")
    for file in files:
        try:
            await services.drop_file(file["key"])
        except ProviderError as error:
            log.error("Could not delete a file while closing an account: %s", type(error).__name__)
            raise HTTPException(
                503, "We could not delete all your files. Try again soon"
            ) from error
    await database.delete_login(person)
