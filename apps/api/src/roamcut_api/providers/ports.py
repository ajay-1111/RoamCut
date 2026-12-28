# RoamCut. Author: Ajay Reddy Gopu
"""What the business logic may ask of each job. Providers implement these; nothing
outside providers/ knows which company is behind them."""

from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from typing import Any, Literal, Protocol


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
    latitude: float | None = None
    longitude: float | None = None
    # Who published it, for the top of a paper cutting. Without one, it is never shown as a quote.
    publisher: str = ""


@dataclass(frozen=True)
class Picture:
    """A photo that anyone may use, even to earn money. `credit` is empty if none is needed."""

    title: str
    about: str
    page: str
    # A large copy for the film, and a small one for looking at.
    url: str
    small_url: str
    credit: str = ""
    # In pixels, so that the sharpest can be chosen.
    width: int = 0
    height: int = 0


@dataclass(frozen=True)
class Look:
    """What a clip or photo shows: a few small JPEG frames, and when each one appears."""

    # A photo lasts no time.
    seconds: float
    frames: tuple[tuple[float, bytes], ...] = field(repr=False)


@dataclass(frozen=True)
class City:
    """A town or city someone may travel to."""

    name: str
    country: str
    latitude: float
    longitude: float


@dataclass(frozen=True)
class DayForecast:
    """One day's weather, for choosing clothes."""

    day: str
    low_c: float
    high_c: float
    rain_percent: int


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
    # A plan renews this often, at this price. The first payment can be lower.
    renews: Literal["month", "year"] | None = None
    renews_minor: int = 0
    # The account that receives the money, and the part RoamCut keeps.
    pay_to: str | None = None
    fee_minor: int = 0
    # Close the page early when something is being held, such as a place in a queue.
    minutes_open: int | None = None


@dataclass(frozen=True)
class PaymentPage:
    """Where to send the customer to pay."""

    provider: str
    provider_id: str
    url: str


@dataclass(frozen=True)
class PaymentEvent:
    """Something a payment provider told us, in RoamCut's own words."""

    kind: Literal["paid", "renewed", "ended", "refunded"]
    reference: str | None = None
    subscription: str | None = None
    invoice: str | None = None
    amount_minor: int = 0
    currency: str = "GBP"


@dataclass(frozen=True)
class Channel:
    """A creator's public channel. `followers` is None when the owner hides it."""

    id: str
    handle: str
    title: str
    about: str
    followers: int | None


@dataclass(frozen=True)
class Written:
    """An AI answer and what it cost, in millionths of a US dollar."""

    data: dict[str, Any]
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    cost_micros: int = 0


@dataclass(frozen=True)
class Cut:
    """How to edit a clip. Times are in seconds."""

    start: float
    seconds: float
    caption: str | None = None
    muted: bool = False
    # A WAV loop to play underneath, repeated for as long as the clip lasts.
    beat: bytes | None = field(default=None, repr=False)


@dataclass(frozen=True)
class Voice:
    """Someone who can read a script aloud."""

    id: str
    name: str
    about: str
    language: str


@dataclass(frozen=True)
class Spoken:
    """A recording and what it cost, in millionths of a US dollar."""

    audio: bytes = field(repr=False)
    letters: int = 0
    cost_micros: int = 0


@dataclass(frozen=True)
class Words:
    """A caption and when it shows, in seconds from the start of its scene."""

    text: str
    start: float
    end: float


@dataclass(frozen=True)
class Quote:
    """Words copied exactly from a source, with what comes before and after them there."""

    text: str
    highlight: str
    publisher: str
    title: str
    before: str = ""
    after: str = ""


@dataclass(frozen=True)
class Extra:
    """Another photo in the same scene. `cut` cuts its subject out of the paper."""

    key: str
    cut: bool = False
    focus: float = 0.5
    credit: str = ""


@dataclass(frozen=True)
class Shot:
    """One scene, ready to be made. `shown` is how much of a clip is used."""

    key: str
    photo: bool
    start: float
    shown: float
    seconds: float
    keep_sound: bool = True
    voice: bytes | None = field(default=None, repr=False)
    captions: tuple[Words, ...] = ()
    # Fill the frame, keeping `focus` in view: 0 is the left edge and 1 the right.
    fill: bool = False
    focus: float = 0.5
    # Large words at the start, and the name of whoever took the picture.
    headline: str = ""
    credit: str = ""
    # For styled films: more photos, a rubber stamp such as a year, and a spot to circle.
    cut: bool = False
    extras: tuple[Extra, ...] = ()
    stamp: str = ""
    # One more detail, typed on a scrap of paper.
    note: str = ""
    # A paragraph on paper, with the part to run a highlighter over.
    quote: Quote | None = None
    circle: tuple[float, float] | None = None


@dataclass(frozen=True)
class FilmPlan:
    """A film, ready to be made. `stop_after` makes only its opening seconds."""

    width: int
    height: int
    shots: tuple[Shot, ...]
    bitrate: str = "6M"
    beat: bytes | None = field(default=None, repr=False)
    # The style to make it in, and how it opens. Without a style, pictures simply fill the frame.
    look: str | None = None
    opening: Literal["slam", "flash", "drop"] = "drop"
    stop_after: float | None = None


@dataclass(frozen=True)
class Made:
    """A finished film."""

    video: bytes = field(repr=False)
    seconds: float


type LoadFile = Callable[[str], Awaitable[bytes]]
# Given a picture and where to look, returns a mask of its subject.
type FindSubject = Callable[[Any, float], Awaitable[Any | None]]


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

    async def read_event(self, headers: Mapping[str, str], body: bytes) -> PaymentEvent | None:
        """Check a webhook really came from the provider, then translate it."""

    async def cancel(self, subscription: str, at_once: bool = False) -> None:
        """Stop a plan from renewing, or end it now because another replaced it."""

    async def open_payout_account(self) -> str:
        """Create an account that can receive money, and return its ID."""

    async def payout_form(self, account: str, return_url: str) -> str:
        """Return a page where the person proves who they are and adds a bank account."""

    async def payout_ready(self, account: str) -> bool:
        """Say whether an account can receive money yet."""


class PlacesPort(Provider, Protocol):
    """Finds places."""

    async def nearby(self, latitude: float, longitude: float, radius_m: int) -> list[Place]:
        """List places around a point, nearest or most relevant first."""

    async def search(self, words: str) -> list[Place]:
        """Find places by name."""

    async def find(self, source_id: str) -> Place | None:
        """Read one place again, so a name typed by an app is never trusted."""


class FactsPort(Provider, Protocol):
    """Finds sourced facts."""

    async def near(self, latitude: float, longitude: float, radius_m: int) -> list[Fact]:
        """List facts about things around a point."""

    async def about(self, topic: str) -> list[Fact]:
        """List facts about a topic, for creators who are not filming a place."""

    async def article(self, topic: str) -> Fact | None:
        """Read much more about the one thing that best matches a topic."""


class StudiesPort(Provider, Protocol):
    """Finds published research."""

    async def find(self, topic: str, count: int) -> list[Fact]:
        """List studies about a topic, most relevant first."""


class PicturesPort(Provider, Protocol):
    """Finds photos that may be used for free, even to earn money."""

    async def find(self, words: str, count: int) -> list[Picture]:
        """List photos, best match first."""

    async def near(self, latitude: float, longitude: float, count: int) -> list[Picture]:
        """List photos taken around a point, nearest first. Empty where a library cannot say."""

    def owns(self, url: str) -> bool:
        """Say whether a picture came from here."""

    async def fetch(self, url: str) -> bytes:
        """Download one of them as a JPEG."""


class WeatherPort(Provider, Protocol):
    """Reads the forecast."""

    async def light(self, latitude: float, longitude: float) -> Light:
        """Return the current light and today's sunset."""

    async def days(
        self, latitude: float, longitude: float, start: str, end: str
    ) -> list[DayForecast]:
        """Return the forecast for each day between two dates."""


class CitiesPort(Provider, Protocol):
    """Finds towns and cities."""

    async def find(self, name: str) -> list[City]:
        """List matching places, most likely first."""


class RatesPort(Provider, Protocol):
    """Reads exchange rates."""

    async def rate(self, base: str, quote: str) -> Decimal:
        """Return how much of `quote` one unit of `base` buys."""


class SocialPort(Provider, Protocol):
    """Reads creators' public channel numbers."""

    async def find(self, name: str) -> Channel | None:
        """Read a channel by its public name."""

    async def read(self, known: list[tuple[str, str]]) -> list[Channel]:
        """Read channels again from their (ID, name), leaving out any that have closed."""


class PushPort(Provider, Protocol):
    """Sends messages to phones."""

    async def send(self, tokens: list[str], title: str, body: str) -> list[str]:
        """Send one message and return any tokens that no longer work."""


class VideoPort(Provider, Protocol):
    """Edits clips."""

    async def edit(self, video: bytes, cut: Cut) -> bytes:
        """Trim and caption a clip, removing hidden details such as its location."""

    async def seconds(self, video: bytes) -> float:
        """Measure a clip."""

    async def look(self, file: bytes, photo: bool) -> Look:
        """Take small pictures of a clip or photo, so that AI can see what it shows."""


class FilmPort(Provider, Protocol):
    """Makes films from several clips and photos."""

    async def make(
        self, plan: FilmPlan, load: LoadFile, subject: FindSubject | None = None
    ) -> Made:
        """Make a film, fetching one file at a time."""

    async def cover(
        self,
        file: bytes,
        shot: Shot,
        width: int,
        height: int,
        look: str | None = None,
        subject: FindSubject | None = None,
        others: Sequence[bytes] = (),
    ) -> bytes:
        """Make a thumbnail from a shot's picture and headline."""


class CutoutPort(Provider, Protocol):
    """Finds the subject of a photo."""

    async def find(self, picture: Any, focus: float) -> Any | None:
        """Return a mask of the subject, or nothing when it is not clear."""


class VoicePort(Provider, Protocol):
    """Reads scripts aloud."""

    languages: dict[str, dict[str, str]]

    def voices(self) -> list[Voice]:
        """List every voice on offer."""

    async def speak(self, voice: str, text: str, direction: str = "") -> Spoken:
        """Read some words aloud as a WAV recording. `direction` says how, as to an actor."""


class AiPort(Provider, Protocol):
    """Writes structured text."""

    async def write(
        self, instructions: str, facts: str, schema: dict[str, Any], images: Sequence[bytes] = ()
    ) -> Written:
        """Answer from the given facts, in the shape of the JSON schema."""


class FilesPort(Provider, Protocol):
    """Stores private files."""

    async def download_url(self, key: str, seconds: int) -> str:
        """Return a link to a private file that stops working after `seconds`."""

    async def upload_url(self, key: str, seconds: int) -> str:
        """Return a link that accepts one file by PUT, so uploads skip our server."""

    async def read(self, key: str) -> bytes:
        """Fetch a file."""

    async def save(self, key: str, data: bytes, content_type: str) -> None:
        """Store a file."""

    async def delete(self, key: str) -> None:
        """Delete a file. A missing file is not an error."""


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
