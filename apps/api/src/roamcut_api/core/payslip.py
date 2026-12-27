# RoamCut. Author: Ajay Reddy Gopu
"""The payslip PDF."""

from datetime import date
from pathlib import Path
from typing import Any

from fpdf import FPDF

from roamcut_api.shared.tools import SharedTools

FONTS = Path(__file__).parent.parent / "assets"
INK, MUTED, MOCHA = (46, 31, 24), (87, 72, 63), (107, 74, 54)
CREAM, LINE, WHITE = (247, 241, 233), (230, 220, 207), (255, 255, 255)
PAY = [("Basic pay", "base_pay_minor"), ("Overtime", "overtime_minor"), ("Bonus", "bonus_minor")]
TAKEN = [
    ("Income tax", "income_tax_minor"),
    ("National Insurance", "social_insurance_minor"),
    ("Pension", "pension_minor"),
    ("Student loan", "student_loan_minor"),
    ("Other", "other_deductions_minor"),
]


def make_payslip(slip: dict[str, Any], employee: dict[str, Any]) -> bytes:
    """Draw one A4 page. It never prints bank or National Insurance numbers."""
    page = FPDF(format="A4", unit="mm")
    page.set_margins(20, 20, 20)
    page.set_auto_page_break(False)
    page.add_font("Sans", "", FONTS / "InstrumentSans_400Regular.ttf")
    page.add_font("Sans", "B", FONTS / "InstrumentSans_600SemiBold.ttf")
    page.set_title(f"Payslip {slip['period_start']} to {slip['period_end']}")
    page.set_author("RoamCut")
    page.add_page()

    def text(words: str, size: int, colour: tuple[int, int, int] = INK, bold: bool = False) -> None:
        page.set_font("Sans", "B" if bold else "", size)
        page.set_text_color(*colour)
        page.cell(0, size * 0.55, words, new_x="LMARGIN", new_y="NEXT")

    def money(name: str) -> str:
        return SharedTools.show_money(int(slip[name] or 0), slip["currency"])

    page.set_fill_color(*CREAM)
    page.rect(0, 0, 210, 62, style="F")
    text("RoamCut", 13, MOCHA, bold=True)
    page.ln(6)
    text("Payslip", 26, bold=True)
    page.ln(3)
    start, end, paid = (_day(slip[name]) for name in ("period_start", "period_end", "pay_date"))
    text(f"{start} to {end}. Paid on {paid}.", 11, MUTED)
    page.set_y(72)
    text(employee["full_name"], 15, bold=True)
    details = f"{employee['job_title']}. Employee {employee['employee_number']}."
    page.ln(1)
    text(
        details + (f" Tax code {employee['tax_code']}." if employee.get("tax_code") else ""),
        11,
        MUTED,
    )
    page.ln(8)

    def table(title: str, rows: list[tuple[str, str]], total: str, total_name: str) -> None:
        text(title, 13, bold=True)
        page.ln(2)
        page.set_draw_color(*LINE)
        for label, name in rows:
            if not int(slip[name] or 0) and name != rows[0][1]:
                continue
            page.set_font("Sans", "", 11)
            page.set_text_color(*INK)
            page.cell(120, 9, label, border="B")
            page.cell(50, 9, money(name), border="B", align="R", new_x="LMARGIN", new_y="NEXT")
        page.set_font("Sans", "B", 11)
        page.cell(120, 10, total_name)
        page.cell(50, 10, money(total), align="R", new_x="LMARGIN", new_y="NEXT")
        page.ln(8)

    table("Pay", PAY, "gross_minor", "Total pay")
    table("Deductions", TAKEN, "deductions_minor", "Total deductions")
    top = page.get_y()
    page.set_fill_color(*MOCHA)
    page.rect(20, top, 170, 22, style="F", round_corners=True, corner_radius=8)
    page.set_xy(28, top + 6)
    page.set_text_color(*WHITE)
    page.set_font("Sans", "B", 16)
    page.cell(90, 10, "You take home")
    page.cell(64, 10, money("net_minor"), align="R")
    return bytes(page.output())


def _day(text: str) -> str:
    """Write a date the way people say it."""
    day = date.fromisoformat(text)
    return f"{day.day} {day:%B %Y}"
