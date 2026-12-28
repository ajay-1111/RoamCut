# RoamCut. Author: Ajay Reddy Gopu
import base64
import hashlib
import hmac
import json
import time
from collections.abc import Callable

import httpx
import pytest

from roamcut_api.providers.ports import Charge, Settings
from roamcut_api.providers.registry import Registry, load_jobs
from roamcut_api.shared.errors import ProviderNotReady, ProviderRejected, ProviderUnavailable

KEYS = {
    name: f"secret-{name}"
    for job in load_jobs().values()
    for option in job.options.values()
    for name in option.secrets.values()
} | {"MCP_SERVER_URL": "https://mcp.test"}
CHARGE = Charge(1234, "GBP", "Dinner", "bill-1", "https://x.test/ok", "https://x.test/no")
Handler = Callable[[httpx.Request], httpx.Response]


def registry(handler: Handler, env: dict[str, str] = KEYS) -> Registry:
    return Registry(httpx.AsyncClient(transport=httpx.MockTransport(handler)), env=env)


def ok(body: object) -> Handler:
    return lambda request: httpx.Response(200, json=body)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


pytestmark = pytest.mark.anyio


async def test_every_configured_provider_can_be_built() -> None:
    reg = registry(ok({}))
    for name, job in load_jobs().items():
        for option in job.options:
            assert hasattr(reg.build(name, option), "check")


async def test_missing_keys_are_named_but_never_shown() -> None:
    reg = registry(ok({}), env={})
    with pytest.raises(ProviderNotReady, match="STRIPE_SECRET_KEY"):
        reg.build("payments", "stripe")
    assert not reg.has_keys("payments", "stripe")
    assert "secret" not in repr(Settings(secrets={"api_key": "secret"}))


async def test_stripe_request() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"id": "cs_1", "url": "https://pay.test"})

    page = await registry(handler).run("payments", lambda p: p.create_page(CHARGE))
    assert (page.provider, page.url) == ("stripe", "https://pay.test")
    assert seen[0].headers["idempotency-key"] == "bill-1"
    assert b"unit_amount%5D=1234" in seen[0].content


async def test_switching_to_paypal_needs_only_a_choice() -> None:
    bodies: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/token"):
            return httpx.Response(200, json={"access_token": "t"})
        bodies.append(json.loads(request.content))
        links = [{"rel": "payer-action", "href": "https://paypal.test"}]
        return httpx.Response(200, json={"id": "O1", "links": links})

    reg = registry(handler)
    reg.apply({"payments": {"active": "paypal"}})
    page = await reg.run("payments", lambda p: p.create_page(CHARGE))
    assert page.provider == "paypal"
    assert bodies[0]["purchase_units"][0]["amount"] == {"currency_code": "GBP", "value": "12.34"}


async def test_payments_never_fail_over() -> None:
    hosts: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        hosts.append(request.url.host)
        return httpx.Response(503)

    with pytest.raises(ProviderUnavailable):
        await registry(handler).run("payments", lambda p: p.create_page(CHARGE))
    assert hosts == ["api.stripe.com"]


async def test_openstreetmap_places() -> None:
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if "nominatim" in request.url.host:
            row = {"osm_type": "way", "osm_id": 7, "name": "Pier", "display_name": "Pier, UK"}
            bad = {"osm_type": None, "osm_id": 8, "name": "?", "lat": "1", "lon": "2"}
            return httpx.Response(200, json=[{**row, "lat": "1.5", "lon": "2"}, bad])
        seen.append(request.content.decode())
        way = {"type": "way", "id": 7, "center": {"lat": 1, "lon": 2}, "tags": {"name": "Pier"}}
        return httpx.Response(200, json={"elements": [way]})

    reg = registry(handler)
    [near] = await reg.run("places", lambda p: p.nearby(1, 2, 100))
    assert (near.source, near.source_id, near.name) == ("openstreetmap", "way/7", "Pier")
    [found] = await reg.run("places", lambda p: p.search("pier"))
    assert (found.name, found.latitude) == ("Pier, UK", 1.5)
    assert (await reg.run("places", lambda p: p.find("way/7"))).name == "Pier"
    assert await reg.run("places", lambda p: p.find("way/7);out;node(1")) is None
    assert len(seen) == 2


async def test_the_backup_is_used_when_the_first_is_down() -> None:
    models: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        models.append(request.url.path.split("/")[-1])
        if "lite" in request.url.path:
            return httpx.Response(503)
        parts = {"parts": [{"text": "{}"}]}
        used = {"promptTokenCount": 1000, "candidatesTokenCount": 100, "thoughtsTokenCount": 100}
        return httpx.Response(200, json={"candidates": [{"content": parts}], "usageMetadata": used})

    answer = await registry(handler).run("ai", lambda p: p.write("i", "f", {}))
    assert [m.split(":")[0] for m in models] == ["gemini-3.5-flash-lite", "gemini-3.8-flash"]
    # 1,000 in at $1.50 and 200 out at $7.50 a million is $0.003.
    assert (answer.output_tokens, answer.cost_micros) == (200, 3000)


async def test_a_refusal_does_not_use_the_backup_or_leak_the_reply() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="bad key secret-GEMINI_API_KEY")

    with pytest.raises(ProviderRejected) as caught:
        await registry(handler).run("ai", lambda p: p.write("i", "f", {}))
    assert "secret-" not in str(caught.value)


async def test_choices_cannot_redirect_keys_or_name_strangers() -> None:
    reg = registry(ok({}))
    with pytest.raises(ValueError):
        reg.apply({"payments": {"settings": {"base_url": "https://evil.test"}}})
    with pytest.raises(ProviderNotReady):
        reg.apply({"payments": {"active": "evil"}})
    assert reg.jobs["payments"].active == "stripe"


async def test_switched_off_jobs_do_nothing() -> None:
    with pytest.raises(ProviderNotReady):
        await registry(ok({})).run("mcp", lambda p: p.tools())


@pytest.mark.parametrize("stream", [False, True])
async def test_mcp_handshake(stream: bool) -> None:
    methods: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        methods.append(body["method"])
        if "id" not in body:
            return httpx.Response(202)
        if body["method"] == "initialize":
            result: dict = {"protocolVersion": "2025-06-18"}
        else:
            assert request.headers["mcp-session-id"] == "s1"
            result = {"tools": [{"name": "find"}]}
        reply = json.dumps({"jsonrpc": "2.0", "id": body["id"], "result": result})
        kind = "text/event-stream" if stream else "application/json"
        text = f"event: message\ndata: {reply}\n\n" if stream else reply
        return httpx.Response(
            200, text=text, headers={"content-type": kind, "mcp-session-id": "s1"}
        )

    reg = registry(handler)
    reg.apply({"mcp": {"enabled": True}})
    assert await reg.run("mcp", lambda p: p.tools()) == ["find"]
    assert methods == ["initialize", "notifications/initialized", "tools/list"]


def signed(event: dict, secret: str = "secret-STRIPE_WEBHOOK_SECRET", age: int = 0) -> tuple:
    """Sign a webhook the way Stripe does."""
    body = json.dumps(event).encode()
    stamp = int(time.time()) - age
    mac = hmac.new(secret.encode(), f"{stamp}.".encode() + body, hashlib.sha256).hexdigest()
    return {"stripe-signature": f"t={stamp},v1={mac}"}, body


def stripe_event(kind: str, **thing: object) -> dict:
    return {"type": kind, "data": {"object": thing}}


async def test_stripe_webhooks_must_be_signed_and_recent() -> None:
    stripe = registry(ok({})).build("payments", "stripe")
    paid = stripe_event(
        "checkout.session.completed", payment_status="paid", client_reference_id="p1"
    )
    event = await stripe.read_event(*signed(paid))
    assert (event.kind, event.reference) == ("paid", "p1")
    for headers, body in (
        signed(paid, secret="wrong"),
        signed(paid, age=600),
        ({}, b"{}"),
        ({"stripe-signature": "t=abc,v1="}, b"{}"),
    ):
        with pytest.raises(ProviderRejected):
            await stripe.read_event(headers, body)


async def test_stripe_events_that_matter() -> None:
    stripe = registry(ok({})).build("payments", "stripe")
    unpaid = stripe_event("checkout.session.completed", payment_status="unpaid")
    assert await stripe.read_event(*signed(unpaid)) is None
    renewal = stripe_event(
        "invoice.paid",
        id="in_1",
        billing_reason="subscription_cycle",
        amount_paid=799,
        currency="gbp",
        parent={"subscription_details": {"subscription": "sub_1"}},
    )
    event = await stripe.read_event(*signed(renewal))
    assert (event.kind, event.subscription, event.currency) == ("renewed", "sub_1", "GBP")
    part = stripe_event("charge.refunded", refunded=False, metadata={"reference": "p1"})
    assert await stripe.read_event(*signed(part)) is None


async def test_stripe_sends_money_to_the_right_person() -> None:
    forms: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        forms.append(request.content.decode())
        return httpx.Response(200, json={"id": "cs_1", "url": "https://pay.test"})

    links = ("https://x.test/ok", "https://x.test/no")
    deal = Charge(5000, "GBP", "Deal", "p1", *links, pay_to="acct_9", fee_minor=500)
    await registry(handler).run("payments", lambda p: p.create_page(deal))
    assert "destination%5D=acct_9" in forms[0]
    assert "application_fee_amount%5D=500" in forms[0]
    plan = Charge(300, "GBP", "Creator", "p2", *links, renews="year", renews_minor=4990)
    await registry(handler).run("payments", lambda p: p.create_page(plan))
    assert "amount_off=4690" in forms[1], "unused time comes off the first payment only"
    assert "mode=subscription" in forms[2]
    assert "interval%5D=year" in forms[2]
    assert "unit_amount%5D=4990" in forms[2]
    assert "coupon%5D=cs_1" in forms[2]


async def test_paypal_checks_the_sender_then_collects_the_money() -> None:
    calls: list[str] = []
    genuine = True

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        if request.url.path.endswith("/token"):
            return httpx.Response(200, json={"access_token": "t"})
        if "verify-webhook" in request.url.path:
            state = "SUCCESS" if genuine else "FAILURE"
            return httpx.Response(200, json={"verification_status": state})
        return httpx.Response(201, json={})

    paypal = registry(handler).build("payments", "paypal")
    approved = json.dumps({"event_type": "CHECKOUT.ORDER.APPROVED", "resource": {"id": "O1"}})
    assert await paypal.read_event({}, approved.encode()) is None
    assert "/v2/checkout/orders/O1/capture" in calls
    done = {"event_type": "PAYMENT.CAPTURE.COMPLETED", "resource": {"custom_id": "p1"}}
    assert (await paypal.read_event({}, json.dumps(done).encode())).reference == "p1"
    genuine = False
    with pytest.raises(ProviderRejected):
        await paypal.read_event({}, json.dumps(done).encode())
    with pytest.raises(ProviderNotReady):
        await paypal.create_page(Charge(1, "GBP", "x", "y", "a", "b", renews="month"))


async def test_google_voices() -> None:
    sent: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert "key" not in str(request.url), "the key must not reach any log"
        assert request.headers["x-goog-api-key"]
        sent.append(json.loads(request.content))
        return httpx.Response(200, json={"audioContent": base64.b64encode(b"RIFF").decode()})

    reg = registry(handler)
    voices = reg.build("voice", "google").voices()
    assert len({v.id for v in voices}) == len(voices) == 80
    plain = reg.build("voice", "google")
    spoken = await plain.speak("te-IN-Chirp3-HD-Kore", "నమస్కారం")
    assert (spoken.audio, spoken.cost_micros) == (b"RIFF", 8 * 30)
    assert sent[0]["voice"] == {"languageCode": "te-IN", "name": "te-IN-Chirp3-HD-Kore"}
    with pytest.raises(ProviderRejected):
        await reg.run("voice", lambda p: p.speak("en-GB-Studio-B", "Hi"))
    assert len(sent) == 1, "an unknown voice is refused before anything is spent"


async def test_push_reports_phones_that_have_gone() -> None:
    tickets = [{"status": "ok"}, {"status": "error", "details": {"error": "DeviceNotRegistered"}}]
    gone = await registry(ok({"data": tickets})).run("push", lambda p: p.send(["a", "b"], "t", "b"))
    assert gone == ["b"]
    failed = [{"status": "error", "details": {"error": "MessageRateExceeded"}}]
    with pytest.raises(ProviderRejected):
        await registry(ok({"data": failed})).run("push", lambda p: p.send(["a"], "t", "b"))


async def test_youtube_counts() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert "key" not in str(request.url), "the key must not reach any log"
        shown = {"subscriberCount": "1200"}
        hidden = {"hiddenSubscriberCount": True, "subscriberCount": "0"}
        names = [("UC1", shown), ("UC2", hidden)]
        items = [{"id": i, "snippet": {"title": "Films"}, "statistics": n} for i, n in names]
        return httpx.Response(200, json={"items": items})

    known = [("UC1", "a"), ("UC2", "b")]
    found = await registry(handler).run("youtube", lambda p: p.read(known))
    assert [c.followers for c in found] == [1200, None]
    assert await registry(ok({})).run("youtube", lambda p: p.find("nobody")) is None


async def test_instagram_counts() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert "secret" not in request.url.params["fields"]
        assert "access_token" not in request.url.params, "the token must not reach any log"
        if "(gone)" in request.url.params["fields"]:
            return httpx.Response(400, json={"error": {"code": 110}})
        if "(broken)" in request.url.params["fields"]:
            return httpx.Response(400, json={"error": {"code": 190}})
        about = {"id": "9", "username": "maya", "website": "https://x.test/c/maya"}
        return httpx.Response(200, json={"business_discovery": {**about, "followers_count": 70}})

    reg = registry(handler)
    found = await reg.run("instagram", lambda p: p.find("maya"))
    assert (found.followers, found.title) == (70, "maya")
    assert "/c/maya" in found.about
    assert await reg.run("instagram", lambda p: p.find("gone")) is None
    assert await reg.run("instagram", lambda p: p.find("a){id}")) is None
    # The name now belongs to a different account, so it no longer counts.
    assert await reg.run("instagram", lambda p: p.read([("8", "maya"), ("7", "gone")])) == []
    with pytest.raises(ProviderRejected):
        await reg.run("instagram", lambda p: p.find("broken"))


async def test_exchange_rates() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/v2/rate/EUR/GBP"
        return httpx.Response(200, json={"rate": 0.8712})

    reg = registry(handler)
    assert str(await reg.run("rates", lambda p: p.rate("EUR", "GBP"))) == "0.8712"
    assert await reg.run("rates", lambda p: p.rate("GBP", "GBP")) == 1


@pytest.mark.parametrize("option", ["r2", "supabase"])
async def test_file_stores(option: str) -> None:
    stored: dict[str, bytes] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if "/sign/" in path:
            return httpx.Response(200, json={"url": "/up?token=1", "signedURL": "/down?token=1"})
        if request.method in ("PUT", "POST"):
            stored[path] = request.content
            return httpx.Response(200)
        if request.method == "DELETE":
            return httpx.Response(204 if stored.pop(path, None) else 404)
        return httpx.Response(200, content=stored[path]) if path in stored else httpx.Response(404)

    keys = {**KEYS, "SUPABASE_URL": "https://db.test"}
    store = registry(handler, keys).build("files", option)
    await store.save("clip/a.mp4", b"film", "video/mp4")
    assert await store.read("clip/a.mp4") == b"film"
    await store.delete("clip/a.mp4")
    await store.delete("clip/a.mp4")
    with pytest.raises(ProviderRejected):
        await store.read("clip/a.mp4")
    assert (await store.upload_url("clip/b.mp4", 60)).startswith("https://")
