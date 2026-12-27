# RoamCut. Author: Ajay Reddy Gopu
import json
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

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path, host = request.url.path, request.url.host
        token = request.headers.get("authorization", "").removeprefix("Bearer ")
        if path == "/auth/v1/user":
            if token not in ("user", "admin"):
                return httpx.Response(401)
            return httpx.Response(200, json={"id": token})
        if path == "/rest/v1/profiles":
            role = "SUPER_ADMIN" if token == "admin" else "B2C_USER"
            return httpx.Response(200, json=[{"role": role}])
        if path == "/rest/v1/system_configs":
            if request.method == "PATCH":
                if token != "admin":
                    return httpx.Response(200, json=[])
                self.choices = json.loads(request.content)["value"]
            return httpx.Response(200, json=[{"value": self.choices}])
        if path.endswith("can_use_location"):
            return httpx.Response(200, json=self.location)
        if path.endswith("consume_ai_request"):
            return httpx.Response(200, json=9) if self.allowance else httpx.Response(400)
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
