# RoamCut. Author: Ajay Reddy Gopu
"""Creators' public channel numbers."""

from typing import Any

import httpx

from roamcut_api.providers.ports import Channel, Settings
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

    async def read(self, ids: list[str]) -> list[Channel]:
        """Read up to 50 channels again. Channels that have closed are left out."""
        return await self._channels(id=",".join(ids), maxResults="50")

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
            name=item["snippet"]["title"],
            about=item["snippet"].get("description", ""),
            followers=None if hidden else int(numbers.get("subscriberCount", 0)),
        )
