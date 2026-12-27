# RoamCut. Author: Ajay Reddy Gopu
"""Sources of facts that a script may use."""

import httpx

from roamcut_api.providers.ports import Fact, Settings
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

    async def _read(self, choose: dict[str, str]) -> list[Fact]:
        """Fetch the opening paragraphs of whichever articles are chosen, best match first."""
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/w/api.php",
            params={
                "action": "query",
                "format": "json",
                "formatversion": "2",
                "prop": "extracts|info|coordinates",
                "exintro": "1",
                "explaintext": "1",
                "exlimit": "5",
                "inprop": "url",
                **choose,
            },
        )
        pages = body.get("query", {}).get("pages", [])
        return [
            Fact(
                page["title"],
                page["extract"][:1200],
                page["fullurl"],
                *((spot[0]["lat"], spot[0]["lon"]) if (spot := page.get("coordinates")) else ()),
            )
            for page in sorted(pages, key=lambda page: page.get("index", 0))
            if page.get("extract")
        ]
