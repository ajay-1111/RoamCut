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

    def _is_ours(self, url: str) -> bool:
        """Say whether an address is on a host we chose, so a result cannot point elsewhere."""
        address = httpx.URL(url)
        return address.scheme == "https" and address.host in self._hosts

    async def fetch(self, url: str) -> bytes:
        """Download a photo, stopping if it is huge or is not a JPEG."""
        if not self._is_ours(url):
            raise ProviderRejected("That picture is somewhere we do not use")
        data = bytearray()
        try:
            async with self._client.stream("GET", url) as response:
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
        if not self._is_ours(small):
            return None
        title = page["title"].split(":", 1)[-1].rsplit(".", 1)[0]
        large = small.replace("/500px-", "/3840px-") if info["width"] > 3840 else info["url"]
        about = more.get("ImageDescription", "")[:300]
        credit = credit_line(more.get("Artist", ""), licence, "Wikimedia Commons")
        return Picture(title, about, info["descriptionurl"], large, small, credit)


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
            if row.get("license") not in names or not self._is_ours(row.get("url") or ""):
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
            found.append(Picture(row.get("title") or words, about, page, row["url"], small, credit))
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


# Openverse passes, kept until they run out.
_passes: dict[str, tuple[str, float]] = {}
