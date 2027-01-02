import type { ESOReport } from "@/types";
import { closurePeriodKeys, localDateKey } from "./fiscal-year";

type Row = Pick<ESOReport, "plantId" | "createdAt" | "completedAt" | "status">;
export function closureRatio(closed: number, reported: number) {
  return reported ? closed / reported : null;
}
export function formatClosureRate(rate: number | null) {
  return rate === null ? "—" : Number((rate * 100).toFixed(1)) + "%";
}
export function closedDuring(
  row: Row,
  plantId: string | undefined,
  start: string,
  through: string,
) {
  if (
    !row.completedAt ||
    row.status === "Rejected" ||
    (plantId && row.plantId !== plantId)
  )
    return false;
  const date = localDateKey(row.completedAt);
  return (
    date >= start && date <= through && localDateKey(row.createdAt) <= through
  );
}
// Count closures by completion date independently of the reported cohort.
// Use the same active headcount for both rates, including people with zero reports.
export function reportingRates(
  rows: Row[],
  plantId: string | undefined,
  headcount: number,
  now = new Date(),
) {
  const { today, monthStart, fyStart } = closurePeriodKeys(now);
  // Count calendar months inclusively, including months with zero reports.
  const monthIndex = (key: string) =>
    Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7));
  const fiscalMonths = monthIndex(monthStart) - monthIndex(fyStart) + 1;
  const periods = [monthStart, fyStart].map((start, index) => ({
    months: index === 0 ? 1 : fiscalMonths,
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
    fiscalMonths,
    periods: periods.map(({ months, ...p }) => ({
      ...p,
      contactRate: headcount > 0 ? p.reported / (headcount * months) : null,
      closureRate: closureRatio(p.closed, p.reported),
    })),
  };
}
