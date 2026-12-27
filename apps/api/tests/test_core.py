# RoamCut. Author: Ajay Reddy Gopu
import json
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path

import pytest

from roamcut_api.core.bills import split_bill
from roamcut_api.providers.files import sign_s3_url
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
