# RoamCut. Author: Ajay Reddy Gopu
"""Payment providers. Each one creates a hosted page; none of them sees the others."""

import httpx

from roamcut_api.providers.ports import Charge, PaymentPage, Settings
from roamcut_api.shared.errors import ProviderRejected
from roamcut_api.shared.tools import SharedTools

# Currencies without pennies: the amount is already in whole units.
ZERO_DECIMAL = {"JPY", "KRW", "VND", "CLP", "ISK", "HUF", "TWD"}


class StripePayments:
    """Stripe Checkout."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._headers = {"Authorization": f"Bearer {settings.secrets['api_key']}"}
        self._client = client

    async def check(self) -> None:
        """Read the balance, which proves the key works without moving money."""
        await SharedTools.request_json(
            self._client, "GET", f"{self._url}/v1/balance", headers=self._headers
        )

    async def create_page(self, charge: Charge) -> PaymentPage:
        """Create a Checkout page. The reference stops a retry from creating a second one."""
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/v1/checkout/sessions",
            headers={**self._headers, "Idempotency-Key": charge.reference},
            data={
                "mode": "payment",
                "client_reference_id": charge.reference,
                "success_url": charge.success_url,
                "cancel_url": charge.cancel_url,
                "line_items[0][quantity]": "1",
                "line_items[0][price_data][currency]": charge.currency.lower(),
                "line_items[0][price_data][unit_amount]": str(charge.amount_minor),
                "line_items[0][price_data][product_data][name]": charge.description,
            },
        )
        return PaymentPage("stripe", body["id"], body["url"])


class PayPalPayments:
    """PayPal Orders."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._login = (settings.secrets["client_id"], settings.secrets["client_secret"])
        self._client = client

    async def check(self) -> None:
        """Sign in, which proves the keys work without moving money."""
        await self._token()

    async def create_page(self, charge: Charge) -> PaymentPage:
        """Create an order and return the page where the customer approves it."""
        if charge.currency in ZERO_DECIMAL:
            amount = str(charge.amount_minor)
        else:
            amount = f"{charge.amount_minor // 100}.{charge.amount_minor % 100:02d}"
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/v2/checkout/orders",
            headers={
                "Authorization": f"Bearer {await self._token()}",
                "PayPal-Request-Id": charge.reference,
            },
            json={
                "intent": "CAPTURE",
                "purchase_units": [
                    {
                        "reference_id": charge.reference,
                        "description": charge.description,
                        "amount": {"currency_code": charge.currency, "value": amount},
                    }
                ],
                "payment_source": {
                    "paypal": {
                        "experience_context": {
                            "return_url": charge.success_url,
                            "cancel_url": charge.cancel_url,
                        }
                    }
                },
            },
        )
        links = {link["rel"]: link["href"] for link in body.get("links", [])}
        url = links.get("payer-action") or links.get("approve")
        if not url:
            raise ProviderRejected("PayPal did not return a payment page")
        return PaymentPage("paypal", body["id"], url)

    async def _token(self) -> str:
        """Fetch a short-lived token, which PayPal needs for every other call."""
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/v1/oauth2/token",
            auth=self._login,
            data={"grant_type": "client_credentials"},
        )
        return str(body["access_token"])
