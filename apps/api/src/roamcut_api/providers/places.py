# RoamCut. Author: Ajay Reddy Gopu
"""Place finders. Google results are for display only: store the ID, not the content."""

from typing import Any

import httpx

from roamcut_api.providers.ports import Place, Settings
from roamcut_api.shared.errors import ProviderNotReady
from roamcut_api.shared.tools import SharedTools

OSM_KINDS = {"node", "way", "relation"}
LONDON = (51.5074, -0.1278)


class GooglePlaces:
    """Google Places API (New)."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._key = settings.secrets["api_key"]
        self._client = client

    async def check(self) -> None:
        """Search one known point, which proves the key and the API are enabled."""
        await self.nearby(*LONDON, radius_m=100)

    async def nearby(self, latitude: float, longitude: float, radius_m: int) -> list[Place]:
        """Ask only for the fields RoamCut shows, because Google charges by field."""
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/v1/places:searchNearby",
            headers={
                "X-Goog-Api-Key": self._key,
                "X-Goog-FieldMask": "places.id,places.displayName,places.location",
            },
            json={
                "maxResultCount": 10,
                "locationRestriction": {
                    "circle": {
                        "center": {"latitude": latitude, "longitude": longitude},
                        "radius": radius_m,
                    }
                },
            },
        )
        return [
            Place(
                source="google",
                source_id=item["id"],
                name=item["displayName"]["text"],
                latitude=item["location"]["latitude"],
                longitude=item["location"]["longitude"],
            )
            for item in (body or {}).get("places", [])
        ]

    async def search(self, words: str) -> list[Place]:
        """Not offered: Google's results may not be stored or shown on RoamCut's own map."""
        raise ProviderNotReady("Google Places cannot be used for the RoamCut map")

    async def find(self, source_id: str) -> Place | None:
        """Not offered, for the same reason."""
        raise ProviderNotReady("Google Places cannot be used for the RoamCut map")


class OpenStreetMapPlaces:
    """OpenStreetMap through the Overpass API. Credit "© OpenStreetMap contributors"."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._search_url = settings.values["search_url"]
        self._client = client

    async def check(self) -> None:
        """Search one known point."""
        await self.nearby(*LONDON, radius_m=100)

    async def nearby(self, latitude: float, longitude: float, radius_m: int) -> list[Place]:
        """Find named sights, cafes and restaurants around a point."""
        around = f"(around:{int(radius_m)},{float(latitude)},{float(longitude)})"
        query = (
            f"[out:json][timeout:10];(nwr{around}[name][tourism];"
            f'nwr{around}[name][amenity~"^(cafe|restaurant|bar|pub)$"];);out center 10;'
        )
        body = await SharedTools.request_json(
            self._client, "POST", f"{self._url}/api/interpreter", data={"data": query}
        )
        return [self._place(item) for item in body.get("elements", [])]

    async def search(self, words: str) -> list[Place]:
        """Find places by name with Nominatim. Only on a button press: it bans live typing."""
        rows = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._search_url}/search",
            params={"q": words, "format": "jsonv2", "limit": "8"},
        )
        return [
            Place(
                source="openstreetmap",
                source_id=f"{row['osm_type']}/{row['osm_id']}",
                name=row["display_name"],
                latitude=float(row["lat"]),
                longitude=float(row["lon"]),
            )
            for row in rows
            if row.get("name") and row.get("osm_type") in OSM_KINDS
        ]

    async def find(self, source_id: str) -> Place | None:
        """Read one place by an ID such as way/123."""
        kind, _, number = source_id.partition("/")
        if kind not in OSM_KINDS or not number.isdecimal():
            return None
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/api/interpreter",
            data={"data": f"[out:json][timeout:10];{kind}({number});out center 1;"},
        )
        found = [item for item in body.get("elements", []) if "name" in item.get("tags", {})]
        return self._place(found[0]) if found else None

    @staticmethod
    def _place(item: dict[str, Any]) -> Place:
        """Read one result; areas carry their position under `center`."""
        spot = item.get("center", item)
        return Place(
            source="openstreetmap",
            source_id=f"{item['type']}/{item['id']}",
            name=item["tags"]["name"],
            latitude=spot["lat"],
            longitude=spot["lon"],
        )
