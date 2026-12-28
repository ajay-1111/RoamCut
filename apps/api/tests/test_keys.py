# RoamCut. Author: Ajay Reddy Gopu
"""Checks that the key tester tells the truth and never shows a key."""

import httpx
import pytest

from roamcut_api.check_keys import check_keys
from roamcut_api.providers.registry import Registry


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.mark.anyio
@pytest.mark.parametrize(("status", "word"), [(200, "WORKS"), (403, "FAILED")])
async def test_keys_are_tried_and_never_shown(
    status: int, word: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status, json={"error": {"message": "secret-key is wrong"}})

    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    empty = Registry(client, env={})
    for job in empty.jobs.values():
        for option in job.options.values():
            for key in option.secrets.values():
                monkeypatch.delenv(key, raising=False)
    assert await check_keys(empty) == (["No keys have been added yet."], True)
    monkeypatch.setenv("GEMINI_API_KEY", "secret-key")
    lines, well = await check_keys(Registry(client, env={"GEMINI_API_KEY": "secret-key"}))
    assert well == (status == 200)
    assert lines
    assert all(line.startswith(word) for line in lines)
    assert "secret-key" not in "".join(lines)
