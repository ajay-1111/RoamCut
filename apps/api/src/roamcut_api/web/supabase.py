# RoamCut. Author: Ajay Reddy Gopu
"""Talks to Supabase as the signed-in person, so database access rules always apply."""

from dataclasses import dataclass, field
from typing import Any

import httpx

from roamcut_api.shared.tools import SharedTools


@dataclass(frozen=True)
class Person:
    """The signed-in caller."""

    id: str
    role: str
    token: str = field(repr=False)


class Supabase:
    """A small client for the few calls the backend needs."""

    def __init__(self, url: str, anon_key: str, service_key: str, client: httpx.AsyncClient):
        self._url = url.rstrip("/")
        self._anon = anon_key
        self._service = service_key
        self._client = client

    async def person(self, token: str) -> Person:
        """Ask Supabase who a token belongs to, which also catches signed-out sessions."""
        user = await self._call("GET", "/auth/v1/user", token)
        rows = await self._call(
            "GET", "/rest/v1/profiles", token, params={"id": f"eq.{user['id']}", "select": "role"}
        )
        return Person(user["id"], rows[0]["role"] if rows else "B2C_USER", token)

    async def rpc(self, person: Person, name: str, arguments: dict[str, Any] | None = None) -> Any:
        """Run one of the database functions as this person."""
        return await self._call("POST", f"/rest/v1/rpc/{name}", person.token, json=arguments or {})

    async def provider_choices(self) -> dict[str, Any]:
        """Read which providers an administrator picked."""
        rows = await self._call(
            "GET",
            "/rest/v1/system_configs",
            self._service,
            params={"key": "eq.providers.selection", "select": "value"},
        )
        return dict(rows[0]["value"]) if rows else {}

    async def save_provider_choices(self, person: Person, choices: dict[str, Any]) -> bool:
        """Save as this person, so the database checks their role and records who did it."""
        rows = await self._call(
            "PATCH",
            "/rest/v1/system_configs",
            person.token,
            params={"key": "eq.providers.selection"},
            json={"value": choices},
            headers={"Prefer": "return=representation"},
        )
        return bool(rows)

    async def _call(
        self,
        method: str,
        path: str,
        token: str,
        headers: dict[str, str] | None = None,
        **options: Any,
    ) -> Any:
        """Send one request with the right keys."""
        key = self._service if token == self._service else self._anon
        return await SharedTools.request_json(
            self._client,
            method,
            f"{self._url}{path}",
            headers={"apikey": key, "Authorization": f"Bearer {token}", **(headers or {})},
            **options,
        )
