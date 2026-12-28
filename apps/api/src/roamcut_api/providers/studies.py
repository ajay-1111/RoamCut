# RoamCut. Author: Ajay Reddy Gopu
"""Published research from universities and other institutions."""

import re
from typing import Any

import httpx

from roamcut_api.providers.ports import Fact, Settings
from roamcut_api.shared.tools import SharedTools

# Only these allow a paragraph to be shown on screen. Facts may come from any of them.
OPEN = {"cc-by", "cc0", "public-domain"}
LETTERS = 2500


class OpenAlexStudies:
    """OpenAlex, an open index of research from every field."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._secrets = settings.secrets
        self._client = client

    async def check(self) -> None:
        """Look for one well-known subject."""
        await self.find("London", 1)

    async def find(self, topic: str, count: int) -> list[Fact]:
        """Search titles and abstracts of papers that anyone can read."""
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/works",
            params={
                "filter": f"title_and_abstract.search:{re.sub(r'[^\w\s-]', ' ', topic)},"
                "is_oa:true,has_abstract:true,type:article,is_retracted:false",
                "per_page": str(count),
                "select": "doi,display_name,publication_year,authorships,primary_location,"
                "abstract_inverted_index",
                **self._secrets,
            },
        )
        found = []
        for row in (body or {}).get("results", []):
            text = _in_order(row.get("abstract_inverted_index") or {})
            if not row.get("doi") or len(text) < 200:
                continue
            place = row.get("primary_location") or {}
            who = _institution(row) or (place.get("source") or {}).get("display_name") or ""
            year = row.get("publication_year") or ""
            quotable = place.get("license") in OPEN and who
            found.append(
                Fact(
                    row["display_name"],
                    f"Published {year}, {who}. {text[:LETTERS]}",
                    row["doi"],
                    publisher=f"{who}, {year}" if quotable else "",
                )
            )
        return found


class EuropePmcStudies:
    """Europe PMC, for health and life sciences."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._client = client

    async def check(self) -> None:
        """Look for one well-known subject."""
        await self.find("sleep", 1)

    async def find(self, topic: str, count: int) -> list[Fact]:
        """Search open papers, leaving out ones that were withdrawn."""
        words = re.sub(r"[^\w\s-]", " ", topic)
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/europepmc/webservices/rest/search",
            params={
                "query": f'(TITLE_ABS:({words})) AND OPEN_ACCESS:y NOT PUB_TYPE:"retraction"',
                "format": "json",
                "resultType": "core",
                "pageSize": str(count),
            },
        )
        found = []
        for row in (body or {}).get("resultList", {}).get("result", []):
            text = " ".join(re.sub(r"<[^>]*>", " ", row.get("abstractText") or "").split())
            if not row.get("doi") or len(text) < 200:
                continue
            journal = ((row.get("journalInfo") or {}).get("journal") or {}).get("title", "")
            year = row.get("pubYear", "")
            quotable = (row.get("license") or "").lower().replace(" ", "-") in OPEN and journal
            found.append(
                Fact(
                    row["title"].rstrip("."),
                    f"Published {year}, {journal}. {text[:LETTERS]}",
                    f"https://doi.org/{row['doi']}",
                    publisher=f"{journal}, {year}" if quotable else "",
                )
            )
        return found


def _in_order(index: dict[str, list[int]]) -> str:
    """Rebuild an abstract from OpenAlex's list of where each word goes."""
    places = sorted((at, word) for word, spots in index.items() for at in spots)
    return " ".join(word for _, word in places)


def _institution(row: dict[str, Any]) -> str:
    """Name the first author's university, where one is given."""
    for author in row.get("authorships") or []:
        for place in author.get("institutions") or []:
            if place.get("display_name"):
                return str(place["display_name"])
    return ""
