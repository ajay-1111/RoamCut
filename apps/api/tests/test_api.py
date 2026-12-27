# RoamCut. Author: Ajay Reddy Gopu
import hashlib
import hmac
import json
import time
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from roamcut_api.main import create_app

ENV = {
    "SUPABASE_URL": "https://db.test",
    "SUPABASE_ANON_KEY": "anon",
    "SUPABASE_SERVICE_ROLE_KEY": "service",
    "GEMINI_API_KEY": "g",
    "STRIPE_SECRET_KEY": "sk",
    "STRIPE_WEBHOOK_SECRET": "whsec",
    "YOUTUBE_API_KEY": "yt",
}
POINT = {"latitude": 51.5, "longitude": -0.1}


class World:
    """A pretend internet: Supabase, Wikipedia, Open-Meteo, Gemini and Stripe."""

    def __init__(self) -> None:
        self.choices: dict[str, Any] = {}
        self.location = True
        self.allowance = True
        self.facts = True
        self.cited = 1
        self.stripe_status = 200
        self.prompts: list[dict[str, Any]] = []
        self.minor = False
        self.payout_ready = True
        self.channel_about = "Films. http://localhost:3000/c/maya"
        self.calls: list[tuple[str, Any]] = []
        self.payment = {
            "id": "p1",
            "purpose": "DEAL",
            "amount_minor": 5000,
            "fee_minor": 500,
            "currency": "GBP",
            "description": "Film",
            "payee_id": "creator",
            "page_url": None,
        }

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path, host = request.url.path, request.url.host
        token = request.headers.get("authorization", "").removeprefix("Bearer ")
        if path == "/auth/v1/user":
            if token not in ("user", "admin"):
                return httpx.Response(401)
            return httpx.Response(200, json={"id": token})
        if path == "/rest/v1/profiles" and "handle" in request.url.params["select"]:
            return httpx.Response(200, json=[{"handle": "maya"}])
        if path == "/rest/v1/linked_channels" and request.method == "POST":
            self.calls.append((f"{token}:linked_channels", json.loads(request.content)))
            return httpx.Response(201, json=[{}])
        if host == "www.googleapis.com":
            about = {"title": "Maya", "description": self.channel_about}
            numbers = {"subscriberCount": "1300"}
            item = {"id": "UC1", "snippet": about, "statistics": numbers}
            return httpx.Response(200, json={"items": [item]})
        if path == "/rest/v1/profiles":
            role = "SUPER_ADMIN" if token == "admin" else "B2C_USER"
            born = "2012-01-01" if self.minor else "1990-01-01"
            return httpx.Response(200, json=[{"role": role, "birth_date": born}])
        if path == "/rest/v1/system_configs":
            if request.method == "PATCH":
                if token != "admin":
                    return httpx.Response(200, json=[])
                self.choices = json.loads(request.content)["value"]
            return httpx.Response(200, json=[{"value": self.choices}])
        if path.endswith("can_use_location"):
            return httpx.Response(200, json=self.location)
        if path.endswith("consume_ai_request"):
            if self.minor:
                refusal = {"code": "42501", "message": "AI writing is for over 18s"}
                return httpx.Response(403, json=refusal)
            if self.allowance:
                return httpx.Response(200, json=9)
            return httpx.Response(400, json={"code": "P0001", "message": "Daily AI limit reached"})
        if path.startswith("/rest/v1/"):
            name = path.removeprefix("/rest/v1/")
            if request.method != "GET":
                self.calls.append((f"{token}:{name}", json.loads(request.content or "null")))
            if name in ("rpc/start_payment", "rpc/start_bill_payment"):
                return httpx.Response(200, json="p1")
            if name == "payments" and request.method == "GET":
                return httpx.Response(200, json=[self.payment])
            if name == "payout_accounts" and request.method == "GET":
                row = {"account_id": "acct_9", "ready": self.payout_ready}
                return httpx.Response(200, json=[row])
            return httpx.Response(200, json=[])
        if host == "en.wikipedia.org":
            page = {"title": "Pier", "extract": "Built in 1899.", "fullurl": "https://w.test/Pier"}
            return httpx.Response(200, json={"query": {"pages": [page]}} if self.facts else {})
        if host == "api.open-meteo.com":
            now = {"temperature_2m": 9, "cloud_cover": 20, "precipitation_probability": 5}
            daily = {"sunset": ["2026-12-27T15:57"]}
            return httpx.Response(
                200, json={"current": now, "daily": daily, "utc_offset_seconds": 0}
            )
        if "generativelanguage" in host and request.method == "GET":
            return httpx.Response(200, json={"name": "model"})
        if "generativelanguage" in host:
            self.prompts.append(json.loads(request.content))
            lines = [{"say": "Built in 1899.", "facts": [self.cited]}] + [
                {"say": "Look.", "facts": []}
            ] * 2
            text = json.dumps({"lines": lines, "framing": "Step left", "bpm": 110})
            answer = {"candidates": [{"content": {"parts": [{"text": text}]}}]}
            return httpx.Response(200, json=answer)
        if host == "api.stripe.com" and path == "/v1/checkout/sessions":
            self.calls.append(("stripe", request.content.decode()))
            return httpx.Response(200, json={"id": "cs_1", "url": "https://pay.test"})
        if host == "api.stripe.com":
            return httpx.Response(self.stripe_status, json={})
        raise AssertionError(f"unexpected call to {request.url}")


@pytest.fixture
def world() -> World:
    return World()


@pytest.fixture
def api(world: World):
    with TestClient(create_app(ENV, httpx.MockTransport(world))) as client:
        yield client


def signed_in(token: str = "user") -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_health_is_public_and_the_rest_is_not(api: TestClient) -> None:
    assert api.get("/health").json() == {"status": "ok"}
    assert api.post("/v1/stories", json=POINT).status_code == 401
    assert api.get("/v1/connections", headers=signed_in("forged")).status_code == 401
    assert api.get("/v1/connections", headers=signed_in()).status_code == 403


def test_split(api: TestClient) -> None:
    body = {"total_minor": 8400, "rate": "0.87", "names": ["You", "Tom", "Ana", "Bo", "Cy"]}
    answer = api.post("/v1/bills/split", json=body, headers=signed_in()).json()
    assert answer["total_minor"] == 7308
    assert [share["amount_minor"] for share in answer["shares"]] == [1464, 1461, 1461, 1461, 1461]


def test_a_story_credits_its_sources(api: TestClient, world: World) -> None:
    answer = api.post("/v1/stories", json=POINT, headers=signed_in()).json()
    assert answer["requests_left"] == 9
    assert answer["story"]["lines"][0]["sources"] == ["https://w.test/Pier"]
    assert answer["story"]["model"] == "gemini-3.5-flash-lite"
    assert "Built in 1899." in world.prompts[0]["contents"][0]["parts"][0]["text"]


def test_a_story_that_cites_an_unknown_source_is_refused(api: TestClient, world: World) -> None:
    world.cited = 4
    assert api.post("/v1/stories", json=POINT, headers=signed_in()).status_code == 502


def test_no_facts_means_no_story_and_no_ai_call(api: TestClient, world: World) -> None:
    world.facts = False
    assert api.post("/v1/stories", json=POINT, headers=signed_in()).status_code == 404
    assert world.prompts == []


def test_family_and_daily_limits(api: TestClient, world: World) -> None:
    world.allowance = False
    assert api.post("/v1/stories", json=POINT, headers=signed_in()).status_code == 429
    world.location = False
    assert api.post("/v1/stories", json=POINT, headers=signed_in()).status_code == 403


def test_only_jpegs_are_accepted(api: TestClient) -> None:
    body = {**POINT, "image_jpeg_base64": "aGVsbG8="}
    assert api.post("/v1/stories", json=body, headers=signed_in()).status_code == 422


def test_connections_list_hides_keys(api: TestClient) -> None:
    answer = api.get("/v1/connections", headers=signed_in("admin"))
    payments = next(job for job in answer.json() if job["job"] == "payments")
    assert payments["active"] == "stripe"
    assert {o["name"]: o["has_keys"] for o in payments["options"]} == {
        "stripe": True,
        "paypal": False,
    }
    assert "sk" not in answer.text.split('"')


def test_a_switch_applies_at_once(api: TestClient, world: World) -> None:
    done = api.put(
        "/v1/connections/ai", json={"active": "gemini_flash"}, headers=signed_in("admin")
    )
    assert done.status_code == 200
    assert world.choices == {"ai": {"active": "gemini_flash"}}
    answer = api.post("/v1/stories", json=POINT, headers=signed_in()).json()
    assert answer["story"]["model"] == "gemini-3.8-flash"


def test_a_failed_check_changes_nothing(api: TestClient, world: World) -> None:
    world.stripe_status = 401
    for choice in ({"active": "stripe"}, {"active": "paypal"}, {"active": "nope"}):
        done = api.put("/v1/connections/payments", json=choice, headers=signed_in("admin"))
        assert done.status_code == 409
    assert world.choices == {}
    tested = api.post("/v1/connections/payments/test", headers=signed_in("admin")).json()
    assert tested["ok"] is False


def test_a_topic_script_needs_no_place(api: TestClient, world: World) -> None:
    answer = api.post("/v1/scripts", json={"topic": "Old piers"}, headers=signed_in()).json()
    assert answer["light"] is None
    assert answer["story"]["lines"][0]["sources"] == ["https://w.test/Pier"]
    assert "light" not in json.loads(world.prompts[0]["contents"][0]["parts"][0]["text"])


def test_under_18s_get_the_facts_without_ai(api: TestClient, world: World) -> None:
    world.minor = True
    answer = api.post("/v1/stories", json=POINT, headers=signed_in()).json()
    assert answer["story"] is None
    assert answer["facts"][0]["url"] == "https://w.test/Pier"
    assert "over 18s" in answer["note"]
    assert world.prompts == []


def test_ai_cost_is_recorded_by_the_server(api: TestClient, world: World) -> None:
    api.post("/v1/stories", json=POINT, headers=signed_in())
    [(who, row)] = world.calls
    assert who == "service:ai_calls"
    assert (row["user_id"], row["kind"]) == ("user", "story")


def test_a_payment_page_uses_the_database_price(api: TestClient, world: World) -> None:
    body = {"purpose": "DEAL", "subject_id": "00000000-0000-4000-8000-000000000001"}
    answer = api.post("/v1/payments", json={**body, "amount": 1}, headers=signed_in())
    assert answer.json() == {"url": "https://pay.test"}
    form = next(sent for name, sent in world.calls if name == "stripe")
    assert "unit_amount%5D=5000" in form
    assert "destination%5D=acct_9" in form
    saved = dict(world.calls)["service:payments"]
    assert saved == {"provider": "stripe", "provider_id": "cs_1", "page_url": "https://pay.test"}


def test_nobody_is_charged_if_the_payee_cannot_receive_it(api: TestClient, world: World) -> None:
    world.payout_ready = False
    token = "00000000-0000-4000-8000-000000000002"
    answer = api.post(f"/v1/pay/{token}")
    assert answer.status_code == 409
    assert all(name != "stripe" for name, _ in world.calls)


def test_only_a_signed_webhook_settles_a_payment(api: TestClient, world: World) -> None:
    session = {"payment_status": "paid", "client_reference_id": "p1", "subscription": "sub_1"}
    event = {"type": "checkout.session.completed", "data": {"object": session}}
    body = json.dumps(event).encode()
    stamp = int(time.time())
    mac = hmac.new(b"whsec", f"{stamp}.".encode() + body, hashlib.sha256).hexdigest()
    forged = api.post("/v1/webhooks/stripe", content=body)
    assert forged.status_code == 400
    assert world.calls == []
    good = {"stripe-signature": f"t={stamp},v1={mac}"}
    assert api.post("/v1/webhooks/stripe", content=body, headers=good).status_code == 200
    details = {"payment": "p1", "subscription": "sub_1"}
    assert world.calls == [("service:rpc/settle_payment", details)]
    assert api.post("/v1/webhooks/nope", content=body).status_code == 404


def test_other_peoples_files_and_posts_by_children_are_refused(
    api: TestClient, world: World
) -> None:
    cut = {"key": "clip/other.mp4", "start": 0, "end": 3}
    assert api.post("/v1/clips/edit", json=cut, headers=signed_in()).status_code == 404
    assert api.get("/v1/files?key=clip/other.mp4", headers=signed_in()).status_code == 404
    world.minor = True
    post = {"place_id": "way/1", "key": "clip/a.mp4"}
    assert api.post("/v1/checkins", json=post, headers=signed_in()).status_code == 403


def test_a_channel_needs_proof_before_its_count_is_trusted(api: TestClient, world: World) -> None:
    link = "/v1/kit/channels/youtube"
    body = {"channel": "https://www.youtube.com/@mayafilms"}
    for about in ("Films", "http://localhost:3000/c/maya_2"):
        world.channel_about = about
        refused = api.post(link, json=body, headers=signed_in())
        assert refused.status_code == 409
        assert "/c/maya" in refused.json()["detail"]
    assert world.calls == []
    world.channel_about = "Films. http://localhost:3000/c/Maya"
    linked = api.post(link, json=body, headers=signed_in())
    assert linked.json() == {"title": "Maya", "followers": 1300}
    [(who, row)] = world.calls
    assert who == "service:linked_channels"
    assert (row["user_id"], row["channel_id"], row["followers"]) == ("user", "UC1", 1300)
    assert api.delete(link, headers=signed_in()).status_code == 204
    assert api.post("/v1/kit/channels/myspace", json=body, headers=signed_in()).status_code == 422
    # Instagram has no key in this set-up, so it is honestly not available.
    other = api.post("/v1/kit/channels/instagram", json=body, headers=signed_in())
    assert other.status_code == 503


def test_pay_runs_need_an_hr_role(api: TestClient) -> None:
    dates = {"period_start": "2027-03-01", "period_end": "2027-03-31", "pay_date": "2027-03-31"}
    assert api.post("/v1/payroll/drafts", json=dates, headers=signed_in()).status_code == 403
