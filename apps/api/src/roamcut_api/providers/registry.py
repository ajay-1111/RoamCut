# RoamCut. Author: Ajay Reddy Gopu
"""Turns configuration into working providers. The only place that knows which is active."""

import asyncio
import importlib
import logging
import os
import tomllib
from collections.abc import Awaitable, Callable, Mapping
from pathlib import Path
from typing import Any

import httpx
from pydantic import BaseModel, ConfigDict, Field

from roamcut_api.providers.ports import Settings
from roamcut_api.shared.errors import ProviderError, ProviderNotReady, ProviderUnavailable

log = logging.getLogger("roamcut")

CONFIG_FILE = Path(__file__).parent.parent / "config" / "providers.toml"


class Option(BaseModel):
    """One provider that can do a job."""

    model_config = ConfigDict(extra="forbid")
    label: str
    path: str = Field(alias="class")
    secrets: dict[str, str] = {}
    optional_secrets: bool | list[str] = False
    settings: dict[str, Any] = {}


class Job(BaseModel):
    """One job, the provider doing it and the alternatives."""

    model_config = ConfigDict(extra="forbid")
    label: str
    active: str
    backup: str | None = None
    enabled: bool
    auto_failover: bool
    options: dict[str, Option]
    # True where every option that has its keys is asked, and the answers are put together.
    together: bool = False


class Choice(BaseModel):
    """What an administrator may change while the app runs.

    Addresses, classes and secret names are left out on purpose: otherwise an
    administrator account could redirect a key to another server.
    """

    model_config = ConfigDict(extra="forbid")
    active: str | None = None
    backup: str | None = None
    enabled: bool | None = None


def load_jobs(file: Path = CONFIG_FILE) -> dict[str, Job]:
    """Read and validate the configuration, so mistakes surface at start-up."""
    raw = tomllib.loads(file.read_text(encoding="utf-8"))
    jobs = {name: Job.model_validate(job) for name, job in raw["jobs"].items()}
    for name, job in jobs.items():
        for chosen in filter(None, (job.active, job.backup)):
            if chosen not in job.options:
                raise ValueError(f"{name}: {chosen} is not listed under its options")
    return jobs


class Registry:
    """Hands out providers by job name."""

    def __init__(
        self,
        client: httpx.AsyncClient,
        jobs: dict[str, Job] | None = None,
        env: Mapping[str, str] = os.environ,
    ) -> None:
        self._base = jobs or load_jobs()
        self._client = client
        self._env = env
        self._choices: dict[str, Choice] = {}

    @property
    def jobs(self) -> dict[str, Job]:
        """Every job with the administrator's choices applied."""
        return {name: self._with_choice(name) for name in self._base}

    def apply(self, choices: Mapping[str, Any]) -> None:
        """Replace the administrator's choices, rejecting any that name an unknown provider."""
        checked = {name: self.validate(name, choice) for name, choice in choices.items()}
        self._choices = checked

    def validate(self, name: str, choice: Any) -> Choice:
        """Check one choice against the configuration."""
        if name not in self._base:
            raise ProviderNotReady(f"There is no job called {name}")
        parsed = Choice.model_validate(choice)
        for chosen in filter(None, (parsed.active, parsed.backup)):
            if chosen not in self._base[name].options:
                raise ProviderNotReady(f"{chosen} is not available for {name}")
        return parsed

    def has_keys(self, job: str, option: str) -> bool:
        """Say whether an option's secrets are present, without revealing them."""
        found = self._base[job].options[option]
        return not self._missing(found)

    def is_ready(self, job: str) -> bool:
        """Say whether a job is switched on and its provider has its keys."""
        found = self.jobs[job]
        if not found.enabled:
            return False
        if found.together:
            return any(self.has_keys(job, option) for option in found.options)
        return self.has_keys(job, self._chosen(job, found))

    def _chosen(self, job: str, found: Job) -> str:
        """Use the backup from the start where only that one has its keys."""
        spare = found.backup if found.auto_failover else None
        if spare and not self.has_keys(job, found.active) and self.has_keys(job, spare):
            return spare
        return found.active

    async def gather[T](self, job: str, work: Callable[[Any], Awaitable[list[T]]]) -> list[list[T]]:
        """Ask every option at once. One that has trouble is left out, unless they all do."""
        found = self.jobs[job]
        if not found.enabled:
            raise ProviderNotReady(f"{job} is switched off")
        ready = [option for option in found.options if self.has_keys(job, option)]
        answers = await asyncio.gather(
            *(work(self.build(job, option)) for option in ready), return_exceptions=True
        )
        good: list[list[T]] = []
        for option, answer in zip(ready, answers, strict=True):
            if isinstance(answer, ProviderError):
                log.warning("%s had trouble: %s", option, answer)
            elif isinstance(answer, BaseException):
                raise answer
            else:
                good.append(answer)
        if not good:
            raise ProviderUnavailable(f"None of the {found.label.lower()} services answered")
        return good

    def build(self, job: str, option: str) -> Any:
        """Create one provider with its own secrets and settings."""
        found = self._base[job].options.get(option)
        if found is None:
            raise ProviderNotReady(f"{option} is not available for {job}")
        if not self.has_keys(job, option):
            raise ProviderNotReady(f"{found.label} needs {', '.join(self._missing(found))}")
        module, _, name = found.path.partition(":")
        provider = getattr(importlib.import_module(f"roamcut_api.providers.{module}"), name)
        secrets = {key: self._env[var] for key, var in found.secrets.items() if self._env.get(var)}
        return provider(Settings(secrets=secrets, values=found.settings), self._client)

    def _missing(self, option: Option) -> list[str]:
        """List the environment variables an option still needs."""
        if option.optional_secrets is True:
            return []
        spare = option.optional_secrets or []
        return [
            variable
            for name, variable in option.secrets.items()
            if name not in spare and not self._env.get(variable)
        ]

    async def run[T](self, job: str, work: Callable[[Any], Awaitable[T]]) -> T:
        """Do some work with the active provider, using the backup only where that is safe."""
        found = self.jobs[job]
        if not found.enabled:
            raise ProviderNotReady(f"{job} is switched off")
        try:
            return await work(self.build(job, self._chosen(job, found)))
        except ProviderUnavailable:
            backup = found.backup
            if not (found.auto_failover and backup and self.has_keys(job, backup)):
                raise
            return await work(self.build(job, backup))

    def _with_choice(self, name: str) -> Job:
        """Lay one administrator choice over the configuration."""
        choice = self._choices.get(name, Choice())
        return self._base[name].model_copy(update=choice.model_dump(exclude_none=True))
