# RoamCut. Author: Ajay Reddy Gopu
"""Bill splitting. Pure logic: no web, database or provider."""

from dataclasses import dataclass
from decimal import Decimal

from roamcut_api.shared.tools import SharedTools


@dataclass(frozen=True)
class Share:
    """What one person owes."""

    name: str
    amount_minor: int


def split_bill(total_minor: int, rate: Decimal, names: list[str]) -> list[Share]:
    """Convert a bill, then share it equally. The payer is first and takes the odd pennies."""
    converted = SharedTools.convert_minor(total_minor, rate)
    amounts = SharedTools.split_minor(converted, len(names))
    return [Share(name, amount) for name, amount in zip(names, amounts, strict=True)]
