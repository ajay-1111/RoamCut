# RoamCut. Author: Ajay Reddy Gopu
"""What every route needs: shared services and the signed-in caller."""

import base64
import binascii
import logging
import time
from collections.abc import Mapping
from typing import Annotated
from uuid import uuid4

import httpx
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from roamcut_api.providers.ports import FilesPort, Written
from roamcut_api.providers.registry import Registry
from roamcut_api.shared.errors import ProviderError, ProviderRejected, Refused
from roamcut_api.web.supabase import Person, Supabase

log = logging.getLogger("roamcut")
CHOICES_LAST_SECONDS = 30
EXTENSIONS = {
    "clip": "mp4",
    "photo": "jpg",
    "film": "mp4",
    "thumbnail": "jpg",
    "checkin": "mp4",
    "wardrobe": "jpg",
    "payslip": "pdf",
}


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
        self.web_url = env.get("WEB_URL", "http://localhost:3000").rstrip("/")
        self.has_service_key = bool(env.get("SUPABASE_SERVICE_ROLE_KEY"))
        self._read_at = float("-inf")
        # One short recording per voice, kept while the server runs.
        self.voice_samples: dict[str, str] = {}

    async def refresh(self, force: bool = False) -> None:
        """Pick up provider changes within 30 seconds, keeping the last good ones on failure."""
        if not self.has_service_key:
            return
        if not force and time.monotonic() - self._read_at < CHOICES_LAST_SECONDS:
            return
        self._read_at = time.monotonic()
        try:
            self.registry.apply(await self.supabase.setting("providers.selection") or {})
        except (ProviderError, ValueError) as error:
            log.warning("Kept the previous provider choices: %s", type(error).__name__)

    async def take_ai_request(self, person: Person) -> int:
        """Use one of today's AI requests, or stop here before any money is spent."""
        try:
            return int(await self.supabase.rpc(person, "consume_ai_request"))
        except Refused as error:
            if error.status == 409:
                raise HTTPException(429, "You have used today's AI requests") from error
            raise

    async def record_ai(self, person: Person, kind: str, written: Written) -> None:
        """Note what a request cost."""
        await self.record_cost(person.id, kind, written)

    async def record_cost(self, owner: str, kind: str, written: Written) -> None:
        """Note what someone's request cost. A failure here must not lose their answer."""
        row = {
            "user_id": owner,
            "kind": kind,
            "model": written.model,
            "input_tokens": written.input_tokens,
            "output_tokens": written.output_tokens,
            "cost_micros": written.cost_micros,
        }
        try:
            await self.supabase.add(None, "ai_calls", row)
        except ProviderError as error:
            log.warning("AI cost was not recorded: %s", type(error).__name__)

    async def new_file(self, person: Person, kind: str) -> str:
        """Register a file to this person."""
        return await self.add_file(person.id, kind)

    async def add_file(self, owner: str, kind: str, credit: str = "") -> str:
        """Register a file to its owner under a random key that reveals nobody."""
        key = f"{kind}/{uuid4().hex}.{EXTENSIONS[kind]}"
        # Written by the server, because people must not be able to claim other keys.
        row = {"key": key, "owner_id": owner, "kind": kind, "credit": credit}
        await self.supabase.add(None, "files", row)
        return key

    async def own_file(self, person: Person, key: str, kind: str) -> bytes:
        """Fetch one of the caller's own files."""
        found = await self.supabase.read(
            person,
            "files",
            key=f"eq.{key}",
            kind=f"eq.{kind}",
            owner_id=f"eq.{person.id}",
            select="key",
        )
        if not found:
            raise HTTPException(404, "We could not find that file")
        return await self.read_file(key)

    async def read_file(self, key: str) -> bytes:
        """Fetch a stored file, once something else has checked whose it is."""

        async def fetch(store: FilesPort) -> bytes:
            return await store.read(key)

        return await self.registry.run("files", fetch)

    async def save_file(self, key: str, data: bytes, content_type: str) -> None:
        """Store a finished file."""

        async def store(files: FilesPort) -> None:
            await files.save(key, data, content_type)

        await self.registry.run("files", store)

    async def drop_file(self, key: str) -> None:
        """Delete a stored file, then forget it. If deleting fails, housekeeping tries again."""
        await self.erase_file(key)
        await self.supabase.remove(None, "files", key=f"eq.{key}")

    async def erase_file(self, key: str) -> None:
        """Delete a stored file, but remember whose it was."""

        async def erase(files: FilesPort) -> None:
            await files.delete(key)

        await self.registry.run("files", erase)

    async def link(self, key: str, seconds: int = 900) -> str:
        """Make a link to a file that stops working on its own."""

        async def sign(files: FilesPort) -> str:
            return await files.download_url(key, seconds)

        return await self.registry.run("files", sign)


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


def read_jpeg(image: str) -> bytes:
    """Read a base64 JPEG, refusing anything else."""
    try:
        data = base64.b64decode(image, validate=True)
    except binascii.Error as error:
        raise HTTPException(422, "The picture could not be read") from error
    if not data.startswith(b"\xff\xd8\xff"):
        raise HTTPException(422, "Send a JPEG picture")
    return data
