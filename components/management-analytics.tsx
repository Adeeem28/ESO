"use client";
import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileDown,
  Files,
  MapPin,
  RefreshCw,
  Target,
  UsersRound,
  ChartBar,
  TrendingUp,
} from "lucide-react";
import type { ESOReport, User } from "@/types";
import { KpiReportsModal } from "./eso-dashboard";
import { Title } from "./eso-shared";
import {
  management,
  lastWeek,
  duration,
  severity,
  type Analysis,
  type WindowKey,
} from "@/lib/management";
import { formatClosureRate as pct } from "@/lib/reporting-rates";
import type { MonthlyTargetRate } from "@/lib/monthly-targets";

type Inspect = (label: string, rows: ESOReport[]) => void;
const decimal = (n: number | null) => (n == null ? "—" : n.toFixed(2));
const windows: Record<WindowKey, string> = {
  week: "This week",
  previous: "Last week",
  month: "MTD",
  year: "YTD",
};
const dateLabel = (iso: string) =>
  iso.slice(8) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4);
const monthLabel = (s: string) =>
  [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ][Number(s.slice(5)) - 1];
function Expand({
  open,
  toggle,
  count,
}: {
  open: boolean;
  toggle: () => void;
  count: number;
}) {
  return (
    <button
      type="button"
      className="ma-expand"
      aria-expanded={open}
      onClick={toggle}
    >
      <span>{open ? "Show less" : "View all"}</span> ({count}){" "}
      <ChevronDown size={15} />
    </button>
  );
}
function Trend({ data, inspect }: { data: Analysis; inspect: Inspect }) {
  const [selected, setSelected] = useState<number | null>(null);
  const months = data.months,
    idx = selected ?? months.length - 1,
    current = months[idx];
  return (
    <article className="ma-panel ma-trend">
      <h2>
        <TrendingUp /> Monthly trend <small>FY{data.year}</small>
      </h2>
      <p>Choose a month to inspect its reports and closures.</p>
      {(["contact", "closure"] as const).map((metric) => {
        const peak = Math.max(
          ...months.map((m) => m[metric] || 0),
          metric === "contact" ? 0.01 : 1,
        );
        const width = 100 / Math.max(months.length, 4);
        const x = (i: number) => width * (i + 0.5);
        const y = (v: number) => 90 - (78 * v) / peak;
        const points = months.map((m) => m[metric]);
        return (
          <div className={"ma-series " + metric} key={metric}>
            <div>
              <strong>
                {metric === "contact" ? "Contact rate" : "Closure rate"}
              </strong>
              <b>
                {metric === "contact"
                  ? decimal(current.contact)
                  : pct(current.closure)}
              </b>
            </div>
            <div className="ma-plot">
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {points.map((v, i) =>
                  v !== null && i > 0 && points[i - 1] != null ? (
                    <line
                      key={i}
                      x1={x(i - 1)}
                      x2={x(i)}
                      y1={y(points[i - 1]!)}
                      y2={y(v)}
                      vectorEffect="non-scaling-stroke"
                      stroke="currentColor"
                      strokeWidth="2.5"
                    />
                  ) : null,
                )}
              </svg>
              {months.map((m, i) => (
                <button
                  key={m.key}
                  style={{ width: width + "%" }}
                  aria-pressed={i === idx}
                  aria-label={
                    m.key +
                    " " +
                    (metric === "contact" ? decimal(m.contact) : pct(m.closure))
                  }
                  onClick={() => setSelected(i)}
                >
                  {m[metric] == null ? (
                    <em>—</em>
                  ) : (
                    <i style={{ top: y(m[metric]!) + "%" }} />
                  )}
                  <span>{monthLabel(m.key)}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <div className="ma-month">
        <strong>{current.key}</strong>
        <button onClick={() => inspect(current.key, current.items)}>
          <span>Reported</span> <b>{current.items.length}</b>
        </button>
        <button onClick={() => inspect(current.key, current.completed)}>
          <span>Closed</span> <b>{current.completed.length}</b>
        </button>
      </div>
    </article>
  );
}
export default function ManagementAnalytics({
  user,
  users,
  reports,
  rates,
  onOpen,
  onRefresh,
}: {
  user: User;
  users: User[];
  reports: ESOReport[];
  rates?: MonthlyTargetRate[];
  onOpen: (r: ESOReport) => void;
  onRefresh: () => void;
}) {
  const [period, setPeriod] = useState<WindowKey>("month"),
    [more, setMore] = useState(false),
    [allTeams, setAllTeams] = useState(false),
    [sort, setSort] = useState("volume"),
    [detail, setDetail] = useState<{ name: string; rows: ESOReport[] } | null>(
      null,
    );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const now = useMemo(() => new Date(), [reports, period]);
  const last = lastWeek(now);
  const a = useMemo(
    () => management(reports, users, user.plantId || "", rates, period, now),
    [reports, users, user.plantId, rates, period, now],
  );
  const inspect: Inspect = (name, rows) => setDetail({ name, rows });
  const teams = [...a.departments].sort((x, y) =>
    sort === "closure"
      ? (y.closure ?? -1) - (x.closure ?? -1)
      : sort === "per"
        ? (y.contact ?? -1) - (x.contact ?? -1)
        : y.items.length - x.items.length,
  );
  const cellsMax = Math.max(
    1,
    ...a.hotspots.map((s) => Math.max(...s.cells.map((c) => c.length))),
  );
  async function download() {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/management/weekly", {
        cache: "no-store",
      });
      if (
        !response.ok ||
        !response.headers.get("Content-Type")?.includes("application/pdf")
      )
        throw new Error();
      const url = URL.createObjectURL(await response.blob()),
        link = document.createElement("a");
      link.href = url;
      link.download = "ESO-weekly-" + last.from + ".pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  const kpis = [
    {
      name: "Reported",
      value: a.reports.length,
      icon: Files,
      items: a.reports,
    },
    {
      name: "Closed in period",
      value: a.closed.length,
      icon: CheckCircle2,
      items: a.closed,
    },
    {
      name: "Closure rate",
      value: pct(a.closure),
      icon: ChartNoAxesCombined,
      items: a.closed,
    },
    {
      name: "Avg. closure time",
      value: duration(a.mean),
      icon: Clock3,
      items: a.timed,
    },
  ];
  const projected = a.target ? Math.round((a.forecast / a.target) * 100) : null;
  return (
    <div className="page ma">
      <div className="ma-heading">
        <Title
          title="Management Analytics"
          subtitle={user.plantName + " · FY" + a.year}
        />
        <div className="ma-actions">
          <button
            className="ma-refresh"
            onClick={onRefresh}
            aria-label="Refresh"
          >
            <RefreshCw size={17} />
          </button>
          <button className="ma-download" onClick={download} disabled={busy}>
            <FileDown size={20} />
            <span>
              <strong>{busy ? "Preparing PDF…" : "Weekly PDF"}</strong>
              <small>
                {dateLabel(last.from)} – {dateLabel(last.through)}
              </small>
            </span>
          </button>
        </div>
      </div>
      {error && (
        <div className="form-error" role="alert">
          Could not generate weekly report.
        </div>
      )}
      <div className="ma-tools">
        <div>
          {(Object.keys(windows) as WindowKey[]).map((k) => (
            <button
              key={k}
              aria-pressed={period === k}
              onClick={() => {
                setPeriod(k);
                setMore(false);
                setAllTeams(false);
              }}
            >
              {windows[k]}
            </button>
          ))}
        </div>
        <span>
          <CalendarDays size={15} />
          {dateLabel(a.from)} – {dateLabel(a.through)}
        </span>
      </div>
      <div className="ma-kpis">
        {kpis.map(({ name, value, items, icon: Icon }) => (
          <button key={name} onClick={() => inspect(name, items)}>
            <span>
              <Icon size={17} />
              <span>{name}</span>
            </span>
            <b>{value}</b>
            <ArrowUpRight size={15} />
          </button>
        ))}
      </div>
      <div className="ma-forecast">
        <div>
          <strong>
            <Target size={19} /> <span>Annual target forecast</span>
          </strong>
          <div className="ma-number">
            {a.forecast} <small>/ {a.target}</small>
          </div>
          <span>
            <span>Projected attainment</span>{" "}
            <b>{projected == null ? "—" : projected + "%"}</b>
          </span>
        </div>
        <div className="ma-progress">
          <div>
            <span>Reported YTD</span>
            <b>
              {a.ytd} / {a.target}
            </b>
          </div>
          <div className="ma-track">
            <i
              style={{
                width:
                  Math.min(100, a.target ? (a.forecast / a.target) * 100 : 0) +
                  "%",
              }}
            />
            <b
              style={{
                width:
                  Math.min(100, a.target ? (a.ytd / a.target) * 100 : 0) + "%",
              }}
            />
          </div>
          <div>
            <span>
              {a.headcount} <span>active employees</span>
            </span>
            <span>
              {a.elapsed} / {a.totalDays} <span>days</span>
            </span>
          </div>
        </div>
        <div className="ma-gap" data-behind={a.forecast < a.target}>
          <small>
            {!a.target
              ? "—"
              : a.forecast > a.target
                ? "Above target"
                : a.forecast === a.target
                  ? "On target"
                  : "Below target"}
          </small>
          <b>
            {a.target
              ? (a.forecast === a.target
                  ? ""
                  : a.forecast > a.target
                    ? "+"
                    : "−") + Math.abs(a.forecast - a.target)
              : "—"}
          </b>
          <small>At the current daily pace</small>
        </div>
      </div>
      <div className="ma-grid">
        <article className="ma-panel ma-heat">
          <h2>
            <MapPin />
            Location heatmap{" "}
            <small>
              {a.open.length} <span>open</span>
            </small>
          </h2>
          <p>Issues reported in this period and still open at its end.</p>
          <div className="ma-matrix">
            <div>
              <span>Location</span>
              {severity.map((s) => (
                <span key={s}>{s}</span>
              ))}
            </div>
            {a.hotspots.slice(0, more ? undefined : 7).map((h) => (
              <div key={h.name}>
                <button
                  data-no-translate
                  onClick={() => inspect(h.name, h.items)}
                >
                  {h.name}
                </button>
                {h.cells.map((c, j) => (
                  <button
                    key={j}
                    disabled={!c.length}
                    data-level={j}
                    aria-label={h.name + " · " + severity[j] + " · " + c.length}
                    style={
                      {
                        "--heat": 15 + (35 * c.length) / cellsMax + "%",
                      } as React.CSSProperties
                    }
                    onClick={() => inspect(h.name + " · " + severity[j], c)}
                  >
                    {c.length || "–"}
                  </button>
                ))}
              </div>
            ))}
          </div>
          {!a.open.length && (
            <p className="ma-empty">No open issues in this period.</p>
          )}
          {a.hotspots.length > 7 && (
            <Expand
              count={a.hotspots.length}
              open={more}
              toggle={() => setMore(!more)}
            />
          )}
        </article>
        <article className="ma-panel ma-pareto">
          <h2>
            <ChartBar /> Problem Pareto{" "}
            <small>
              {a.problems.length} <span>issues</span>
            </small>
          </h2>
          <p>Grouped by description keywords. Each issue counts once.</p>
          <div className="ma-legend">
            <span>Problem group</span>
            <span>Count</span>
            <span>Cumulative</span>
          </div>
          {a.pareto.map((g) => (
            <button key={g.name} onClick={() => inspect(g.name, g.items)}>
              <span>
                <span>{g.name}</span>
                <i>
                  <b
                    style={{
                      width:
                        (g.items.length / a.pareto[0].items.length) * 100 + "%",
                    }}
                  />
                </i>
              </span>
              <b>{g.items.length}</b>
              <span className={g.cumulative - g.share < 0.8 ? "ma-focus" : ""}>
                {pct(g.cumulative)}
              </span>
            </button>
          ))}
          {!a.problems.length && (
            <p className="ma-empty">No issues reported in this period.</p>
          )}
        </article>
        <Trend key={a.through} data={a} inspect={inspect} />
        <article className="ma-panel ma-teams">
          <h2>
            <UsersRound />
            Department comparison
          </h2>
          <p>By reporting department and current active headcount.</p>
          <div className="ma-sort">
            {[
              ["volume", "Reported"],
              ["per", "Per person"],
              ["closure", "Closure rate"],
            ].map(([key, name]) => (
              <button
                key={key}
                onClick={() => setSort(key)}
                aria-pressed={sort === key}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="ma-columns">
            <span>Department</span>
            <span>Reported</span>
            <span>Closed</span>
            <span>Per person</span>
            <span>Closure</span>
          </div>
          {teams.slice(0, allTeams ? undefined : 7).map((t) => (
            <div className="ma-columns" key={t.name}>
              <span>
                <b data-no-translate>{t.name}</b>
                <small>
                  {t.size} <span>active</span>
                </small>
              </span>
              <button onClick={() => inspect(t.name, t.items)}>
                {t.items.length}
              </button>
              <button onClick={() => inspect(t.name, t.completed)}>
                {t.completed.length}
              </button>
              <b>{decimal(t.contact)}</b>
              <b>{pct(t.closure)}</b>
            </div>
          ))}
          {!teams.length && (
            <p className="ma-empty">No department data available.</p>
          )}
          {teams.length > 7 && (
            <Expand
              open={allTeams}
              toggle={() => setAllTeams(!allTeams)}
              count={teams.length}
            />
          )}
        </article>
      </div>
      <details className="ma-panel">
        <summary>How these metrics are calculated</summary>
        <p>
          Closure rate counts all closures divided by reports in the same
          period. It can exceed 100%.
        </p>
        <p>
          Monthly contact rate is reports per active employee. YTD contact rate
          also divides by elapsed fiscal months.
        </p>
        <p>
          Good observations count towards reporting and closure rates. They are
          excluded from issues and average closure time.
        </p>
        <p>
          Forecast uses reports per elapsed fiscal day and the current annual
          target. The PDF always covers the last full week.
        </p>
      </details>
      {detail && (
        <KpiReportsModal
          title={detail.name}
          reports={detail.rows}
          users={users}
          onClose={() => setDetail(null)}
          onOpen={(r) => {
            setDetail(null);
            onOpen(r);
          }}
        />
      )}
    </div>
  );
}
