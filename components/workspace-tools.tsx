"use client";

import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  MapPin,
  Search,
  UserRound,
  X,
} from "lucide-react";
import type { ESOReport, User, Location } from "@/types";
import { localDateKey, shiftDateKey } from "@/lib/fiscal-year";

export function confirmSave() {
  window.dispatchEvent(new Event("eso:saved"));
}

export function SavedNotice() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function saved() {
      setVisible(true);
      clearTimeout(timer);
      timer = setTimeout(() => setVisible(false), 3000);
    }
    window.addEventListener("eso:saved", saved);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("eso:saved", saved);
    };
  }, []);
  return visible ? (
    <div role="status" className="saved-notice">
      <CheckCircle2 size={19} />
      Saved successfully
    </div>
  ) : null;
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .trim();
}

export function WorkspaceSearch({
  users,
  locations,
  getHistory,
  onOpen,
}: {
  users: User[];
  locations: Location[];
  getHistory: () => Promise<ESOReport[]>;
  onOpen: (r: ESOReport) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<{ person?: User; place?: Location }>({});
  const [reports, setReports] = useState<ESOReport[]>();
  const request = useRef(0);
  const [error, setError] = useState(false);
  const [limit, setLimit] = useState(25);
  const [suggestions, setSuggestions] = useState(5);
  const launch = () => {
    const node = dialog.current;
    if (
      !node ||
      node.open ||
      document.querySelector(".modal-backdrop,dialog[open],body.nav-open,.queue-reader[aria-modal=true]")
    )
      return;
    setQuery("");
    setScope({});
    setLimit(25);
    setSuggestions(5);
    setError(false);
    setReports(undefined);
    node.showModal();
    const id = ++request.current;
    getHistory()
      .then((rows) => {
        if (request.current === id) setReports(rows);
      })
      .catch(() => {
        if (request.current === id) setError(true);
      });
  };
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        launch();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  const q = normalize(query);
  const match = (...values: (string | undefined | null)[]) =>
    normalize(values.join(" ")).includes(q);
  const { person, place } = scope;
  const people =
    !person && !place && q
      ? users.filter((u) => match(u.name, u.employeeId, u.department))
      : [];
  const places =
    !person && !place && q
      ? locations.filter((l) => match(l.name, l.plantName))
      : [];
  const rows = reports?.filter(
    (r) =>
      (!person ||
        [r.reporterId, r.assignedTo, r.resolvedBy].includes(person.id)) &&
      (!place ||
        (r.locationId
          ? r.locationId === place.id
          : r.location === place.name && r.plantId === place.plantId)) &&
      (!q || match(r.esoNo, r.location, r.description, r.correctiveAction)),
  );
  return (
    <>
      <button
        type="button"
        className="tool-button"
        aria-label="Search"
        title="Search"
        aria-keyshortcuts="Control+k Meta+k"
        onClick={launch}
      >
        <Search size={20} />
      </button>
      <dialog
        ref={dialog}
        onClose={() => {
          if (dialog.current?.open) return;
          request.current++;
          setQuery("");
          setScope({});
          setReports(undefined);
        }}
        className="workspace-search"
        aria-label="Search"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            dialog.current?.close();
          }
        }}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close();
        }}
      >
        <div className="search-bar">
          <Search size={20} />
          <input
            autoFocus
            type="search"
            aria-label="Search"
            placeholder="Search ESO, people, locations"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSuggestions(5);
              setLimit(25);
            }}
          />
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <div
          className="search-results"
          key={(person?.id || place?.id || "") + q}
        >
          {(person || place) && (
            <button className="search-scope" onClick={() => setScope({})}>
              <span data-no-translate>{person?.name || place?.name}</span>
              <X size={16} />
            </button>
          )}
          {people.slice(0, suggestions).map((u) => (
            <button
              key={u.id}
              onClick={() => {
                setQuery("");
                setScope({ person: u });
              }}
            >
              <UserRound />
              <span data-no-translate>
                {u.name}
                <small>
                  {u.department} · ID {u.employeeId}
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
          {places.slice(0, suggestions).map((l) => (
            <button
              key={l.id}
              onClick={() => {
                setQuery("");
                setScope({ place: l });
              }}
            >
              <MapPin />
              <span data-no-translate>
                {l.name}
                <small>{l.plantName}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
          {Math.max(people.length, places.length) > suggestions && (
            <button
              type="button"
              onClick={() => setSuggestions(suggestions + 15)}
            >
              Show more
            </button>
          )}
          {error ? (
            <p role="alert">Could not load reports.</p>
          ) : !rows ? (
            <p role="status">Loading reports…</p>
          ) : (
            <>
              {!rows.length && !people.length && !places.length && (
                <p>No matching results</p>
              )}
              {rows.slice(0, limit).map((r) => (
                <button
                  key={r.id}
                  onClick={() => {
                    dialog.current?.close();
                    onOpen(r);
                  }}
                >
                  <FileText />
                  <span data-no-translate>
                    {r.esoNo} · {r.location}
                    <small>{r.description}</small>
                  </span>
                  <ChevronRight />
                </button>
              ))}
              {rows.length > limit && (
                <button onClick={() => setLimit(limit + 25)}>Show more</button>
              )}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}

export function GembaWalk({ user }: { user: User }) {
  const today = localDateKey(new Date());
  const [day, setDay] = useState(today);
  return (
    <section className="panel walk-panel">
      <header>
        <div>
          <CalendarDays />
          <strong data-no-translate>
            {user.plantName || user.companyName}
          </strong>
        </div>
        <div className="walk-date">
          <button
            aria-label="Previous day"
            onClick={() => setDay(shiftDateKey(day, -1))}
          >
            <ChevronLeft />
          </button>
          <input
            aria-label="Date"
            type="date"
            value={day}
            onChange={(e) => {
              if (e.target.value) setDay(e.target.value);
            }}
          />
          <button
            aria-label="Next day"
            onClick={() => setDay(shiftDateKey(day, 1))}
          >
            <ChevronRight />
          </button>
        </div>
      </header>
      <div className="gemba-empty">
        <div className="walk-mark">
          <ClipboardCheck size={36} />
        </div>
        <h3>No checklists yet</h3>
        <p>
          Daily checklists will appear here once they are assigned to your team.
        </p>
        {day !== today && (
          <button className="outline-btn" onClick={() => setDay(today)}>
            Today
          </button>
        )}
      </div>
    </section>
  );
}
