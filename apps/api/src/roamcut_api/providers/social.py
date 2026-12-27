# RoamCut. Author: Ajay Reddy Gopu
"""Creators' public channel numbers."""

import re
from typing import Any

import httpx

from roamcut_api.providers.ports import Channel, Settings
from roamcut_api.shared.errors import ProviderRejected
from roamcut_api.shared.tools import SharedTools


class YouTubeSocial:
    """YouTube Data API. It reads public numbers only and never signs in as anyone."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._key = settings.secrets["api_key"]
        self._client = client

    async def check(self) -> None:
        """Look up one channel."""
        await self.find("youtube")

    async def find(self, name: str) -> Channel | None:
        """Read a channel by its @name."""
        found = await self._channels(forHandle=f"@{name}")
        return found[0] if found else None

    async def read(self, known: list[tuple[str, str]]) -> list[Channel]:
        """Read up to 50 channels again. Channels that have closed are left out."""
        return await self._channels(id=",".join(i for i, _ in known), maxResults="50")

    async def _channels(self, **which: str) -> list[Channel]:
        """Ask for channels and translate the answer."""
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/youtube/v3/channels",
            params={"part": "snippet,statistics", **which},
            headers={"X-goog-api-key": self._key},
        )
        return [self._channel(item) for item in body.get("items", [])]

    @staticmethod
    def _channel(item: dict[str, Any]) -> Channel:
        """Translate one channel. Owners may hide their subscriber count."""
        numbers = item["statistics"]
        hidden = numbers.get("hiddenSubscriberCount", False)
        return Channel(
            id=item["id"],
            handle=item["snippet"].get("customUrl", "").removeprefix("@") or item["id"],
            title=item["snippet"]["title"],
            about=item["snippet"].get("description", ""),
            followers=None if hidden else int(numbers.get("subscriberCount", 0)),
        )


class _NotThere(ProviderRejected):
    """No professional account has that name."""


class InstagramSocial:
    """Instagram's Business Discovery, which reads professional accounts' public details."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._account = settings.secrets["account_id"]
        self._token = settings.secrets["access_token"]
        self._client = client

    async def check(self) -> None:
        """Look up Instagram's own account."""
        await self.find("instagram")

    async def find(self, name: str) -> Channel | None:
        """Read an account by its name. Personal accounts are not shared with apps."""
        if not re.fullmatch(r"[A-Za-z0-9._]{1,30}", name):
            return None
        fields = "id,username,name,biography,website,followers_count"
        try:
            body = await SharedTools.request_json(
                self._client,
                "GET",
                f"{self._url}/{self._account}",
                params={"fields": f"business_discovery.username({name}){{{fields}}}"},
                headers={"Authorization": f"Bearer {self._token}"},
                explain=self._explain,
            )
        except _NotThere:
            return None
        found = body["business_discovery"]
        return Channel(
            id=found["id"],
            handle=found["username"],
            title=found.get("name") or found["username"],
            about=f"{found.get('biography', '')} {found.get('website', '')}",
            followers=found.get("followers_count"),
        )

    async def read(self, known: list[tuple[str, str]]) -> list[Channel]:
        """Read accounts one at a time. A name that now belongs to someone else is left out."""
        found = [(id_, await self.find(name)) for id_, name in known]
        return [channel for id_, channel in found if channel and channel.id == id_]

    @staticmethod
    def _explain(response: httpx.Response) -> Exception | None:
        """Tell "no such account" (code 110) apart from a real fault, such as an old key."""
        try:
            code = response.json()["error"]["code"]
        except (ValueError, KeyError, TypeError):
            return None
        return _NotThere("No professional account has that name") if code == 110 else None
