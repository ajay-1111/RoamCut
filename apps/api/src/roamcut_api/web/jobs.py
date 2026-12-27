# RoamCut. Author: Ajay Reddy Gopu
"""Work that nobody waits for: sending messages, deleting expired clips, raising alerts."""

import asyncio
from typing import Any

from roamcut_api.providers.ports import Channel, EmailPort, PaymentsPort, PushPort, SocialPort
from roamcut_api.shared.errors import ProviderError, ProviderRejected
from roamcut_api.web.routes.kit import NETWORKS, Network, save_channel
from roamcut_api.web.services import Services, log

EVERY_SECONDS = 15
BATCH = 50
# Few at a time, because Instagram limits how often it may be asked.
CHANNELS = 10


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
    await _delete_unused_files(services)
    await services.supabase.rpc(None, "raise_alerts")
    await _stop_replaced_plans(services)
    for network in NETWORKS:
        await _refresh_channels(services, network)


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


async def _refresh_channels(services: Services, network: Network) -> None:
    """Read linked channels again once a day. A channel that has closed is unlinked."""
    if not services.registry.is_ready(network):
        return
    due = await services.supabase.rpc(None, "claim_channels", {"kind": network, "batch": CHANNELS})
    if not due:
        return

    async def read(source: SocialPort) -> list[Channel]:
        return await source.read([(row["channel_id"], row["handle"]) for row in due])

    try:
        found = {channel.id: channel for channel in await services.registry.run(network, read)}
    except ProviderError as error:
        log.warning("%s counts will be checked again tomorrow: %s", network, error)
        return
    for row in due:
        await save_channel(services, row["user_id"], network, found.get(row["channel_id"]))


async def _stop_replaced_plans(services: Services) -> None:
    """End subscriptions that an upgrade replaced, so nobody pays for two plans."""
    for plan in await services.supabase.read(None, "ended_subscriptions", select="*"):
        provider: PaymentsPort = services.registry.build("payments", plan["provider"])
        try:
            await provider.cancel(plan["subscription_id"], at_once=True)
        except ProviderRejected as error:
            # The provider no longer has it, so there is nothing left to stop.
            log.warning("An old plan was already gone: %s", error)
        found = {"subscription_id": f"eq.{plan['subscription_id']}"}
        await services.supabase.remove(None, "ended_subscriptions", **found)


async def _delete_unused_files(services: Services) -> None:
    """Delete expired map clips and anything nobody kept, a hundred at a time."""
    for key in await services.supabase.rpc(None, "unused_files"):
        await services.drop_file(key)
