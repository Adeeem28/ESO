import test from "node:test";
import assert from "node:assert/strict";
import type { ESOReport } from "@/types";
import { management, lastWeek, issueTheme } from "../lib/management";
import { annualTargetForEmployees } from "../lib/monthly-targets";
const now = new Date("2027-01-02T14:00:00Z");
const person = { id: "a", active: true, plantId: "p", department: "Assembly" };
const team = [
  person,
  { ...person, id: "b", active: false },
  { ...person, id: "c", department: "Maintenance" },
  { ...person, id: "d", plantId: "x" },
];
const row = (overrides: Partial<ESOReport> = {}): ESOReport => ({
  id: "1",
  esoNo: "ESO-1",
  plantId: "p",
  revision: 1,
  reporterId: "a",
  location: "Hall",
  category: "Safety",
  status: "Open",
  description: "Curenje ulja",
  urgency: "Critical",
  createdAt: "2027-01-01T00:00:00Z",
  ...overrides,
});
test("period counts include prior closures, exclude rejected and respect local dates and site", () => {
  const a = management(
    [
      row({ createdAt: "2026-12-31T23:30:00Z" }),
      row({ status: "Rejected" }),
      row({ plantId: "x" }),
      row({ createdAt: "2027-01-03T00:00:00Z" }),
      ...["2026-09-29", "2026-12-31"].map((day) =>
        row({
          createdAt: day + "T10:00:00Z",
          completedAt: "2027-01-01T10:00:00Z",
          status: "Completed",
        }),
      ),
    ],
    team,
    "p",
    undefined,
    "month",
    now,
  );
  assert.equal(a.reports.length, 1);
  assert.equal(a.closed.length, 2);
  assert.equal(a.closure, 2);
  assert.equal(a.months.length, 4);
  assert.equal(a.months[3].closure, 2);
  assert.equal(a.months[0].closure, null);
  assert.equal(a.months[3].contact, 0.5);
  assert.equal(a.summary.periods[1].contactRate, 0.25);
  assert.equal(a.target, annualTargetForEmployees(2));
  assert.equal(a.elapsed, 94);
  assert.equal(a.forecast, Math.round((2 * 365) / 94));
  assert.equal(a.departments[0].completed.length, 2);
  assert.equal(a.departments[1].items.length, 0);
});
test("Pareto, urgency matrix and handling times exclude praise and invalid durations", () => {
  const a = management(
    [
      row(),
      row({ urgency: "Medium" }),
      row({ location: "Dock", description: "Oštećena oznaka" }),
      row({
        goodObservation: true,
        status: "Completed",
        completedAt: "2027-01-01T00:00:00Z",
      }),
      row({ status: "Completed", completedAt: "2027-01-01T04:00:00Z" }),
      row({
        status: "Completed",
        createdAt: "2027-01-01T02:00:00Z",
        completedAt: "2027-01-01T01:00:00Z",
      }),
    ],
    team,
    "p",
    undefined,
    "month",
    now,
  );
  assert.equal(a.mean, 4);
  assert.equal(a.closed.length, 3);
  assert.equal(a.open.length, 3);
  assert.equal(a.hotspots[0].cells[0].length, 1);
  assert.equal(a.problems.length, 5);
  assert.equal(a.pareto[0].cumulative, 0.8);
  assert.equal(a.pareto[1].cumulative, 1);
  assert.equal(issueTheme("Oštećen električni kabl"), "Electricity");
});
test("weekly snapshots use Sarajevo Monday boundaries and prior fiscal year at rollover", () => {
  assert.deepEqual(lastWeek(now), {
    from: "2026-12-21",
    through: "2026-12-27",
  });
  const at = new Date("2027-10-01T05:00:00Z");
  const a = management(
    [
      row({
        createdAt: "2027-09-25T05:00:00Z",
        status: "Completed",
        completedAt: "2027-09-28T01:00:00Z",
      }),
    ],
    [],
    "p",
    undefined,
    "previous",
    at,
  );
  assert.equal(a.year, 2027);
  assert.equal(a.open.length, 1);
  assert.equal(a.mean, null);
  assert.equal(a.months.at(-1)?.contact, null);
  assert.equal(a.target, 0);
});
