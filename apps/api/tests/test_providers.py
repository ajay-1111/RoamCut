# RoamCut. Author: Ajay Reddy Gopu
import json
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


async def test_places_fall_back_to_openstreetmap() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if "googleapis" in request.url.host:
            return httpx.Response(500)
        way = {"type": "way", "id": 7, "center": {"lat": 1, "lon": 2}, "tags": {"name": "Pier"}}
        return httpx.Response(200, json={"elements": [way]})

    found = await registry(handler).run("places", lambda p: p.nearby(1, 2, 100))
    assert (found[0].source, found[0].source_id, found[0].name) == (
        "openstreetmap",
        "way/7",
        "Pier",
    )


async def test_a_refusal_does_not_use_the_backup_or_leak_the_reply() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(403, text="bad key secret-GOOGLE_PLACES_API_KEY")

    with pytest.raises(ProviderRejected) as caught:
        await registry(handler).run("places", lambda p: p.nearby(1, 2, 100))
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
