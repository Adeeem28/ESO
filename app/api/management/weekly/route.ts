import { NextResponse } from "next/server";
import { db, sessionUser, canViewAll, targetPlant } from "@/lib/server";
import { lastWeek } from "@/lib/management";
import { weeklyDownload } from "@/lib/weekly-report";

export async function GET(req: Request) {
  const me = await sessionUser();
  if (!me || !canViewAll(me.role))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const requested = new URL(req.url).searchParams.get("plant");
    const id = await targetPlant(me, requested);
    if (!id || (requested && requested !== id))
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const { data: site, error } = await db
      .from("plants")
      .select("id,name,company_id")
      .eq("company_id", me.company_id)
      .eq("id", id)
      .eq("active", true)
      .maybeSingle();
    if (!site || error) throw new Error("Plant unavailable");
    const now = new Date(),
      pdf = await weeklyDownload(site, now);
    return new Response(pdf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition":
          'attachment; filename="ESO-weekly-' + lastWeek(now).from + '.pdf"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Could not generate weekly report." },
      { status: 503 },
    );
  }
}
