# RoamCut. Author: Ajay Reddy Gopu
"""Edits real clips with FFmpeg, because a faked editor would prove nothing."""

import json
import shutil
import subprocess
from pathlib import Path

import httpx
import pytest

from roamcut_api.core.beats import make_beat
from roamcut_api.core.video import plan_cut
from roamcut_api.providers.ports import Cut
from roamcut_api.providers.registry import Registry
from roamcut_api.shared.errors import ProviderRejected

pytestmark = [
    pytest.mark.anyio,
    pytest.mark.skipif(not shutil.which("ffmpeg"), reason="FFmpeg is not installed"),
]


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def clip(tmp_path: Path) -> bytes:
    """A three-second clip with sound and a hidden location, like one from a phone."""
    out = tmp_path / "clip.mp4"
    source = ["-f", "lavfi", "-i", "testsrc=size=360x640:rate=15:duration=3"]
    sound = ["-f", "lavfi", "-i", "sine=duration=3"]
    hidden = ["-metadata", "location=+51.5000-000.1000/", "-movflags", "use_metadata_tags"]
    subprocess.run(
        ["ffmpeg", "-v", "error", *source, *sound, "-pix_fmt", "yuv420p", *hidden, str(out)],
        check=True,
    )
    return out.read_bytes()


def probe(video: bytes, tmp_path: Path) -> dict:
    """Read back what FFmpeg wrote."""
    file = tmp_path / "result.mp4"
    file.write_bytes(video)
    shown = ["-show_entries", "format=duration:format_tags:stream=codec_type", "-of", "json"]
    done = subprocess.run(
        ["ffprobe", "-v", "error", *shown, str(file)], check=True, capture_output=True
    )
    return json.loads(done.stdout)


@pytest.fixture
def editor():
    return Registry(httpx.AsyncClient(), env={}).build("video", "ffmpeg")


async def test_trim_caption_and_hidden_details(editor, clip: bytes, tmp_path: Path) -> None:
    assert b"+51.5000" in clip
    await editor.check()
    awkward = "It's 100% free: %{localtime} 'quotes' \\ , ; [a]"
    result = await editor.edit(clip, Cut(0.5, 1.5, awkward))
    report = probe(result, tmp_path)
    assert float(report["format"]["duration"]) == pytest.approx(1.5, abs=0.15)
    assert {s["codec_type"] for s in report["streams"]} == {"video", "audio"}
    assert b"51.5000" not in result
    assert await editor.seconds(result) == pytest.approx(1.5, abs=0.15)


@pytest.mark.parametrize("muted", [True, False])
async def test_a_beat_lasts_the_whole_clip(
    editor, clip: bytes, tmp_path: Path, muted: bool
) -> None:
    beat = make_beat("punchy", 120)
    result = await editor.edit(clip, Cut(0, 2.5, muted=muted, beat=beat))
    report = probe(result, tmp_path)
    assert float(report["format"]["duration"]) == pytest.approx(2.5, abs=0.15)
    assert {s["codec_type"] for s in report["streams"]} == {"video", "audio"}


async def test_a_beat_works_on_a_silent_clip(editor, clip: bytes, tmp_path: Path) -> None:
    silent = await editor.edit(clip, Cut(0, 2, muted=True))
    report = probe(await editor.edit(silent, Cut(0, 2, beat=make_beat("calm"))), tmp_path)
    assert {s["codec_type"] for s in report["streams"]} == {"video", "audio"}


async def test_mute(editor, clip: bytes, tmp_path: Path) -> None:
    report = probe(await editor.edit(clip, Cut(0, 1, muted=True)), tmp_path)
    assert [s["codec_type"] for s in report["streams"]] == ["video"]


async def test_files_that_are_not_clips(editor, clip: bytes) -> None:
    # A playlist could otherwise make FFmpeg open other addresses or files.
    for bad in (b"hello", b"#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n"):
        with pytest.raises(ProviderRejected):
            await editor.edit(bad, Cut(0, 1))
    with pytest.raises(ProviderRejected):
        await editor.edit(clip, Cut(30, 1))


async def test_cuts_end_on_a_whole_bar() -> None:
    assert plan_cut(0, 7, bpm=120).seconds == 6
    assert plan_cut(1, 2, bpm=60).seconds == 1
    assert plan_cut(0, 500).seconds == 60
    with pytest.raises(ValueError):
        plan_cut(3, 3.1)
