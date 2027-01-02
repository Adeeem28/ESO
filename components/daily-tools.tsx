"use client";
import { useRef, useState, type TouchEvent } from "react";
import { Bookmark, Check, X } from "lucide-react";

export function useSwipe() {
  const start = useRef<{ x: number; y: number; node: HTMLElement } | null>(
    null,
  );
  return (left: () => void, right: () => void) => ({
    onTouchStart(e: TouchEvent<HTMLElement>) {
      const t = e.touches[0];
      start.current =
        e.touches.length === 1 && window.innerWidth <= 860
          ? { x: t.clientX, y: t.clientY, node: e.currentTarget }
          : null;
    },
    onTouchMove(e: TouchEvent<HTMLElement>) {
      const s = start.current;
      if (!s) return;
      const t = e.touches[0],
        dx = t.clientX - s.x,
        dy = t.clientY - s.y;
      if (
        e.touches.length !== 1 ||
        Math.abs(dy) > Math.max(10, Math.abs(dx) * 0.65)
      ) {
        s.node.style.removeProperty("translate");
        start.current = null;
        return;
      }
      if (Math.abs(dx) > 10)
        s.node.style.translate = Math.max(-42, Math.min(42, dx * 0.48)) + "px";
    },
    onTouchCancel() {
      start.current?.node.style.removeProperty("translate");
      start.current = null;
    },
    onTouchEnd(e: TouchEvent<HTMLElement>) {
      const s = start.current;
      start.current = null;
      if (!s) return;
      s.node.style.removeProperty("translate");
      const t = e.changedTouches[0],
        dx = t.clientX - s.x,
        dy = t.clientY - s.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.75) {
        if (e.cancelable) e.preventDefault();
        dx < 0 ? left() : right();
      }
    },
  });
}

type Saved = { name: string; value: string };
export function FilterPresets({
  storageKey,
  value,
  apply,
  active,
}: {
  storageKey: string;
  value: string;
  apply: (v: Record<string, string>) => void;
  active: boolean;
}) {
  const [list, setList] = useState<Saved[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "[]").filter(
        (x: Saved) => typeof x.name === "string" && typeof x.value === "string",
      );
    } catch {
      return [];
    }
  });
  const [name, setName] = useState(""),
    [adding, setAdding] = useState(false),
    [failed, setFailed] = useState(false);
  function persist(items: Saved[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
      setList(items);
      setFailed(false);
      setAdding(false);
      setName("");
    } catch {
      setFailed(true);
    }
  }
  const duplicate = list.some(
    (i) => i.name.toLowerCase() === name.trim().toLowerCase(),
  );
  function save() {
    if (!name.trim() || !active || duplicate) return;
    persist([...list, { name: name.trim(), value }]);
  }
  if (!active && !list.length) return null;
  return (
    <div className="presets">
      {list.map((i) => (
        <div key={i.name} className="preset" data-chosen={value === i.value}>
          <button
            type="button"
            aria-pressed={value === i.value}
            onClick={() => {
              try {
                apply(JSON.parse(i.value));
              } catch {
                setFailed(true);
              }
            }}
          >
            <Bookmark size={15} />
            <span data-no-translate>{i.name}</span>
          </button>
          <button
            type="button"
            aria-label="Delete saved filter"
            onClick={() => persist(list.filter((j) => j !== i))}
          >
            <X size={14} />
          </button>
        </div>
      ))}
      {active &&
        (adding ? (
          <div className="preset-input">
            <input
              autoFocus
              maxLength={40}
              value={name}
              placeholder="Filter name"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") save();
                if (e.key === "Escape") setAdding(false);
              }}
            />
            <button
              type="button"
              aria-label="Save"
              disabled={!name.trim() || duplicate}
              onClick={save}
            >
              <Check size={17} />
            </button>
            <button
              type="button"
              aria-label="Cancel"
              onClick={() => setAdding(false)}
            >
              <X size={16} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="preset-save"
            onClick={() => setAdding(true)}
          >
            <Bookmark size={15} />
            Save filters
          </button>
        ))}
      {adding && duplicate && (
        <small role="alert">Choose another filter name</small>
      )}
      {failed && <small role="alert">Device storage unavailable</small>}
    </div>
  );
}
