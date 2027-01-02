import { NextResponse } from "next/server";
import { db } from "@/lib/server";
import { safeEqual } from "@/lib/security";
import { fetchAll } from "@/lib/pagination";
import { archiveWeekly } from "@/lib/weekly-report";
import { lastWeek } from "@/lib/management";
export const maxDuration = 60;
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret)
    return NextResponse.json(
      { error: "Cron is not configured." },
      { status: 503 },
    );
  if (!safeEqual(req.headers.get("authorization") || "", "Bearer " + secret))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const now = new Date();
  const sites = await fetchAll(
    db
      .from("plants")
      .select("id,company_id,name,companies!plants_company_id_fkey!inner(active)")
      .eq("active", true)
      .eq("companies.active", true)
      .order("id"),
  );
  if (sites.error)
    return NextResponse.json(
      { error: "Could not load plants." },
      { status: 503 },
    );
  let saved = 0,
    failed = 0;
  const list = sites.data!;
  for (let i = 0; i < list.length; i += 3) {
    const results = await Promise.allSettled(
      list.slice(i, i + 3).map((site) => archiveWeekly(site, now)),
    );
    for (const result of results) {
      if (result.status === "rejected") failed++;
      else if (result.value) saved++;
    }
  }
  return NextResponse.json(
    { week: lastWeek(now), plants: list.length, saved, failed },
    { status: failed ? 503 : 200 },
  );
}
