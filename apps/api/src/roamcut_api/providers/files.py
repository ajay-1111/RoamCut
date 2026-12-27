# RoamCut. Author: Ajay Reddy Gopu
"""Private file stores."""

import hashlib
import hmac
from datetime import datetime
from urllib.parse import quote, urlencode

import httpx

from roamcut_api.providers.ports import Settings
from roamcut_api.shared.errors import ProviderRejected, ProviderUnavailable
from roamcut_api.shared.tools import SharedTools

LARGEST_FILE = 120_000_000


def sign_s3_url(
    method: str,
    host: str,
    path: str,
    region: str,
    access_key: str,
    secret_key: str,
    seconds: int,
    now: datetime,
) -> str:
    """Sign a temporary S3 link (AWS Signature V4), so no storage SDK is needed."""
    day, stamp = now.strftime("%Y%m%d"), now.strftime("%Y%m%dT%H%M%SZ")
    scope = f"{day}/{region}/s3/aws4_request"
    query = urlencode(
        {
            "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
            "X-Amz-Credential": f"{access_key}/{scope}",
            "X-Amz-Date": stamp,
            "X-Amz-Expires": str(seconds),
            "X-Amz-SignedHeaders": "host",
        },
        quote_via=quote,
        safe="",
    )
    canonical = f"{method}\n{quote(path)}\n{query}\nhost:{host}\n\nhost\nUNSIGNED-PAYLOAD"
    digest = hashlib.sha256(canonical.encode()).hexdigest()
    key = f"AWS4{secret_key}".encode()
    for part in (day, region, "s3", "aws4_request"):
        key = hmac.new(key, part.encode(), hashlib.sha256).digest()
    to_sign = f"AWS4-HMAC-SHA256\n{stamp}\n{scope}\n{digest}"
    signature = hmac.new(key, to_sign.encode(), hashlib.sha256).hexdigest()
    return f"https://{host}{quote(path)}?{query}&X-Amz-Signature={signature}"


async def fetch_file(
    client: httpx.AsyncClient, url: str, headers: dict[str, str] | None = None
) -> bytes:
    """Download a file, refusing one that is too big to handle safely."""
    try:
        async with client.stream("GET", url, headers=headers) as response:
            if response.status_code == 404:
                raise ProviderRejected("That file has not been uploaded")
            if not response.is_success:
                raise ProviderRejected(f"The file store refused ({response.status_code})")
            data = bytearray()
            async for chunk in response.aiter_bytes():
                data += chunk
                if len(data) > LARGEST_FILE:
                    raise ProviderRejected("That file is too big")
            return bytes(data)
    except httpx.HTTPError as error:
        raise ProviderUnavailable("The file store could not be reached") from error


async def send_file(
    client: httpx.AsyncClient,
    method: str,
    url: str,
    data: bytes | None = None,
    content_type: str | None = None,
    headers: dict[str, str] | None = None,
) -> None:
    """Upload or delete a file. Deleting one that has gone already is fine."""
    kind = {"Content-Type": content_type} if content_type else {}
    try:
        response = await client.request(
            method, url, content=data, headers={**(headers or {}), **kind}
        )
    except httpx.HTTPError as error:
        raise ProviderUnavailable("The file store could not be reached") from error
    if not response.is_success and not (method == "DELETE" and response.status_code == 404):
        raise ProviderRejected(f"The file store refused ({response.status_code})")


class R2Files:
    """Cloudflare R2, through its S3-compatible address."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._host = f"{settings.secrets['account_id']}.r2.cloudflarestorage.com"
        self._bucket = settings.values["bucket"]
        self._access = settings.secrets["access_key"]
        self._secret = settings.secrets["secret_key"]
        self._client = client

    async def check(self) -> None:
        """Ask for a file that does not exist: "not found" proves the keys are accepted."""
        try:
            response = await self._client.get(await self.download_url("connection-check", 60))
        except httpx.HTTPError as error:
            raise ProviderRejected("R2 could not be reached") from error
        if response.status_code not in (200, 404):
            raise ProviderRejected(f"R2 refused the request ({response.status_code})")

    async def download_url(self, key: str, seconds: int) -> str:
        """Sign a link locally; no call to Cloudflare is needed."""
        return self._sign("GET", key, seconds)

    async def upload_url(self, key: str, seconds: int) -> str:
        """Sign a link that accepts one upload."""
        return self._sign("PUT", key, seconds)

    async def read(self, key: str) -> bytes:
        """Fetch a file through a short-lived link."""
        return await fetch_file(self._client, self._sign("GET", key, 60))

    async def save(self, key: str, data: bytes, content_type: str) -> None:
        """Store a file through a short-lived link."""
        await send_file(self._client, "PUT", self._sign("PUT", key, 60), data, content_type)

    async def delete(self, key: str) -> None:
        """Delete a file. R2 also says yes when it was never there."""
        await send_file(self._client, "DELETE", self._sign("DELETE", key, 60))

    def _sign(self, method: str, key: str, seconds: int) -> str:
        """Sign one action on one file."""
        return sign_s3_url(
            method,
            self._host,
            f"/{self._bucket}/{key}",
            "auto",
            self._access,
            self._secret,
            seconds,
            SharedTools.now(),
        )


class SupabaseFiles:
    """Supabase Storage."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = f"{settings.secrets['url']}/storage/v1"
        self._bucket = settings.values["bucket"]
        key = settings.secrets["service_key"]
        self._headers = {"Authorization": f"Bearer {key}", "apikey": key}
        self._client = client

    async def check(self) -> None:
        """Read the bucket's details."""
        await SharedTools.request_json(
            self._client, "GET", f"{self._url}/bucket/{self._bucket}", headers=self._headers
        )

    async def download_url(self, key: str, seconds: int) -> str:
        """Ask Supabase to sign a link."""
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/object/sign/{self._bucket}/{quote(key)}",
            headers=self._headers,
            json={"expiresIn": seconds},
        )
        return f"{self._url}{body['signedURL']}"

    async def upload_url(self, key: str, seconds: int) -> str:
        """Ask Supabase for a link that accepts one upload. Supabase sets how long it lasts."""
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/object/upload/sign/{self._bucket}/{quote(key)}",
            headers=self._headers,
        )
        return f"{self._url}{body['url']}"

    async def read(self, key: str) -> bytes:
        """Fetch a file with the server's key."""
        return await fetch_file(self._client, self._address(key), self._headers)

    async def save(self, key: str, data: bytes, content_type: str) -> None:
        """Store a file with the server's key."""
        await send_file(self._client, "POST", self._address(key), data, content_type, self._headers)

    async def delete(self, key: str) -> None:
        """Delete a file with the server's key."""
        await send_file(self._client, "DELETE", self._address(key), headers=self._headers)

    def _address(self, key: str) -> str:
        """Return where a file lives."""
        return f"{self._url}/object/{self._bucket}/{quote(key)}"
