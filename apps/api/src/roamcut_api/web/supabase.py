# RoamCut. Author: Ajay Reddy Gopu
"""Talks to Supabase as the signed-in person, so database access rules always apply."""

from dataclasses import dataclass, field
from datetime import date
from typing import Any

import httpx

from roamcut_api.shared.errors import ProviderNotReady, Refused
from roamcut_api.shared.tools import SharedTools

# Codes our own database functions raise, with the web status each one means.
OUR_CODES = {"P0001": 409, "P0002": 404, "22023": 422, "42501": 403}
RETURN_ROWS = {"Prefer": "return=representation"}


@dataclass(frozen=True)
class Person:
    """The signed-in caller."""

    id: str
    role: str
    token: str = field(repr=False)
    birth_date: str | None = None

    def is_at_least(self, years: int) -> bool:
        """Check an age early, to give a clear message. The database checks again."""
        if not self.birth_date:
            return False
        return SharedTools.age_on(date.fromisoformat(self.birth_date), date.today()) >= years


class Supabase:
    """A small client for the few calls the backend needs.

    Methods take a person and act as them. Passing None acts as the server, which
    skips access rules, so each use says why it is safe.
    """

    def __init__(self, url: str, anon_key: str, service_key: str, client: httpx.AsyncClient):
        self._url = url.rstrip("/")
        self._anon = anon_key
        self._service = service_key
        self._client = client

    async def person(self, token: str) -> Person:
        """Ask Supabase who a token belongs to, which also catches signed-out sessions."""
        user = await self._call("GET", "/auth/v1/user", token)
        rows = await self._call(
            "GET",
            "/rest/v1/profiles",
            token,
            params={"id": f"eq.{user['id']}", "select": "role,birth_date"},
        )
        found = rows[0] if rows else {"role": "B2C_USER"}
        return Person(user["id"], found["role"], token, found.get("birth_date"))

    async def rpc(
        self, person: Person | None, name: str, arguments: dict[str, Any] | None = None
    ) -> Any:
        """Run one of the database functions."""
        path = f"/rest/v1/rpc/{name}"
        return await self._call("POST", path, self._token(person), json=arguments or {})

    async def read(self, person: Person | None, table: str, **filters: str) -> list[dict[str, Any]]:
        """Read rows. Filters use PostgREST's form, such as id="eq.5"."""
        rows = await self._call("GET", f"/rest/v1/{table}", self._token(person), params=filters)
        return list(rows or [])

    async def add(self, person: Person | None, table: str, row: Any) -> list[dict[str, Any]]:
        """Insert one row, or a list of rows."""
        return list(
            await self._call(
                "POST", f"/rest/v1/{table}", self._token(person), json=row, headers=RETURN_ROWS
            )
        )

    async def change(
        self, person: Person | None, table: str, values: dict[str, Any], **filters: str
    ) -> list[dict[str, Any]]:
        """Update rows and return the ones that changed."""
        return list(
            await self._call(
                "PATCH",
                f"/rest/v1/{table}",
                self._token(person),
                params=filters,
                json=values,
                headers=RETURN_ROWS,
            )
            or []
        )

    async def remove(self, person: Person | None, table: str, **filters: str) -> None:
        """Delete rows. A filter is required, so a slip cannot empty a table."""
        if not filters:
            raise ValueError("Refusing to delete without a filter")
        await self._call("DELETE", f"/rest/v1/{table}", self._token(person), params=filters)

    async def upsert(self, table: str, row: dict[str, Any], key: str) -> dict[str, Any]:
        """Add or refresh one row as the server, for tables that people cannot write."""
        rows = await self._call(
            "POST",
            f"/rest/v1/{table}",
            self._token(None),
            params={"on_conflict": key},
            json=row,
            headers={"Prefer": "resolution=merge-duplicates,return=representation"},
        )
        return dict(rows[0])

    async def setting(self, key: str) -> Any:
        """Read one setting as the server, because most settings are private."""
        rows = await self.read(None, "system_configs", key=f"eq.{key}", select="value")
        return rows[0]["value"] if rows else None

    async def delete_login(self, person: Person) -> None:
        """Delete the caller's own account. Their records go with it."""
        await self._call("DELETE", f"/auth/v1/admin/users/{person.id}", self._token(None))

    def _token(self, person: Person | None) -> str:
        """Pick whose rights to use."""
        if person:
            return person.token
        if not self._service:
            raise ProviderNotReady("The backend needs SUPABASE_SERVICE_ROLE_KEY")
        return self._service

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
            explain=_explain,
            **options,
        )


def _explain(response: httpx.Response) -> Exception | None:
    """Pass on a sentence our own database wrote, and hide Postgres's own messages."""
    try:
        body = response.json()
    except ValueError:
        return None
    code = body.get("code") if isinstance(body, dict) else None
    if code not in OUR_CODES:
        return None
    message = str(body.get("message", ""))
    if "permission denied" in message or "row-level security" in message:
        message = "You cannot do that"
    return Refused(message, OUR_CODES[code])
