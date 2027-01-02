"use client";
import { useSwipe } from "./daily-tools";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarCheck2,
  ChevronRight,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Filter,
  ListChecks,
  MapPin,
  RefreshCw,
  Search,
  UserPlus,
  UserRound,
  AlertCircle,
  Inbox,
} from "lucide-react";
import type { ESOReport, User, Location } from "@/types";
import { localDateKey, shiftDateKey, TIME_ZONE } from "@/lib/fiscal-year";
import { AssignTask, ReportWorkspace } from "./eso-workflow";
import LocalizedDate from "./localized-date";
import { canAdmin } from "./eso-shared";

type Section = "maintenance" | "gemba";
type Props = {
  currentUser: User;
  reports: ESOReport[];
  users: User[];
  locations: Location[];
  go: (view: Section) => void;
  onOpen: (r: ESOReport) => void;
  reload: () => Promise<unknown>;
};
type Group = "mine" | "all" | "available";
type Bucket = "active" | "late" | "done";
const clock = new Intl.DateTimeFormat("bs-BA", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: TIME_ZONE,
});
const clean = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
const closed = (r: ESOReport) => r.status === "Completed";
const late = (r: ESOReport, now: number) =>
  !closed(r) &&
  r.status !== "Rejected" &&
  (r.dueAt ? Date.parse(r.dueAt) < now : !!r.overdue);
const time = (v?: string) => (v ? Date.parse(v) : Infinity);

export function TaskTabs({ active, go }: { active: Section; go: Props["go"] }) {
  return (
    <nav className="work-tabs" aria-label="Tasks and checklists">
      <button
        type="button"
        aria-current={active === "maintenance" ? "page" : undefined}
        onClick={() => go("maintenance")}
      >
        <ListChecks />
        My Tasks
      </button>
      <button
        type="button"
        aria-current={active === "gemba" ? "page" : undefined}
        onClick={() => go("gemba")}
      >
        <ClipboardCheck />
        <span data-no-translate>Gemba Walk</span>
      </button>
    </nav>
  );
}

function Deadline({
  report: r,
  now,
  today,
  full = false,
}: {
  report: ESOReport;
  now: number;
  today: string;
  full?: boolean;
}) {
  const finished = closed(r),
    date = finished ? r.completedAt : r.dueAt;
  const key = date ? localDateKey(date) : "";
  const overdue = late(r, now);
  const label = finished
    ? "Completed"
    : overdue
      ? "Overdue"
      : !date
        ? "No due date"
        : key === today
          ? "Today"
          : key === shiftDateKey(today, 1)
            ? "Tomorrow"
            : "";
  return (
    <span
      className="queue-date"
      data-tone={
        finished ? "done" : overdue ? "late" : key === today ? "today" : ""
      }
    >
      {finished ? <CalendarCheck2 /> : <Clock3 />}
      {label && <span>{label}</span>}
      {date &&
        (full || finished || (key !== today && label !== "Tomorrow")) && (
          <LocalizedDate value={date} format="date" />
        )}
      {date &&
        (full || (!finished && (key === today || label === "Tomorrow"))) && (
          <time data-no-translate dateTime={date}>
            {clock.format(new Date(date))}
          </time>
        )}
    </span>
  );
}

function TaskStatus({ report: r }: { report: ESOReport }) {
  return (
    <span className="queue-status" data-status={r.status}>
      {r.status}
    </span>
  );
}

function matchesScope(r: ESOReport, group: Group, id: string) {
  if (group === "mine") return r.assignedTo === id;
  if (group === "available") return !r.assignedTo && !closed(r);
  return true;
}

export function TaskWorkspace({
  currentUser,
  reports,
  users,
  locations,
  onOpen,
  reload,
  go,
}: Props) {
  const swipe = useSwipe();
  const employee = currentUser.role === "Employee",
    admin = canAdmin(currentUser.role);
  const [group, setGroup] = useState<Group>(() =>
    employee ||
    reports.some(
      (r) =>
        r.assignedTo === currentUser.id &&
        !closed(r) &&
        r.status !== "Rejected",
    )
      ? "mine"
      : "all",
  );
  const [bucket, setBucket] = useState<Bucket>("active");
  const [query, setQuery] = useState("");
  const [priority, setPriority] = useState("");
  const [filters, setFilters] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [mobile, setMobile] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 860px)").matches,
  );
  const [opened, setOpened] = useState(false);
  const [assign, setAssign] = useState<ESOReport | null>(null);
  const [now, setNow] = useState(Date.now);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [finished, setFinished] = useState<ESOReport | null>(null);
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const viewport = window.matchMedia("(max-width: 860px)");
    function resize() {
      setMobile(viewport.matches);
    }
    const timer = setInterval(() => setNow(Date.now()), 30000);
    viewport.addEventListener("change", resize);
    return () => {
      clearInterval(timer);
      viewport.removeEventListener("change", resize);
    };
  }, []);
  const today = localDateKey(new Date(now));
  const eligible = useMemo(
    () =>
      reports.filter(
        (r) =>
          !r.goodObservation &&
          r.status !== "Rejected" &&
          (!employee || r.assignedTo === currentUser.id),
      ),
    [reports, currentUser.id, employee],
  );
  const scoped = useMemo(
    () => eligible.filter((r) => matchesScope(r, group, currentUser.id)),
    [eligible, group, currentUser.id],
  );
  const counts = {
    active: scoped.filter((r) => !closed(r)).length,
    late: scoped.filter((r) => late(r, now)).length,
    done: scoped.filter(closed).length,
  };
  const needle = clean(query);
  const rows = useMemo(
    () =>
      scoped
        .filter((r) => {
          if (
            bucket === "done"
              ? !closed(r)
              : bucket === "late"
                ? !late(r, now)
                : closed(r)
          )
            return false;
          if (priority && r.urgency !== priority) return false;
          return (
            !needle ||
            clean(
              [
                r.esoNo,
                r.description,
                r.location,
                r.assignedToName,
                r.resolvedByName,
                r.correctiveAction,
              ].join(" "),
            ).includes(needle)
          );
        })
        .sort((a, b) =>
          bucket === "done"
            ? time(b.completedAt || b.createdAt) -
              time(a.completedAt || a.createdAt)
            : Number(late(b, now)) - Number(late(a, now)) ||
              time(a.dueAt) - time(b.dueAt) ||
              time(b.createdAt) - time(a.createdAt),
        ),
    [scoped, bucket, now, priority, needle],
  );
  const selected = finished
    ? eligible.find((r) => r.id === finished.id && closed(r)) || finished
    : rows.find((r) => r.id === selectedId) ||
      (mobile && opened ? undefined : rows[0]);
  const show = !!selected && (!mobile || opened);
  function resetSelection() {
    setSelectedId("");
    setOpened(false);
    setFinished(null);
    if (list.current) list.current.scrollTop = 0;
  }
  function changeGroup(value: Group) {
    setGroup(value);
    if (value === "available" && bucket === "done") setBucket("active");
    resetSelection();
  }
  function close() {
    setOpened(false);
    setFinished(null);
    requestAnimationFrame(() =>
      trigger.current?.focus({ preventScroll: true }),
    );
  }
  useEffect(() => {
    if (opened && !selected) setOpened(false);
    if (mobile && opened && selected)
      back.current?.focus({ preventScroll: true });
  }, [mobile, opened, selected?.id]);
  const top = () => {
    if (scroll.current) scroll.current.scrollTop = 0;
  };
  useEffect(top, [selected?.id, refreshKey]);
  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await reload();
      setRefreshKey((v) => v + 1);
      setNow(Date.now());
    } finally {
      setRefreshing(false);
    }
  }
  async function afterSave(status: string, assigned?: string) {
    if (selected && assigned === currentUser.id && group === "available") {
      // The refreshed history can arrive after the detail. Both snapshots belong in All.
      setGroup("all");
      setSelectedId(selected.id);
    }
    const terminal =
      status === "rejected" || status === "closed" || status === "completed";
    if (selected && terminal && mobile && opened) {
      setFinished({
        ...selected,
        status: status === "rejected" ? "Rejected" : "Completed",
        overdue: false,
        dueAt: undefined,
      });
    }
    await reload();
  }
  const stats = [
    { id: "active", name: "Active tasks", icon: ListChecks },
    { id: "late", name: "Overdue", icon: AlertCircle },
    { id: "done", name: "Completed", icon: CheckCircle2 },
  ] as const;
  const isDetail = mobile && opened && !!selected;
  useEffect(() => {
    if (!isDetail) return;
    function escape(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !document.querySelector(".modal-backdrop, dialog[open]")
      )
        close();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [isDetail]);
  const canAssign =
    admin && selected && !closed(selected) && selected.status !== "Rejected";
  return (
    <div className="page action-board">
      <div className="queue-main" inert={isDetail || !!assign}>
        <TaskTabs active="maintenance" go={go} />
        <div className="queue-title">
          <h1>Corrective Action Tasks</h1>
          <button
            className="queue-icon"
            type="button"
            disabled={refreshing}
            onClick={refresh}
            aria-label="Refresh tasks"
          >
            <RefreshCw className={refreshing ? "spin" : ""} />
          </button>
        </div>
        {!employee && (
          <div className="queue-groups">
            {(
              [
                ["mine", "Assigned to me"],
                ["available", "Available to take"],
                ["all", bucket === "active" ? "All active" : "All tasks"],
              ] as const
            ).map(([id, name]) => (
              <button
                type="button"
                key={id}
                aria-pressed={group === id}
                onClick={() => changeGroup(id)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <div className="queue-metrics">
          {stats.map(({ id, name, icon: Icon }) =>
            group === "available" && id === "done" ? null : (
              <button
                type="button"
                key={id}
                aria-pressed={bucket === id}
                data-bucket={id}
                onClick={() => {
                  setBucket(id);
                  resetSelection();
                }}
              >
                <span>
                  <Icon />
                  {name}
                </span>
                <strong>{counts[id]}</strong>
              </button>
            ),
          )}
        </div>
      </div>
      <div className="queue-columns">
        <section className="queue-list" inert={isDetail || !!assign}>
          <div className="queue-toolbar">
            <label>
              <Search />
              <input
                type="search"
                aria-label="Search tasks"
                placeholder="Search tasks"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  resetSelection();
                }}
              />
            </label>
            <button
              className="queue-icon"
              aria-label="Filter by urgency"
              aria-expanded={filters}
              data-filtered={!!priority}
              onClick={() => setFilters(!filters)}
            >
              <Filter />
            </button>
          </div>
          {(filters || priority) && (
            <div className="queue-priority">
              {["", "Low", "Medium", "High", "Critical"].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === priority}
                  onClick={() => {
                    setPriority(value);
                    resetSelection();
                    if (!value) setFilters(false);
                  }}
                >
                  {value || "All"}
                </button>
              ))}
            </div>
          )}
          <div className="queue-list-title">
            <h2>
              {bucket === "done"
                ? "Completed tasks"
                : bucket === "late"
                  ? "Overdue tasks"
                  : group === "mine"
                    ? "Assigned to me"
                    : group === "available"
                      ? "Available to take"
                      : "All active"}
            </h2>
            <b aria-live="polite">{rows.length}</b>
          </div>
          {mobile && rows.length > 0 && (
            <small className="swipe-help">
              Swipe right for the task or left for the full report.
            </small>
          )}
          <div className="queue-items" ref={list}>
            {rows.map((r) => (
              <article
                className="task-card queue-card"
                key={r.id}
                data-selected={!mobile && selected?.id === r.id}
                {...swipe(
                  () => onOpen(r),
                  () => {
                    setSelectedId(r.id);
                    setOpened(true);
                    setFinished(null);
                  },
                )}
              >
                <button
                  type="button"
                  className="queue-pick"
                  aria-pressed={selected?.id === r.id && show}
                  onClick={(e) => {
                    trigger.current = e.currentTarget;
                    setSelectedId(r.id);
                    setFinished(null);
                    setOpened(true);
                  }}
                >
                  <span className="queue-card-heading">
                    <b data-no-translate>{r.esoNo}</b>
                    <TaskStatus report={r} />
                  </span>
                  <strong data-no-translate>{r.description}</strong>
                  <span className="queue-meta">
                    <span data-no-translate>
                      <MapPin />
                      {r.location}
                    </span>
                    <Deadline report={r} now={now} today={today} />
                  </span>
                  <span className="queue-tail">
                    <span data-priority={r.urgency}>{r.urgency}</span>
                    {group !== "mine" && (
                      <span
                        data-no-translate={
                          r.assignedToName || r.resolvedByName ? "" : undefined
                        }
                      >
                        {(closed(r) && r.resolvedByName) ||
                          r.assignedToName ||
                          "Unassigned"}
                      </span>
                    )}
                  </span>
                  <ChevronRight className="queue-chevron" />
                </button>
                {admin && !closed(r) && (
                  <button
                    className="queue-assign"
                    aria-label={r.assignedTo ? "REASSIGN" : "ASSIGN"}
                    title={r.assignedTo ? "REASSIGN" : "ASSIGN"}
                    onClick={() => setAssign(r)}
                  >
                    <UserPlus />
                  </button>
                )}
              </article>
            ))}
            {!rows.length && (
              <div className="queue-empty">
                <Inbox />
                <strong>
                  {needle || priority
                    ? "No matching results"
                    : "No tasks in this view."}
                </strong>
                {needle || priority ? (
                  <button
                    className="outline-small"
                    onClick={() => {
                      setPriority("");
                      setQuery("");
                      resetSelection();
                    }}
                  >
                    Clear filters
                  </button>
                ) : (
                  !employee &&
                  group !== "all" && (
                    <button
                      className="outline-small"
                      onClick={() => changeGroup("all")}
                    >
                      View all tasks
                    </button>
                  )
                )}
              </div>
            )}
          </div>
        </section>

        {show && selected && (
          <section
            className="queue-reader"
            inert={!!assign}
            role={mobile ? "dialog" : undefined}
            aria-modal={mobile || undefined}
            aria-label="Task details"
          >
            <div className="queue-head">
              {mobile && (
                <button
                  className="queue-icon queue-back"
                  ref={back}
                  aria-label="Back to tasks"
                  onClick={close}
                >
                  <ArrowLeft />
                </button>
              )}
              <b data-no-translate>{selected.esoNo}</b>
              <TaskStatus report={selected} />
              <button
                className="queue-icon"
                title="ESO Details"
                aria-label="ESO Details"
                onClick={() => onOpen(selected)}
              >
                <ArrowUpRight />
              </button>
            </div>
            <div className="queue-body" ref={scroll}>
              <h2 data-no-translate>{selected.description}</h2>
              <div className="queue-meta">
                <span data-no-translate>
                  <MapPin />
                  {selected.location}
                </span>
                {selected.status !== "Rejected" && (
                  <Deadline full report={selected} now={now} today={today} />
                )}
              </div>
              <div className="queue-owner">
                <UserRound />
                <span
                  data-no-translate={
                    selected.assignedToName || selected.resolvedByName
                      ? ""
                      : undefined
                  }
                >
                  {(closed(selected) && selected.resolvedByName) ||
                    selected.assignedToName ||
                    "Unassigned"}
                </span>
                {canAssign && (
                  <button
                    className="queue-icon"
                    aria-label={selected.assignedTo ? "REASSIGN" : "ASSIGN"}
                    onClick={() => setAssign(selected)}
                  >
                    <UserPlus />
                  </button>
                )}
                <span data-priority={selected.urgency}>{selected.urgency}</span>
              </div>
              <ReportWorkspace
                key={selected.id + ":" + refreshKey}
                currentUser={currentUser}
                users={users}
                locations={locations}
                report={selected}
                onChanged={refresh}
                board={{
                  footer,
                  scrollTop: top,
                  afterSave,
                  top: selected.correctiveAction ? (
                    <div className="queue-action">
                      <h3>Corrective action</h3>
                      <p data-no-translate>{selected.correctiveAction}</p>
                    </div>
                  ) : null,
                }}
              />
            </div>
            <div className="queue-footer" ref={setFooter} />
          </section>
        )}
      </div>
      {assign && (
        <AssignTask
          assign={assign}
          users={users}
          close={() => setAssign(null)}
          reload={refresh}
        />
      )}
    </div>
  );
}
