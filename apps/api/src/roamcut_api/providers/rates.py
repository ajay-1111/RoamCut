# RoamCut. Author: Ajay Reddy Gopu
"""Exchange rates."""

from decimal import Decimal

import httpx

from roamcut_api.providers.ports import Settings
from roamcut_api.shared.errors import ProviderRejected
from roamcut_api.shared.tools import SharedTools


class FrankfurterRates:
    """Frankfurter: free daily rates from central banks."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._client = client

    async def check(self) -> None:
        """Read one common pair."""
        await self.rate("EUR", "GBP")

    async def rate(self, base: str, quote: str) -> Decimal:
        """Read today's rate. Card companies add their own margin, so treat it as a guide."""
        if base == quote:
            return Decimal(1)
        body = await SharedTools.request_json(
            self._client, "GET", f"{self._url}/v2/rate/{base}/{quote}"
        )
        rate = Decimal(str(body["rate"]))
        if rate <= 0:
            raise ProviderRejected("The exchange rate was not usable")
        return rate
