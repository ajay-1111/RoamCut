# RoamCut. Author: Ajay Reddy Gopu
"""AI writers."""

import base64
import json
from typing import Any

import httpx

from roamcut_api.providers.ports import Settings
from roamcut_api.shared.errors import ProviderRejected
from roamcut_api.shared.tools import SharedTools


class GeminiAI:
    """Google Gemini. The model is a setting, so changing it needs no code."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self.model: str = settings.values["model"]
        self._url = f"{settings.values['base_url']}/v1beta/models/{self.model}"
        self._headers = {"x-goog-api-key": settings.secrets["api_key"]}
        self._client = client

    async def check(self) -> None:
        """Read the model's details, which costs nothing."""
        await SharedTools.request_json(self._client, "GET", self._url, headers=self._headers)

    async def write(
        self, instructions: str, facts: str, schema: dict[str, Any], image_jpeg: bytes | None = None
    ) -> dict[str, Any]:
        """Ask for JSON in a fixed shape, keeping instructions apart from the facts."""
        parts: list[dict[str, Any]] = [{"text": facts}]
        if image_jpeg:
            data = base64.b64encode(image_jpeg).decode()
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
        return answer
