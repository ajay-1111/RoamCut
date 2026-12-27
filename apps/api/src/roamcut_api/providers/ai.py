# RoamCut. Author: Ajay Reddy Gopu
"""AI writers."""

import base64
import json
from collections.abc import Sequence
from typing import Any

import httpx

from roamcut_api.providers.ports import Settings, Written
from roamcut_api.shared.errors import ProviderRejected
from roamcut_api.shared.tools import SharedTools


class GeminiAI:
    """Google Gemini. The model is a setting, so changing it needs no code."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self.model: str = settings.values["model"]
        self._prices = (
            settings.values["usd_per_million_in"],
            settings.values["usd_per_million_out"],
        )
        # How much detail to read in pictures, and how freely to write.
        self._more = settings.values.get("generation", {})
        self._url = f"{settings.values['base_url']}/v1beta/models/{self.model}"
        self._headers = {"x-goog-api-key": settings.secrets["api_key"]}
        self._client = client

    async def check(self) -> None:
        """Read the model's details, which costs nothing."""
        await SharedTools.request_json(self._client, "GET", self._url, headers=self._headers)

    async def write(
        self, instructions: str, facts: str, schema: dict[str, Any], images: Sequence[bytes] = ()
    ) -> Written:
        """Ask for JSON in a fixed shape, keeping instructions apart from the facts."""
        parts: list[dict[str, Any]] = [{"text": facts}]
        for image in images:
            data = base64.b64encode(image).decode()
            parts.append({"inline_data": {"mime_type": "image/jpeg", "data": data}})
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}:generateContent",
            headers=self._headers,
            json={
                "system_instruction": {"parts": [{"text": instructions}]},
                "contents": [{"role": "user", "parts": parts}],
                "generationConfig": {
                    "responseMimeType": "application/json",
                    "responseSchema": schema,
                    "temperature": 0.4,
                    **self._more,
                },
            },
        )
        try:
            text = "".join(p.get("text", "") for p in body["candidates"][0]["content"]["parts"])
            answer = json.loads(text)
        except (KeyError, IndexError, TypeError, ValueError) as error:
            raise ProviderRejected("The AI gave no usable answer") from error
        if not isinstance(answer, dict):
            raise ProviderRejected("The AI gave no usable answer")
        used = body.get("usageMetadata", {})
        tokens_in = int(used.get("promptTokenCount", 0))
        # Thinking is billed as output but counted separately.
        tokens_out = int(used.get("candidatesTokenCount", 0) + used.get("thoughtsTokenCount", 0))
        cost = round(tokens_in * self._prices[0] + tokens_out * self._prices[1])
        return Written(answer, self.model, tokens_in, tokens_out, cost)
