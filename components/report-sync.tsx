"use client";
import { useState, useEffect, useRef } from "react";
import {
  CloudOff,
  CheckCircle2,
  CloudUpload,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import {
  type Pending,
  ownerKey,
  pending,
  reopen,
  syncReports,
} from "@/lib/report-storage";
import type { User } from "@/types";
import LocalizedDate from "./localized-date";

export default function ReportSync({
  user,
  refresh,
  edit,
  inForm,
  paused = false,
}: {
  paused?: boolean;
  user: User;
  refresh: () => Promise<unknown>;
  edit: () => void;
  inForm: boolean;
}) {
  const owner = ownerKey(user);
  const [online, setOnline] = useState(navigator.onLine);
  const [items, setItems] = useState<Pending[]>([]);
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true,
      syncing = false;
    const read = () =>
      pending(owner)
        .then((list) => {
          if (active) setItems(list.sort((a, b) => a.created - b.created));
        })
        .catch(() => {});
    const sync = async () => {
      if (paused || !active || syncing || !navigator.onLine) return;
      syncing = true;
      try {
        const queue = await pending(owner);
        if (!active || !queue.some((i) => !i.error)) return;
        setBusy(true);
        const { count, expired } = await syncReports(owner);
        if (active && expired) {
          await refreshRef.current();
          return;
        }
        if (active && count) {
          setMessage("Reports synced");
          await refreshRef.current();
        }
        await read();
      } catch {
        if (active) setMessage("Device storage unavailable");
      } finally {
        syncing = false;
        if (active) setBusy(false);
      }
    };
    const connection = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) void sync();
    };
    const visible = () => {
      if (!document.hidden) connection();
    };
    const expired = () => void refreshRef.current();
    window.addEventListener("eso-session-expired", expired);
    void read();
    void sync();
    const timer = setInterval(() => {
      if (!document.hidden) void sync();
    }, 30000);
    window.addEventListener("eso-outbox", read);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      window.removeEventListener("eso-session-expired", expired);
      clearInterval(timer);
      window.removeEventListener("eso-outbox", read);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [owner, attempt, paused]);
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => setMessage(""), 5000);
      return () => clearTimeout(timer);
    }
  }, [message]);
  if (online && !items.length && !message) return null;
  async function review(item: Pending) {
    try {
      await reopen(item);
      setMessage("");
      setOpen(false);
      edit();
    } catch {
      setMessage("Finish or discard your current draft first.");
    }
  }
  return (
    <aside className="report-sync">
      <div className="sync-row" role="status">
        {!online ? (
          <CloudOff />
        ) : items.length ? (
          <CloudUpload />
        ) : (
          <CheckCircle2 />
        )}
        <strong>
          {message ||
            (!online
              ? "Offline"
              : busy
                ? "Syncing…"
                : items.some((i) => i.error)
                  ? "Review required"
                  : "Waiting to sync")}
        </strong>
        {items.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            Outbox <b>{items.length}</b>
            <ChevronDown size={16} />
          </button>
        )}
        {!inForm && !online && (
          <button type="button" onClick={edit}>
            New report
          </button>
        )}
      </div>
      {!online && inForm && (
        <small>Reports are saved on this device until you reconnect.</small>
      )}
      {open && items.length > 0 && (
        <div className="sync-items">
          {items.map((i) => (
            <div key={i.id}>
              <strong data-no-translate>{i.draft.description}</strong>
              <LocalizedDate value={i.created} format="shortDateTime" />
              {i.error && (
                <>
                  <small>{i.error}</small>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => review(i)}
                  >
                    Review report
                  </button>
                </>
              )}
            </div>
          ))}
          <button
            type="button"
            disabled={paused || !online || busy}
            onClick={() => setAttempt((v) => v + 1)}
          >
            <RefreshCw size={16} />
            Sync now
          </button>
        </div>
      )}
    </aside>
  );
}
