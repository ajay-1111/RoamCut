# RoamCut. Author: Ajay Reddy Gopu
"""The HTTP API. Routes check who is asking, then hand over to core/."""

import base64
import binascii
import logging
import os
import time
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from decimal import Decimal
from typing import Annotated, Any

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field

from roamcut_api.core.bills import split_bill
from roamcut_api.core.stories import write_story
from roamcut_api.providers.registry import Choice, Registry
from roamcut_api.shared.errors import ProviderError, ProviderNotReady, ProviderRejected
from roamcut_api.web.supabase import Person, Supabase

log = logging.getLogger("roamcut")
CHOICES_LAST_SECONDS = 30
USER_AGENT = "RoamCut/0.1 (https://github.com/ajay-1111/RoamCut)"


class Services:
    """Everything a request needs, built once at start-up."""

    def __init__(self, client: httpx.AsyncClient, env: Mapping[str, str]) -> None:
        self.registry = Registry(client, env=env)
        self.supabase = Supabase(
            env["SUPABASE_URL"],
            env["SUPABASE_ANON_KEY"],
            env.get("SUPABASE_SERVICE_ROLE_KEY", ""),
            client,
        )
        self._has_service_key = bool(env.get("SUPABASE_SERVICE_ROLE_KEY"))
        self._read_at = float("-inf")

    async def refresh(self, force: bool = False) -> None:
        """Pick up provider changes within 30 seconds, keeping the last good ones on failure."""
        if not self._has_service_key:
            return
        if not force and time.monotonic() - self._read_at < CHOICES_LAST_SECONDS:
            return
        self._read_at = time.monotonic()
        try:
            self.registry.apply(await self.supabase.provider_choices())
        except (ProviderError, ValueError) as error:
            log.warning("Kept the previous provider choices: %s", type(error).__name__)


def create_app(
    env: Mapping[str, str] = os.environ, transport: httpx.AsyncBaseTransport | None = None
) -> FastAPI:
    """Build the app. Tests pass their own settings and a fake network."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        """Share one connection pool for as long as the app runs."""
        async with httpx.AsyncClient(
            timeout=20, transport=transport, headers={"User-Agent": USER_AGENT}
        ) as client:
            app.state.services = Services(client, env)
            yield

    app = FastAPI(title="RoamCut API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[o for o in env.get("ALLOWED_ORIGINS", "").split(",") if o],
        allow_methods=["GET", "POST", "PUT"],
        allow_headers=["Authorization", "Content-Type"],
    )
    app.add_exception_handler(ProviderError, _provider_failed)
    _add_routes(app)
    return app


async def _provider_failed(request: Request, error: Exception) -> JSONResponse:
    """Log the reason and tell the caller something useful but harmless."""
    log.warning("%s failed: %s", request.url.path, error)
    if isinstance(error, ProviderNotReady):
        return JSONResponse({"detail": "This feature is not switched on yet"}, 503)
    return JSONResponse({"detail": "A service we rely on is having trouble. Try again"}, 502)


async def _services(request: Request) -> Services:
    """Give a route the shared services with current provider choices."""
    services: Services = request.app.state.services
    await services.refresh()
    return services


ServicesDep = Annotated[Services, Depends(_services)]
bearer = HTTPBearer(auto_error=False)


async def _person(
    services: ServicesDep,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
) -> Person:
    """Require a signed-in caller."""
    if credentials:
        try:
            return await services.supabase.person(credentials.credentials)
        except ProviderRejected:
            pass
    raise HTTPException(401, "Sign in first", {"WWW-Authenticate": "Bearer"})


PersonDep = Annotated[Person, Depends(_person)]


async def _admin(person: PersonDep) -> Person:
    """Require a SUPER_ADMIN. The database checks again when anything is saved."""
    if person.role != "SUPER_ADMIN":
        raise HTTPException(403, "Only an administrator can do this")
    return person


AdminDep = Annotated[Person, Depends(_admin)]


class SplitRequest(BaseModel):
    """A bill to share. Amounts are in pence or cents."""

    total_minor: int = Field(ge=0, le=100_000_000)
    rate: Decimal = Field(default=Decimal(1), gt=0, le=1_000_000)
    names: list[Annotated[str, Field(min_length=1, max_length=80)]] = Field(
        min_length=1, max_length=50
    )


class StoryRequest(BaseModel):
    """Where someone is standing and, optionally, what the camera sees."""

    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    image_jpeg_base64: str | None = Field(default=None, max_length=2_000_000)


def _add_routes(app: FastAPI) -> None:
    """Register every route."""

    @app.get("/health")
    async def health() -> dict[str, str]:
        """Say the app is up. Checks nothing else, so hosting can poll it freely."""
        return {"status": "ok"}

    @app.post("/v1/bills/split")
    async def split(body: SplitRequest, person: PersonDep) -> dict[str, Any]:
        """Convert and share a bill."""
        shares = split_bill(body.total_minor, body.rate, body.names)
        return {"shares": shares, "total_minor": sum(share.amount_minor for share in shares)}

    @app.post("/v1/stories")
    async def story(body: StoryRequest, person: PersonDep, services: ServicesDep) -> Any:
        """Write a script from sourced facts, within the person's daily allowance."""
        image = _decode(body.image_jpeg_base64)
        if not await services.supabase.rpc(person, "can_use_location"):
            raise HTTPException(403, "Location is switched off for this account")
        try:
            left = await services.supabase.rpc(person, "consume_ai_request")
        except ProviderRejected as error:
            raise HTTPException(429, "You have used today's scripts") from error
        try:
            written = await write_story(services.registry, body.latitude, body.longitude, image)
        except LookupError as error:
            raise HTTPException(404, "We found no sourced facts here. Try a landmark") from error
        return {"story": written, "requests_left": left}

    @app.get("/v1/connections")
    async def connections(person: AdminDep, services: ServicesDep) -> list[dict[str, Any]]:
        """List jobs and providers for the Connections screen. Keys are never included."""
        registry = services.registry
        return [
            {
                "job": name,
                "label": job.label,
                "active": job.active,
                "backup": job.backup,
                "enabled": job.enabled,
                "auto_failover": job.auto_failover,
                "options": [
                    {
                        "name": option,
                        "label": details.label,
                        "has_keys": registry.has_keys(name, option),
                    }
                    for option, details in job.options.items()
                ],
            }
            for name, job in registry.jobs.items()
        ]

    @app.put("/v1/connections/{job}")
    async def change(
        job: str, choice: Choice, person: AdminDep, services: ServicesDep
    ) -> dict[str, str]:
        """Test a provider, then switch to it. If the test fails, nothing changes."""
        registry = services.registry
        try:
            registry.validate(job, choice)
            stays_on = registry.jobs[job].enabled if choice.enabled is None else choice.enabled
            if stays_on:
                await registry.build(job, choice.active or registry.jobs[job].active).check()
        except ProviderError as error:
            raise HTTPException(409, f"Nothing changed: {error}") from error
        saved = await services.supabase.provider_choices()
        merged = {**saved.get(job, {}), **choice.model_dump(exclude_none=True)}
        if not await services.supabase.save_provider_choices(person, {**saved, job: merged}):
            raise HTTPException(403, "Only an administrator can do this")
        await services.refresh(force=True)
        return {"status": "switched"}

    @app.post("/v1/connections/{job}/test")
    async def test(job: str, person: AdminDep, services: ServicesDep) -> dict[str, Any]:
        """Check the active provider for one job."""
        found = services.registry.jobs.get(job)
        if not found:
            raise HTTPException(404, "There is no such job")
        try:
            await services.registry.build(job, found.active).check()
        except ProviderError as error:
            return {"ok": False, "detail": str(error)}
        return {"ok": True, "detail": f"{found.options[found.active].label} is working"}


def _decode(image: str | None) -> bytes | None:
    """Read a base64 JPEG, refusing anything else."""
    if image is None:
        return None
    try:
        data = base64.b64decode(image, validate=True)
    except binascii.Error as error:
        raise HTTPException(422, "The picture could not be read") from error
    if not data.startswith(b"\xff\xd8\xff"):
        raise HTTPException(422, "Send a JPEG picture")
    return data
