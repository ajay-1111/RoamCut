# RoamCut. Author: Ajay Reddy Gopu
"""Phone notifications."""

import httpx

from roamcut_api.providers.ports import Settings
from roamcut_api.shared.errors import ProviderRejected
from roamcut_api.shared.tools import SharedTools


class ExpoPush:
    """Expo's push service, which reaches both Apple and Android phones."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        token = settings.secrets.get("access_token")
        self._headers = {"Authorization": f"Bearer {token}"} if token else {}
        self._client = client

    async def check(self) -> None:
        """Ask about no receipts, which proves the service answers without sending anything."""
        await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/--/api/v2/push/getReceipts",
            headers=self._headers,
            json={"ids": []},
        )

    async def send(self, tokens: list[str], title: str, body: str) -> list[str]:
        """Send to every phone a person uses and report the ones that have gone."""
        answer = await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/--/api/v2/push/send",
            headers=self._headers,
            json=[
                {"to": token, "title": title, "body": body[:500], "sound": "default"}
                for token in tokens
            ],
        )
        tickets = answer["data"]
        gone = [
            token
            for token, ticket in zip(tokens, tickets, strict=True)
            if ticket.get("details", {}).get("error") == "DeviceNotRegistered"
        ]
        if not any(ticket["status"] == "ok" for ticket in tickets) and len(gone) < len(tokens):
            raise ProviderRejected("The push service refused the message")
        return gone
