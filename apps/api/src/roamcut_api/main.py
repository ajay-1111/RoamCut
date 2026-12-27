# RoamCut. Author: Ajay Reddy Gopu
"""Puts the HTTP API together. Routes check who is asking, then hand over to core/."""

import asyncio
import os
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager, suppress

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from roamcut_api.shared.errors import ProviderError, ProviderNotReady, Refused
from roamcut_api.web.directions import direct_next
from roamcut_api.web.films import make_next, work_forever
from roamcut_api.web.jobs import run_forever
from roamcut_api.web.routes import camera, directions, films, kit, life, map, money, staff
from roamcut_api.web.services import Services, log

USER_AGENT = "RoamCut/0.2 (https://github.com/ajay-1111/RoamCut)"


def create_app(
    env: Mapping[str, str] = os.environ, transport: httpx.AsyncBaseTransport | None = None
) -> FastAPI:
    """Build the app. Tests pass their own settings and a fake network."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        """Share one connection pool, and run background jobs where they are switched on."""
        async with httpx.AsyncClient(
            timeout=30, transport=transport, headers={"User-Agent": USER_AGENT}
        ) as client:
            services = app.state.services = Services(client, env)
            jobs: list[asyncio.Task[None]] = []
            if env.get("RUN_JOBS") == "1":
                # Films and plans get their own loops, because a film can take minutes.
                jobs = [
                    asyncio.create_task(run_forever(services)),
                    asyncio.create_task(work_forever(services, "film", make_next)),
                    asyncio.create_task(work_forever(services, "director", direct_next)),
                ]
            yield
            for job in jobs:
                job.cancel()
                with suppress(asyncio.CancelledError):
                    await job

    app = FastAPI(title="RoamCut API", version="0.2.0", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[o for o in env.get("ALLOWED_ORIGINS", "").split(",") if o],
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )
    app.add_exception_handler(ProviderError, _provider_failed)

    @app.get("/health")
    async def health() -> dict[str, str]:
        """Say the app is up. Checks nothing else, so hosting can poll it freely."""
        return {"status": "ok"}

    for part in (camera, directions, films, map, money, life, kit, staff):
        app.include_router(part.router)
    return app


async def _provider_failed(request: Request, error: Exception) -> JSONResponse:
    """Log the reason and tell the caller something useful but harmless."""
    if isinstance(error, Refused):
        return JSONResponse({"detail": str(error)}, error.status)
    log.warning("%s failed: %s", request.url.path, error)
    if isinstance(error, ProviderNotReady):
        return JSONResponse({"detail": "This feature is not switched on yet"}, 503)
    return JSONResponse({"detail": "A service we rely on is having trouble. Try again"}, 502)
