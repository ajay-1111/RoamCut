# RoamCut. Author: Ajay Reddy Gopu
"""Payment providers. Each one creates a hosted page; none of them sees the others."""

import hashlib
import hmac
import json
from collections.abc import Mapping
from typing import Any

import httpx

from roamcut_api.providers.ports import Charge, PaymentEvent, PaymentPage, Settings
from roamcut_api.shared.errors import ProviderNotReady, ProviderRejected
from roamcut_api.shared.tools import SharedTools

# Currencies without pennies: the amount is already in whole units.
ZERO_DECIMAL = {"JPY", "KRW", "VND", "CLP", "ISK", "HUF", "TWD"}


# How old a signed message may be, so an old one cannot be replayed.
SIGNATURE_SECONDS = 300


class StripePayments:
    """Stripe Checkout."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._headers = {"Authorization": f"Bearer {settings.secrets['api_key']}"}
        self._webhook_secret = settings.secrets.get("webhook_secret")
        self._country = settings.values["payout_country"]
        self._client = client

    async def check(self) -> None:
        """Read the balance, which proves the key works without moving money."""
        await SharedTools.request_json(
            self._client, "GET", f"{self._url}/v1/balance", headers=self._headers
        )

    async def create_page(self, charge: Charge) -> PaymentPage:
        """Create a Checkout page. The reference stops a retry from creating a second one."""
        price = "line_items[0][price_data]"
        form = {
            "mode": "subscription" if charge.renews else "payment",
            "client_reference_id": charge.reference,
            "success_url": charge.success_url,
            "cancel_url": charge.cancel_url,
            "line_items[0][quantity]": "1",
            f"{price}[currency]": charge.currency.lower(),
            f"{price}[unit_amount]": str(charge.renews_minor or charge.amount_minor),
            f"{price}[product_data][name]": charge.description,
        }
        if charge.renews:
            form[f"{price}[recurring][interval]"] = charge.renews
            if charge.amount_minor < charge.renews_minor:
                form["discounts[0][coupon]"] = await self._credit(charge)
        else:
            # Stripe copies this to the charge, so a refund can be matched later.
            form["payment_intent_data[metadata][reference]"] = charge.reference
        if charge.pay_to:
            form["payment_intent_data[transfer_data][destination]"] = charge.pay_to
            if charge.fee_minor:
                form["payment_intent_data[application_fee_amount]"] = str(charge.fee_minor)
        if charge.minutes_open:
            closes = SharedTools.now().timestamp() + max(charge.minutes_open, 31) * 60
            form["expires_at"] = str(int(closes))
        body = await self._post("/v1/checkout/sessions", form, charge.reference)
        return PaymentPage("stripe", body["id"], body["url"])

    async def read_event(self, headers: Mapping[str, str], body: bytes) -> PaymentEvent | None:
        """Check Stripe's signature, then pick out the few events RoamCut acts on."""
        self._verify(headers.get("stripe-signature", ""), body)
        event = json.loads(body)
        thing = event["data"]["object"]
        kind = event["type"]
        if kind in ("checkout.session.completed", "checkout.session.async_payment_succeeded"):
            if thing.get("payment_status") == "paid":
                return PaymentEvent(
                    "paid", thing.get("client_reference_id"), thing.get("subscription")
                )
        elif kind == "invoice.paid" and thing.get("billing_reason") == "subscription_cycle":
            # Newer Stripe versions moved the subscription under `parent`.
            parent = (thing.get("parent") or {}).get("subscription_details") or {}
            return PaymentEvent(
                "renewed",
                subscription=thing.get("subscription") or parent.get("subscription"),
                invoice=thing["id"],
                amount_minor=thing["amount_paid"],
                currency=thing["currency"].upper(),
            )
        elif kind == "customer.subscription.deleted":
            return PaymentEvent("ended", subscription=thing["id"])
        elif kind == "charge.refunded" and thing.get("refunded"):
            return PaymentEvent("refunded", (thing.get("metadata") or {}).get("reference"))
        return None

    async def _credit(self, charge: Charge) -> str:
        """Take unused time on an old plan off the first payment only."""
        coupon = await self._post(
            "/v1/coupons",
            {
                "amount_off": str(charge.renews_minor - charge.amount_minor),
                "currency": charge.currency.lower(),
                "duration": "once",
                "max_redemptions": "1",
                "name": "Time left on your old plan",
            },
            f"credit-{charge.reference}",
        )
        return str(coupon["id"])

    async def cancel(self, subscription: str, at_once: bool = False) -> None:
        """Let the paid time finish and stop, or stop now because a new plan replaced it."""
        if at_once:
            await SharedTools.request_json(
                self._client,
                "DELETE",
                f"{self._url}/v1/subscriptions/{subscription}",
                headers=self._headers,
            )
            return
        await self._post(f"/v1/subscriptions/{subscription}", {"cancel_at_period_end": "true"})

    async def open_payout_account(self) -> str:
        """Create a Stripe Express account that can only receive transfers."""
        body = await self._post(
            "/v1/accounts",
            {
                "type": "express",
                "country": self._country,
                "capabilities[transfers][requested]": "true",
            },
        )
        return str(body["id"])

    async def payout_form(self, account: str, return_url: str) -> str:
        """Create a one-time link to Stripe's own identity and bank form."""
        body = await self._post(
            "/v1/account_links",
            {
                "account": account,
                "type": "account_onboarding",
                "return_url": return_url,
                "refresh_url": return_url,
            },
        )
        return str(body["url"])

    async def payout_ready(self, account: str) -> bool:
        """Ready means Stripe will accept transfers and pay them out."""
        body = await SharedTools.request_json(
            self._client, "GET", f"{self._url}/v1/accounts/{account}", headers=self._headers
        )
        transfers = (body.get("capabilities") or {}).get("transfers")
        return transfers == "active" and bool(body.get("payouts_enabled"))

    async def _post(self, path: str, form: dict[str, str], once: str | None = None) -> Any:
        """Send a form. `once` stops a retry from acting twice."""
        headers = {**self._headers, **({"Idempotency-Key": once} if once else {})}
        return await SharedTools.request_json(
            self._client, "POST", f"{self._url}{path}", headers=headers, data=form
        )

    def _verify(self, signature: str, body: bytes) -> None:
        """Refuse a message that Stripe did not sign, or signed too long ago."""
        if not self._webhook_secret:
            raise ProviderNotReady("Stripe needs STRIPE_WEBHOOK_SECRET")
        parts = [part.partition("=")[::2] for part in signature.split(",")]
        stamp = next((value for name, value in parts if name == "t"), "")
        if (
            not stamp.isdecimal()
            or abs(SharedTools.now().timestamp() - int(stamp)) > SIGNATURE_SECONDS
        ):
            raise ProviderRejected("The webhook signature is not valid")
        expected = hmac.new(
            self._webhook_secret.encode(), f"{stamp}.".encode() + body, hashlib.sha256
        ).hexdigest()
        if not any(hmac.compare_digest(expected, v) for name, v in parts if name == "v1"):
            raise ProviderRejected("The webhook signature is not valid")


class PayPalPayments:
    """PayPal Orders."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._login = (settings.secrets["client_id"], settings.secrets["client_secret"])
        self._webhook_id = settings.secrets.get("webhook_id")
        self._client = client

    async def check(self) -> None:
        """Sign in, which proves the keys work without moving money."""
        await self._token()

    async def create_page(self, charge: Charge) -> PaymentPage:
        """Create an order and return the page where the customer approves it."""
        if charge.renews or charge.pay_to:
            raise ProviderNotReady("PayPal can only take one-off payments to RoamCut")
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
                        "custom_id": charge.reference,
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

    async def read_event(self, headers: Mapping[str, str], body: bytes) -> PaymentEvent | None:
        """Ask PayPal whether it sent this, then act on it.

        An approved order still has to be collected, so that happens here. PayPal
        then sends a second message when the money arrives.
        """
        event = json.loads(body)
        await self._verify(headers, event)
        thing = event["resource"]
        if event["event_type"] == "CHECKOUT.ORDER.APPROVED":
            await self._post(
                f"/v2/checkout/orders/{thing['id']}/capture", {}, f"capture-{thing['id']}"
            )
        elif event["event_type"] == "PAYMENT.CAPTURE.COMPLETED":
            return PaymentEvent("paid", thing.get("custom_id"))
        elif event["event_type"] == "PAYMENT.CAPTURE.REFUNDED":
            return PaymentEvent("refunded", thing.get("custom_id"))
        return None

    async def cancel(self, subscription: str, at_once: bool = False) -> None:
        """Not offered: plans run on Stripe."""
        raise ProviderNotReady("PayPal does not run plans that renew for RoamCut")

    async def open_payout_account(self) -> str:
        """Not offered: payouts run on Stripe."""
        raise ProviderNotReady("PayPal does not run payouts for RoamCut")

    async def payout_form(self, account: str, return_url: str) -> str:
        """Not offered: payouts run on Stripe."""
        raise ProviderNotReady("PayPal does not run payouts for RoamCut")

    async def payout_ready(self, account: str) -> bool:
        """Never ready, because payouts run on Stripe."""
        return False

    async def _verify(self, headers: Mapping[str, str], event: dict[str, Any]) -> None:
        """Have PayPal confirm its own signature."""
        if not self._webhook_id:
            raise ProviderNotReady("PayPal needs PAYPAL_WEBHOOK_ID")
        answer = await self._post(
            "/v1/notifications/verify-webhook-signature",
            {
                "auth_algo": headers.get("paypal-auth-algo"),
                "cert_url": headers.get("paypal-cert-url"),
                "transmission_id": headers.get("paypal-transmission-id"),
                "transmission_sig": headers.get("paypal-transmission-sig"),
                "transmission_time": headers.get("paypal-transmission-time"),
                "webhook_id": self._webhook_id,
                "webhook_event": event,
            },
        )
        if answer.get("verification_status") != "SUCCESS":
            raise ProviderRejected("The webhook signature is not valid")

    async def _post(self, path: str, body: dict[str, Any], once: str | None = None) -> Any:
        """Send JSON with a fresh token. `once` stops a retry from acting twice."""
        headers = {"Authorization": f"Bearer {await self._token()}"}
        if once:
            headers["PayPal-Request-Id"] = once
        return await SharedTools.request_json(
            self._client, "POST", f"{self._url}{path}", headers=headers, json=body
        )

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
