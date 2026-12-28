# RoamCut. Author: Ajay Reddy Gopu
"""Sources of facts that a script may use."""

from typing import Any

import httpx

from roamcut_api.providers.ports import Fact, Settings
from roamcut_api.shared.errors import ProviderUnavailable
from roamcut_api.shared.tools import SharedTools


class WikipediaFacts:
    """Wikipedia summaries. The text is CC BY-SA, so always show the link."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._client = client

    async def check(self) -> None:
        """Look around one known point."""
        await self.near(51.5033, -0.1196, 200)

    async def near(self, latitude: float, longitude: float, radius_m: int) -> list[Fact]:
        """Read articles about nearby things, nearest first."""
        return await self._read(
            {
                "generator": "geosearch",
                "ggscoord": f"{latitude}|{longitude}",
                "ggsradius": str(max(10, min(radius_m, 10_000))),
                "ggslimit": "5",
            }
        )

    async def about(self, topic: str) -> list[Fact]:
        """Read the articles that best match a topic."""
        return await self._read({"generator": "search", "gsrsearch": topic, "gsrlimit": "4"})

    async def article(self, topic: str) -> Fact | None:
        """Read the best matching article in full, up to a sensible length."""
        # Whole articles only come one at a time. Most topics are titles, which need no search.
        whole = {"exlimit": "1", "exintro": ""}
        found = await self._read({"titles": topic, "redirects": "1", **whole}, letters=9000)
        if not found:
            search = {"generator": "search", "gsrsearch": topic, "gsrlimit": "1"}
            found = await self._read({**search, **whole}, letters=9000)
        return found[0] if found else None

    async def _read(self, choose: dict[str, str], letters: int = 1200) -> list[Fact]:
        """Fetch the start of whichever articles are chosen, best match first."""
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/w/api.php",
            params={
                key: value
                for key, value in {
                    "action": "query",
                    "format": "json",
                    "formatversion": "2",
                    "prop": "extracts|info|coordinates",
                    "exintro": "1",
                    "explaintext": "1",
                    "exlimit": "5",
                    "inprop": "url",
                    **choose,
                }.items()
                # MediaWiki reads any value, even an empty one, as "yes".
                if value
            },
        )
        # Wikipedia answers "200 OK" even when it is too busy to help.
        if body and "error" in body:
            raise ProviderUnavailable("Wikipedia is too busy")
        pages = (body or {}).get("query", {}).get("pages", [])
        return [
            Fact(
                page["title"],
                page["extract"][:letters],
                page["fullurl"],
                *_where(page),
                "Wikipedia, CC BY-SA 4.0",
            )
            for page in sorted(pages, key=lambda page: page.get("index", 0))
            if page.get("extract")
        ]


def _where(page: dict[str, Any]) -> tuple[float | None, float | None]:
    """Read where a thing is, if its article says."""
    spots = page.get("coordinates")
    return (spots[0]["lat"], spots[0]["lon"]) if spots else (None, None)
