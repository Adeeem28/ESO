import { test } from "node:test";
import assert from "node:assert/strict";
import { reportingRates } from "../lib/reporting-rates";
test("MTD and fiscal YTD distinguish backlog closures and filter plant, dates and rejected entries", () => {
  const now = new Date("2026-11-15T12:00Z");
  const base = {
    plantId: "a",
    createdAt: "2026-10-31T23:00:00Z",
    status: "Completed" as const,
    completedAt: "2026-11-05T12:00Z",
  };
  const result = reportingRates(
    [
      base,
      { ...base, createdAt: "2026-09-30T22:00:00Z" },
      { ...base, createdAt: "2026-09-30T21:59:00Z" },
      { ...base, plantId: "b" },
      { ...base, status: "Rejected" },
      { ...base, status: "Open", completedAt: undefined },
      { ...base, createdAt: "2026-11-16T15:00Z" },
    ],
    "a",
    4,
    now,
  );
  const [month, year] = result.periods;
  assert.deepEqual(month, {
    start: "2026-11-01",
    reported: 2,
    closed: 3,
    closedOfReported: 1,
    contactRate: 0.5,
    closureRate: 1.5,
  });
  assert.equal(year.reported, 3);
  assert.equal(year.closed, 3);
  assert.equal(result.fiscalMonths, 2);
  assert.equal(year.contactRate, 0.375);
  assert.equal(year.closureRate, 1);
  const [backlogOnly] = reportingRates(
    [{ ...base, createdAt: "2026-09-19T12:00Z" }],
    "a",
    4,
    now,
  ).periods;
  assert.equal(backlogOnly.closed, 1);
  assert.equal(backlogOnly.closureRate, null);
  const [empty] = reportingRates([], undefined, 0, now).periods;
  assert.equal(empty.contactRate, null);
  assert.equal(empty.closureRate, null);
});

test("YTD averages all elapsed fiscal months, including the current month and months without reports", () => {
  const reports = Array(1488).fill({
    createdAt: "2026-10-01T09:00Z",
    status: "Open",
  });
  for (const [date, months, mtdReports, ytdReports] of [
    ["2026-10-01T09:00Z", 1, 1488, 1488],
    ["2026-12-31T22:59Z", 3, 0, 1488],
    ["2026-12-31T23:00Z", 4, 0, 1488],
    ["2027-09-30T21:59Z", 12, 0, 1488],
    ["2027-09-30T22:00Z", 1, 0, 0],
  ] as const) {
    const result = reportingRates(reports, undefined, 285, new Date(date));
    const [month, year] = result.periods;
    assert.equal(result.fiscalMonths, months);
    assert.equal(year.contactRate, ytdReports / (285 * months));
    assert.equal(month.contactRate, mtdReports / 285);
    if (months === 3) assert.equal(year.contactRate?.toFixed(2), "1.74");
  }
  assert.equal(
    reportingRates(reports, undefined, 0).periods[1].contactRate,
    null,
  );
});

test("January rollover keeps December and fiscal totals as of the chosen Sarajevo day", () => {
  const reports = [
    {
      createdAt: "2026-12-31T22:59Z",
      completedAt: "2026-12-31T23:30Z",
      status: "Completed" as const,
    },
    { createdAt: "2026-12-31T23:00Z", status: "Open" as const },
  ];
  const dec = reportingRates(
    reports,
    undefined,
    2,
    new Date("2026-12-31T12:00Z"),
  );
  const jan = reportingRates(
    reports,
    undefined,
    2,
    new Date("2027-01-02T12:00Z"),
  );
  assert.equal(dec.periods[0].reported, 1);
  assert.equal(dec.periods[0].closedOfReported, 0);
  assert.equal(dec.periods[1].contactRate, 1 / 6);
  assert.equal(jan.periods[0].reported, 1);
  assert.equal(jan.periods[0].closed, 1);
  assert.equal(jan.periods[0].closedOfReported, 0);
  assert.equal(jan.periods[0].closureRate, 1);
  assert.equal(jan.periods[1].contactRate, 2 / 8);
});

test("monthly and fiscal rates count all closures, including older reports", () => {
  const rows = (count: number, createdAt: string, completedAt?: string) =>
    Array(count).fill({
      createdAt,
      completedAt,
      status: completedAt ? "Completed" : "Open",
    });
  const [m, y] = reportingRates(
    [
      ...rows(359, "2026-12-01", "2026-12-15"),
      ...rows(247, "2026-12-01"),
      ...rows(109, "2026-10-15", "2026-12-05"),
      ...rows(279, "2026-10-01", "2026-11-07"),
      ...rows(494, "2026-11-01"),
      ...rows(28, "2026-09-01", "2026-10-05"),
    ],
    undefined,
    285,
    new Date("2026-12-31T12:00Z"),
  ).periods;
  assert.equal(m.closureRate, 468 / 606);
  assert.equal(y.closureRate, 775 / 1488);
  assert.equal(m.closedOfReported, 359);
  assert.equal(y.closedOfReported, 747);
});
