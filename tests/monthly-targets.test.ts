import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_MONTHLY_TARGETS,
  FISCAL_MONTHS,
  annualTargetForEmployees,
  monthlyTargetForEmployees,
  normalizeMonthlyTargets,
} from "@/lib/monthly-targets";

describe("monthly ESO targets", () => {
  it("keeps the fiscal October-to-September schedule", () => {
    assert.deepEqual(DEFAULT_MONTHLY_TARGETS.map((row) => row.month), [...FISCAL_MONTHS]);
    assert.deepEqual(DEFAULT_MONTHLY_TARGETS.map((row) => row.perEmployee), [
      1.5, 1.59, 1.68, 1.77, 1.86, 1.95, 2.04, 2.13, 2.22, 2.31, 2.4, 2.5,
    ]);
  });

  it("recalculates monthly and FY totals when active headcount changes", () => {
    assert.equal(monthlyTargetForEmployees(11, 285), 453);
    assert.equal(monthlyTargetForEmployees(11, 265), 421);
    assert.equal(annualTargetForEmployees(285), 6826);
    assert.equal(annualTargetForEmployees(265), 6347);
  });

  it("uses saved rates and falls back safely for missing months", () => {
    const normalized = normalizeMonthlyTargets([{ month: 10, perEmployee: 2 }]);
    assert.equal(normalized.find((row) => row.month === 10)?.perEmployee, 2);
    assert.equal(normalized.find((row) => row.month === 11)?.perEmployee, 1.59);
    assert.equal(monthlyTargetForEmployees(10, 20, normalized), 40);
  });
});
