# RoamCut. Author: Ajay Reddy Gopu
"""Reusable helpers with no knowledge of providers, routes or the database."""

import asyncio
import io
from calendar import monthrange
from collections.abc import Callable
from datetime import UTC, date, datetime
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

import httpx
from PIL import Image

from roamcut_api.shared.errors import ProviderRejected, ProviderUnavailable


class SharedTools:
    """One home for logic that more than one module needs."""

    @staticmethod
    def now() -> datetime:
        """Return the current time in UTC, so stored times never depend on the server."""
        return datetime.now(UTC)

    @staticmethod
    def age_on(born: date, today: date) -> int:
        """Return a person's age in whole years, because age rules turn on the birthday."""
        return today.year - born.year - ((today.month, today.day) < (born.month, born.day))

    @staticmethod
    def convert_minor(amount_minor: int, rate: Decimal) -> int:
        """Convert pence or cents at a rate using exact decimals, to avoid float drift."""
        return int((Decimal(amount_minor) * rate).quantize(Decimal(1), rounding=ROUND_HALF_UP))

    @staticmethod
    def split_minor(total_minor: int, people: int) -> list[int]:
        """Split an amount so the shares always add up; the first person takes odd pennies."""
        if people < 1 or total_minor < 0:
            raise ValueError("Need at least one person and an amount of zero or more")
        each, spare = divmod(total_minor, people)
        return [each + spare] + [each] * (people - 1)

    @staticmethod
    def is_whole_month(start: date, end: date) -> bool:
        """Say whether two dates cover exactly one calendar month."""
        last = monthrange(start.year, start.month)[1]
        return start.day == 1 and end == start.replace(day=last)

    @staticmethod
    def show_money(amount_minor: int, currency: str) -> str:
        """Write pence as money, for payslips and messages."""
        symbol = {"GBP": "£", "EUR": "€", "USD": "$"}.get(currency, f"{currency} ")
        sign = "-" if amount_minor < 0 else ""
        return f"{sign}{symbol}{abs(amount_minor) // 100:,}.{abs(amount_minor) % 100:02d}"

    @staticmethod
    def picture_mark(jpeg: bytes) -> int | None:
        """Sum a picture up in 64 bits, so that near copies have almost the same number."""
        try:
            with Image.open(io.BytesIO(jpeg)) as image:
                tones = list(image.convert("L").resize((9, 8)).tobytes())
        except (OSError, ValueError):
            return None
        pairs = (tones[r * 9 + c] > tones[r * 9 + c + 1] for r in range(8) for c in range(8))
        return sum(1 << n for n, brighter in enumerate(pairs) if brighter)

    @staticmethod
    async def request_json(
        client: httpx.AsyncClient,
        method: str,
        url: str,
        *,
        attempts: int = 2,
        explain: Callable[[httpx.Response], Exception | None] | None = None,
        **options: Any,
    ) -> Any:
        """Call a service and return its JSON, sorting failures into retry-able and final.

        Only GET requests are retried, because repeating others could act twice.
        """
        tries = attempts if method.upper() == "GET" else 1
        for attempt in range(1, tries + 1):
            wait = 0.2 * attempt
            try:
                response = await client.request(method, url, **options)
            except httpx.HTTPError as error:
                problem = f"{httpx.URL(url).host} could not be reached ({type(error).__name__})"
            else:
                host = response.request.url.host
                if response.is_success:
                    return response.json() if response.content else None
                if response.status_code not in (408, 429) and response.status_code < 500:
                    if explain and (reason := explain(response)):
                        raise reason
                    # The body can echo keys or personal data, so it is never passed on.
                    raise ProviderRejected(f"{host} refused the request ({response.status_code})")
                problem = f"{host} is having trouble ({response.status_code})"
                # A busy service often says how long to wait. Longer than this is not worth it.
                asked = response.headers.get("retry-after", "")
                if asked.isdigit() and int(asked) <= 6:
                    wait = max(wait, int(asked))
            if attempt < tries:
                await asyncio.sleep(wait)
        raise ProviderUnavailable(problem)
