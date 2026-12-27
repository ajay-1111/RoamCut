# RoamCut. Author: Ajay Reddy Gopu
import json
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path

import pytest

from roamcut_api.core.bills import split_bill
from roamcut_api.core.payroll import Employee, draft_pay
from roamcut_api.core.payslip import make_payslip
from roamcut_api.core.wardrobe import Garment, pack
from roamcut_api.providers.files import sign_s3_url
from roamcut_api.providers.ports import DayForecast
from roamcut_api.shared.tools import SharedTools

CASES = Path(__file__).parents[3] / "packages" / "shared" / "split-cases.json"


@pytest.mark.parametrize("case", json.loads(CASES.read_text())["cases"])
def test_split_matches_the_cases_shared_with_the_app(case: dict) -> None:
    names = [f"p{n}" for n in range(case["people"])]
    shares = split_bill(case["total_minor"], Decimal(case["rate"]), names)
    assert [share.amount_minor for share in shares] == case["shares"]


def test_age_turns_on_the_birthday() -> None:
    born = date(2010, 6, 15)
    assert SharedTools.age_on(born, date(2026, 6, 14)) == 15
    assert SharedTools.age_on(born, date(2026, 6, 15)) == 16


def test_split_refuses_nobody() -> None:
    with pytest.raises(ValueError):
        SharedTools.split_minor(100, 0)


def test_signature_matches_the_example_in_the_aws_manual() -> None:
    url = sign_s3_url(
        "GET",
        "examplebucket.s3.amazonaws.com",
        "/test.txt",
        "us-east-1",
        "AKIAIOSFODNN7EXAMPLE",
        "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
        86400,
        datetime(2013, 5, 24, tzinfo=UTC),
    )
    assert url.endswith("aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404")


GARMENTS = [
    Garment("TOP", ["white"], 1, False, "tee"),
    Garment("TOP", ["blue"], 2, False, "shirt"),
    Garment("TOP", ["grey"], 4, False, "jumper"),
    Garment("BOTTOM", ["blue"], 3, False, "jeans"),
    Garment("OUTERWEAR", ["tan"], 4, False, "wool coat"),
    Garment("OUTERWEAR", ["brown"], 2, True, "rain jacket"),
    Garment("SHOES", ["white"], 2, False, "trainers"),
]


def test_packing_follows_the_weather_and_rotates_clothes() -> None:
    days = [
        DayForecast("fri", 18, 26, 0),
        DayForecast("sat", 18, 26, 0),
        DayForecast("sun", 12, 18, 80),
        DayForecast("mon", 3, 8, 10),
    ]
    friday, saturday, sunday, monday = pack(GARMENTS, days)
    assert friday.item_ids[0] == "tee"
    assert saturday.item_ids[0] == "shirt"
    assert "rain jacket" in sunday.item_ids
    assert {"jumper", "wool coat"} <= set(monday.item_ids)
    assert all(not day.missing for day in (friday, saturday, sunday, monday))


def test_packing_says_what_is_missing() -> None:
    [day] = pack([], [DayForecast("fri", 5, 9, 90)])
    assert day.missing == ["a top", "bottoms", "a waterproof", "shoes"]


UK = {
    "tax_year": "2026-27",
    "allowance_minor": 1257000,
    "bands": [[3770000, 20], [11257000, 40], [None, 45]],
    "ni_monthly": [104800, 418900],
    "ni_percent": [8, 2],
}
RULES = {
    "overtime_multiplier": 1.5,
    "weekly_hours": 37.5,
    "paid_kinds": ["REGULAR", "PTO"],
    "uk": UK,
}
MARCH = (date(2027, 3, 1), date(2027, 3, 31))


def someone(**changes: object) -> Employee:
    """A salaried person on £36,000, unless told otherwise."""
    details = {
        "salaried": True,
        "annual_minor": 3_600_000,
        "hourly_minor": 0,
        "currency": "GBP",
        "tax_code": "1257L",
        "started_on": date(2026, 1, 1),
        "ended_on": None,
    }
    return Employee(**{**details, **changes})  # type: ignore[arg-type]


def test_a_monthly_salary() -> None:
    pay = draft_pay(someone(), {}, RULES, *MARCH)
    # £3,000.00, less £1,048.25 free of tax, is £1,951 taxed at 20%.
    assert (pay.base_minor, pay.tax_minor) == (300_000, 39_020)
    # 8% of £3,000 less £1,048.
    assert pay.insurance_minor == 15_616


def test_higher_bands() -> None:
    pay = draft_pay(someone(annual_minor=9_600_000), {}, RULES, *MARCH)
    # £6,951 taxable: £3,141.67 at 20% and the rest at 40%.
    assert pay.tax_minor == round(314_166.6667 * 0.2 + (695_100 - 314_166.6667) * 0.4)
    assert pay.insurance_minor == round((418_900 - 104_800) * 0.08 + (800_000 - 418_900) * 0.02)


def test_hourly_pay_overtime_and_sickness() -> None:
    minutes = {"REGULAR": 90 * 60, "PTO": 8 * 60, "OVERTIME": 120, "SICK": 480}
    pay = draft_pay(someone(salaried=False, hourly_minor=1500), minutes, RULES, *MARCH)
    assert (pay.base_minor, pay.overtime_minor) == (147_000, 4_500)
    assert any("Sick hours" in note for note in pay.working["notes"])


def test_joiners_part_months_and_unusual_tax_codes() -> None:
    joined = draft_pay(someone(started_on=date(2027, 3, 17)), {}, RULES, *MARCH)
    assert joined.base_minor == round(300_000 * 15 / 31)
    fortnight = draft_pay(someone(), {}, RULES, date(2027, 3, 1), date(2027, 3, 14))
    assert fortnight.base_minor == round(3_600_000 * 14 / 365)
    assert (fortnight.tax_minor, fortnight.insurance_minor) == (0, 0)
    scottish = draft_pay(someone(tax_code="S1257L"), {}, RULES, *MARCH)
    assert scottish.tax_minor == 0
    assert any("by hand" in note for note in scottish.working["notes"])
    assert draft_pay(someone(tax_code="BR"), {}, RULES, *MARCH).tax_minor == 60_000


def test_a_payslip_is_a_one_page_pdf() -> None:
    slip = {
        "period_start": "2027-03-01",
        "period_end": "2027-03-31",
        "pay_date": "2027-03-31",
        "currency": "GBP",
        "base_pay_minor": 300_000,
        "overtime_minor": 0,
        "bonus_minor": 0,
        "income_tax_minor": 39_020,
        "social_insurance_minor": 15_616,
        "pension_minor": 0,
        "student_loan_minor": 0,
        "other_deductions_minor": 0,
        "gross_minor": 300_000,
        "deductions_minor": 54_636,
        "net_minor": 245_364,
    }
    person = {
        "full_name": "Zoë Łuk",
        "job_title": "Lead",
        "employee_number": "E1",
        "tax_code": None,
    }
    pdf = make_payslip(slip, person)
    assert pdf.startswith(b"%PDF")
    assert pdf.count(b"/Type /Page\n") == 1
