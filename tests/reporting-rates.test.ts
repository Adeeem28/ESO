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
    closureRate: 0.5,
  });
  assert.equal(year.reported, 3);
  assert.equal(year.closed, 3);
  assert.equal(year.contactRate, 0.75);
  assert.equal(year.closureRate, 2 / 3);
  const [empty] = reportingRates([], undefined, 0, now).periods;
  assert.equal(empty.contactRate, null);
  assert.equal(empty.closureRate, null);
});
