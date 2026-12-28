# RoamCut. Author: Ajay Reddy Gopu
"""Makes real films with FFmpeg, and checks who may make what."""

import base64
import io
import json
import shutil
import subprocess
import wave
from pathlib import Path
from typing import Any

import httpx
import numpy as np
import pytest
from fastapi.testclient import TestClient

from roamcut_api.core.films import (
    LEAD,
    Design,
    caption_times,
    estimate,
    join_lines,
    scene_length,
    trim_quiet,
)
from roamcut_api.main import create_app
from roamcut_api.providers.ports import FilmPlan, Shot, Words
from roamcut_api.providers.registry import Registry
from roamcut_api.web.films import can_caption, make_next

VOICE = "en-GB-Chirp3-HD-Kore"
ENV = {
    "SUPABASE_URL": "https://db.test",
    "SUPABASE_ANON_KEY": "anon",
    "SUPABASE_SERVICE_ROLE_KEY": "service",
    "GOOGLE_TTS_API_KEY": "tts",
    "R2_ACCOUNT_ID": "r2",
    "R2_ACCESS_KEY_ID": "id",
    "R2_SECRET_ACCESS_KEY": "secret",
}


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def recording(seconds: float) -> bytes:
    """A silent line, as a voice provider would send it."""
    file = io.BytesIO()
    with wave.open(file, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(24000)
        out.writeframes(bytes(round(24000 * seconds) * 2))
    return file.getvalue()


def design(**more: Any) -> dict[str, Any]:
    """One clip with one line."""
    line = {"voice": VOICE, "text": "This wheel is 135 metres tall."}
    return {
        "scenes": [{"key": "clip/a.mp4", "kind": "clip", "seconds": 4, "lines": [line]}],
        **more,
    }


def test_scene_timing() -> None:
    speech = join_lines([recording(1), recording(2)])
    assert speech is not None
    assert speech.times == ((0.08, 1.08), (1.28, 3.28))
    assert speech.seconds == pytest.approx(3.28)
    assert scene_length(10, speech.seconds) == pytest.approx(3.38), "nobody waits after the words"
    assert scene_length(2, speech.seconds) == pytest.approx(3.38), "words are never cut off"
    assert scene_length(2, 0) == 2
    assert join_lines([]) is None
    assert estimate(Design.model_validate(design())) == pytest.approx(3.08)
    long = design()
    long["scenes"][0]["lines"][0]["text"] = "x" * 290
    assert estimate(Design.model_validate(long)) == pytest.approx(20.18)


def test_silence_around_and_inside_a_recording_is_cut() -> None:
    rate = 24000

    def tone(seconds: float) -> np.ndarray:
        return (np.sin(np.arange(int(rate * seconds)) * 0.06) * 9000).astype("<i2")

    quiet = np.zeros(rate, "<i2")
    sound = np.concatenate([quiet, tone(0.5), quiet, tone(0.5), quiet])
    file = io.BytesIO()
    with wave.open(file, "wb") as made:
        made.setparams((1, 2, rate, 0, "NONE", ""))
        made.writeframes(sound.tobytes())
    with wave.open(io.BytesIO(trim_quiet(file.getvalue()))) as kept:
        seconds = kept.getnframes() / rate
    assert seconds == pytest.approx(1.46, abs=0.05), "two sounds, one short pause, no silence"
    speech = join_lines([trim_quiet(file.getvalue())])
    assert speech is not None
    waiting = LEAD + scene_length(9, speech.seconds) - speech.times[-1][1]
    assert waiting < 0.25, "the next scene speaks within a quarter of a second"


def test_captions_cover_the_whole_line_in_order() -> None:
    text = "one two three four five six seven eight nine ten eleven twelve"
    pages = caption_times(text, 1, 5, 12)
    assert " ".join(p.text for p in pages).split() == text.split()
    assert (pages[0].start, pages[-1].end) == (1, 5)
    assert all(a.end == b.start for a, b in zip(pages, pages[1:], strict=False))
    assert can_caption("Café, 100% free!")
    assert not can_caption("నమస్కారం"), "the caption font has no Telugu letters"


@pytest.mark.anyio
@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="FFmpeg is not installed")
@pytest.mark.parametrize("stop_after", [None, 1.5])
async def test_clips_and_photos_become_one_film(tmp_path: Path, stop_after: float | None) -> None:
    def media(name: str, *source: str) -> bytes:
        subprocess.run(["ffmpeg", "-v", "error", *source, str(tmp_path / name)], check=True)
        return (tmp_path / name).read_bytes()

    video = ["-f", "lavfi", "-i", "testsrc=size=640x360:rate=15:duration=2"]
    sound = ["-f", "lavfi", "-i", "sine=duration=2"]
    files = {
        "loud": media("loud.mp4", *video, *sound, "-pix_fmt", "yuv420p"),
        "silent": media("silent.mp4", *video, "-pix_fmt", "yuv420p"),
        "photo": media("photo.jpg", *video, "-frames:v", "1"),
    }
    speech = join_lines([recording(2)])
    assert speech is not None
    awkward = (Words("It's 100% free: %{localtime} \\ , ; [a]", 0.2, 1.5),)

    async def load(key: str) -> bytes:
        return files[key]

    shots = (
        Shot("loud", False, 0.5, 1, 2.5, voice=speech.audio, captions=awkward),
        Shot("silent", False, 0, 1, 1),
        Shot("photo", True, 0, 1, 1),
    )
    maker = Registry(httpx.AsyncClient(), env={}).build("film", "ffmpeg")
    made = await maker.make(FilmPlan(360, 640, shots, stop_after=stop_after), load)
    assert made.seconds == pytest.approx(stop_after or 4.5, abs=0.15)
    (tmp_path / "out.mp4").write_bytes(made.video)
    shown = ["-show_entries", "stream=codec_type,width,height,duration", "-of", "json"]
    report = subprocess.run(  # noqa: ASYNC221 - a test may wait
        ["ffprobe", "-v", "error", *shown, str(tmp_path / "out.mp4")],
        check=True,
        capture_output=True,
    )
    [picture, audio] = json.loads(report.stdout)["streams"]
    assert (picture["width"], picture["height"]) == (360, 640)
    assert float(audio["duration"]) == pytest.approx(float(picture["duration"]), abs=0.15)


class World:
    """A pretend Supabase and Google."""

    def __init__(self) -> None:
        self.born = "1990-01-01"
        self.refusal: dict[str, str] | None = None
        self.film: dict[str, Any] | None = None
        self.files = ["clip/a.mp4"]
        self.calls: list[tuple[str, Any]] = []
        self.spoken = 0

    def __call__(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/auth/v1/user":
            return httpx.Response(200, json={"id": "user"})
        if path == "/rest/v1/profiles":
            row = {"role": "B2C_USER", "birth_date": self.born}
            return httpx.Response(200, json=[row])
        if path == "/rest/v1/system_configs":
            key = request.url.params["key"].removeprefix("eq.")
            values: dict[str, Any] = {"ai.minimum_age": 18, "plans.matrix": {"preview_seconds": 10}}
            return httpx.Response(200, json=[{"value": values.get(key, {})}])
        if path == "/rest/v1/files" and request.method == "GET":
            wanted = request.url.params.get("key", "").removeprefix("eq.")
            rows = [{"key": k} for k in self.files if not wanted or k == wanted]
            return httpx.Response(200, json=rows)
        if path == "/rest/v1/rpc/claim_film":
            return httpx.Response(200, json=[self.film] if self.film else [])
        if path.startswith("/rest/v1/"):
            self.calls.append(
                (path.removeprefix("/rest/v1/"), json.loads(request.content or "null"))
            )
            if self.refusal and path.endswith("queue_film"):
                return httpx.Response(400, json=self.refusal)
            return httpx.Response(200, json="film-1" if path.endswith("queue_film") else [{}])
        if request.url.host == "texttospeech.googleapis.com":
            self.spoken += 1
            audio = base64.b64encode(recording(30)).decode()
            return httpx.Response(200, json={"audioContent": audio})
        assert request.url.host == "r2.r2.cloudflarestorage.com"
        return httpx.Response(200)


@pytest.fixture
def world() -> World:
    return World()


@pytest.fixture
def api(world: World):
    with TestClient(create_app(ENV, httpx.MockTransport(world))) as client:
        client.headers["Authorization"] = "Bearer user"
        yield client


def film(**more: Any) -> dict[str, Any]:
    return {"title": "Trip", "format": "REEL", "make": "film", "design": design(), **more}


def test_a_film_is_measured_here_then_queued(api: TestClient, world: World) -> None:
    answer = api.post("/v1/films", json=film())
    assert (answer.status_code, answer.json()) == (202, {"id": "film-1", "seconds": 3.08})
    [(name, sent)] = world.calls
    assert name == "rpc/queue_film"
    assert (sent["owner"], sent["film_seconds"], sent["only_preview"]) == ("user", 3.08, False)
    world.refusal = {"code": "P0001", "message": "You have made all the reels in your plan"}
    refused = api.post("/v1/films", json=film())
    assert (refused.status_code, refused.json()["detail"]) == (409, world.refusal["message"])


def test_films_cannot_use_other_files_voices_or_ages(api: TestClient, world: World) -> None:
    strange = design()
    strange["scenes"][0]["lines"][0]["voice"] = "somebody"
    assert api.post("/v1/films", json=film(design=strange)).status_code == 422
    assert api.post("/v1/films", json=film(design={"scenes": []})).status_code == 422
    world.files = ["clip/b.mp4"]
    assert api.post("/v1/films", json=film()).status_code == 404
    world.files, world.born = ["clip/a.mp4"], "2010-01-01"
    assert api.post("/v1/films", json=film()).status_code == 403
    assert api.post("/v1/voices/sample", json={"voice": VOICE}).status_code == 403
    quiet = {"scenes": [{"key": "clip/a.mp4", "kind": "clip", "seconds": 4}]}
    assert api.post("/v1/films", json=film(design=quiet)).status_code == 202


def test_a_sample_is_recorded_once(api: TestClient, world: World) -> None:
    assert len(api.get("/v1/voices").json()["voices"]) == 80
    for _ in range(2):
        assert api.post("/v1/voices/sample", json={"voice": VOICE}).json()["wav_base64"]
    assert world.spoken == 1


@pytest.mark.anyio
async def test_a_voice_that_runs_too_long_costs_the_owner_nothing(world: World) -> None:
    app = create_app(ENV, httpx.MockTransport(world))
    async with app.router.lifespan_context(app):
        assert await make_next(app.state.services) is False
        world.film = {
            "id": "f1",
            "owner_id": "user",
            "format": "REEL",
            "design": design(),
            "preview": False,
            "height": 1080,
            "paid_seconds": 15,
        }
        assert await make_next(app.state.services) is True
    name, sent = world.calls[-1]
    assert (name, sent["made_key"]) == ("rpc/finish_film", None)
    assert sent["trouble"] == "The voices make it 30 seconds long. Shorten the script."
    costs = [row for name, row in world.calls if name == "ai_calls"]
    assert [(c["kind"], c["cost_micros"]) for c in costs] == [("voice", 7500)]
