# RoamCut. Author: Ajay Reddy Gopu
"""Film makers."""

import asyncio
import tempfile
from pathlib import Path

from roamcut_api.providers.ffmpeg import FONT, Ffmpeg
from roamcut_api.providers.ports import FilmPlan, LoadFile, Made, Shot
from roamcut_api.shared.errors import ProviderRejected

FRAMES = 30


class FfmpegFilms(Ffmpeg):
    """Joins clips and photos, one scene at a time so memory stays small."""

    async def make(self, plan: FilmPlan, load: LoadFile) -> Made:
        """Make every scene in the same shape, then join them and mix the music."""
        with tempfile.TemporaryDirectory() as name:
            folder = Path(name)
            parts = []
            for i, shot in enumerate(plan.shots):
                source = folder / f"source-{i}"
                await asyncio.to_thread(source.write_bytes, await load(shot.key))
                parts.append(await self._scene(folder, i, shot, source, plan))
                source.unlink()
            result = await self._join(folder, parts, plan)
            seconds = await self._length(result)
            return Made(await asyncio.to_thread(result.read_bytes), round(seconds, 2))

    async def _scene(self, folder: Path, i: int, shot: Shot, source: Path, plan: FilmPlan) -> Path:
        """Turn one clip or photo into a finished scene, with its voice and captions."""
        length = f"{shot.seconds:.3f}"
        has_sound = False
        if shot.photo:
            inputs = ["-i", str(source)]
        else:
            if shot.start >= await self._length(source):
                raise ProviderRejected(f"Scene {i + 1} starts after its clip ends")
            has_sound = shot.keep_sound and await self._has_sound(source)
            inputs = ["-ss", f"{shot.start:.3f}", "-t", f"{shot.shown:.3f}", "-i", str(source)]
        inputs += ["-f", "lavfi", "-t", length, "-i", "anullsrc=r=48000:cl=stereo"]
        if shot.voice:
            voice = folder / f"voice-{i}.wav"
            await asyncio.to_thread(voice.write_bytes, shot.voice)
            inputs += ["-i", str(voice)]

        picture = await self._picture(shot, source, plan)
        for n, words in enumerate(shot.captions):
            # A file, not an argument, so no caption can add FFmpeg commands.
            file = folder / f"words-{i}-{n}.txt"
            file.write_text(words.text, encoding="utf-8")
            picture += (
                f",drawtext=fontfile={FONT}:textfile={file}:expansion=none:fontcolor=white"
                f":fontsize={round(min(plan.width, plan.height) / 19)}:line_spacing=8:text_align=C"
                ":borderw=0:box=1:boxcolor=0x2a1d17@0.78:boxborderw=16"
                f":x=(w-text_w)/2:y=h*{0.76 if plan.height > plan.width else 0.86}-text_h"
                f":enable='between(t,{words.start},{words.end})'"
            )
        heard = ["[1:a]"]
        sound = ""
        if has_sound:
            level = 0.16 if shot.voice else 1
            sound += f"[0:a:0]aresample=48000,volume={level}[own];"
            heard.append("[own]")
        if shot.voice:
            sound += "[2:a]aresample=48000,volume=1.3[voice];"
            heard.append("[voice]")
        sound += f"{''.join(heard)}amix=inputs={len(heard)}:duration=first:normalize=0,"
        sound += "aformat=sample_fmts=s16:sample_rates=48000:channel_layouts=stereo[a]"

        part = folder / f"part-{i:03d}.mkv"
        # fmt: off
        await self._run(
            self._ffmpeg, "-v", "error", "-nostdin", "-y", "-protocol_whitelist", "file",
            *inputs, "-filter_complex", f"[0:v:0]{picture}[v];{sound}",
            "-map", "[v]", "-map", "[a]", "-t", length,
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
            "-maxrate", plan.bitrate, "-bufsize", plan.bitrate, "-profile:v", "high",
            "-g", str(FRAMES * 2), "-c:a", "pcm_s16le", "-map_metadata", "-1",
            "-map_chapters", "-1", str(part),
        )
        # fmt: on
        return part

    async def _picture(self, shot: Shot, source: Path, plan: FilmPlan) -> str:
        """Fit a picture to the film. One of the other shape gets a soft blurred surround."""
        size = f"{plan.width}:{plan.height}"
        wide, high = await self._shape(source)
        cover = f"scale={size}:force_original_aspect_ratio=increase:flags=bicubic,crop={size}"
        if (wide > high) != (plan.width > plan.height) and wide != high:
            small = f"{plan.width // 8 * 2}:{plan.height // 8 * 2}"
            fit = (
                f"split[back][front];[back]scale={small}:force_original_aspect_ratio=increase,"
                f"crop={small},boxblur=12:2,eq=brightness=-0.08,scale={size}[soft];"
                f"[front]scale={size}:force_original_aspect_ratio=decrease[sharp];"
                "[soft][sharp]overlay=(W-w)/2:(H-h)/2"
            )
        else:
            fit = cover
        if shot.photo:
            frames = round(shot.seconds * FRAMES)
            # Twice the size first, so the slow zoom moves by less than a pixel.
            zoom = (
                f"scale={plan.width * 2}:-2,zoompan=z='1+0.07*on/{frames}':d={frames}"
                f":x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s={plan.width}x{plan.height}:fps={FRAMES}"
            )
            return f"{fit},{zoom},setsar=1,format=yuv420p"
        # A clip that ends before its words do holds its last frame.
        hold = f"tpad=stop_mode=clone:stop_duration={max(shot.seconds - shot.shown, 0) + 1:.3f}"
        return f"fps={FRAMES},{fit},{hold},setsar=1,format=yuv420p"

    async def _shape(self, source: Path) -> tuple[int, int]:
        """Read a picture's shape as people see it, because phones store video sideways."""
        report = await self._probe(
            source, "v:0", "stream=width,height:stream_side_data=rotation:stream_tags=rotate"
        )
        try:
            [stream, *_] = report["streams"]
            wide, high = int(stream["width"]), int(stream["height"])
        except (KeyError, ValueError) as error:
            raise ProviderRejected("That file could not be read as a video") from error
        turned = [
            side["rotation"] for side in stream.get("side_data_list", []) if "rotation" in side
        ]
        turn = int(turned[0]) if turned else int(stream.get("tags", {}).get("rotate", 0))
        return (high, wide) if turn % 180 else (wide, high)

    async def _join(self, folder: Path, parts: list[Path], plan: FilmPlan) -> Path:
        """Join the scenes, add the music and even out the loudness."""
        result, scenes = folder / "film.mp4", folder / "scenes.txt"
        scenes.write_text("".join(f"file '{part.name}'\n" for part in parts), encoding="utf-8")
        total = min(sum(shot.seconds for shot in plan.shots), plan.stop_after or float("inf"))
        fade = min(0.8, total / 4)
        music: tuple[str, ...] = ()
        mix = "[0:a]anull"
        if plan.beat:
            beat = folder / "beat.wav"
            await asyncio.to_thread(beat.write_bytes, plan.beat)
            music = ("-stream_loop", "-1", "-i", str(beat))
            spoken = any(shot.voice for shot in plan.shots)
            mix = f"[1:a]aresample=48000,volume={0.16 if spoken else 0.5}[m];"
            mix += "[0:a][m]amix=inputs=2:duration=first:normalize=0"
        # -14 is the loudness that YouTube and Instagram play at.
        mix += ",loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000"
        mix += f",afade=t=out:st={total - fade:.3f}:d={fade:.3f}[a]"
        # The opening seconds can stop between key frames, so they are encoded again.
        video = ("libx264", "-preset", "veryfast", "-crf", "26") if plan.stop_after else ("copy",)
        # fmt: off
        await self._run(
            self._ffmpeg, "-v", "error", "-nostdin", "-y", "-protocol_whitelist", "file",
            "-f", "concat", "-safe", "0", "-i", str(scenes), *music,
            "-filter_complex", mix, "-map", "0:v:0", "-map", "[a]",
            "-c:v", *video, "-c:a", "aac", "-b:a", "160k", "-t", f"{total:.3f}",
            "-movflags", "+faststart", "-map_metadata", "-1", str(result),
        )
        # fmt: on
        return result
