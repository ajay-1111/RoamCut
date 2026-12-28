# RoamCut. Author: Ajay Reddy Gopu
"""Voices that read a script aloud."""

import base64

import httpx

from roamcut_api.providers.ports import Settings, Spoken, Voice
from roamcut_api.shared.errors import ProviderRejected
from roamcut_api.shared.tools import SharedTools


class GoogleVoices:
    """Google Cloud Text-to-Speech, using its Chirp 3 HD voices."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._values = settings.values
        self._url = settings.values["base_url"]
        self._headers = {"X-Goog-Api-Key": settings.secrets["api_key"]}
        self._family = settings.values["family"]
        self._usd = float(settings.values["usd_per_million_letters"])
        self._people: dict[str, str] = settings.values["people"]
        self.languages: dict[str, dict[str, str]] = settings.values["languages"]
        self._client = client

    async def check(self) -> None:
        """List the voices, which costs nothing."""
        await SharedTools.request_json(
            self._client,
            "GET",
            f"{self._url}/v1/voices",
            params={"languageCode": "en-GB"},
            headers=self._headers,
        )

    def voices(self) -> list[Voice]:
        """List every voice in every language we offer."""
        return [
            Voice(f"{code}-{self._family}-{name}", name, about, code)
            for code in self.languages
            for name, about in self._people.items()
        ]

    async def speak(self, voice: str, text: str, direction: str = "") -> Spoken:
        """Read some words aloud as a WAV recording."""
        found = next((v for v in self.voices() if v.id == voice), None)
        if not found:
            raise ProviderRejected("That voice is not available")
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/v1/text:synthesize",
            headers=self._headers,
            json={
                "input": {"text": text},
                "voice": {"languageCode": found.language, "name": voice},
                "audioConfig": {"audioEncoding": "LINEAR16", "sampleRateHertz": 24000},
            },
        )
        try:
            audio = base64.b64decode(body["audioContent"])
        except (KeyError, TypeError, ValueError) as error:
            raise ProviderRejected("The voice gave no recording") from error
        return Spoken(audio, len(text), round(len(text) * self._usd))


class ActedVoices(GoogleVoices):
    """Google's Gemini voices: the same people, but they take direction as an actor would."""

    async def speak(self, voice: str, text: str, direction: str = "") -> Spoken:
        """Read some words aloud in the way that was asked for."""
        found = next((v for v in self.voices() if v.id == voice), None)
        if not found:
            raise ProviderRejected("That voice is not available")
        how = direction or "Read naturally and clearly."
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/v1/text:synthesize",
            headers=self._headers,
            timeout=90,
            json={
                "input": {"text": text, "prompt": f"{how} Say only the words given."},
                "voice": {
                    "languageCode": found.language,
                    "name": found.name,
                    "modelName": self._values["model"],
                },
                "audioConfig": {"audioEncoding": "LINEAR16", "sampleRateHertz": 24000},
            },
        )
        try:
            audio = base64.b64decode(body["audioContent"])
        except (KeyError, TypeError, ValueError) as error:
            raise ProviderRejected("The voice gave no recording") from error
        # Sound is billed by time: 48,000 bytes make a second, and a second is 25 tokens.
        tokens = len(audio) / 48_000 * 25
        return Spoken(audio, len(text), round(tokens * float(self._values["usd_per_million_out"])))
