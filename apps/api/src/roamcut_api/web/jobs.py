# RoamCut. Author: Ajay Reddy Gopu
"""Work that nobody waits for: sending messages, deleting expired clips, raising alerts."""

import asyncio
from datetime import timedelta
from typing import Any

from roamcut_api.providers.ports import EmailPort, PushPort
from roamcut_api.shared.errors import ProviderError
from roamcut_api.shared.tools import SharedTools
from roamcut_api.web.services import Services, log

EVERY_SECONDS = 15
BATCH = 50


async def run_forever(services: Services) -> None:
    """Repeat the jobs. One failure is logged and the next round carries on."""
    while True:
        try:
            await services.refresh()
            await run_once(services)
        except ProviderError as error:
            log.warning("Background jobs will try again: %s", error)
        except Exception:
            log.exception("Background jobs hit a bug")
        await asyncio.sleep(EVERY_SECONDS)


async def run_once(services: Services) -> None:
    """Do every job once. Several servers may run this at the same time."""
    messages = await services.supabase.rpc(None, "claim_deliveries", {"batch": BATCH})
    await asyncio.gather(*(_deliver(services, message) for message in messages))
    await services.supabase.rpc(None, "purge_expired_checkins")
    await _delete_old_clips(services)
    await services.supabase.rpc(None, "raise_alerts")


async def _deliver(services: Services, message: dict[str, Any]) -> None:
    """Send one message and record the result. The database decides when to stop trying."""
    problem = None
    try:
        if message["channel"] == "email":
            await _email(services, message)
        elif message["tokens"]:
            await _push(services, message)
        else:
            problem = "no phone is registered"
    except ProviderError as error:
        problem = str(error)
    details = {"delivery": message["id"], "sent": problem is None, "problem": problem}
    await services.supabase.rpc(None, "finish_delivery", details)


async def _email(services: Services, message: dict[str, Any]) -> None:
    """Send an email with a line saying where to change settings."""
    text = f"{message['body']}\n\nOpen RoamCut to reply or confirm.\nRoamCut"

    async def send(sender: EmailPort) -> None:
        await sender.send(message["email"], message["title"], text)

    await services.registry.run("email", send)


async def _push(services: Services, message: dict[str, Any]) -> None:
    """Alert every phone the person uses, and forget phones that no longer have the app."""

    async def send(sender: PushPort) -> list[str]:
        return await sender.send(message["tokens"], message["title"], message["body"])

    for token in await services.registry.run("push", send):
        await services.supabase.remove(None, "push_tokens", token=f"eq.{token}")


async def _delete_old_clips(services: Services) -> None:
    """Delete map clips an hour after they expire, including any an earlier round missed."""
    before = SharedTools.now() - timedelta(hours=13)
    old = await services.supabase.read(
        None,
        "files",
        kind="eq.checkin",
        created_at=f"lt.{before.isoformat()}",
        select="key",
        limit="100",
    )
    for file in old:
        await services.drop_file(file["key"])
