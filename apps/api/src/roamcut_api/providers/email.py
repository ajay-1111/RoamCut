# RoamCut. Author: Ajay Reddy Gopu
"""Email senders."""

import asyncio
import smtplib
import ssl
from email.message import EmailMessage

import httpx

from roamcut_api.providers.ports import Settings
from roamcut_api.shared.errors import ProviderRejected, ProviderUnavailable
from roamcut_api.shared.tools import SharedTools


class ResendEmail:
    """Resend."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._sender = settings.values["sender"]
        self._headers = {"Authorization": f"Bearer {settings.secrets['api_key']}"}
        self._client = client

    async def check(self) -> None:
        """List domains, which proves the key works without sending mail."""
        await SharedTools.request_json(
            self._client, "GET", f"{self._url}/domains", headers=self._headers
        )

    async def send(self, to: str, subject: str, text: str) -> None:
        """Send one plain message."""
        await SharedTools.request_json(
            self._client,
            "POST",
            f"{self._url}/emails",
            headers=self._headers,
            json={"from": self._sender, "to": [to], "subject": subject, "text": text},
        )


class SmtpEmail:
    """Any mail server that speaks SMTP with STARTTLS."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._secrets = settings.secrets
        self._port = int(settings.values["port"])
        self._sender = settings.values["sender"]

    async def check(self) -> None:
        """Sign in without sending anything."""
        await self._run(None)

    async def send(self, to: str, subject: str, text: str) -> None:
        """Send one plain message."""
        message = EmailMessage()
        message["From"], message["To"], message["Subject"] = self._sender, to, subject
        message.set_content(text)
        await self._run(message)

    async def _run(self, message: EmailMessage | None) -> None:
        """Use a thread, because Python's mail client would block every other request."""
        try:
            await asyncio.to_thread(self._deliver, message)
        except smtplib.SMTPResponseException as error:
            raise ProviderRejected(f"The mail server refused ({error.smtp_code})") from error
        except (OSError, smtplib.SMTPException) as error:
            raise ProviderUnavailable("The mail server could not be reached") from error

    def _deliver(self, message: EmailMessage | None) -> None:
        """Connect with encryption, sign in and hand over the message."""
        with smtplib.SMTP(self._secrets["host"], self._port, timeout=15) as server:
            server.starttls(context=ssl.create_default_context())
            server.login(self._secrets["username"], self._secrets["password"])
            if message:
                server.send_message(message)
