import type { ESOReport, User } from "@/types";
import { closurePeriodKeys, localDateKey, shiftDateKey } from "./fiscal-year";
import {
  annualTargetForEmployees,
  type MonthlyTargetRate,
} from "./monthly-targets";
import { closureRatio, reportingRates } from "./reporting-rates";

export type WindowKey = "week" | "previous" | "month" | "year";
export type Member = Pick<User, "id" | "department" | "active" | "plantId">;
export function lastWeek(now = new Date()) {
  const { weekStart } = closurePeriodKeys(now);
  return {
    from: shiftDateKey(weekStart, -7),
    through: shiftDateKey(weekStart, -1),
  };
}
// One issue per report, in priority order. Unknown descriptions remain visible.
const themes: [string, RegExp][] = [
  [
    "Fire safety",
    /pozar|vatrogas|protivpo|hidr(a|e)nt|fire\b|extinguisher|brand(schutz|melder)|incendio|extintor/,
  ],
  [
    "Electricity",
    /elektr|kabl|kabel|strujn|uticnic|electric|wiring|wire\b|cable|steckdose/,
  ],
  [
    "Protective equipment",
    /\bppe\b|\bh(tz|tzs)\b|rukavic|naocal|sljem|kacig|zastitn\w* oprem|gloves?|goggles?|helmet|schutzbrille|casco|guantes/,
  ],
  [
    "Leaks and spills",
    /cur(en|i)|proliv|prosut|ulj[ae]|leak|spill|derram|fuga\b|leckage/,
  ],
  [
    "Walkways and access",
    /prolaz|stepen|stepenist|kliz|spotican|hodnik|pjesac|izlaz|walkway|aisle|slip|trip\b|exit\b|treppe|pasillo|salida/,
  ],
  [
    "Signs and markings",
    /oznak|oznac|signaliz|obiljez|upozor|naljep|signage|marking|label|warning|schild|senal/,
  ],
  [
    "Waste and housekeeping",
    /otpad|sme[cć]|ciscenj|ocistit|prljav|urednost|kontejner|waste|trash|recycl|clean|housekeeping|abfall|limpieza|residuo/,
  ],
  [
    "Equipment and guarding",
    /masin|stroj|zastit|ograd|alat\b|uredaj|machine|equipment|guard|barrier|tool\b|maschine|maquina/,
  ],
  [
    "Lighting",
    /rasvjet|svjetl|sijalic|lamp|light(ing)?\b|beleuchtung|iluminac/,
  ],
  ["Ergonomics", /ergono|polozaj|podizan|tezina|lifting|posture|stolic|chair/],
];
export function issueTheme(description: string) {
  const text = description
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replaceAll("đ", "d");
  return (
    themes.find(([, rule]) => rule.test(text))?.[0] ?? "Other descriptions"
  );
}
const days = (from: string, to: string) =>
  (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
export const severity = ["Critical", "High", "Medium", "Low"] as const;
export function duration(hours: number | null) {
  if (hours == null) return "—";
  if (hours === 0) return "0 h";
  if (hours < 1)
    return (hours < 1 / 60 ? "<1" : Math.round(hours * 60)) + " min";
  return hours >= 24
    ? Number((hours / 24).toFixed(1)) + " d"
    : Number(hours.toFixed(1)) + " h";
}
function groups<T>(rows: T[], key: (x: T) => string) {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const bucket = map.get(k);
    if (bucket) bucket.push(row);
    else map.set(k, [row]);
  }
  return map;
}
export function management(
  rows: ESOReport[],
  people: Member[],
  plant: string,
  rates: MonthlyTargetRate[] | undefined,
  period: WindowKey,
  now = new Date(),
) {
  const current = closurePeriodKeys(now);
  const through = period === "previous" ? lastWeek(now).through : current.today;
  const at = new Date(through + "T12:00:00Z");
  const { fyStart, weekStart, monthStart } = closurePeriodKeys(at);
  const from =
    period === "year" ? fyStart : period === "month" ? monthStart : weekStart;
  const users = people.filter((u) => u.plantId === plant);
  const active = users.filter((u) => u.active);
  const departmentsById = new Map(
    users.map((u) => [u.id, u.department || "Unassigned"]),
  );
  const dept = (r: ESOReport) =>
    departmentsById.get(r.reporterId) || "Unassigned";
  const data = rows
    .filter((r) => r.plantId === plant && r.status !== "Rejected")
    .map((r) => ({
      r,
      start: localDateKey(r.createdAt),
      end: r.completedAt ? localDateKey(r.completedAt) : null,
    }))
    .filter((item) => item.start <= through);
  const reports = data.filter((x) => x.start >= from).map((x) => x.r);
  const closed = data
    .filter((x) => x.end && x.end >= from && x.end <= through)
    .map((x) => x.r);
  const timed = closed.filter(
    (r) =>
      !r.goodObservation &&
      Date.parse(r.completedAt!) >= Date.parse(r.createdAt),
  );
  const mean = timed.length
    ? timed.reduce(
        (sum, r) =>
          sum + (Date.parse(r.completedAt!) - Date.parse(r.createdAt)),
        0,
      ) /
      timed.length /
      3600000
    : null;
  const open = data
    .filter(
      (x) =>
        x.start >= from &&
        !x.r.goodObservation &&
        (x.end ? x.end > through : x.r.status !== "Completed"),
    )
    .map((x) => x.r);
  const hotspots = Array.from(
    groups(open, (r) => r.location || "Unknown"),
    ([name, items]) => ({
      name,
      items,
      cells: severity.map((level) => items.filter((r) => r.urgency === level)),
    }),
  ).sort((a, b) => {
    for (let i = 0; i < severity.length; i++) {
      const diff = b.cells[i].length - a.cells[i].length;
      if (diff) return diff;
    }
    return a.name.localeCompare(b.name);
  });
  const problems = reports.filter((r) => !r.goodObservation);
  let running = 0;
  const pareto = Array.from(
    groups(problems, (r) => issueTheme(r.description)),
    ([name, items]) => ({ name, items }),
  )
    .sort(
      (a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name),
    )
    .map((g) => ({
      ...g,
      share: g.items.length / problems.length,
      cumulative: (running += g.items.length) / problems.length,
    }));
  const submitted = groups(reports, dept),
    done = groups(closed, dept),
    staff = groups(active, (u) => u.department || "Unassigned");
  const departments = Array.from(
    new Set([...staff.keys(), ...submitted.keys(), ...done.keys()]),
    (name) => {
      const items = submitted.get(name) || [],
        completed = done.get(name) || [],
        size = staff.get(name)?.length || 0;
      return {
        name,
        size,
        items,
        completed,
        contact: size ? items.length / size : null,
        closure: closureRatio(completed.length, items.length),
      };
    },
  ).sort(
    (a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name),
  );
  const summary = reportingRates(
    data.map((x) => x.r),
    plant,
    active.length,
    at,
  );
  const ytd = summary.periods[1].reported,
    year = Number(fyStart.slice(0, 4)) + 1;
  const target = annualTargetForEmployees(active.length, rates);
  const elapsed = days(fyStart, through),
    totalDays = days(fyStart, year + "-09-30");
  const forecast = Math.round((ytd * totalDays) / elapsed);
  const months = Array.from({ length: summary.fiscalMonths }, (_, i) => {
    const key = new Date(Date.UTC(year - 1, 9 + i, 1))
      .toISOString()
      .slice(0, 7);
    const items = data.filter((x) => x.start.startsWith(key)).map((x) => x.r);
    const completed = data
      .filter((x) => x.end?.startsWith(key) && x.end <= through)
      .map((x) => x.r);
    return {
      key,
      items,
      completed,
      contact: active.length ? items.length / active.length : null,
      closure: closureRatio(completed.length, items.length),
    };
  });
  return {
    from,
    through,
    year,
    elapsed,
    totalDays,
    ytd,
    target,
    forecast,
    headcount: active.length,
    summary,
    reports,
    closed,
    timed,
    mean,
    open,
    hotspots,
    problems,
    pareto,
    departments,
    months,
    closure: closureRatio(closed.length, reports.length),
  };
}
export type Analysis = ReturnType<typeof management>;
