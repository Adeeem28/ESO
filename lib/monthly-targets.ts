export type MonthlyTargetRate = { month: number; perEmployee: number };

export const FISCAL_MONTHS = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

export const DEFAULT_MONTHLY_TARGETS: MonthlyTargetRate[] = [
  { month: 10, perEmployee: 1.5 },
  { month: 11, perEmployee: 1.59 },
  { month: 12, perEmployee: 1.68 },
  { month: 1, perEmployee: 1.77 },
  { month: 2, perEmployee: 1.86 },
  { month: 3, perEmployee: 1.95 },
  { month: 4, perEmployee: 2.04 },
  { month: 5, perEmployee: 2.13 },
  { month: 6, perEmployee: 2.22 },
  { month: 7, perEmployee: 2.31 },
  { month: 8, perEmployee: 2.4 },
  { month: 9, perEmployee: 2.5 },
];

export function normalizeMonthlyTargets(rows?: MonthlyTargetRate[] | null) {
  const provided = new Map(
    (rows || [])
      .filter((row) => Number.isInteger(row.month) && row.month >= 1 && row.month <= 12)
      .map((row) => [row.month, Number(row.perEmployee)]),
  );
  return DEFAULT_MONTHLY_TARGETS.map((fallback) => ({
    month: fallback.month,
    perEmployee:
      Number.isFinite(provided.get(fallback.month)) && provided.get(fallback.month)! >= 0
        ? provided.get(fallback.month)!
        : fallback.perEmployee,
  }));
}

export function annualTargetForEmployees(
  activeEmployees: number,
  rows?: MonthlyTargetRate[] | null,
) {
  const perEmployee = normalizeMonthlyTargets(rows).reduce(
    (total, row) => total + row.perEmployee,
    0,
  );
  return Math.round(Math.max(0, activeEmployees) * perEmployee);
}

export function monthlyTargetForEmployees(
  month: number,
  activeEmployees: number,
  rows?: MonthlyTargetRate[] | null,
) {
  const rate = normalizeMonthlyTargets(rows).find((row) => row.month === month)?.perEmployee || 0;
  return Math.round(Math.max(0, activeEmployees) * rate);
}

