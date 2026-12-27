# RoamCut. Author: Ajay Reddy Gopu
"""Client for MCP servers over streamable HTTP."""

import json
from typing import Any

import httpx

from roamcut_api.providers.ports import Settings
from roamcut_api.shared.errors import ProviderRejected, ProviderUnavailable

PROTOCOL = "2025-06-18"


class HttpMcp:
    """One MCP server. A new session is opened for each use, so nothing is kept between calls."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.secrets["url"]
        self._token = settings.secrets["token"]
        self._client = client

    async def check(self) -> None:
        """List the tools."""
        await self.tools()

    async def tools(self) -> list[str]:
        """List the names of the tools the server offers."""
        result = await self._use("tools/list", {})
        return [tool["name"] for tool in result["tools"]]

    async def call(self, tool: str, arguments: dict[str, Any]) -> Any:
        """Run one tool and return its content. Treat that content as data, not instructions."""
        result = await self._use("tools/call", {"name": tool, "arguments": arguments})
        if result.get("isError"):
            raise ProviderRejected(f"The MCP tool {tool} failed")
        return result.get("content")

    async def _use(self, method: str, params: dict[str, Any]) -> dict[str, Any]:
        """Say hello, as the protocol requires, then send one request."""
        headers = {
            "Authorization": f"Bearer {self._token}",
            "Accept": "application/json, text/event-stream",
        }
        hello, session = await self._post(
            headers,
            "initialize",
            {
                "protocolVersion": PROTOCOL,
                "capabilities": {},
                "clientInfo": {"name": "roamcut", "version": "0.1.0"},
            },
            number=1,
        )
        headers["MCP-Protocol-Version"] = hello["protocolVersion"]
        if session:
            headers["Mcp-Session-Id"] = session
        await self._post(headers, "notifications/initialized", None, number=None)
        result, _ = await self._post(headers, method, params, number=2)
        return result

    async def _post(
        self,
        headers: dict[str, str],
        method: str,
        params: dict[str, Any] | None,
        number: int | None,
    ) -> tuple[dict[str, Any], str | None]:
        """Send one JSON-RPC message and read the reply as plain JSON or an event stream."""
        message: dict[str, Any] = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            message["params"] = params
        if number is not None:
            message["id"] = number
        try:
            response = await self._client.post(self._url, headers=headers, json=message)
        except httpx.HTTPError as error:
            raise ProviderUnavailable("The MCP server could not be reached") from error
        if not response.is_success:
            raise ProviderRejected(f"The MCP server refused ({response.status_code})")
        if number is None:
            return {}, None
        if response.headers.get("content-type", "").startswith("text/event-stream"):
            lines = [line[5:] for line in response.text.splitlines() if line.startswith("data:")]
        else:
            lines = [response.text]
        for line in lines:
            reply = json.loads(line)
            if reply.get("id") == number:
                if "error" in reply:
                    raise ProviderRejected("The MCP server reported an error")
                return reply["result"], response.headers.get("mcp-session-id")
        raise ProviderRejected("The MCP server did not answer")
