import { NextResponse } from "next/server";
import { db, canAdmin, isSuperAdmin, sessionUser, targetPlant } from "@/lib/server";
import { FISCAL_MONTHS } from "@/lib/monthly-targets";

const validRates = (value: unknown) => {
  if (!Array.isArray(value) || value.length !== 12) return null;
  const rows = value.map((row: any) => ({
    month: Number(row?.month),
    perEmployee: Number(row?.perEmployee),
  }));
  if (
    rows.some(
      (row) =>
        !Number.isInteger(row.month) ||
        row.month < 1 ||
        row.month > 12 ||
        !Number.isFinite(row.perEmployee) ||
        row.perEmployee < 0 ||
        row.perEmployee > 100 ||
        Math.abs(Math.round(row.perEmployee * 100) - row.perEmployee * 100) > 1e-8,
    ) ||
    new Set(rows.map((row) => row.month)).size !== 12 ||
    FISCAL_MONTHS.some((month) => !rows.some((row) => row.month === month))
  )
    return null;
  return rows;
};

export async function POST(req: Request) {
  const me: any = await sessionUser();
  if (!me) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canAdmin(me.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = await req.json(),
      rates = validRates(body.rates),
      plantId = await targetPlant(me, isSuperAdmin(me.role) ? body.plantId : me.plant_id);
    if (!rates)
      return NextResponse.json(
        { error: "Enter all 12 monthly targets between 0 and 100." },
        { status: 400 },
      );
    if (!plantId)
      return NextResponse.json({ error: "Invalid or inactive plant." }, { status: 400 });
    const rows = rates.map((rate) => ({
      company_id: me.company_id,
      plant_id: plantId,
      calendar_month: rate.month,
      target_per_employee: rate.perEmployee,
      updated_by: me.id,
      updated_at: new Date().toISOString(),
    }));
    const { error } = await db
      .from("eso_monthly_targets")
      .upsert(rows, { onConflict: "company_id,plant_id,calendar_month" });
    if (error) throw error;
    return NextResponse.json({ ok: true, rates });
  } catch {
    return NextResponse.json({ error: "Could not update monthly targets." }, { status: 400 });
  }
}

