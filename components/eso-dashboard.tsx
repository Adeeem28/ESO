"use client";
import { Building2 as ActionBuilding2 } from "lucide-react";
import { useState, useRef, useEffect, FormEvent } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Target,
  Wrench,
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
  const [targetSettingsOpen, setTargetSettingsOpen] = useState(false);
  const { runHistory, feedback, refreshHistory, cancelHistory } =
    useHistoryAction(getHistory);
  useEffect(() => {
    if (kpiView) refreshHistory();
  }, [reports]);
  useEffect(() => {
    if (user.role === "Employee") return;
    let active = true;
    getHistory()
      .then((rows) => {
        if (active) setPeriodHistory(rows);
      })
      .catch(() => {
        if (active) setPeriodHistory(null);
      });
    return () => {
      active = false;
    };
  }, [user.role, reports[0]?.id]);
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
      <div className="page">
        {feedback}
        <Title
          title="My ESO Dashboard"
          subtitle={`${user.name} • ${user.department}`}
        />
        <div className="employee-dashboard-row">
          <div
            className="employee-hero clickable-kpi"
            role="button"
            tabIndex={0}
            onClick={() =>
              openKpi((reports) => {
                const yr = reports.filter((r) => inCurrentFY(r.createdAt));
                const mine = yr.filter((r) => r.reporterId === user.id);
                return { title: `My ESO YTD — ${year}`, reports: mine };
              })
            }
          >
            <div>
              <span>ANNUAL ESO TARGET</span>
              <h2>
                {mineCount} <small>/ {user.annualTarget}</small>
              </h2>
              <div className="progress">
                <i style={{ width: `${pct}%` }} />
              </div>
              <p>
                {Math.max(0, user.annualTarget - mineCount)} reports remaining
              </p>
            </div>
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
  const periodReports = filterDashboardReports(
      periodHistory || reports,
      dashboardPeriodMode,
      dashboardPeriodOffset,
    ),
    periodLabel = formatDashboardPeriodLabel(
      dashboardPeriodMode,
      dashboardPeriodOffset,
    ),
    open = periodReports.filter((r) => r.status === "Open").length,
    inProgress = periodReports.filter((r) => r.status === "In Progress").length,
    completed = periodReports.filter((r) => r.status === "Completed").length,
    critical = periodReports.filter(
      (r) => r.urgency === "Critical" && r.status !== "Completed",
    ).length,
    overdue = periodReports.filter((r) => r.overdue).length,
    topResolver = tracking?.resolverLeaderboard[0] || null,
    currentPeriodMetrics = tracking?.closureRates?.[
      dashboardPeriodMode === "fy" ? "year" : dashboardPeriodMode
    ],
    ytdValue =
      periodHistory !== null
        ? periodReports.length
        : dashboardPeriodOffset === 0
          ? (currentPeriodMetrics?.reported ?? periodReports.length)
          : periodReports.length,
    openValue =
      periodHistory !== null
        ? open
        : dashboardPeriodOffset === 0
          ? (currentPeriodMetrics?.open ?? open)
          : open,
    progressValue = inProgress,
    completedValue =
      periodHistory !== null
        ? completed
        : dashboardPeriodOffset === 0
          ? (currentPeriodMetrics?.closed ?? completed)
          : completed,
    criticalValue = critical,
    overdueValue = overdue,
    scopedUsers = users.filter(
      (item) => item.active && (!user.plantId || item.plantId === user.plantId),
    ),
    monthlyTargets = normalizeMonthlyTargets(tracking?.monthlyTargets),
    annualTarget = annualTargetForEmployees(scopedUsers.length, monthlyTargets),
    closedInPeriod =
      periodHistory === null && dashboardPeriodOffset === 0
        ? (currentPeriodMetrics?.closed ?? completed)
        : periodReports.filter(
            (item) => item.status === "Completed" || item.completedAt,
          ).length,
    closureRate =
      periodHistory === null && dashboardPeriodOffset === 0
        ? (currentPeriodMetrics?.rate ?? 0)
        : ytdValue
          ? Math.min(100, Math.round((closedInPeriod / ytdValue) * 100))
          : 0,
    targetMonth = Number(
      dashboardPeriodBounds(dashboardPeriodMode, dashboardPeriodOffset).start.slice(5, 7),
    ),
    periodTarget =
      dashboardPeriodMode === "week"
        ? Math.ceil(annualTarget / 52)
        : dashboardPeriodMode === "month"
          ? monthlyTargetForEmployees(targetMonth, scopedUsers.length, monthlyTargets)
          : annualTarget,
    targetProgress = periodTarget
      ? Math.min(100, Math.round((ytdValue / periodTarget) * 100))
      : 0;
  const refreshDashboard = async () => {
    await onRefresh();
    try {
      setPeriodHistory(await getHistory());
    } catch {
      setPeriodHistory(null);
    }
  };
  return (
    <div className="page executive-dashboard">
      {feedback}
      <div className="dashboard-heading">
        <Title
          title="ESO Dashboard"
          subtitle={`${year} • ${user.plantName || "Company overview"}`}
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
            onClick={refreshDashboard}
            disabled={refreshing}
          >
            <RefreshCw size={16} className={refreshing ? "spin" : ""} />{" "}
            {refreshing ? "REFRESHING…" : "REFRESH"}
          </button>
          <button className="primary-btn compact" onClick={onReport}>
            <Plus size={17} /> REPORT ESO
          </button>
        </div>
      </div>
      <div className="executive-kpi-ribbon">
        <ExecutiveKpi
          label="ESO reported"
          value={ytdValue}
          context={`${periodLabel} submissions`}
          tone="blue"
          onClick={() =>
            openKpi((rows) => ({
              title: `ESO reported — ${periodLabel}`,
              reports: filterDashboardReports(
                rows,
                dashboardPeriodMode,
                dashboardPeriodOffset,
              ),
            }))
          }
        />
        <ExecutiveKpi
          label="Open"
          value={openValue}
          context={`${periodLabel} open reports`}
          tone="orange"
          onClick={() =>
            openKpi((rows) => ({
              title: "Open ESO",
              reports: filterDashboardReports(
                rows,
                dashboardPeriodMode,
                dashboardPeriodOffset,
              ).filter(
                (item) => item.status === "Open",
              ),
            }))
          }
        />
        <ExecutiveKpi
          label="In progress"
          value={progressValue}
          context={`${periodLabel} active actions`}
          tone="purple"
          onClick={() =>
            openKpi((rows) => ({
              title: "ESO In Progress",
              reports: filterDashboardReports(
                rows,
                dashboardPeriodMode,
                dashboardPeriodOffset,
              ).filter(
                (item) => item.status === "In Progress",
              ),
            }))
          }
        />
        <ExecutiveKpi
          label="Completed"
          value={completedValue}
          context={`${periodLabel} completions`}
          tone="green"
          onClick={() =>
            openKpi((rows) => ({
              title: "Completed ESO",
              reports: filterDashboardReports(
                rows,
                dashboardPeriodMode,
                dashboardPeriodOffset,
              ).filter(
                (item) => item.status === "Completed",
              ),
            }))
          }
        />
      </div>

      <div className="executive-pulse-grid">
        <section className="panel executive-health-panel">
          <div className="panel-head">
            <div>
              <h3>Plant health</h3>
              <span>{periodHealthSubtitle(dashboardPeriodMode)}</span>
            </div>
            {canAdmin(user.role) && (
              <button
                type="button"
                className="outline-small monthly-target-settings-button"
                onClick={() => setTargetSettingsOpen(true)}
              >
                <Settings2 size={14} /> TARGETS
              </button>
            )}
          </div>
          <ExecutiveHealthRow
            label="Closure rate"
            value={`${closureRate}%`}
            progress={closureRate}
            tone="green"
            onClick={() =>
              openKpi((rows) => ({
                title: "Completed ESO",
                reports: rows.filter((item) => item.status === "Completed"),
              }))
            }
          />
          <ExecutiveHealthRow
            label={periodTargetLabel(dashboardPeriodMode)}
            value={`${ytdValue} / ${periodTarget}`}
            progress={targetProgress}
            tone="blue"
            onClick={() =>
              openKpi((rows) => ({
                title: `All ESO YTD — ${year}`,
                reports: rows.filter((item) => inCurrentFY(item.createdAt)),
              }))
            }
          />
          <ExecutiveHealthRow
            label="Critical open"
            value={String(criticalValue)}
            progress={ytdValue ? Math.round((criticalValue / ytdValue) * 100) : 0}
            tone="red"
            onClick={() =>
              openKpi((rows) => ({
                title: "Critical Open ESO",
                reports: rows.filter(
                  (item) =>
                    item.urgency === "Critical" && item.status !== "Completed",
                ),
              }))
            }
          />
          <ExecutiveHealthRow
            label="Overdue tasks"
            value={String(overdueValue)}
            progress={ytdValue ? Math.round((overdueValue / ytdValue) * 100) : 0}
            tone="red"
            onClick={() =>
              openKpi((rows) => ({
                title: "Overdue Corrective Actions",
                reports: rows.filter((item) => item.overdue),
              }))
            }
          />
        </section>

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
            value={ytdValue}
            tone="blue"
            onClick={() =>
              openKpi((rows) => ({
                title: `All ESO YTD — ${year}`,
                reports: rows.filter((item) => inCurrentFY(item.createdAt)),
              }))
            }
          />
        </section>
      </div>

      <div className="dashboard-summary-grid dashboard-summary-legacy">
        <StatCard
          label="ESO YTD"
          value={summary?.ytd ?? yr.length}
          color="blue"
          icon={<FileText size={22} />}
          onClick={() =>
            openKpi((reports) => {
              const yr = reports.filter((r) => inCurrentFY(r.createdAt));
              const mine = yr.filter((r) => r.reporterId === user.id);
              return { title: `All ESO YTD — ${year}`, reports: yr };
            })
          }
        />
        <StatCard
          label="OPEN"
          value={summary?.open ?? open}
          color="orange"
          icon={<AlertCircle size={22} />}
          onClick={() =>
            openKpi((reports) => {
              const yr = reports.filter((r) => inCurrentFY(r.createdAt));
              const mine = yr.filter((r) => r.reporterId === user.id);
              return {
                title: "Open ESO",
                reports: reports.filter((r) => r.status === "Open"),
              };
            })
          }
        />
        <StatCard
          label="IN PROGRESS"
          value={summary?.inProgress ?? inProgress}
          color="purple"
          icon={<LoaderCircle size={22} />}
          onClick={() =>
            openKpi((reports) => {
              const yr = reports.filter((r) => inCurrentFY(r.createdAt));
              const mine = yr.filter((r) => r.reporterId === user.id);
              return {
                title: "ESO In Progress",
                reports: reports.filter((r) => r.status === "In Progress"),
              };
            })
          }
        />
        <StatCard
          label="COMPLETED"
          value={summary?.completed ?? completed}
          color="green"
          icon={<CheckCircle2 size={22} />}
          onClick={() =>
            openKpi((reports) => {
              const yr = reports.filter((r) => inCurrentFY(r.createdAt));
              const mine = yr.filter((r) => r.reporterId === user.id);
              return {
                title: "Completed ESO",
                reports: reports.filter((r) => r.status === "Completed"),
              };
            })
          }
        />

        <div
          className="critical-highlight clickable-kpi"
          role="button"
          tabIndex={0}
          onClick={() =>
            openKpi((reports) => {
              const yr = reports.filter((r) => inCurrentFY(r.createdAt));
              const mine = yr.filter((r) => r.reporterId === user.id);
              return {
                title: "Critical Open ESO",
                reports: reports.filter(
                  (r) => r.urgency === "Critical" && r.status !== "Completed",
                ),
              };
            })
          }
        >
          <div>
            <span>CRITICAL OPEN</span>
            <strong>{summary?.critical ?? critical}</strong>
          </div>
          <div className="critical-icon">
            <ShieldAlert size={26} />
          </div>
        </div>
        <div
          className="overdue-highlight clickable-kpi"
          role="button"
          tabIndex={0}
          onClick={() =>
            openKpi((reports) => {
              const yr = reports.filter((r) => inCurrentFY(r.createdAt));
              const mine = yr.filter((r) => r.reporterId === user.id);
              return {
                title: "Overdue Corrective Actions",
                reports: reports.filter((r) => r.overdue),
              };
            })
          }
        >
          <div>
            <span>OVERDUE</span>
            <strong>{summary?.overdue ?? overdue}</strong>
          </div>
          <div className="overdue-icon">
            <CalendarClock size={26} />
          </div>
        </div>

        <TopResolverCard
          top={topResolver}
          onClick={
            topResolver
              ? () =>
                  openKpi((reports) => {
                    const yr = reports.filter((r) => inCurrentFY(r.createdAt));
                    const mine = yr.filter((r) => r.reporterId === user.id);
                    return {
                      title: `${topResolver.name} — Resolved ESO YTD`,
                      reports: reports.filter(
                        (r) =>
                          r.status === "Completed" &&
                          r.resolvedBy === topResolver.id &&
                          inCurrentFY(r.completedAt || r.createdAt),
                      ),
                    };
                  })
              : undefined
          }
        />
        <TopEmployeeCard
          top={topEmployeeYtd}
          onClick={
            topEmployeeYtd
              ? () =>
                  openKpi((reports) => {
                    const yr = reports.filter((r) => inCurrentFY(r.createdAt));
                    const mine = yr.filter((r) => r.reporterId === user.id);
                    return {
                      title: `${topEmployeeYtd.name} — ESO YTD`,
                      reports: yr.filter(
                        (r) => r.reporterId === topEmployeeYtd.id,
                      ),
                    };
                  })
              : undefined
          }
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
      <DepartmentPerformance
        users={users}
        reports={reports}
        onOpen={onOpen}
        compact
        reporterCounts={tracking?.reporterLeaderboard}
        getHistory={getHistory}
      />
      {reports.length > 0 && (
        <section className="executive-activity-strip" aria-label="Recent ESO activity">
          <span className="executive-activity-label">
            <LoaderCircle size={16} />
            <b>Live activity</b>
          </span>
          <span>
            <b>{reports[0].esoNo}</b> reported in {reports[0].location}
          </span>
          {reports[1] && (
            <span>
              <b>{reports[1].esoNo}</b> • {reports[1].status}
            </span>
          )}
          <button type="button" onClick={() => onOpen(reports[0])}>
            OPEN LATEST <ChevronRight size={15} />
          </button>
        </section>
      )}
      <PlantYearSummary
        user={user}
        users={users}
        reports={reports}
        tracking={tracking}
        summary={summary}
      />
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
            <div><span>Active employees</span><strong>{activeEmployees}</strong></div>
            <div><span>Calculated FY target</span><strong>{annualTarget}</strong></div>
          </div>
          <p>Each monthly total is calculated automatically: target per employee × active employees.</p>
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
                <small>{monthlyTargetForEmployees(row.month, activeEmployees, draft)} total</small>
              </label>
            ))}
          </div>
          {error && <div className="form-error">{error}</div>}
          <div className="form-actions">
            <button type="button" className="outline-btn" onClick={onClose} disabled={busy}>CANCEL</button>
            <button className="primary-btn" disabled={busy}>{busy ? "SAVING…" : "SAVE TARGETS"}</button>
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
) {
  const { start, end } = dashboardPeriodBounds(mode, offset);
  return reports.filter((item) => {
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

function formatDashboardPeriodLabel(
  mode: DashboardPeriodMode,
  offset: number,
) {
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
  const
    startLabel = start.toLocaleDateString("en-US", {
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

function periodHealthSubtitle(mode: DashboardPeriodMode) {
  return mode === "week"
    ? "Weekly exceptions and momentum"
    : mode === "month"
      ? "Monthly exceptions and momentum"
      : "Fiscal year exceptions and momentum";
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

function ExecutiveKpi({
  label,
  value,
  context,
  tone,
  onClick,
}: {
  label: string;
  value: number;
  context: string;
  tone: "blue" | "orange" | "purple" | "green";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`executive-kpi executive-${tone}`}
      onClick={onClick}
    >
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{context}</small>
    </button>
  );
}

function ExecutiveHealthRow({
  label,
  value,
  progress,
  tone,
  onClick,
}: {
  label: string;
  value: string;
  progress: number;
  tone: "blue" | "green" | "red";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`executive-health-row executive-${tone}`}
      onClick={onClick}
    >
      <span>{label}</span>
      <b>{value}</b>
      <i aria-hidden="true">
        <em style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
      </i>
    </button>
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
        {label === "Plant total" ? <ActionBuilding2 size={16} /> : "1"}
      </span>
      <span className="executive-leader-copy">
        <small>{label}</small>
        <b data-no-translate>{name}</b>
        {meta && <em>{meta}</em>}
      </span>
      <strong>{value}</strong>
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

export function TopResolverCard({
  top,
  onClick,
}: {
  top: ResolverStat | null;
  onClick?: () => void;
}) {
  return (
    <div
      className={`top-employee-card top-resolver-card ${onClick ? "clickable-kpi" : ""}`}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === "Enter" || e.key === " ")) onClick();
      }}
    >
      <div className="top-employee-icon top-resolver-icon">
        <Wrench size={26} />
      </div>
      <div className="top-employee-copy">
        <span>TOP ESO RESOLVER YTD</span>
        <strong>{top?.name || "No resolutions yet"}</strong>
        {top && (
          <em>
            {top.role}
            {top.employeeId ? ` • ID ${top.employeeId}` : ""}
          </em>
        )}
      </div>
      <div className="top-employee-score">
        <b>{top?.resolvedYtd || 0}</b>
        <small>RESOLVED YTD</small>
      </div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  color,
  icon,
  onClick,
}: {
  label: string;
  value: number;
  color: string;
  icon: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <div
      className={`stat-card ${color} ${onClick ? "clickable-kpi" : ""}`}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === "Enter" || e.key === " ")) onClick();
      }}
    >
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
      </div>
      <div className="stat-icon">{icon}</div>
    </div>
  );
}

export function ClosureRateMini({ rates }: { rates: ClosureRates }) {
  const items = [
    ["week", "This week", rates.week],
    ["month", "This month", rates.month],
    ["year", "Fiscal year", rates.year],
  ] as const;
  return (
    <div className="closure-rate-mini">
      <div className="closure-rate-mini-head">
        <div>
          <h3>ESO closure rate</h3>
          <span>Closed from reports created in each period</span>
        </div>
        <CheckCircle2 size={17} />
      </div>
      <div className="closure-rate-mini-grid">
        {items.map(([key, label, period]) => (
          <div className={`closure-rate-mini-card ${key}`} key={key}>
            <div>
              <span>{label}</span>
              <strong>{period.rate}%</strong>
            </div>
            <div className="closure-rate-mini-bar">
              <i style={{ width: `${period.rate}%` }} />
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
      <div className="modal kpi-modal">
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            <span>{reports.length} records</span>
          </div>
          <button onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="modal-body">
          <ReportsTable
            title={title}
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
  const maxReported = Math.max(1, ...tracking.monthly.map((x) => x.reported)),
    maxResolved = Math.max(1, ...tracking.monthly.map((x) => x.resolved));
  const current = tracking.monthly[tracking.currentMonth - 1],
    [resolverView, setResolverView] = useState<{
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
      <div className="tracking-summary-grid">
        <MonthlyPanel
          title="ESO Reported per Month"
          subtitle={`Calendar month • 1st to 1st • ${tracking.year}`}
          data={tracking.monthly}
          field="reported"
          max={maxReported}
          currentValue={current?.reported || 0}
          currentMonth={tracking.currentMonth}
        />
        <MonthlyPanel
          title="ESO Resolved per Month"
          subtitle={`Calendar month • 1st to 1st • ${tracking.year}`}
          data={tracking.monthly}
          field="resolved"
          max={maxResolved}
          currentValue={current?.resolved || 0}
          currentMonth={tracking.currentMonth}
        />
      </div>
      <div className="leaderboard-grid">
        <div className="panel reporter-panel">
          <div className="panel-head leaderboard-panel-head">
            <div>
              <h3>
                Top ESO Reporters <span>• {tracking.year} YTD</span>
              </h3>
              <span>Who reported the most ESO opportunities</span>
            </div>
            <button className="outline-small leaderboard-view-all" onClick={() => setLeaderboardView("reporters")}>VIEW ALL</button>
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
                    if (e.key === "Enter" || e.key === " ")
                      openReporter(r);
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
            <button className="outline-small leaderboard-view-all" onClick={() => setLeaderboardView("resolvers")}>VIEW ALL</button>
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
                    if (e.key === "Enter" || e.key === " ")
                      openResolver(r);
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
            <h2>{kind === "reporters" ? "All ESO Reporters" : "All ESO Resolvers"}</h2>
            <span>{year} YTD • {rows.length} employees</span>
          </div>
          <button aria-label="Close" onClick={onClose}><X /></button>
        </div>
        <div className="leaderboard-modal-body">
          <label className="leaderboard-search"><Search size={18}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search employees…" /></label>
          <div className="full-leaderboard-list">
            {filtered.map((row, index) => {
              const reporter = row as ReporterStat, resolver = row as ResolverStat;
              const ytd = kind === "reporters" ? reporter.reportedYtd : resolver.resolvedYtd;
              const month = kind === "reporters" ? reporter.reportedThisMonth : resolver.resolvedThisMonth;
              return <button className="full-leaderboard-row" key={row.id} onClick={() => kind === "reporters" ? onReporter(reporter) : onResolver(resolver)}>
                <span className={`resolver-rank rank-${Math.min(index + 1, 3)}`}>{index + 1}</span>
                <span className="resolver-person"><b data-no-translate>{row.name}</b><span>{row.department} • {row.role}{row.employeeId ? ` • ID ${row.employeeId}` : ""}</span></span>
                <span className="resolver-metric"><strong>{ytd}</strong><span>{kind === "reporters" ? "Reported YTD" : "Resolved YTD"}</span></span>
                <span className="resolver-metric"><strong>{month}</strong><span>This month</span></span>
                <ChevronRight size={18}/>
              </button>;
            })}
          </div>
          {!filtered.length && <div className="empty">No matching employees.</div>}
        </div>
      </div>
    </div>
  );
}

export function MonthlyPanel({
  title,
  subtitle,
  data,
  field,
  max,
  currentValue,
  currentMonth,
}: {
  title: string;
  subtitle: string;
  data: MonthlyTrackingPoint[];
  field: "reported" | "resolved";
  max: number;
  currentValue: number;
  currentMonth: number;
}) {
  return (
    <div className={`panel monthly-panel ${field}`}>
      <div className="panel-head">
        <div>
          <h3>{title}</h3>
          <span>{subtitle}</span>
        </div>
        <div className="month-current">
          <strong>{currentValue}</strong>
          <small>THIS MONTH</small>
        </div>
      </div>
      <div className="month-grid">
        {data.map((m) => (
          <div
            className={`month-cell ${m.month === currentMonth ? "current" : ""}`}
            key={m.month}
          >
            <span>{m.label}</span>
            <strong>{m[field]}</strong>
            <div className="month-bar">
              <i
                style={{
                  height: `${Math.max(m[field] ? 14 : 2, Math.round((m[field] / max) * 100))}%`,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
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
        className={`panel department-performance-panel ${compact ? "compact-mode" : ""}`}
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
  summary,
  user,
  users,
  reports,
  tracking,
}: {
  user: User;
  users: User[];
  reports: ESOReport[];
  tracking: TrackingData | null;
  summary?: DashboardSummary | null;
}) {
  const scopedUsers = user.plantId
      ? users.filter((u) => u.plantId === user.plantId)
      : users,
    scopedReports = user.plantId
      ? reports.filter((r) => r.plantId === user.plantId)
      : reports,
    activeUsers = scopedUsers.filter((u) => u.active),
    yearReports = scopedReports.filter((r) => inCurrentFY(r.createdAt)),
    target = annualTargetForEmployees(activeUsers.length, tracking?.monthlyTargets),
    reported = summary?.plantReported ?? yearReports.length,
    closed =
      summary?.plantClosed ??
      yearReports.filter(
        (r) => r.status === "Completed" || Boolean(r.completedAt),
      ).length,
    completionRate = reported
      ? Math.round((closed / reported) * 100)
      : tracking?.closureRates?.year.rate || 0,
    targetPct = target
      ? Math.min(100, Math.round((reported / target) * 100))
      : 0;
  return (
    <div className="plant-year-summary">
      <div className="plant-year-card plant-target-card">
        <div className="plant-year-card-head">
          <div>
            <span>PLANT ESO / ANNUAL TARGET</span>
            <h3>
              {user.plantName || "Plant"}{" "}
              <small>• FY {tracking?.year || fiscalYearInfo().label}</small>
            </h3>
          </div>
          <Target size={20} />
        </div>
        <div className="plant-year-value">
          <strong>{reported}</strong>
          <span>/ {target}</span>
        </div>
        <div className="plant-year-progress">
          <i style={{ width: `${targetPct}%` }} />
        </div>
        <small>
          {targetPct}% of annual target • {Math.max(0, target - reported)}{" "}
          remaining
        </small>
      </div>
      <div className="plant-year-card plant-closure-card">
        <div className="plant-year-card-head">
          <div>
            <span>PLANT CLOSURE RATE</span>
            <h3>
              Fiscal year{" "}
              <small>• {tracking?.year || fiscalYearInfo().label}</small>
            </h3>
          </div>
          <CheckCircle2 size={20} />
        </div>
        <div className="plant-year-value">
          <strong>{completionRate}%</strong>
          <span>
            {closed} closed / {reported} reported
          </span>
        </div>
        <div className="plant-year-progress">
          <i style={{ width: `${completionRate}%` }} />
        </div>
        <small>
          {Math.max(0, reported - closed)} open from this fiscal year's reports
        </small>
      </div>
    </div>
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

