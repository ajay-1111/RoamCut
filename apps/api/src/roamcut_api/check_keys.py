# RoamCut. Author: Ajay Reddy Gopu
"""Try every key we have been given, and say which ones work. Keys are never shown."""

import asyncio
import os
import sys

import httpx

from roamcut_api.providers.registry import Registry
from roamcut_api.shared.errors import ProviderError


async def check_keys(registry: Registry) -> tuple[list[str], bool]:
    """Test each option that has all its keys. Options that need no key are left out."""
    lines, well = [], True
    for name, job in registry.jobs.items():
        for option_name, option in job.options.items():
            needed = [key for part, key in option.secrets.items() if part != "url"]
            if not needed or not all(os.environ.get(key) for key in needed):
                continue
            try:
                await registry.build(name, option_name).check()
                lines.append(f"WORKS   {job.label}: {option.label}")
            except ProviderError as error:
                well = False
                lines.append(f"FAILED  {job.label}: {option.label}. {error}")
    return lines or ["No keys have been added yet."], well


async def main() -> int:
    """Print what was found. A key that fails also fails the run."""
    async with httpx.AsyncClient(timeout=30) as client:
        lines, well = await check_keys(Registry(client))
    print("\n".join(lines))  # noqa: T201 - printing is this program's job
    return 0 if well else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
