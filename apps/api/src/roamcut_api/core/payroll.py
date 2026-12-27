# RoamCut. Author: Ajay Reddy Gopu
"""Draft pay. Pure logic, driven by the rules in system_configs.

Tax and National Insurance are month-by-month estimates. They leave out earlier pay in
the tax year, pensions, student loans and National Insurance categories other than A, so
HR checks every draft against payroll software before issuing it.
"""

import re
from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal
from typing import Any

from roamcut_api.shared.tools import SharedTools


@dataclass(frozen=True)
class Employee:
    """The parts of an employee record that affect pay."""

    salaried: bool
    annual_minor: int
    hourly_minor: int
    currency: str
    tax_code: str | None
    started_on: date
    ended_on: date | None


@dataclass(frozen=True)
class Draft:
    """One person's draft pay, with the working behind it."""

    base_minor: int
    overtime_minor: int
    tax_minor: int
    insurance_minor: int
    working: dict[str, Any] = field(default_factory=dict)


def draft_pay(
    person: Employee, minutes: dict[str, int], rules: dict[str, Any], start: date, end: date
) -> Draft:
    """Work out gross pay from salary or approved hours, then estimate deductions."""
    notes: list[str] = []
    overtime_rate = Decimal(str(rules["overtime_multiplier"]))
    if person.salaried:
        base = _salary(person, start, end, notes)
        hourly = Decimal(person.annual_minor) / 52 / Decimal(str(rules["weekly_hours"]))
    else:
        hourly = Decimal(person.hourly_minor)
        paid = sum(minutes.get(kind, 0) for kind in rules["paid_kinds"])
        base = _pence(hourly * paid / 60)
        if minutes.get("SICK") and "SICK" not in rules["paid_kinds"]:
            notes.append("Sick hours are recorded but not paid here. Add sick pay by hand.")
    overtime = _pence(hourly * overtime_rate * minutes.get("OVERTIME", 0) / 60)
    tax, insurance = 0, 0
    uk = rules.get("uk")
    if uk and person.currency == "GBP" and SharedTools.is_whole_month(start, end):
        insurance = _insurance(base + overtime, uk)
        tax_due = _income_tax(base + overtime, person.tax_code, uk)
        if tax_due is None:
            notes.append(f"Tax code {person.tax_code or 'missing'} needs working out by hand.")
        else:
            tax = tax_due
        notes.append(f"Tax and National Insurance are {uk['tax_year']} estimates. Check them.")
    else:
        notes.append("Add tax and other deductions by hand.")
    return Draft(base, overtime, tax, insurance, {"minutes": minutes, "notes": notes})


def _salary(person: Employee, start: date, end: date, notes: list[str]) -> int:
    """Pay a twelfth for a full month, and share it by days for joiners and leavers."""
    if SharedTools.is_whole_month(start, end):
        full = Decimal(person.annual_minor) / 12
    else:
        full = Decimal(person.annual_minor) * ((end - start).days + 1) / 365
        notes.append("Not a full calendar month, so salary is shared by days in the year.")
    first = max(start, person.started_on)
    last = min(end, person.ended_on or end)
    days, employed = (end - start).days + 1, max((last - first).days + 1, 0)
    if employed < days:
        notes.append(f"Employed for {employed} of {days} days.")
    return _pence(full * employed / days)


def _insurance(gross_minor: int, uk: dict[str, Any]) -> int:
    """Estimate employee National Insurance for one month, category A."""
    lower, upper = uk["ni_monthly"]
    main, above = (Decimal(str(p)) / 100 for p in uk["ni_percent"])
    middle = max(min(gross_minor, upper) - lower, 0)
    return _pence(middle * main + max(gross_minor - upper, 0) * above)


def _income_tax(gross_minor: int, code: str | None, uk: dict[str, Any]) -> int | None:
    """Estimate one month's tax. None means the code needs a person to look at it."""
    match = re.fullmatch(r"(\d{1,4})L(?: ?(?:M1|W1|X))?", (code or "").strip().upper())
    if code and code.strip().upper() == "NT":
        return 0
    if code and code.strip().upper() == "BR":
        allowance = Decimal(0)
        bands: list[tuple[Decimal | None, Decimal]] = [(None, Decimal(uk["bands"][0][1]) / 100)]
    elif match:
        # 1257L means £12,579 a year free of tax: the number, then a 9.
        allowance = Decimal(int(match[1]) * 1000 + 900) / 12
        bands = [
            (None if top is None else Decimal(top) / 12, Decimal(str(percent)) / 100)
            for top, percent in uk["bands"]
        ]
    else:
        return None
    # HMRC taxes whole pounds only.
    left = (max(gross_minor - allowance, Decimal(0)) / 100).quantize(Decimal(1), ROUND_DOWN) * 100
    due, floor = Decimal(0), Decimal(0)
    for top, share in bands:
        due += max((left if top is None else min(left, top)) - floor, Decimal(0)) * share
        if top is None or left <= top:
            break
        floor = top
    return _pence(due)


def _pence(amount: Decimal) -> int:
    """Round to a whole penny."""
    return int(amount.quantize(Decimal(1), ROUND_HALF_UP))
