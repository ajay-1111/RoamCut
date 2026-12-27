# RoamCut. Author: Ajay Reddy Gopu
"""Bills, exchange rates, payments, payouts and webhooks."""

from decimal import Decimal
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field

from roamcut_api.core.bills import split_bill
from roamcut_api.core.receipts import read_receipt
from roamcut_api.providers.ports import Charge, PaymentPage, PaymentsPort, RatesPort
from roamcut_api.shared.errors import ProviderRejected
from roamcut_api.web.services import PersonDep, Services, ServicesDep, log, read_jpeg

router = APIRouter(tags=["money"])
CurrencyCode = Annotated[str, Query(pattern="^[A-Z]{3}$")]
LARGEST_WEBHOOK = 1_000_000


class SplitRequest(BaseModel):
    """A bill to share. Amounts are in pence or cents."""

    total_minor: int = Field(ge=0, le=100_000_000)
    rate: Decimal = Field(default=Decimal(1), gt=0, le=1_000_000)
    names: list[Annotated[str, Field(min_length=1, max_length=80)]] = Field(
        min_length=1, max_length=50
    )


class ReceiptRequest(BaseModel):
    """A photo of a receipt. It is read once and never stored."""

    image_jpeg_base64: str = Field(max_length=6_000_000)


class PaymentRequest(BaseModel):
    """What someone wants to buy. The database decides the price."""

    purpose: Literal["PLAN", "TRIP_PASS", "EXTRA", "FAST_PASS", "DEAL"]
    subject_id: UUID | None = None
    # For a plan or an extra, such as CREATOR:YEARLY or VLOG_1.
    item: str | None = Field(default=None, pattern="^[A-Z0-9_]{1,20}(:[A-Z]{1,10})?$")


@router.post("/v1/bills/split")
async def split(body: SplitRequest, person: PersonDep) -> dict[str, Any]:
    """Convert and share a bill."""
    shares = split_bill(body.total_minor, body.rate, body.names)
    return {"shares": shares, "total_minor": sum(share.amount_minor for share in shares)}


@router.post("/v1/receipts")
async def receipt(body: ReceiptRequest, person: PersonDep, services: ServicesDep) -> Any:
    """Read the total from a receipt, for the person to check."""
    image = read_jpeg(body.image_jpeg_base64)
    await services.take_ai_request(person)
    found, written = await read_receipt(services.registry, image)
    await services.record_ai(person, "receipt", written)
    return found


@router.get("/v1/rate")
async def rate(
    base: CurrencyCode, quote: CurrencyCode, person: PersonDep, services: ServicesDep
) -> dict[str, str]:
    """Return today's exchange rate as text, so no digits are lost."""

    async def read(source: RatesPort) -> Decimal:
        return await source.rate(base, quote)

    return {"rate": f"{await services.registry.run('rates', read):f}"}


@router.post("/v1/payments")
async def pay(body: PaymentRequest, person: PersonDep, services: ServicesDep) -> dict[str, str]:
    """Open a payment page for a plan, an extra, a pass or a finished deal."""
    details = {
        "what": body.purpose,
        "subject": str(body.subject_id) if body.subject_id else None,
        "chosen": body.item,
    }
    payment = await services.supabase.rpc(person, "start_payment", details)
    return {"url": await _open_page(services, payment)}


@router.get("/v1/pay/{token}")
async def bill_share(token: UUID, services: ServicesDep) -> Any:
    """Show a friend what they owe. The token in the link is the only key."""
    rows = await services.supabase.rpc(None, "bill_share", {"token": str(token)})
    if not rows:
        raise HTTPException(404, "This link does not work any more")
    return rows[0]


@router.post("/v1/pay/{token}")
async def pay_share(token: UUID, services: ServicesDep) -> dict[str, str]:
    """Open a payment page for a friend's share. They need no account."""
    payment = await services.supabase.rpc(None, "start_bill_payment", {"token": str(token)})
    return {"url": await _open_page(services, payment)}


@router.post("/v1/subscription/cancel")
async def cancel(person: PersonDep, services: ServicesDep) -> dict[str, str]:
    """Stop a plan from renewing. The time already paid for stays."""
    rows = await services.supabase.read(person, "subscriptions", active="is.true", select="*")
    if not rows:
        raise HTTPException(404, "You have no plan to cancel")
    await stop_plan(services, rows[0])
    return {"status": "cancelled"}


async def stop_plan(services: Services, plan: dict[str, Any]) -> None:
    """Cancel with the provider that runs the plan, even if another one is active now."""
    provider: PaymentsPort = services.registry.build("payments", plan["provider"])
    await provider.cancel(plan["subscription_id"])


@router.get("/v1/payouts")
async def payouts(person: PersonDep, services: ServicesDep) -> dict[str, bool]:
    """Say whether someone can be paid yet, asking the provider while they are not."""
    account = await _payout_account(services, person.id)
    return {"started": account is not None, "ready": bool(account and account["ready"])}


@router.post("/v1/payouts")
async def set_up_payouts(person: PersonDep, services: ServicesDep) -> dict[str, str]:
    """Open the provider's own identity and bank form. RoamCut never sees those details."""
    if not person.is_at_least(18):
        raise HTTPException(403, "Getting paid is for over 18s")
    name, provider = _payments(services)
    account = await _payout_account(services, person.id)
    if account is None:
        account = {
            "user_id": person.id,
            "provider": name,
            "account_id": await provider.open_payout_account(),
        }
        await services.supabase.add(None, "payout_accounts", account)
    return {"url": await provider.payout_form(account["account_id"], f"{services.web_url}/done")}


@router.post("/v1/webhooks/{provider}", include_in_schema=False)
async def webhook(provider: str, request: Request, services: ServicesDep) -> dict[str, str]:
    """Hear from a payment provider. Every step is safe to repeat, because they do repeat."""
    if provider not in services.registry.jobs["payments"].options:
        raise HTTPException(404, "There is no such provider")
    body = await request.body()
    if len(body) > LARGEST_WEBHOOK:
        raise HTTPException(413, "Too big")
    source: PaymentsPort = services.registry.build("payments", provider)
    try:
        event = await source.read_event(request.headers, body)
    except (ProviderRejected, KeyError, ValueError) as error:
        log.warning("Refused a %s webhook: %s", provider, type(error).__name__)
        raise HTTPException(400, "This message could not be trusted") from error
    if event is None:
        return {"status": "ignored"}
    database = services.supabase
    if event.kind in ("paid", "refunded") and event.reference:
        if event.kind == "paid":
            paid = {"payment": event.reference, "subscription": event.subscription}
            await database.rpc(None, "settle_payment", paid)
        else:
            await database.rpc(None, "refund_payment", {"payment": event.reference})
    elif event.kind == "renewed":
        details = {
            "subscription": event.subscription,
            "invoice": event.invoice,
            "amount": event.amount_minor,
            "code": event.currency,
        }
        await database.rpc(None, "renew_subscription", details)
    elif event.kind == "ended":
        await database.rpc(None, "end_subscription", {"subscription": event.subscription})
    else:
        log.warning("A %s event had no RoamCut reference", provider)
    return {"status": "done"}


def _payments(services: Services) -> tuple[str, PaymentsPort]:
    """Return the active payment provider and its name, which is stored with each account."""
    job = services.registry.jobs["payments"]
    if not job.enabled:
        raise HTTPException(503, "Payments are switched off for now")
    return job.active, services.registry.build("payments", job.active)


async def _payout_account(services: Services, user_id: str) -> dict[str, Any] | None:
    """Find where someone's money goes, checking whether it has become ready."""
    name, provider = _payments(services)
    # Read by the server, because a payer needs to know about the person they are paying.
    rows = await services.supabase.read(
        None, "payout_accounts", user_id=f"eq.{user_id}", provider=f"eq.{name}", select="*"
    )
    if not rows:
        return None
    account = rows[0]
    if not account["ready"] and await provider.payout_ready(account["account_id"]):
        await services.supabase.change(
            None,
            "payout_accounts",
            {"ready": True},
            user_id=f"eq.{user_id}",
            provider=f"eq.{name}",
        )
        account["ready"] = True
    return account


async def _open_page(services: Services, payment_id: str) -> str:
    """Turn a prepared payment into a page, or return the one already open."""
    name, provider = _payments(services)
    # The server reads it, because a friend paying a bill has no account of their own.
    [payment] = await services.supabase.read(None, "payments", id=f"eq.{payment_id}", select="*")
    if payment["page_url"]:
        return str(payment["page_url"])
    pay_to = None
    if payment["purpose"] not in ("PLAN", "TRIP_PASS", "EXTRA"):
        account = payment["payee_id"] and await _payout_account(services, payment["payee_id"])
        if not account or not account["ready"]:
            raise HTTPException(409, "The person you are paying has not set up payouts yet")
        pay_to = account["account_id"]
    renews: Literal["month", "year"] | None = None
    if payment["purpose"] == "PLAN":
        renews = "year" if str(payment["item"]).endswith(":YEARLY") else "month"
    page: PaymentPage = await provider.create_page(
        Charge(
            amount_minor=payment["amount_minor"],
            currency=payment["currency"],
            description=payment["description"],
            reference=payment["id"],
            success_url=f"{services.web_url}/done?paid=1",
            cancel_url=f"{services.web_url}/done",
            renews=renews,
            renews_minor=payment.get("renews_minor") or 0,
            pay_to=pay_to,
            fee_minor=payment["fee_minor"],
            minutes_open=31 if payment["purpose"] == "FAST_PASS" else None,
        )
    )
    details = {"provider": name, "provider_id": page.provider_id, "page_url": page.url}
    await services.supabase.change(None, "payments", details, id=f"eq.{payment_id}")
    return page.url
