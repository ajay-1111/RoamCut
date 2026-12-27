# RoamCut. Author: Ajay Reddy Gopu
"""Payroll and the Connections screen."""

from datetime import date, datetime
from typing import Any
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from roamcut_api.core.payroll import Employee, draft_pay
from roamcut_api.core.payslip import make_payslip
from roamcut_api.providers.ports import FilesPort
from roamcut_api.providers.registry import Choice
from roamcut_api.shared.errors import ProviderError, Refused
from roamcut_api.web.services import AdminDep, PersonDep, ServicesDep

router = APIRouter(tags=["staff"])


class PayRunRequest(BaseModel):
    """The dates a pay run covers."""

    period_start: date
    period_end: date
    pay_date: date


@router.post("/v1/payroll/drafts", status_code=201)
async def draft_run(
    body: PayRunRequest, person: PersonDep, services: ServicesDep
) -> dict[str, Any]:
    """Draft a payslip for everyone who worked in a period. Nothing is issued."""
    if person.role not in ("HR_FINANCE_MANAGER", "SUPER_ADMIN"):
        raise HTTPException(403, "Only HR can do this")
    if not 0 <= (body.period_end - body.period_start).days <= 31:
        raise HTTPException(422, "A pay period is between one day and one month")
    database = services.supabase
    rules = await database.setting("payroll.rules")
    zone = ZoneInfo(rules["timezone"])
    # Everything below runs as HR, so nobody can draft their own pay.
    staff = await database.read(
        person,
        "employees",
        started_on=f"lte.{body.period_end}",
        select="*",
        order="full_name",
    )
    existing = await database.read(
        person,
        "payslips",
        period_start=f"eq.{body.period_start}",
        period_end=f"eq.{body.period_end}",
        status="neq.VOID",
        select="employee_id",
    )
    done = {row["employee_id"] for row in existing}
    hours = await database.read(
        person,
        "working_hours",
        status="eq.APPROVED",
        started_at=f"gte.{_midnight(body.period_start, zone)}",
        ended_at=f"lt.{_midnight(date.fromordinal(body.period_end.toordinal() + 2), zone)}",
        select="employee_id,kind,started_at,worked_minutes",
    )
    drafted, skipped = 0, []
    for row in staff:
        ended = row["ended_on"] and date.fromisoformat(row["ended_on"])
        if row["id"] in done or (ended and ended < body.period_start):
            continue
        minutes: dict[str, int] = {}
        for entry in hours:
            day = datetime.fromisoformat(entry["started_at"]).astimezone(zone).date()
            if entry["employee_id"] == row["id"] and body.period_start <= day <= body.period_end:
                minutes[entry["kind"]] = minutes.get(entry["kind"], 0) + entry["worked_minutes"]
        pay = draft_pay(
            Employee(
                salaried=row["pay_basis"] == "SALARIED",
                annual_minor=row["annual_salary_minor"] or 0,
                hourly_minor=row["hourly_rate_minor"] or 0,
                currency=row["currency"],
                tax_code=row["tax_code"],
                started_on=date.fromisoformat(row["started_on"]),
                ended_on=ended or None,
            ),
            minutes,
            rules,
            body.period_start,
            body.period_end,
        )
        slip = {
            "employee_id": row["id"],
            "period_start": str(body.period_start),
            "period_end": str(body.period_end),
            "pay_date": str(body.pay_date),
            "currency": row["currency"],
            "base_pay_minor": pay.base_minor,
            "overtime_minor": pay.overtime_minor,
            "income_tax_minor": pay.tax_minor,
            "social_insurance_minor": pay.insurance_minor,
            "calculation": pay.working,
        }
        try:
            await database.add(person, "payslips", slip)
            drafted += 1
        except Refused as error:
            if error.status != 403:
                raise
            skipped.append(row["full_name"])
    return {"drafted": drafted, "skipped": skipped}


@router.post("/v1/payslips/{slip_id}/issue")
async def issue(slip_id: UUID, person: PersonDep, services: ServicesDep) -> dict[str, str]:
    """Make the PDF, store it, then lock the payslip and tell the employee."""
    database = services.supabase
    slips = await database.read(person, "payslips", id=f"eq.{slip_id}", select="*")
    if not slips or slips[0]["status"] != "DRAFT":
        raise HTTPException(409, "This payslip is not a draft")
    [employee] = await database.read(
        person, "employees", id=f"eq.{slips[0]['employee_id']}", select="*"
    )
    key = f"payslip/{uuid4().hex}.pdf"
    await services.save_file(key, make_payslip(slips[0], employee), "application/pdf")
    changed = None
    try:
        changed = await database.change(
            person,
            "payslips",
            {"status": "ISSUED", "pdf_r2_key": key},
            id=f"eq.{slip_id}",
            status="eq.DRAFT",
            # The PDF must match what is locked, so stop if someone edited it meanwhile.
            updated_at=f"eq.{slips[0]['updated_at']}",
        )
    finally:
        if not changed:

            async def erase(files: FilesPort) -> None:
                await files.delete(key)

            await services.registry.run("files", erase)
    if not changed:
        raise HTTPException(409, "You cannot issue this payslip, or it has just changed")
    return {"status": "issued"}


@router.get("/v1/payslips/{slip_id}/pdf")
async def payslip_pdf(slip_id: UUID, person: PersonDep, services: ServicesDep) -> dict[str, str]:
    """Open a payslip. The database only returns ones this person may see."""
    rows = await services.supabase.read(person, "payslips", id=f"eq.{slip_id}", select="pdf_r2_key")
    if not rows or not rows[0]["pdf_r2_key"]:
        raise HTTPException(404, "There is no PDF for this payslip")
    return {"url": await services.link(rows[0]["pdf_r2_key"], 60)}


@router.get("/v1/connections")
async def connections(person: AdminDep, services: ServicesDep) -> list[dict[str, Any]]:
    """List jobs and providers for the Connections screen. Keys are never included."""
    registry = services.registry
    return [
        {
            "job": name,
            "label": job.label,
            "active": job.active,
            "backup": job.backup,
            "enabled": job.enabled,
            "auto_failover": job.auto_failover,
            "options": [
                {
                    "name": option,
                    "label": details.label,
                    "has_keys": registry.has_keys(name, option),
                }
                for option, details in job.options.items()
            ],
        }
        for name, job in registry.jobs.items()
    ]


@router.put("/v1/connections/{job}")
async def change(
    job: str, choice: Choice, person: AdminDep, services: ServicesDep
) -> dict[str, str]:
    """Test a provider, then switch to it. If the test fails, nothing changes."""
    registry = services.registry
    try:
        registry.validate(job, choice)
        stays_on = registry.jobs[job].enabled if choice.enabled is None else choice.enabled
        if stays_on:
            await registry.build(job, choice.active or registry.jobs[job].active).check()
    except ProviderError as error:
        raise HTTPException(409, f"Nothing changed: {error}") from error
    key = "providers.selection"
    saved = await services.supabase.setting(key) or {}
    merged = {**saved, job: {**saved.get(job, {}), **choice.model_dump(exclude_none=True)}}
    # Saved as this person, so the database checks their role and records who did it.
    if not await services.supabase.change(
        person, "system_configs", {"value": merged}, key=f"eq.{key}"
    ):
        raise HTTPException(403, "Only an administrator can do this")
    await services.refresh(force=True)
    return {"status": "switched"}


@router.post("/v1/connections/{job}/test")
async def test(job: str, person: AdminDep, services: ServicesDep) -> dict[str, Any]:
    """Check the active provider for one job."""
    found = services.registry.jobs.get(job)
    if not found:
        raise HTTPException(404, "There is no such job")
    try:
        await services.registry.build(job, found.active).check()
    except ProviderError as error:
        return {"ok": False, "detail": str(error)}
    return {"ok": True, "detail": f"{found.options[found.active].label} is working"}


def _midnight(day: date, zone: ZoneInfo) -> str:
    """Return the moment a day starts, in the payroll time zone."""
    return datetime(day.year, day.month, day.day, tzinfo=zone).isoformat()
