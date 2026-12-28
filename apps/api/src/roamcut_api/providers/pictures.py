# RoamCut. Author: Ajay Reddy Gopu
"""Libraries of photos that anyone may use, even to earn money."""

import html
import re
import time
from itertools import zip_longest
from typing import Any

import httpx

from roamcut_api.providers.ports import Picture, Settings
from roamcut_api.shared.errors import ProviderRejected, ProviderUnavailable
from roamcut_api.shared.tools import SharedTools

# Smaller photos look soft in a film.
SMALLEST_SIDE = 1000
LARGEST_FILE = 30_000_000
# Public domain, CC0 and CC BY. Anything with "SA", "NC" or "ND" in its name does not match.
FREE = re.compile(r"^(public domain|pd\b.*|cc0\b.*|cc by( \d\.\d)?( [a-z]{2,3})?)$", re.IGNORECASE)


def plain(text: str) -> str:
    """Turn a description with HTML in it into one line of words."""
    return " ".join(html.unescape(re.sub(r"<[^>]*>", " ", text)).split())


def credit_line(author: str, licence: str, home: str) -> str:
    """Write a credit where the licence asks for one."""
    if not licence.lower().startswith("cc by"):
        return ""
    return f"{(author or 'Unknown')[:60]}, {licence}, {home}"


class _Library:
    """What every photo library shares: downloading only from hosts we chose."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._articles = settings.values.get("articles", "")
        self._hosts = set(settings.values["hosts"])
        self._secrets = settings.secrets
        self._client = client

    def owns(self, url: str) -> bool:
        """Say whether an address is on a host we chose, so a result cannot point elsewhere."""
        address = httpx.URL(url)
        return address.scheme == "https" and address.host in self._hosts

    async def near(self, latitude: float, longitude: float, count: int) -> list[Picture]:
        """Find nothing, because most libraries do not say where a photo was taken."""
        return []

    async def fetch(self, url: str, moved: bool = False) -> bytes:
        """Download a photo, stopping if it is huge or is not a JPEG."""
        if not self.owns(url):
            raise ProviderRejected("That picture is somewhere we do not use")
        data = bytearray()
        try:
            async with self._client.stream("GET", url) as response:
                if response.has_redirect_location and not moved:
                    # Checked again, so a library can only send us to its own addresses.
                    return await self.fetch(
                        str(response.url.join(response.headers["location"])), True
                    )
                if response.status_code == 429 or response.status_code >= 500:
                    raise ProviderUnavailable(f"The photo library is busy ({response.status_code})")
                if not response.is_success:
                    raise ProviderRejected(f"That picture has gone ({response.status_code})")
                async for piece in response.aiter_bytes():
                    data += piece
                    if len(data) > LARGEST_FILE:
                        raise ProviderRejected("That picture is too large")
        except httpx.HTTPError as error:
            raise ProviderUnavailable("The photo library could not be reached") from error
        if not data.startswith(b"\xff\xd8\xff"):
            raise ProviderRejected("That picture is not a JPEG")
        return bytes(data)


class WikimediaPictures(_Library):
    """Wikimedia Commons. Pictures chosen for an encyclopedia article come first."""

    async def check(self) -> None:
        """Read the photos of one well-known thing."""
        await self.find("London Eye", 1)

    async def find(self, words: str, count: int) -> list[Picture]:
        """Collect photos from an article and from its category, searching only as a last resort."""
        article = await self._ask(
            f"https://{self._articles}",
            {"generator": "images", "titles": words, "redirects": "1", "gimlimit": "50"},
        )
        category = await self._ask(
            self._url,
            {
                "generator": "categorymembers",
                "gcmtitle": f"Category:{words[:1].upper()}{words[1:]}",
                "gcmtype": "file",
                "gcmlimit": "50",
            },
        )
        # Old prints tend to be in the article and new photos in the category, so mix them.
        mixed = [p for pair in zip_longest(article, category) for p in pair if p]
        found = list({picture.page: picture for picture in mixed}.values())
        if not found:
            search = f"{words} filetype:bitmap"
            found = await self._ask(
                self._url,
                {
                    "generator": "search",
                    "gsrnamespace": "6",
                    "gsrsearch": search,
                    "gsrlimit": "50",
                },
            )
        return found[:count]

    async def near(self, latitude: float, longitude: float, count: int) -> list[Picture]:
        """Collect photos taken within a kilometre."""
        found = await self._ask(
            self._url,
            {
                "generator": "geosearch",
                "ggsnamespace": "6",
                "ggscoord": f"{latitude}|{longitude}",
                "ggsradius": "1000",
                "ggslimit": "100",
            },
        )
        return found[:count]

    async def _ask(self, home: str, choose: dict[str, str]) -> list[Picture]:
        """Read some files, keeping the large photos that are free to use."""
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{home}/w/api.php",
            params={
                "action": "query",
                "format": "json",
                "formatversion": "2",
                "prop": "imageinfo",
                "iiprop": "url|size|mime|extmetadata",
                "iiurlwidth": "500",
                "iiextmetadatafilter": "LicenseShortName|Artist|ImageDescription",
                **choose,
            },
        )
        # Wikimedia answers "200 OK" even when it is too busy to help.
        if not body or "error" in body:
            raise ProviderUnavailable("Wikimedia is too busy")
        pages = body.get("query", {}).get("pages", [])
        found = [self._picture(p) for p in sorted(pages, key=lambda page: page.get("index", 0))]
        return [picture for picture in found if picture]

    def _picture(self, page: dict[str, Any]) -> Picture | None:
        """Read one result, or nothing if it cannot be used."""
        [info, *_] = page.get("imageinfo") or [{}]
        more = {
            name: plain(str(m.get("value", ""))) for name, m in info.get("extmetadata", {}).items()
        }
        licence = more.get("LicenseShortName", "")
        small = info.get("thumburl", "")
        large_enough = min(info.get("width", 0), info.get("height", 0)) >= SMALLEST_SIDE
        if info.get("mime") != "image/jpeg" or not large_enough or not FREE.match(licence):
            return None
        if not self.owns(small):
            return None
        title = page["title"].split(":", 1)[-1].rsplit(".", 1)[0]
        large = small.replace("/500px-", "/3840px-") if info["width"] > 3840 else info["url"]
        about = more.get("ImageDescription", "")[:300]
        credit = credit_line(more.get("Artist", ""), licence, "Wikimedia Commons")
        shape = (info["width"], info["height"])
        return Picture(title, about, info["descriptionurl"], large, small, credit, *shape)


class OpenversePictures(_Library):
    """Openverse, which searches Flickr and Wikimedia together."""

    async def check(self) -> None:
        """Look for one well-known thing."""
        await self.find("London Eye", 1)

    async def find(self, words: str, count: int) -> list[Picture]:
        """Search for photos whose licence allows changes and commercial use."""
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/v1/images/",
            headers=await self._sign_in(),
            params={
                "q": words,
                "license": "cc0,pdm,by",
                "source": "flickr,wikimedia",
                "extension": "jpg",
                "size": "large",
                "category": "photograph",
                "page_size": str(min(count * 2, 20)),
            },
        )
        names = {"cc0": "CC0", "pdm": "Public domain", "by": "CC BY"}
        found = []
        for row in (body or {}).get("results", []):
            if row.get("license") not in names or not self.owns(row.get("url") or ""):
                continue
            licence = names[row["license"]]
            if row["license"] == "by" and row.get("license_version"):
                licence += f" {row['license_version']}"
            credit = credit_line(row.get("creator") or "", licence, row["source"].title())
            # The library makes its own small copies.
            small = (
                row["url"].replace("_b.jpg", "_w.jpg")
                if "staticflickr" in row["url"]
                else row["url"]
            )
            about = " ".join(tag["name"] for tag in (row.get("tags") or [])[:12])
            page = row.get("foreign_landing_url") or ""
            shape = (row.get("width") or 0, row.get("height") or 0)
            found.append(
                Picture(row.get("title") or words, about, page, row["url"], small, credit, *shape)
            )
        return found[:count]

    async def _sign_in(self) -> dict[str, str]:
        """Swap our keys for a pass, or carry on without one."""
        if len(self._secrets) < 2:
            return {}
        key = self._secrets["client_id"]
        token, until = _passes.get(key, ("", 0.0))
        if time.monotonic() > until:
            body = await SharedTools.request_json(
                self._client,
                "POST",
                f"{self._url}/v1/auth_tokens/token/",
                data={"grant_type": "client_credentials", **self._secrets},
            )
            token = body["access_token"]
            _passes[key] = (token, time.monotonic() + int(body.get("expires_in", 3600)) - 60)
        return {"Authorization": f"Bearer {token}"}


class MetPictures(_Library):
    """The Metropolitan Museum of Art's public domain collection."""

    async def check(self) -> None:
        """Look for one well-known thing."""
        await self.find("London", 1)

    async def find(self, words: str, count: int) -> list[Picture]:
        """Search the collection, then read each object, a few at a time."""
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/public/collection/v1.1/search",
            params={"hasImages": "true", "isPublicDomain": "true", "q": words},
        )
        numbers = ((body or {}).get("objectIDs") or [])[: min(count, 6)]
        found = []
        for number in numbers:
            try:
                row = await SharedTools.request_json(
                    self._client, "GET", f"{self._url}/public/collection/v1/objects/{number}"
                )
            except ProviderRejected:
                # The search can list something that has since been taken down.
                continue
            large, small = row.get("primaryImage") or "", row.get("primaryImageSmall") or ""
            if not row.get("isPublicDomain") or not self.owns(large):
                continue
            parts = (row.get("artistDisplayName"), row.get("objectDate"), row.get("medium"))
            about = ", ".join(part for part in parts if part)
            # The museum does not give sizes, but its large copies are thousands of pixels wide.
            page = row.get("objectURL", "")
            found.append(Picture(row.get("title", words), about, page, large, small or large))
        return found


class ClevelandPictures(_Library):
    """The Cleveland Museum of Art's CC0 collection."""

    async def check(self) -> None:
        """Look for one well-known thing."""
        await self.find("London", 1)

    async def find(self, words: str, count: int) -> list[Picture]:
        """Search the collection for works anyone may use."""
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/api/artworks/",
            params={"q": words, "cc0": "1", "has_image": "1", "limit": str(min(count, 6))},
        )
        found = []
        for row in (body or {}).get("data", []):
            sizes = row.get("images") or {}
            large, small = sizes.get("print") or {}, sizes.get("web") or {}
            if row.get("share_license_status") != "CC0" or not self.owns(large.get("url", "")):
                continue
            about = f"{row.get('creation_date', '')} {row.get('technique', '')}".strip()
            shape = (int(large.get("width") or 0), int(large.get("height") or 0))
            pair = (large["url"], small.get("url") or large["url"])
            found.append(Picture(row["title"], about, row.get("url", ""), *pair, "", *shape))
        return found


class NasaPictures(_Library):
    """NASA's image library, for space, weather and views from above."""

    async def check(self) -> None:
        """Look for one well-known thing."""
        await self.find("Earth", 1)

    async def find(self, words: str, count: int) -> list[Picture]:
        """Search the library. Pictures that credit someone outside NASA are left out."""
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/search",
            params={"q": words, "media_type": "image", "page_size": str(min(count * 2, 20))},
        )
        found = []
        for row in (body or {}).get("collection", {}).get("items", []):
            [about, *_] = row.get("data") or [{}]
            words_about = f"{about.get('title', '')} {about.get('description', '')}"
            links = {
                link["href"].rsplit("~", 1)[-1]: link
                for link in row.get("links") or []
                if self.owns(link.get("href", "").replace("http:", "https:"))
            }
            large = links.get("orig.jpg") or links.get("large.jpg")
            small = links.get("medium.jpg") or links.get("small.jpg")
            if not large or not small or "copyright" in words_about.lower():
                continue
            page = f"https://images.nasa.gov/details/{about.get('nasa_id', '')}"
            shape = (int(large.get("width") or 0), int(large.get("height") or 0))
            big, little = (link["href"].replace("http:", "https:") for link in (large, small))
            title = about.get("title", words)
            found.append(Picture(title, words_about[:300], page, big, little, "NASA", *shape))
        return found[:count]


class PexelsPictures(_Library):
    """Pexels: modern, very sharp photos that are free to use. Needs a free key."""

    async def check(self) -> None:
        """Look for one well-known thing."""
        await self.find("London", 1)

    async def find(self, words: str, count: int) -> list[Picture]:
        """Search for large photos."""
        body = await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/v1/search",
            headers={"Authorization": self._secrets["api_key"]},
            params={"query": words, "size": "large", "per_page": str(min(count, 20))},
        )
        found = []
        for row in (body or {}).get("photos", []):
            sizes = row.get("src") or {}
            large, small = sizes.get("original", ""), sizes.get("medium", "")
            if not self.owns(large) or not self.owns(small):
                continue
            credit = f"{str(row.get('photographer') or 'Unknown')[:60]}, Pexels"
            shape = (int(row.get("width") or 0), int(row.get("height") or 0))
            # Asked for as a JPEG no larger than a film can use.
            pair = (f"{large}?auto=compress&cs=tinysrgb&fm=jpg&w=3840", small)
            found.append(
                Picture(row.get("alt") or words, "", row.get("url", ""), *pair, credit, *shape)
            )
        return found


# Openverse passes, kept until they run out.
_passes: dict[str, tuple[str, float]] = {}
