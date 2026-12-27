# RoamCut. Author: Ajay Reddy Gopu
"""Clip editors."""

import asyncio
import json
import tempfile
import textwrap
from pathlib import Path

import httpx

from roamcut_api.providers.ports import Cut, Settings
from roamcut_api.shared.errors import ProviderNotReady, ProviderRejected

FONT = Path(__file__).parent.parent / "assets" / "InstrumentSans_600SemiBold.ttf"


class FfmpegVideo:
    """FFmpeg on our own server. Its phone version is no longer maintained."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._ffmpeg = settings.values["ffmpeg"]
        self._ffprobe = settings.values["ffprobe"]
        self._seconds_allowed = float(settings.values["timeout_seconds"])
        self._widest = int(settings.values["max_width"])

    async def check(self) -> None:
        """Ask FFmpeg for its version."""
        await self._run(self._ffmpeg, "-version")

    async def seconds(self, video: bytes) -> float:
        """Measure a clip instead of trusting what the phone said."""
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "in"
            await asyncio.to_thread(source.write_bytes, video)
            return await self._length(source)

    async def edit(self, video: bytes, cut: Cut) -> bytes:
        """Trim, caption and re-encode, leaving out hidden details such as GPS."""
        with tempfile.TemporaryDirectory() as folder:
            source, result = Path(folder) / "in", Path(folder) / "out.mp4"
            await asyncio.to_thread(source.write_bytes, video)
            if cut.start >= await self._length(source):
                raise ProviderRejected("The clip is shorter than that")
            look = [f"scale='min({self._widest},iw)':-2"]
            if cut.caption:
                # A file, not an argument, so no caption can add FFmpeg commands.
                words = Path(folder) / "caption.txt"
                words.write_text(textwrap.fill(cut.caption, 26), encoding="utf-8")
                look.append(
                    f"drawtext=fontfile={FONT}:textfile={words}:expansion=none"
                    ":fontcolor=white:fontsize=h/24:line_spacing=10:text_align=C"
                    ":box=1:boxcolor=0x2e1f18@0.9:boxborderw=22:x=(w-text_w)/2:y=h*0.82-text_h"
                )
            loop: tuple[str, ...] = ()
            sound: tuple[str, ...] = ("-an",) if cut.muted else ("-map", "0:a:0?")
            if cut.beat:
                music = Path(folder) / "beat.wav"
                await asyncio.to_thread(music.write_bytes, cut.beat)
                loop = ("-stream_loop", "-1", "-i", str(music))
                sound = self._mix(cut, not cut.muted and await self._has_sound(source))
            # fmt: off
            await self._run(
                self._ffmpeg, "-v", "error", "-nostdin", "-y", "-protocol_whitelist", "file",
                "-ss", f"{cut.start:.3f}", "-i", str(source),
                *loop, "-map", "0:v:0", *sound,
                "-vf", ",".join(look), "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k",
                "-t", f"{cut.seconds:.3f}", "-movflags", "+faststart",
                "-map_metadata", "-1", "-map_chapters", "-1", str(result),
            )
            # fmt: on
            return await asyncio.to_thread(result.read_bytes)

    @staticmethod
    def _mix(cut: Cut, keep_voice: bool) -> tuple[str, ...]:
        """Play the beat, quietly under any voice, and fade it out at the end."""
        fade = min(0.6, cut.seconds / 4)
        ending = f"afade=t=out:st={cut.seconds - fade:.3f}:d={fade:.3f}"
        if not keep_voice:
            return ("-filter_complex", f"[1:a]volume=0.7,{ending}[a]", "-map", "[a]")
        both = "[0:a:0][m]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.95"
        return ("-filter_complex", f"[1:a]volume=0.28[m];{both},{ending}[a]", "-map", "[a]")

    async def _has_sound(self, source: Path) -> bool:
        """Say whether a clip has any sound to keep."""
        # fmt: off
        found = await self._run(
            self._ffprobe, "-v", "error", "-protocol_whitelist", "file", "-select_streams", "a",
            "-show_entries", "stream=index", "-of", "csv=p=0", str(source),
        )
        # fmt: on
        return bool(found.strip())

    async def _length(self, source: Path) -> float:
        """Read a file's length, which also proves it is a video."""
        # fmt: off
        report = json.loads(await self._run(
            self._ffprobe, "-v", "error", "-protocol_whitelist", "file", "-select_streams", "v:0",
            "-show_entries", "stream=codec_type:format=duration", "-of", "json", str(source),
        ))
        # fmt: on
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
        if process.returncode:
            raise ProviderRejected("That file could not be read as a video")
        return output
