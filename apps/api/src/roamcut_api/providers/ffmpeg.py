# RoamCut. Author: Ajay Reddy Gopu
"""Running FFmpeg safely. Shared by everything that edits video."""

import asyncio
import json
from pathlib import Path
from typing import Any

import httpx

from roamcut_api.providers.ports import Settings
from roamcut_api.shared.errors import ProviderNotReady, ProviderRejected

FONT = Path(__file__).parent.parent / "assets" / "InstrumentSans_600SemiBold.ttf"


class Ffmpeg:
    """FFmpeg on our own server. Its phone version is no longer maintained."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._ffmpeg = settings.values["ffmpeg"]
        self._ffprobe = settings.values["ffprobe"]
        self._seconds_allowed = float(settings.values["timeout_seconds"])

    async def check(self) -> None:
        """Ask FFmpeg for its version."""
        await self._run(self._ffmpeg, "-version")

    async def _probe(self, source: Path, streams: str, what: str) -> dict[str, Any]:
        """Ask for details of a file. Only local files may be opened."""
        # fmt: off
        report = await self._run(
            self._ffprobe, "-v", "error", "-protocol_whitelist", "file", "-select_streams", streams,
            "-show_entries", what, "-of", "json", str(source),
        )
        # fmt: on
        found: dict[str, Any] = json.loads(report)
        return found

    async def _has_sound(self, source: Path) -> bool:
        """Say whether a clip has any sound to keep."""
        return bool((await self._probe(source, "a", "stream=index")).get("streams"))

    async def _length(self, source: Path) -> float:
        """Read a file's length, which also proves it is a video."""
        report = await self._probe(source, "v:0", "stream=codec_type:format=duration")
        try:
            report["streams"][0]
            return float(report["format"]["duration"])
        except (KeyError, IndexError, ValueError) as error:
            raise ProviderRejected("That file is not a video") from error

    async def _run(self, *command: str) -> bytes:
        """Run one program without a shell, stopping it if it takes too long."""
        try:
            process = await asyncio.create_subprocess_exec(
                *command,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
            )
        except FileNotFoundError as error:
            raise ProviderNotReady("FFmpeg is not installed on the server") from error
        try:
            output, _ = await asyncio.wait_for(process.communicate(), self._seconds_allowed)
        except TimeoutError as error:
            process.kill()
            await process.wait()
            raise ProviderRejected("The clip took too long to edit") from error
        except asyncio.CancelledError:
            # The server is stopping, so do not leave FFmpeg running behind it.
            process.kill()
            raise
        if process.returncode:
            raise ProviderRejected("That file could not be read as a video")
        return output
