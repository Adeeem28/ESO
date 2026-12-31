import type { ESOReport } from "@/types";
import { closurePeriodKeys, localDateKey } from "./fiscal-year";

type Row = Pick<ESOReport, "plantId" | "createdAt" | "completedAt" | "status">;
// Count closures by completion date independently of the reported cohort.
// Use the same active headcount for both rates, including people with zero reports.
export function reportingRates(
  rows: Row[],
  plantId: string | undefined,
  headcount: number,
  now = new Date(),
) {
  const { today, monthStart, fyStart } = closurePeriodKeys(now);
  const periods = [monthStart, fyStart].map((start) => ({
    start,
    reported: 0,
    closed: 0,
    closedOfReported: 0,
  }));
  for (const row of rows) {
    if (row.status === "Rejected" || (plantId && row.plantId !== plantId))
      continue;
    const reported = localDateKey(row.createdAt);
    if (reported > today) continue;
    const closed = row.completedAt ? localDateKey(row.completedAt) : null;
    for (const period of periods) {
      if (closed && closed >= period.start && closed <= today) period.closed++;
      if (reported < period.start) continue;
      period.reported++;
      if (closed && closed <= today) period.closedOfReported++;
    }
  }
  return {
    today,
    periods: periods.map((p) => ({
      ...p,
      contactRate: headcount > 0 ? p.reported / headcount : null,
      closureRate: p.reported ? p.closedOfReported / p.reported : null,
    })),
  };
}
