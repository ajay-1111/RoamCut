# RoamCut. Author: Ajay Reddy Gopu
"""What the business logic may ask of each job. Providers implement these; nothing
outside providers/ knows which company is behind them."""

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Protocol


@dataclass(frozen=True)
class Place:
    """A nearby place. `source` decides what may be stored: Google content may not be."""

    source: str
    source_id: str
    name: str
    latitude: float
    longitude: float


@dataclass(frozen=True)
class Fact:
    """A sourced statement, with the link needed to credit it."""

    title: str
    text: str
    url: str


@dataclass(frozen=True)
class Light:
    """Weather that matters for filming."""

    temperature_c: float
    cloud_percent: int
    rain_percent: int
    sunset: datetime


@dataclass(frozen=True)
class Charge:
    """A one-off payment to collect."""

    amount_minor: int
    currency: str
    description: str
    reference: str
    success_url: str
    cancel_url: str


@dataclass(frozen=True)
class PaymentPage:
    """Where to send the customer to pay."""

    provider: str
    provider_id: str
    url: str


@dataclass(frozen=True)
class Settings:
    """What a provider receives: its secrets, its settings and nothing else."""

    secrets: dict[str, str] = field(default_factory=dict, repr=False)
    values: dict[str, Any] = field(default_factory=dict)


class Provider(Protocol):
    """Every provider can prove that its connection works."""

    async def check(self) -> None:
        """Make one harmless call, raising ProviderError if it fails."""


class PaymentsPort(Provider, Protocol):
    """Collects money."""

    async def create_page(self, charge: Charge) -> PaymentPage:
        """Create a hosted payment page, so card details never reach RoamCut."""


class PlacesPort(Provider, Protocol):
    """Finds places."""

    async def nearby(self, latitude: float, longitude: float, radius_m: int) -> list[Place]:
        """List places around a point, nearest or most relevant first."""


class FactsPort(Provider, Protocol):
    """Finds sourced facts."""

    async def near(self, latitude: float, longitude: float, radius_m: int) -> list[Fact]:
        """List facts about things around a point."""


class WeatherPort(Provider, Protocol):
    """Reads the forecast."""

    async def light(self, latitude: float, longitude: float) -> Light:
        """Return the current light and today's sunset."""


class AiPort(Provider, Protocol):
    """Writes structured text."""

    model: str

    async def write(
        self, instructions: str, facts: str, schema: dict[str, Any], image_jpeg: bytes | None = None
    ) -> dict[str, Any]:
        """Answer from the given facts, in the shape of the JSON schema."""


class FilesPort(Provider, Protocol):
    """Stores private files."""

    async def download_url(self, key: str, seconds: int) -> str:
        """Return a link to a private file that stops working after `seconds`."""


class EmailPort(Provider, Protocol):
    """Sends email."""

    async def send(self, to: str, subject: str, text: str) -> None:
        """Send one plain message."""


class McpPort(Provider, Protocol):
    """Uses tools on an MCP server."""

    async def tools(self) -> list[str]:
        """List the names of the tools the server offers."""

    async def call(self, tool: str, arguments: dict[str, Any]) -> Any:
        """Run one tool and return its result."""
