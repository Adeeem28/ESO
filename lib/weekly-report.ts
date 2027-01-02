import "server-only";
import { db } from "./server";
import { fetchAll } from "./pagination";
import { localDayStart, shiftDateKey, closurePeriodKeys } from "./fiscal-year";
import { management, lastWeek } from "./management";
import { mapReports } from "./report-mapping";
import { weeklyPdf } from "./weekly-pdf";

export type Site = { id: string; company_id: string; name: string };
export function weeklyPath(site: Site, now: Date) {
  return (
    site.company_id +
    "/" +
    site.id +
    "/management/weekly/" +
    lastWeek(now).from +
    ".pdf"
  );
}
export async function buildWeekly(site: Site, now: Date) {
  const { from, through } = lastWeek(now);
  const { fyStart } = closurePeriodKeys(new Date(through + "T12:00:00Z"));
  const start = localDayStart(from < fyStart ? from : fyStart);
  const end = localDayStart(shiftDateKey(through, 1));
  const scoped = (table: string, fields: string) =>
    db
      .from(table)
      .select(fields)
      .eq("company_id", site.company_id)
      .eq("plant_id", site.id);
  const [reports, employees, targets] = await Promise.all([
    fetchAll(
      scoped(
        "eso_reports",
        "id,reporter_id,reported_at,plant_id,description,urgency,status,good_observation,closed_at,completed_at,locations:locations!eso_reports_location_id_fkey(name),maintenance_tasks:maintenance_tasks!maintenance_tasks_eso_report_id_fkey(status,completed_at)",
      )
        .eq("reclassified_to_voe", false)
        .not("status", "eq", "rejected")
        .lt("reported_at", end)
        .or(
          "reported_at.gte." +
            start +
            ",closed_at.gte." +
            start +
            ",completed_at.gte." +
            start +
            ",status.in.(completed,closed)",
        )
        .order("id"),
    ),
    fetchAll(scoped("employees", "id,active,departments(name)").order("id")),
    scoped("eso_monthly_targets", "calendar_month,target_per_employee"),
  ]);
  if (reports.error || employees.error || targets.error)
    throw new Error("Weekly data unavailable");
  const members = employees.data!.map((u) => ({
    id: u.id,
    active: u.active,
    plantId: site.id,
    department: u.departments?.name || "Unassigned",
  }));
  const rates = targets.data!.map((r: any) => ({
    month: Number(r.calendar_month),
    perEmployee: Number(r.target_per_employee),
  }));
  const rows = mapReports(
    reports.data!,
    [],
    "",
  ) as import("@/types").ESOReport[];
  return weeklyPdf(
    management(rows, members, site.id, rates, "previous", now),
    site.name,
  );
}
// Keep reports separate from the image-only attachment bucket.
const archive = () => db.storage.from("eso-management-reports");
export async function weeklyDownload(site: Site, now: Date) {
  const { data } = await archive().download(weeklyPath(site, now));
  // Before the first scheduled run or if storage is unavailable, serve a fresh PDF.
  return (
    data ??
    new Blob([Buffer.from(await buildWeekly(site, now))], {
      type: "application/pdf",
    })
  );
}
export async function archiveWeekly(site: Site, now: Date) {
  const key = weeklyPath(site, now);
  const file = await buildWeekly(site, now);
  const { error } = await archive().upload(key, file, {
    contentType: "application/pdf",
    upsert: false,
  });
  if (
    error &&
    !["409", "Duplicate"].includes(
      String((error as any).statusCode ?? (error as any).error),
    )
  )
    throw error;
  return !error;
}
