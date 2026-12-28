# RoamCut. Author: Ajay Reddy Gopu
"""Checks that every mood is complete, and that voices are directed the right way."""

import base64
import json
from typing import Any, get_args

import httpx
import pytest

from roamcut_api.core.beats import PATTERNS, make_beat
from roamcut_api.core.directions import KINDS, describe_mood, read_answer
from roamcut_api.core.films import estimate
from roamcut_api.core.looks import LOOKS
from roamcut_api.core.moods import MOODS, USUAL_MOOD, MoodName, cast
from roamcut_api.providers.registry import Registry
from tests.test_directions import FACTS, SHOWN, answer, brief
from tests.test_films import recording


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


def test_every_mood_is_complete() -> None:
    assert set(get_args(MoodName.__value__)) == set(MOODS)
    assert set(USUAL_MOOD) == set(KINDS)
    people = set(
        Registry(httpx.AsyncClient(), env={}).jobs["voice"].options["acted"].settings["people"]
    )
    for mood in MOODS.values():
        assert mood.music in PATTERNS
        assert mood.look in LOOKS
        assert set(mood.people) <= people
        assert len(set(mood.people)) == 3
        assert 0.85 <= mood.pace <= 1.15
    assert "always choose news" in describe_mood(None)
    assert "who, when, where, why and how" in describe_mood("news")


def test_voices_are_cast_to_suit_the_mood() -> None:
    auto = ["auto:en-GB", "auto:en-GB", "en-GB-Chirp3-HD-Aoede"]
    assert cast(auto, MOODS["romance"]) == [
        "en-GB-Chirp3-HD-Leda",
        "en-GB-Chirp3-HD-Orus",
        "en-GB-Chirp3-HD-Aoede",
    ]
    chosen = answer() | {"mood": "romance"}
    design = read_answer(chosen, brief(voices=["auto:hi-IN"]), FACTS, SHOWN).design
    assert design.mood == "romance"
    assert design.scenes[0].lines[0].voice == "hi-IN-Chirp3-HD-Aoede"
    strict = read_answer(chosen, brief(mood="news"), FACTS, SHOWN).design
    assert strict.mood == "news", "the maker's choice wins"
    long = design.scenes[0].lines[0].model_copy(update={"text": "It stood for years. " * 20})
    scene = design.scenes[0].model_copy(update={"lines": [long]})
    slow, fast = (
        design.model_copy(update={"mood": m, "scenes": [scene]}) for m in ("calm", "sport")
    )
    assert estimate(slow) > estimate(fast)


def test_every_beat_plays() -> None:
    for style in PATTERNS:
        assert make_beat(style)[:4] == b"RIFF"


@pytest.mark.anyio
async def test_a_voice_is_told_how_to_read() -> None:
    sent: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        if "modelName" in sent[-1]["voice"] and len(sent) > 1:
            return httpx.Response(503)
        audio = base64.b64encode(recording(10)).decode()
        return httpx.Response(200, json={"audioContent": audio})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    registry = Registry(client, env={"GOOGLE_TTS_API_KEY": "k"})
    how = MOODS["romance"].act
    said = await registry.run("voice", lambda v: v.speak("en-GB-Chirp3-HD-Aoede", "Hello", how))
    assert sent[0]["input"]["prompt"].startswith("Read tenderly")
    assert (sent[0]["voice"]["name"], sent[0]["voice"]["languageCode"]) == ("Aoede", "en-GB")
    assert said.cost_micros == pytest.approx(2500, abs=5), "ten seconds cost a quarter of a cent"
    await registry.run("voice", lambda v: v.speak("en-GB-Chirp3-HD-Aoede", "Hello", how))
    assert sent[-1]["voice"]["name"] == "en-GB-Chirp3-HD-Aoede", "the plain voices take over"
