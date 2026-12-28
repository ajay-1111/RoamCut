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

# Planning a whole film can take a model a minute or two.
AI_SECONDS = 180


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
            timeout=AI_SECONDS,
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


def plain_schema(schema: dict[str, Any]) -> dict[str, Any]:
    """Turn our schemas into standard JSON Schema, which allows nothing that is not listed."""
    made: dict[str, Any] = {"type": schema["type"].lower()}
    if "enum" in schema:
        made["enum"] = schema["enum"]
    if "items" in schema:
        made["items"] = plain_schema(schema["items"])
    if "properties" in schema:
        made["properties"] = {k: plain_schema(v) for k, v in schema["properties"].items()}
        made["required"] = schema.get("required", [])
        made["additionalProperties"] = False
    return made


class ClaudeAI:
    """Anthropic's Claude. The model is a setting, so changing it needs no code."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self.model: str = settings.values["model"]
        self._prices = (
            settings.values["usd_per_million_in"],
            settings.values["usd_per_million_out"],
        )
        self._url = settings.values["base_url"]
        self._headers = {
            "x-api-key": settings.secrets["api_key"],
            "anthropic-version": "2023-06-01",
        }
        self._client = client

    async def check(self) -> None:
        """Read the model's details, which costs nothing."""
        url = f"{self._url}/v1/models/{self.model}"
        await SharedTools.request_json(self._client, "GET", url, headers=self._headers)

    async def write(
        self, instructions: str, facts: str, schema: dict[str, Any], images: Sequence[bytes] = ()
    ) -> Written:
        """Ask for JSON in a fixed shape, keeping instructions apart from the facts."""
        content: list[dict[str, Any]] = []
        for number, image in enumerate(images, start=1):
            data = base64.b64encode(image).decode()
            source = {"type": "base64", "media_type": "image/jpeg", "data": data}
            content += [
                {"type": "text", "text": f"Image {number}:"},
                {"type": "image", "source": source},
            ]
        content.append({"type": "text", "text": facts})
        shape = {"type": "json_schema", "schema": plain_schema(schema)}
        body = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/v1/messages",
            headers=self._headers,
            timeout=AI_SECONDS,
            json={
                "model": self.model,
                "max_tokens": 16_000,
                "system": instructions,
                "messages": [{"role": "user", "content": content}],
                "output_config": {"format": shape},
            },
        )
        try:
            # Any thinking comes in blocks of its own, before the answer.
            text = "".join(b["text"] for b in body["content"] if b["type"] == "text")
            answer = json.loads(text)
        except (KeyError, TypeError, ValueError) as error:
            raise ProviderRejected("The AI gave no usable answer") from error
        if not isinstance(answer, dict):
            raise ProviderRejected("The AI gave no usable answer")
        used = body.get("usage", {})
        tokens_in, tokens_out = int(used.get("input_tokens", 0)), int(used.get("output_tokens", 0))
        cost = round(tokens_in * self._prices[0] + tokens_out * self._prices[1])
        return Written(answer, self.model, tokens_in, tokens_out, cost)
