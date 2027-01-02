"use client";
import { Building2 as ActionBuilding2 } from "lucide-react";
import LocalizedDate from "./localized-date";
import {
  closedDuring,
  closureRatio,
  formatClosureRate,
  reportingRates,
} from "@/lib/reporting-rates";
import ReportingRates from "./reporting-rates";
import ReportActivity from "./report-activity";
import { useMemo, useState, useRef, useEffect, FormEvent } from "react";
import {
  ArrowUpRight,
  Activity,
  UsersRound,
  MapPin,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Medal,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Target,
  X,
  Trophy,
  Settings2,
} from "lucide-react";
import type { ClosureRates, ESOReport, User } from "@/types";
import {
  closurePeriodKeys,
  fiscalYearInfo,
  inCurrentFY,
  localDateKey,
  shiftDateKey,
} from "@/lib/fiscal-year";
import LoadingStatus from "./loading-status";
import { Title, canAdmin, json } from "./eso-shared";
import { ReportsTable } from "./eso-reports";
import {
  annualTargetForEmployees,
  monthlyTargetForEmployees,
  normalizeMonthlyTargets,
  type MonthlyTargetRate,
} from "@/lib/monthly-targets";

export function Dashboard({
  user,
  users,
  reports,
  topEmployeeYtd,
  summary,
  getHistory,
  tracking,
  corporatePlants,
  onReport,
  onTasks,
  onRefresh,
  refreshing,
  onOpen,
}: {
  user: User;
  users: User[];
  reports: ESOReport[];
  summary?: DashboardSummary | null;
  getHistory: HistoryLoader;
  topEmployeeYtd: {
    id: string;
    name: string;
    employeeId: string;
    count: number;
  } | null;
  tracking: TrackingData | null;
  corporatePlants: any[];
  onReport: () => void;
  onTasks: () => void;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  onOpen: (r: ESOReport) => void;
}) {
  const [kpiView, setKpiView] = useState<{
    title: string;
    reports: ESOReport[];
  } | null>(null);
  const [dashboardPeriodMode, setDashboardPeriodMode] =
    useState<DashboardPeriodMode>("week");
  const [dashboardPeriodOffset, setDashboardPeriodOffset] = useState(0);
  const [periodHistory, setPeriodHistory] = useState<ESOReport[] | null>(null);
  const [periodError, setPeriodError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [targetSettingsOpen, setTargetSettingsOpen] = useState(false);
  const { runHistory, feedback, refreshHistory, cancelHistory } =
    useHistoryAction(getHistory);
  useEffect(() => {
    if (kpiView) refreshHistory();
  }, [reports]);
  useEffect(() => {
    if (user.role === "Employee") return;
    let active = true;
    setPeriodHistory(null);
    setPeriodError(false);
    getHistory()
      .then((rows) => {
        if (active) setPeriodHistory(rows);
      })
      .catch(() => {
        if (active) setPeriodError(true);
      });
    return () => {
      active = false;
    };
  }, [user.id, user.role, reports, attempt]);
  const periodReports = useMemo(
    () =>
      filterDashboardReports(
        periodHistory ?? [],
        dashboardPeriodMode,
        dashboardPeriodOffset,
        user.plantId,
      ),
    [periodHistory, dashboardPeriodMode, dashboardPeriodOffset, user.plantId],
  );
  const previous = useMemo(() => {
    const mode = dashboardPeriodMode,
      offset = dashboardPeriodOffset;
    const prior = dashboardPeriodBounds(mode, offset - 1);
    const current = dashboardPeriodBounds(mode, offset);
    // Compare an unfinished period with the same number of calendar days.
    const days =
      Math.round(
        (Date.parse(localDateKey(new Date())) - Date.parse(current.start)) /
          86400000,
      ) + 1;
    const cutoff = offset === 0 ? shiftDateKey(prior.start, days) : prior.end;
    return filterDashboardReports(
      periodHistory ?? [],
      mode,
      offset - 1,
      user.plantId,
    ).filter((r) => localDateKey(r.createdAt) < cutoff).length;
  }, [periodHistory, dashboardPeriodMode, dashboardPeriodOffset, user.plantId]);
  const { activeReporters, recent } = useMemo(() => {
    const { start, end } = fiscalYearInfo();
    const activeReporters = new Set<string>();
    const recent: ESOReport[] = [];
    for (const report of periodHistory ?? []) {
      const at = Date.parse(report.createdAt);
      if (
        (!user.plantId || report.plantId === user.plantId) &&
        at >= start.getTime() &&
        at < end.getTime()
      ) {
        activeReporters.add(report.reporterId);
      }
      if (!recent[0] || at > Date.parse(recent[0].createdAt)) {
        recent.unshift(report);
        if (recent.length > 2) recent.pop();
      } else if (!recent[1] || at > Date.parse(recent[1].createdAt)) {
        recent[1] = report;
      }
    }
    return { activeReporters, recent };
  }, [periodHistory, user.plantId]);
  const openKpi = (
    build: (reports: ESOReport[]) => { title: string; reports: ESOReport[] },
  ) => runHistory((rows) => setKpiView(build(rows)));
  const fy = fiscalYearInfo(),
    year = fy.label,
    yr = reports.filter((r) => inCurrentFY(r.createdAt));
  if (user.role === "Employee") {
    const mine = yr.filter((r) => r.reporterId === user.id),
      mineCount = summary?.ytd ?? mine.length,
      pct =
        user.annualTarget > 0
          ? Math.min(100, Math.round((mineCount / user.annualTarget) * 100))
          : 0;
    return (
      <div className="page personal-dashboard">
        {feedback}
        <Title
          title="My ESO Dashboard"
          subtitle={`${user.name} • ${user.department}`}
        />
        <div className="employee-dashboard-row">
          <div className="employee-hero">
            <button
              type="button"
              className="personal-target"
              onClick={() =>
                openKpi((reports) => {
                  const yr = reports.filter((r) => inCurrentFY(r.createdAt));
                  const mine = yr.filter((r) => r.reporterId === user.id);
                  return { title: `My ESO YTD — ${year}`, reports: mine };
                })
              }
            >
              <span>
                <Target size={18} /> ANNUAL ESO TARGET{" "}
                <ArrowUpRight size={16} />
              </span>
              <h2>
                {mineCount} <small>/ {user.annualTarget}</small>
              </h2>
              <span className="progress">
                <i style={{ width: `${pct}%` }} />
              </span>
              <p>
                {Math.max(0, user.annualTarget - mineCount)} reports remaining
              </p>
            </button>
            <button
              className="report-big"
              onClick={(e) => {
                e.stopPropagation();
                onReport();
              }}
            >
              <Plus size={24} /> REPORT ESO
            </button>
          </div>
          <TopEmployeeCard top={topEmployeeYtd} />
        </div>
        <button type="button" className="personal-tasks" onClick={onTasks}>
          <CalendarClock size={21} />
          <span>Corrective Action Tasks</span>
          <ArrowUpRight size={18} />
        </button>
        <ReportsTable
          mobileTable
          title="Recent submissions"
          reports={mine.slice(0, 5)}
          users={users}
          onOpen={onOpen}
        />
        {kpiView && (
          <KpiReportsModal
            title={kpiView.title}
            reports={kpiView.reports.map(
              (item) => reports.find((r) => r.id === item.id) || item,
            )}
            users={users}
            onOpen={onOpen}
            onClose={() => {
              cancelHistory();
              setKpiView(null);
            }}
          />
        )}
      </div>
    );
  }
  const periodLabel = formatDashboardPeriodLabel(
      dashboardPeriodMode,
      dashboardPeriodOffset,
    ),
    topResolver = tracking?.resolverLeaderboard[0] || null,
    scopedUsers = users.filter(
      (item) => item.active && (!user.plantId || item.plantId === user.plantId),
    ),
    monthlyTargets = normalizeMonthlyTargets(tracking?.monthlyTargets),
    annualTarget = annualTargetForEmployees(scopedUsers.length, monthlyTargets),
    { start, end } = dashboardPeriodBounds(
      dashboardPeriodMode,
      dashboardPeriodOffset,
    ),
    targetMonth = Number(start.slice(5, 7)),
    periodTarget =
      dashboardPeriodMode === "week"
        ? Math.ceil(annualTarget / 52)
        : dashboardPeriodMode === "month"
          ? monthlyTargetForEmployees(
              targetMonth,
              scopedUsers.length,
              monthlyTargets,
            )
          : annualTarget;
  const byStatus = (status: ESOReport["status"]) =>
    periodReports.filter((r) => r.status === status);
  const through =
    dashboardPeriodOffset === 0
      ? localDateKey(new Date())
      : shiftDateKey(end, -1);
  // Weekly status remains scoped to reports submitted that week.
  const periodClosures =
    dashboardPeriodMode === "week"
      ? byStatus("Completed")
      : (periodHistory ?? []).filter((r) =>
          closedDuring(r, user.plantId, start, through),
        );
  const reportedThroughDate =
    dashboardPeriodMode === "week"
      ? periodReports.length
      : periodReports.filter(
          (r) =>
            r.status !== "Rejected" && localDateKey(r.createdAt) <= through,
        ).length;
  const closureRate = closureRatio(periodClosures.length, reportedThroughDate);
  const critical = periodReports.filter(
    (r) => r.urgency === "Critical" && r.status !== "Completed",
  );
  const overdue = periodReports.filter(
    (r) => r.overdue && r.status !== "Completed",
  );
  const showRows = (
    title: string,
    select: (rows: ESOReport[]) => ESOReport[],
  ) =>
    openKpi((rows) => ({
      title,
      reports: select(
        filterDashboardReports(
          rows,
          dashboardPeriodMode,
          dashboardPeriodOffset,
          user.plantId,
        ),
      ),
    }));
  const participating = scopedUsers.filter((u) =>
    activeReporters.has(u.id),
  ).length;
  const participation = scopedUsers.length
    ? Math.round((100 * participating) / scopedUsers.length)
    : 0;
  return (
    <div className="page executive-dashboard">
      {feedback}
      <div className="dashboard-heading">
        <Title
          title="ESO Dashboard"
          subtitle={`FY${Number(start.slice(0, 4)) + Number(Number(start.slice(5, 7)) >= 10)} • ${user.plantName || "Company overview"}`}
        />
        <div className="dashboard-heading-actions">
          <DashboardPeriodPicker
            mode={dashboardPeriodMode}
            offset={dashboardPeriodOffset}
            onModeChange={(mode) => {
              setDashboardPeriodMode(mode);
              setDashboardPeriodOffset(0);
            }}
            onOffsetChange={setDashboardPeriodOffset}
          />
          <button
            className="outline-btn compact"
            onClick={onRefresh}
            aria-label="REFRESH"
            title="REFRESH"
            disabled={refreshing}
          >
            <RefreshCw size={16} className={refreshing ? "spin" : ""} />{" "}
            <span>{refreshing ? "REFRESHING…" : "REFRESH"}</span>
          </button>
          <button className="primary-btn compact" onClick={onReport}>
            <Plus size={18} /> Report ESO
          </button>
        </div>
      </div>
      {periodError ? (
        <div role="alert" className="form-error">
          Could not load data. Please retry.
          <button
            className="outline-small"
            onClick={() => setAttempt((a) => a + 1)}
          >
            Retry
          </button>
        </div>
      ) : !periodHistory ? (
        <LoadingStatus label="Loading report history…" />
      ) : (
        <div
          className="overview-grid"
          key={dashboardPeriodMode + dashboardPeriodOffset}
        >
          <ReportActivity
            rows={periodReports}
            previous={previous}
            mode={dashboardPeriodMode}
            start={start}
            end={end}
            target={periodTarget}
            targetLabel={periodTargetLabel(dashboardPeriodMode)}
            onOpen={(day, date) =>
              showRows(`ESO reported — ${date || periodLabel}`, (rows) =>
                day
                  ? rows.filter((row) =>
                      localDateKey(row.createdAt).startsWith(day),
                    )
                  : rows,
              )
            }
          />
          <section className="panel status-card">
            <div className="panel-head">
              <h3>Plant health</h3>
              {canAdmin(user.role) && (
                <button
                  type="button"
                  className="outline-small monthly-target-settings-button"
                  onClick={() => setTargetSettingsOpen(true)}
                >
                  <Settings2 size={15} /> Targets
                </button>
              )}
            </div>
            <div className="status-summary">
              <button
                className="closure-dial"
                onClick={() =>
                  setKpiView({
                    title: "Completed ESO",
                    reports: periodClosures,
                  })
                }
              >
                <svg viewBox="0 0 120 120" aria-hidden="true">
                  <circle cx="60" cy="60" r="53" />
                  <circle
                    cx="60"
                    cy="60"
                    r="53"
                    pathLength="100"
                    strokeDasharray={`${Math.min(1, closureRate ?? 0) * 100} 100`}
                    strokeLinecap={closureRate ? "round" : "butt"}
                  />
                </svg>
                <strong>{formatClosureRate(closureRate)}</strong>
                <span>Closure rate</span>
              </button>
              <div className="status-list">
                {(["Open", "In Progress", "Completed"] as const).map(
                  (status) => {
                    const rows = byStatus(status);
                    return (
                      <button
                        key={status}
                        data-status={status}
                        onClick={() =>
                          showRows(status + " ESO", (items) =>
                            items.filter((row) => row.status === status),
                          )
                        }
                      >
                        <i />
                        <span>{status}</span>
                        <strong>{rows.length}</strong>
                        <ChevronRight size={15} />
                      </button>
                    );
                  },
                )}
              </div>
            </div>
            <div className="attention-row">
              <button
                onClick={() =>
                  showRows("Critical Open ESO", (rows) =>
                    rows.filter(
                      (r) =>
                        r.urgency === "Critical" && r.status !== "Completed",
                    ),
                  )
                }
              >
                <ShieldAlert size={18} />
                <span>Critical open</span>
                <b>{critical.length}</b>
              </button>
              <button
                onClick={() =>
                  showRows("Overdue Corrective Actions", (rows) =>
                    rows.filter((r) => r.overdue && r.status !== "Completed"),
                  )
                }
              >
                <CalendarClock size={18} />
                <span>Overdue tasks</span>
                <b>{overdue.length}</b>
              </button>
            </div>
          </section>
        </div>
      )}

      {periodHistory && (
        <ReportingRates
          key={end}
          rows={periodHistory}
          asOf={through}
          onMonthChange={(offset) => {
            setDashboardPeriodMode("month");
            setDashboardPeriodOffset(offset);
            requestAnimationFrame(() => {
              document
                .querySelector(".reporting-rates")
                ?.scrollIntoView({ block: "center", behavior: "instant" });
            });
          }}
          plantId={user.plantId}
          plantName={user.plantName}
          headcount={scopedUsers.length}
        />
      )}
      <div className="executive-pulse-grid">
        <section className="panel executive-leaders-panel">
          <div className="panel-head">
            <div>
              <h3>People momentum</h3>
              <span>{year} performance leaders</span>
            </div>
          </div>
          <ExecutiveLeaderRow
            label="Top reporter"
            name={topEmployeeYtd?.name || "No submissions yet"}
            meta={topEmployeeYtd ? `ID ${topEmployeeYtd.employeeId}` : ""}
            value={topEmployeeYtd?.count || 0}
            tone="orange"
            onClick={
              topEmployeeYtd
                ? () =>
                    openKpi((rows) => ({
                      title: `${topEmployeeYtd.name} — ESO YTD`,
                      reports: rows.filter(
                        (item) =>
                          item.reporterId === topEmployeeYtd.id &&
                          inCurrentFY(item.createdAt),
                      ),
                    }))
                : undefined
            }
          />
          <ExecutiveLeaderRow
            label="Top resolver"
            name={topResolver?.name || "No resolutions yet"}
            meta={
              topResolver
                ? `${topResolver.role}${topResolver.employeeId ? ` • ID ${topResolver.employeeId}` : ""}`
                : ""
            }
            value={topResolver?.resolvedYtd || 0}
            tone="green"
            onClick={
              topResolver
                ? () =>
                    openKpi((rows) => ({
                      title: `${topResolver.name} — Resolved ESO YTD`,
                      reports: rows.filter(
                        (item) =>
                          item.status === "Completed" &&
                          item.resolvedBy === topResolver.id &&
                          inCurrentFY(item.completedAt || item.createdAt),
                      ),
                    }))
                : undefined
            }
          />
          <ExecutiveLeaderRow
            label="Plant total"
            name={user.plantName || "All plants"}
            meta={`${scopedUsers.length} active employees`}
            value={summary?.plantReported ?? yr.length}
            tone="blue"
            onClick={() =>
              openKpi((rows) => ({
                title: `All ESO YTD — ${year}`,
                reports: rows.filter(
                  (item) =>
                    inCurrentFY(item.createdAt) &&
                    (!user.plantId || item.plantId === user.plantId),
                ),
              }))
            }
          />
          {periodHistory && scopedUsers.length > 0 && (
            <div className="people-participation">
              <div>
                <UsersRound size={16} />
                <b>Reporter participation</b>
                <strong>{participation}%</strong>
              </div>
              <div className="fy-track">
                <i style={{ width: participation + "%" }} />
              </div>
              <small>
                {participating} / {scopedUsers.length}{" "}
                <span>active employees reported this year</span>
              </small>
            </div>
          )}
        </section>
        <DepartmentPerformance
          users={users}
          reports={reports}
          onOpen={onOpen}
          compact
          reporterCounts={tracking?.reporterLeaderboard}
          getHistory={getHistory}
        />
      </div>
      {user.role === "Super Admin" && corporatePlants.length > 0 && (
        <div className="panel">
          <div className="panel-head">
            <h3>Corporate Plant Overview</h3>
            <span>Company → Plant → Department → Employee</span>
          </div>
          <div className="department-cards">
            {corporatePlants.map((p: any) => (
              <div className="dept-card" key={p.id}>
                <div>
                  <b data-no-translate>{p.name}</b>
                  <span>
                    {p.code} • {p.employees} employees
                  </span>
                </div>
                <strong>
                  {p.reportedYtd}
                  <small> reported YTD</small>
                </strong>
                <div className="mini-progress">
                  <i
                    style={{
                      width: `${Math.min(100, p.reportedYtd ? Math.round((p.resolvedYtd / p.reportedYtd) * 100) : 0)}%`,
                    }}
                  />
                </div>
                <small>
                  {p.resolvedYtd} resolved • {p.open} open •{" "}
                  <b className={p.overdue ? "overdue-text" : ""}>
                    {p.overdue || 0} overdue
                  </b>
                </small>
              </div>
            ))}
          </div>
        </div>
      )}
      {recent.length > 0 && (
        <section className="recent-activity" aria-label="Recent ESO activity">
          <h3>
            <Activity size={19} />
            Live activity
          </h3>
          {recent.map((report) => (
            <button
              type="button"
              key={report.id}
              onClick={() => onOpen(report)}
            >
              <span className="recent-info">
                <b>{report.esoNo}</b>
                <span>
                  <MapPin size={13} />
                  {report.location && report.location !== "Unknown" ? (
                    <span data-no-translate>{report.location}</span>
                  ) : (
                    <span>Location not supplied</span>
                  )}
                </span>
              </span>
              <span className="recent-meta">
                <b data-state={report.status}>{report.status}</b>
                <LocalizedDate
                  value={report.createdAt}
                  format="shortDateTime"
                />
              </span>
              <ChevronRight size={16} />
            </button>
          ))}
        </section>
      )}
      {periodHistory && (
        <PlantYearSummary
          user={user}
          users={users}
          reports={periodHistory}
          tracking={tracking}
        />
      )}
      {tracking && (
        <TrackingInsights
          tracking={tracking}
          getHistory={getHistory}
          reports={reports}
          users={users}
          onOpen={onOpen}
        />
      )}
      <ReportsTable
        mobileTable
        title="Latest ESO Submissions"
        reports={reports.slice(0, 10)}
        users={users}
        onOpen={onOpen}
      />
      {targetSettingsOpen && (
        <MonthlyTargetModal
          rates={monthlyTargets}
          activeEmployees={scopedUsers.length}
          plantId={user.plantId}
          plantName={user.plantName || "Plant"}
          onClose={() => setTargetSettingsOpen(false)}
          onSaved={async () => {
            await onRefresh();
            setTargetSettingsOpen(false);
          }}
        />
      )}
      {kpiView && (
        <KpiReportsModal
          title={kpiView.title}
          reports={kpiView.reports.map(
            (item) => reports.find((r) => r.id === item.id) || item,
          )}
          users={users}
          onOpen={onOpen}
          onClose={() => {
            cancelHistory();
            setKpiView(null);
          }}
        />
      )}
    </div>
  );
}

const TARGET_MONTH_LABELS: Record<number, string> = {
  1: "JAN",
  2: "FEB",
  3: "MAR",
  4: "APR",
  5: "MAY",
  6: "JUN",
  7: "JUL",
  8: "AUG",
  9: "SEP",
  10: "OCT",
  11: "NOV",
  12: "DEC",
};

function MonthlyTargetModal({
  rates,
  activeEmployees,
  plantId,
  plantName,
  onClose,
  onSaved,
}: {
  rates: MonthlyTargetRate[];
  activeEmployees: number;
  plantId?: string;
  plantName: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [draft, setDraft] = useState(() => normalizeMonthlyTargets(rates)),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const annualTarget = annualTargetForEmployees(activeEmployees, draft);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await json("/api/targets/monthly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plantId, rates: draft }),
      });
      await onSaved();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop">
      <form className="modal monthly-target-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <h2>Monthly ESO Targets</h2>
            <span data-no-translate>{plantName} • FY October–September</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>
        <div className="modal-body monthly-target-modal-body">
          <div className="monthly-target-summary">
            <div>
              <span>Active employees</span>
              <strong>{activeEmployees}</strong>
            </div>
            <div>
              <span>Calculated FY target</span>
              <strong>{annualTarget}</strong>
            </div>
          </div>
          <p>
            Each monthly total is calculated automatically: target per employee
            × active employees.
          </p>
          <div className="monthly-target-grid">
            {draft.map((row, index) => (
              <label key={row.month}>
                <span>{TARGET_MONTH_LABELS[row.month]}</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  required
                  value={row.perEmployee}
                  onChange={(event) =>
                    setDraft((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, perEmployee: Number(event.target.value) }
                          : item,
                      ),
                    )
                  }
                />
                <small>
                  {monthlyTargetForEmployees(row.month, activeEmployees, draft)}{" "}
                  total
                </small>
              </label>
            ))}
          </div>
          {error && <div className="form-error">{error}</div>}
          <div className="form-actions">
            <button
              type="button"
              className="outline-btn"
              onClick={onClose}
              disabled={busy}
            >
              CANCEL
            </button>
            <button className="primary-btn" disabled={busy}>
              {busy ? "SAVING…" : "SAVE TARGETS"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

type DashboardPeriodMode = "week" | "month" | "fy";

function filterDashboardReports(
  reports: ESOReport[],
  mode: DashboardPeriodMode,
  offset: number,
  plantId?: string,
) {
  const { start, end } = dashboardPeriodBounds(mode, offset);
  return reports.filter((item) => {
    if (plantId && item.plantId !== plantId) return false;
    const created = localDateKey(item.createdAt);
    return created >= start && created < end;
  });
}

function shiftMonthStart(key: string, months: number) {
  const [year, month] = key.split("-").map(Number),
    date = new Date(Date.UTC(year, month - 1 + months, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function dashboardPeriodBounds(mode: DashboardPeriodMode, offset: number) {
  const periods = closurePeriodKeys();
  if (mode === "week") {
    const start = shiftDateKey(periods.weekStart, offset * 7);
    return { start, end: shiftDateKey(start, 7) };
  }
  if (mode === "month") {
    const start = shiftMonthStart(periods.monthStart, offset);
    return { start, end: shiftMonthStart(start, 1) };
  }
  const startYear = Number(periods.fyStart.slice(0, 4)) + offset,
    start = `${startYear}-10-01`;
  return { start, end: `${startYear + 1}-10-01` };
}

function formatDashboardPeriodLabel(mode: DashboardPeriodMode, offset: number) {
  const { start: startKey, end: endKeyExclusive } = dashboardPeriodBounds(
    mode,
    offset,
  );
  if (mode === "fy") return `FY${Number(startKey.slice(0, 4)) + 1}`;
  if (offset === 0) return mode === "week" ? "This week" : "This month";
  const endKey = shiftDateKey(endKeyExclusive, -1),
    start = new Date(`${startKey}T00:00:00Z`),
    end = new Date(`${endKey}T00:00:00Z`);
  if (mode === "month") {
    return start.toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: "short",
      year: "numeric",
    });
  }
  const startLabel = start.toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
    }),
    endLabel = end.toLocaleDateString("en-US", {
      timeZone: "UTC",
      month: start.getUTCMonth() === end.getUTCMonth() ? undefined : "short",
      day: "numeric",
    });
  return `${startLabel}–${endLabel}`;
}

function periodTargetLabel(mode: DashboardPeriodMode) {
  return mode === "week"
    ? "Weekly target"
    : mode === "month"
      ? "Monthly target"
      : "Annual target";
}

function DashboardPeriodPicker({
  mode,
  offset,
  onModeChange,
  onOffsetChange,
}: {
  mode: DashboardPeriodMode;
  offset: number;
  onModeChange: (mode: DashboardPeriodMode) => void;
  onOffsetChange: (offset: number) => void;
}) {
  return (
    <nav className="dashboard-period-control" aria-label="Dashboard period">
      <div className="dashboard-period-modes" role="tablist">
        {(["week", "month", "fy"] as DashboardPeriodMode[]).map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={mode === item}
            className={mode === item ? "active" : ""}
            onClick={() => onModeChange(item)}
          >
            {item === "week" ? "Week" : item === "month" ? "Month" : "FY"}
          </button>
        ))}
      </div>
      <div className="dashboard-period-navigation">
        <button
          type="button"
          aria-label="Previous period"
          onClick={() => onOffsetChange(offset - 1)}
        >
          <ChevronLeft size={16} />
        </button>
        <span aria-live="polite">
          {formatDashboardPeriodLabel(mode, offset)}
        </span>
        <button
          type="button"
          aria-label="Next period"
          onClick={() => onOffsetChange(Math.min(0, offset + 1))}
          disabled={offset >= 0}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </nav>
  );
}

function ExecutiveLeaderRow({
  label,
  name,
  meta,
  value,
  tone,
  onClick,
}: {
  label: string;
  name: string;
  meta: string;
  value: number;
  tone: "blue" | "orange" | "green";
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={`executive-leader-row executive-${tone}`}
      onClick={onClick}
      disabled={!onClick}
    >
      <span className="executive-leader-rank">
        {label === "Plant total" ? (
          <ActionBuilding2 size={19} />
        ) : tone === "green" ? (
          <Medal size={20} />
        ) : (
          <Trophy size={19} />
        )}
      </span>
      <span className="executive-leader-copy">
        <small>{label}</small>
        <b data-no-translate={onClick ? true : undefined}>{name}</b>
        {meta && <em>{meta}</em>}
      </span>
      <strong>{value}</strong>
      <ArrowUpRight size={16} />
    </button>
  );
}

export function TopEmployeeCard({
  top,
  onClick,
}: {
  top: { id: string; name: string; employeeId: string; count: number } | null;
  onClick?: () => void;
}) {
  return (
    <div
      className={`top-employee-card ${onClick ? "clickable-kpi" : ""}`}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === "Enter" || e.key === " ")) onClick();
      }}
    >
      <div className="top-employee-icon">
        <Trophy size={26} />
      </div>
      <div className="top-employee-copy">
        <span>EMPLOYEE WITH MOST ESO YTD</span>
        <strong>{top?.name || "No submissions yet"}</strong>
        {top && <em>ID {top.employeeId}</em>}
      </div>
      <div className="top-employee-score">
        <b>{top?.count || 0}</b>
        <small>ESO YTD</small>
      </div>
    </div>
  );
}

export function ClosureRateMini({
  rates,
  history,
  plantId,
}: {
  rates: ClosureRates;
  history: ESOReport[];
  plantId?: string;
}) {
  const [month, year] = useMemo(
    () => reportingRates(history, plantId, 0).periods,
    [history, plantId],
  );
  const items = [
    [
      "week",
      "This week",
      { ...rates.week, closureRate: rates.week.rate / 100 },
    ],
    [
      "month",
      "This month",
      { ...month, open: month.reported - month.closedOfReported },
    ],
    [
      "year",
      "Fiscal year",
      { ...year, open: year.reported - year.closedOfReported },
    ],
  ] as const;
  return (
    <div className="closure-rate-mini">
      <div className="closure-rate-mini-head">
        <div>
          <h3>ESO closure rate</h3>
          <span>
            Monthly and fiscal rates include closures of older reports.
          </span>
        </div>
        <CheckCircle2 size={17} />
      </div>
      <div className="closure-rate-mini-grid">
        {items.map(([key, label, period]) => (
          <div className={`closure-rate-mini-card ${key}`} key={key}>
            <div>
              <span>{label}</span>
              <strong>{formatClosureRate(period.closureRate)}</strong>
            </div>
            <div className="closure-rate-mini-bar">
              <i
                style={{
                  width: `${Math.min(1, period.closureRate ?? 0) * 100}%`,
                }}
              />
            </div>
            <small>
              {period.closed} closed · {period.reported} reported ·{" "}
              {period.open} open
            </small>
          </div>
        ))}
      </div>
    </div>
  );
}

export function KpiReportsModal({
  title,
  reports,
  users,
  onOpen,
  onClose,
}: {
  title: string;
  reports: ESOReport[];
  users: User[];
  onOpen: (r: ESOReport) => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-backdrop">
      <div
        className="modal kpi-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            <span>{reports.length} records</span>
          </div>
          <button aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="modal-body">
          <ReportsTable
            title={title}
            adminFilters
            reports={reports}
            users={users}
            onOpen={onOpen}
          />
        </div>
      </div>
    </div>
  );
}

export function TrackingInsights({
  getHistory,
  tracking,
  reports,
  users,
  onOpen,
}: {
  getHistory: HistoryLoader;
  tracking: TrackingData;
  reports: ESOReport[];
  users: User[];
  onOpen: (r: ESOReport) => void;
}) {
  const { runHistory, feedback, refreshHistory, cancelHistory } =
    useHistoryAction(getHistory);
  const [resolverView, setResolverView] = useState<{
      title: string;
      reports: ESOReport[];
    } | null>(null),
    [reporterView, setReporterView] = useState<{
      title: string;
      reports: ESOReport[];
    } | null>(null),
    [leaderboardView, setLeaderboardView] = useState<
      "reporters" | "resolvers" | null
    >(null);
  useEffect(() => {
    if (reporterView || resolverView) refreshHistory();
  }, [reports]);
  const reporterReports = (reporter: ReporterStat, reports: ESOReport[]) =>
    reports.filter(
      (r) => r.reporterId === reporter.id && inCurrentFY(r.createdAt),
    );
  const resolverReports = (resolver: ResolverStat, reports: ESOReport[]) =>
    reports.filter(
      (r) =>
        r.status === "Completed" &&
        r.resolvedBy === resolver.id &&
        inCurrentFY(r.completedAt || r.createdAt),
    );
  const openReporter = (reporter: ReporterStat) => {
    setLeaderboardView(null);
    runHistory((rows) =>
      setReporterView({
        title: `${reporter.name} — Reported ESO YTD`,
        reports: reporterReports(reporter, rows),
      }),
    );
  };
  const openResolver = (resolver: ResolverStat) => {
    setLeaderboardView(null);
    runHistory((rows) =>
      setResolverView({
        title: `${resolver.name} — Resolved ESO YTD`,
        reports: resolverReports(resolver, rows),
      }),
    );
  };
  return (
    <div className="tracking-section">
      {feedback}
      {tracking.monthly.length > 0 && (
        <MonthlyComparison
          key={tracking.year + "-" + tracking.currentMonth}
          tracking={tracking}
        />
      )}
      <div className="leaderboard-grid">
        <div className="panel reporter-panel">
          <div className="panel-head leaderboard-panel-head">
            <div>
              <h3>
                Top ESO Reporters <span>• {tracking.year} YTD</span>
              </h3>
              <span>Who reported the most ESO opportunities</span>
            </div>
            <button
              className="outline-small leaderboard-view-all"
              onClick={() => setLeaderboardView("reporters")}
            >
              VIEW ALL
            </button>
          </div>
          {tracking.reporterLeaderboard.length === 0 ? (
            <div className="empty">No ESO reports recorded yet.</div>
          ) : (
            <div className="resolver-list">
              {tracking.reporterLeaderboard.slice(0, 5).map((r, i) => (
                <div
                  className="resolver-row clickable-kpi"
                  role="button"
                  tabIndex={0}
                  key={r.id}
                  title={`Show ESO reported by ${r.name}`}
                  onClick={() => openReporter(r)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") openReporter(r);
                  }}
                >
                  <div className={`resolver-rank rank-${i + 1}`}>{i + 1}</div>
                  <div className="resolver-person">
                    <b data-no-translate>{r.name}</b>
                    <span>
                      {r.department} • {r.role}
                      {r.employeeId ? ` • ID ${r.employeeId}` : ""}
                    </span>
                  </div>
                  <div className="resolver-metric">
                    <strong>{r.reportedYtd}</strong>
                    <span>Reported YTD</span>
                  </div>
                  <div className="resolver-metric">
                    <strong>{r.reportedThisMonth}</strong>
                    <span>This month</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="panel resolver-panel">
          <div className="panel-head leaderboard-panel-head">
            <div>
              <h3>
                Top ESO Resolvers <span>• {tracking.year} YTD</span>
              </h3>
              <span>Who completed assigned corrective-action tasks</span>
            </div>
            <button
              className="outline-small leaderboard-view-all"
              onClick={() => setLeaderboardView("resolvers")}
            >
              VIEW ALL
            </button>
          </div>
          {tracking.resolverLeaderboard.length === 0 ? (
            <div className="empty">No resolved ESO tasks recorded yet.</div>
          ) : (
            <div className="resolver-list">
              {tracking.resolverLeaderboard.slice(0, 5).map((r, i) => (
                <div
                  className="resolver-row clickable-kpi"
                  role="button"
                  tabIndex={0}
                  key={r.id}
                  title={`Show ESO resolved by ${r.name}`}
                  onClick={() => openResolver(r)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") openResolver(r);
                  }}
                >
                  <div className={`resolver-rank rank-${i + 1}`}>{i + 1}</div>
                  <div className="resolver-person">
                    <b data-no-translate>{r.name}</b>
                    <span>
                      {r.department} • {r.role}
                      {r.employeeId ? ` • ID ${r.employeeId}` : ""}
                    </span>
                  </div>
                  <div className="resolver-metric">
                    <strong>{r.resolvedYtd}</strong>
                    <span>Resolved YTD</span>
                  </div>
                  <div className="resolver-metric">
                    <strong>{r.resolvedThisMonth}</strong>
                    <span>This month</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {leaderboardView && (
        <FullLeaderboardModal
          kind={leaderboardView}
          year={tracking.year}
          reporters={tracking.reporterLeaderboard}
          resolvers={tracking.resolverLeaderboard}
          onReporter={openReporter}
          onResolver={openResolver}
          onClose={() => setLeaderboardView(null)}
        />
      )}
      {reporterView && (
        <KpiReportsModal
          title={reporterView.title}
          reports={reporterView.reports}
          users={users}
          onOpen={onOpen}
          onClose={() => {
            cancelHistory();
            setReporterView(null);
          }}
        />
      )}{" "}
      {resolverView && (
        <KpiReportsModal
          title={resolverView.title}
          reports={resolverView.reports}
          users={users}
          onOpen={onOpen}
          onClose={() => {
            cancelHistory();
            setResolverView(null);
          }}
        />
      )}
    </div>
  );
}

function FullLeaderboardModal({
  kind,
  year,
  reporters,
  resolvers,
  onReporter,
  onResolver,
  onClose,
}: {
  kind: "reporters" | "resolvers";
  year: number;
  reporters: ReporterStat[];
  resolvers: ResolverStat[];
  onReporter: (row: ReporterStat) => void;
  onResolver: (row: ResolverStat) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const rows = kind === "reporters" ? reporters : resolvers;
  const filtered = rows.filter((row) =>
    `${row.name} ${row.employeeId} ${row.department} ${row.role}`
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <div className="modal-backdrop">
      <div className="modal leaderboard-modal">
        <div className="modal-head">
          <div>
            <h2>
              {kind === "reporters" ? "All ESO Reporters" : "All ESO Resolvers"}
            </h2>
            <span>
              {year} YTD • {rows.length} employees
            </span>
          </div>
          <button aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="leaderboard-modal-body">
          <label className="leaderboard-search">
            <Search size={18} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search employees…"
            />
          </label>
          <div className="full-leaderboard-list">
            {filtered.map((row, index) => {
              const reporter = row as ReporterStat,
                resolver = row as ResolverStat;
              const ytd =
                kind === "reporters"
                  ? reporter.reportedYtd
                  : resolver.resolvedYtd;
              const month =
                kind === "reporters"
                  ? reporter.reportedThisMonth
                  : resolver.resolvedThisMonth;
              return (
                <button
                  className="full-leaderboard-row"
                  key={row.id}
                  onClick={() =>
                    kind === "reporters"
                      ? onReporter(reporter)
                      : onResolver(resolver)
                  }
                >
                  <span
                    className={`resolver-rank rank-${Math.min(index + 1, 3)}`}
                  >
                    {index + 1}
                  </span>
                  <span className="resolver-person">
                    <b data-no-translate>{row.name}</b>
                    <span>
                      {row.department} • {row.role}
                      {row.employeeId ? ` • ID ${row.employeeId}` : ""}
                    </span>
                  </span>
                  <span className="resolver-metric">
                    <strong>{ytd}</strong>
                    <span>
                      {kind === "reporters" ? "Reported YTD" : "Resolved YTD"}
                    </span>
                  </span>
                  <span className="resolver-metric">
                    <strong>{month}</strong>
                    <span>This month</span>
                  </span>
                  <ChevronRight size={18} />
                </button>
              );
            })}
          </div>
          {!filtered.length && (
            <div className="empty">No matching employees.</div>
          )}
        </div>
      </div>
    </div>
  );
}

function MonthlyComparison({ tracking }: { tracking: TrackingData }) {
  const [month, setMonth] = useState(tracking.currentMonth);
  const order = (m: number) => (m + 2) % 12;
  const months = tracking.monthly
    .filter((m) => order(m.month) <= order(tracking.currentMonth))
    .sort((a, b) => order(a.month) - order(b.month));
  const current = months.find((m) => m.month === month) || months[0];
  const max = Math.max(1, ...months.flatMap((m) => [m.reported, m.resolved]));
  const date = (m: number) =>
    new Date(tracking.year - Number(m >= 10), m - 1, 15).getTime();
  return (
    <section className="panel fiscal-trend">
      <header>
        <h3>Monthly ESO activity</h3>
        <span>FY{tracking.year}</span>
      </header>
      <div className="trend-summary" aria-live="polite">
        <strong>
          <LocalizedDate value={date(current.month)} format="monthYear" />
        </strong>
        <span>
          <i />
          <span>Reported</span>
          <b>{current.reported}</b>
        </span>
        <span>
          <i />
          <span>Resolved</span>
          <b>{current.resolved}</b>
        </span>
      </div>
      <div className="trend-chart">
        {months.map((m) => {
          return (
            <button
              key={m.month}
              type="button"
              aria-pressed={m.month === current.month}
              onClick={() => setMonth(m.month)}
            >
              <span className="trend-pair">
                <i style={{ height: (m.reported / max) * 100 + "%" }}>
                  <b>
                    <span className="trend-sr">Reported </span>
                    {m.reported}
                  </b>
                </i>
                <i style={{ height: (m.resolved / max) * 100 + "%" }}>
                  <b>
                    <span className="trend-sr">Resolved </span>
                    {m.resolved}
                  </b>
                </i>
              </span>
              <LocalizedDate value={date(m.month)} format="month" />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function DepartmentPerformance({
  reporterCounts,
  getHistory,
  users,
  reports,
  onOpen,
  compact = false,
}: {
  users: User[];
  reports: ESOReport[];
  onOpen: (r: ESOReport) => void;
  compact?: boolean;
  reporterCounts?: ReporterStat[];
  getHistory?: HistoryLoader;
}) {
  const { runHistory, feedback, refreshHistory, cancelHistory } =
    useHistoryAction(getHistory || (async () => reports));
  const showDepartment = (group: any) =>
    runHistory((rows) => {
      const ids = new Set(
        users
          .filter(
            (u) =>
              u.active &&
              (u.plantId || "") === group.pid &&
              u.department === group.name,
          )
          .map((u) => u.id),
      );
      const list = rows.filter(
        (r) => ids.has(r.reporterId) && inCurrentFY(r.createdAt),
      );
      setSelectedDept({ ...group, reports: list, count: list.length });
    });
  const [selectedDept, setSelectedDept] = useState<any | null>(null),
    [expanded, setExpanded] = useState(!compact),
    multiPlant = new Set(users.map((u) => u.plantId).filter(Boolean)).size > 1,
    keys = Array.from(
      new Set(
        users
          .filter((u) => u.active)
          .map((u) => `${u.plantId || ""}::${u.department}`),
      ),
    ),
    groups = keys.map((key) => {
      const [pid, name] = key.split("::"),
        m = users.filter(
          (u) => u.active && (u.plantId || "") === pid && u.department === name,
        ),
        ids = new Set(m.map((x) => x.id)),
        deptReports = reports.filter(
          (r) => ids.has(r.reporterId) && inCurrentFY(r.createdAt),
        ),
        count = reporterCounts
          ? reporterCounts.reduce(
              (total, r) => total + (ids.has(r.id) ? r.reportedYtd : 0),
              0,
            )
          : deptReports.length,
        target = m.reduce((a, b) => a + b.annualTarget, 0),
        plant = m[0]?.plantName || "";
      return {
        key,
        pid,
        name,
        label: multiPlant && plant ? `${plant} • ${name}` : name,
        plant,
        members: m.length,
        count,
        target,
        pct: target ? Math.round((count / target) * 100) : 0,
        reports: deptReports,
      };
    });
  useEffect(() => {
    if (selectedDept && getHistory) refreshHistory();
  }, [reports]);
  return (
    <>
      <div
        className={`panel department-performance-panel ${compact ? "compact-mode" : ""} ${expanded ? "is-expanded" : ""}`}
      >
        <div className="panel-head department-performance-head">
          <div>
            <h3>Department Performance</h3>
            <span>
              {compact
                ? expanded
                  ? "Click a department to open its ESO list"
                  : "Click to expand department details"
                : "Company → Plant → Department → Employee"}
            </span>
          </div>
          {compact && (
            <button
              type="button"
              className="department-performance-toggle"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              {expanded ? "COLLAPSE" : "EXPAND"}
              <ChevronRight size={16} className={expanded ? "is-open" : ""} />
            </button>
          )}
        </div>
        {compact && !expanded && (
          <div className="department-compact-list">
            {groups.map((g) => (
              <button
                type="button"
                className="department-compact-item"
                key={g.key}
                onClick={() => showDepartment(g)}
              >
                <span>
                  <ActionBuilding2
                    size={16}
                    aria-hidden="true"
                    className="action-icon"
                  />
                  {g.label}
                </span>
                <b>
                  {g.count} <small>/ {g.target}</small>
                </b>
                <i>
                  <em style={{ width: `${Math.min(100, g.pct)}%` }} />
                </i>
              </button>
            ))}
          </div>
        )}
        {expanded && (
          <div className="department-cards">
            {groups.map((g) => (
              <button
                type="button"
                className="dept-card dept-card-button"
                key={g.key}
                onClick={() => setSelectedDept(g)}
              >
                <div>
                  <b>{g.label}</b>
                  <span>
                    {g.members} employees <ChevronRight size={15} />
                  </span>
                </div>
                <strong>
                  {g.count}
                  <small> / {g.target}</small>
                </strong>
                <div className="mini-progress">
                  <i style={{ width: `${Math.min(100, g.pct)}%` }} />
                </div>
                <small>{g.pct}% annual target</small>
              </button>
            ))}
          </div>
        )}
      </div>
      {feedback}
      {selectedDept && (
        <DepartmentDrilldown
          group={
            getHistory
              ? selectedDept
              : groups.find((g) => g.key === selectedDept.key) || selectedDept
          }
          users={users}
          onOpen={onOpen}
          onClose={() => {
            cancelHistory();
            setSelectedDept(null);
          }}
        />
      )}
    </>
  );
}

export function PlantYearSummary({
  user,
  users,
  reports,
  tracking,
}: {
  user: User;
  users: User[];
  reports: ESOReport[];
  tracking: TrackingData | null;
}) {
  const year = useMemo(
    () => reportingRates(reports, user.plantId, 0).periods[1],
    [reports, user.plantId],
  );
  const scopedUsers = user.plantId
      ? users.filter((u) => u.plantId === user.plantId)
      : users,
    activeUsers = scopedUsers.filter((u) => u.active),
    target = annualTargetForEmployees(
      activeUsers.length,
      tracking?.monthlyTargets,
    ),
    { reported, closed, closedOfReported, closureRate: completionRate } = year,
    targetPct = target
      ? Math.min(100, Math.round((reported / target) * 100))
      : 0;
  return (
    <section className="panel fy-progress">
      <header>
        <h3>
          <span data-no-translate>{user.plantName || "Plant"}</span> ·{" "}
          <span>Fiscal year progress</span>
        </h3>
        <span>{fiscalYearInfo().label}</span>
      </header>
      <div className="fy-meters">
        <div>
          <h4>
            <Target size={18} />
            Annual target
          </h4>
          <div className="fy-numbers">
            <strong>{reported}</strong>
            <span>/ {target}</span>
            <b>{targetPct}%</b>
          </div>
          <div className="fy-track">
            <i style={{ width: targetPct + "%" }} />
          </div>
          <small>
            {Math.max(0, target - reported)} <span>remaining</span>
          </small>
        </div>
        <div className="plant-closure-card">
          <h4>
            <CheckCircle2 size={18} />
            Closure rate
          </h4>
          <div className="fy-numbers">
            <strong>{closed}</strong>
            <span>/ {reported}</span>
            <b>{formatClosureRate(completionRate)}</b>
          </div>
          <div className="fy-track">
            <i
              style={{ width: Math.min(1, completionRate ?? 0) * 100 + "%" }}
            />
          </div>
          <small>
            {Math.max(0, reported - closedOfReported)} <span>still open</span>
          </small>
        </div>
      </div>
    </section>
  );
}

export function DepartmentDrilldown({
  group,
  users,
  onOpen,
  onClose,
}: {
  group: any;
  users: User[];
  onOpen: (r: ESOReport) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState("All"),
    [category, setCategory] = useState("All");
  const list = (group.reports as ESOReport[]).filter((r) => {
    const u = users.find((x) => x.id === r.reporterId),
      hay = `${r.esoNo} ${r.location || ""} ${u?.name || ""}`.toLowerCase();
    return (
      hay.includes(q.toLowerCase()) &&
      (filter === "All" ||
        r.status === filter ||
        (filter === "Critical" && r.urgency === "Critical") ||
        (filter === "Overdue" && r.overdue)) &&
      (category === "All" || r.category === category)
    );
  });
  const open = group.reports.filter(
      (r: ESOReport) => r.status === "Open",
    ).length,
    progress = group.reports.filter(
      (r: ESOReport) => r.status === "In Progress",
    ).length,
    completed = group.reports.filter(
      (r: ESOReport) => r.status === "Completed",
    ).length;
  return (
    <div className="modal-backdrop department-modal-backdrop">
      <div className="modal department-drilldown">
        <div className="modal-head">
          <div>
            <h2>{group.label}</h2>
            <span>
              {group.members} employees • {group.count} ESO YTD
            </span>
          </div>
          <button onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="modal-body">
          <div className="dept-summary">
            <div>
              <span>Total</span>
              <strong>{group.count}</strong>
            </div>
            <div>
              <span>Open</span>
              <strong>{open}</strong>
            </div>
            <div>
              <span>In Progress</span>
              <strong>{progress}</strong>
            </div>
            <div>
              <span>Completed</span>
              <strong>{completed}</strong>
            </div>
          </div>
          <div className="dept-drill-filters">
            <div className="search">
              <Search size={16} />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search ESO…"
              />
            </div>
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="All">All statuses</option>
              <option value="Open">Open</option>
              <option value="In Progress">In Progress</option>
              <option value="Completed">Completed</option>
              <option value="Overdue">Overdue</option>
              <option value="Critical">Critical</option>
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="All">All categories</option>
              <option value="Safety">Safety</option>
              <option value="Environmental">Environmental</option>
            </select>
          </div>
          <ReportsTable
            title={`ESO — ${group.label}`}
            reports={list}
            users={users}
            onOpen={onOpen}
          />
        </div>
      </div>
    </div>
  );
}

export type MonthlyTrackingPoint = {
  month: number;
  label: string;
  reported: number;
  resolved: number;
};

export type ResolverStat = {
  id: string;
  name: string;
  employeeId: string;
  department: string;
  role: string;
  resolvedYtd: number;
  resolvedThisMonth: number;
};

export type ReporterStat = {
  id: string;
  name: string;
  employeeId: string;
  department: string;
  role: string;
  reportedYtd: number;
  reportedThisMonth: number;
};

export type TrackingData = {
  year: number;
  currentMonth: number;
  monthly: MonthlyTrackingPoint[];
  reporterLeaderboard: ReporterStat[];
  resolverLeaderboard: ResolverStat[];
  closureRates?: ClosureRates;
  monthlyTargets?: MonthlyTargetRate[];
};

export type HistoryLoader = () => Promise<ESOReport[]>;
export interface DashboardSummary {
  ytd: number;
  open: number;
  inProgress: number;
  completed: number;
  critical: number;
  overdue: number;
  plantReported: number;
  plantClosed: number;
  plantOverdue: Record<string, number>;
}
function useHistoryAction(getHistory: HistoryLoader) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const active = useRef(true),
    request = useRef(0),
    last = useRef<((rows: ESOReport[]) => void) | null>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      request.current++;
    };
  }, []);
  const runHistory = async (action: (rows: ESOReport[]) => void) => {
    const token = ++request.current;
    last.current = action;
    setBusy(true);
    setError("");
    try {
      const rows = await getHistory();
      if (active.current && token === request.current) action(rows);
    } catch (e) {
      if (active.current && token === request.current)
        setError((e as Error).message);
    } finally {
      if (active.current && token === request.current) setBusy(false);
    }
  };
  return {
    runHistory,
    refreshHistory: () => {
      if (last.current) void runHistory(last.current);
    },
    cancelHistory: () => {
      request.current++;
      setBusy(false);
      setError("");
    },
    feedback: busy ? (
      <LoadingStatus label="Loading report history…" />
    ) : error ? (
      <div className="form-error" role="alert">
        {error}
        <button
          className="outline-btn"
          onClick={() => last.current && void runHistory(last.current)}
        >
          <RefreshCw size={16} />
          Retry
        </button>
      </div>
    ) : null,
  };
}
