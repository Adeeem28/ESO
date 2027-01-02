"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, ChartNoAxesColumn, Target } from "lucide-react";
import { localDateKey, shiftDateKey } from "@/lib/fiscal-year";
import { getLocale, type AppLanguage } from "./i18n";
import type { ESOReport } from "@/types";

type Props = {
  mode: "week" | "month" | "fy";
  start: string;
  end: string;
  rows: ESOReport[];
  previous: number;
  targetLabel: string;
  target: number;
  onOpen: (day?: string, label?: string) => void;
};

export default function ReportActivity({
  mode,
  start,
  end,
  rows,
  previous,
  targetLabel,
  target,
  onOpen,
}: Props) {
  const [locale, setLocale] = useState("en-US");
  useEffect(() => {
    const update = () =>
      setLocale(
        getLocale(
          (localStorage.getItem("eso-language") || "auto") as AppLanguage,
        ),
      );
    update();
    window.addEventListener("eso-language-change", update);
    return () => window.removeEventListener("eso-language-change", update);
  }, []);
  const byMonth = mode === "fy",
    today = localDateKey(new Date());
  const key = (value: string) => (byMonth ? value.slice(0, 7) : value);
  const groups = new Map<string, number>();
  for (const row of rows) {
    const id = key(localDateKey(row.createdAt));
    groups.set(id, (groups.get(id) ?? 0) + 1);
  }
  const short = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    ...(byMonth
      ? { month: "short" }
      : mode === "week"
        ? { weekday: "short" }
        : { day: "numeric" }),
  });
  const long = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    month: "short",
    year: "numeric",
    day: byMonth ? undefined : "numeric",
  });
  const bars = [];
  for (
    let day = start;
    day < end;
    day = byMonth
      ? shiftDateKey(day, 32).slice(0, 7) + "-01"
      : shiftDateKey(day, 1)
  ) {
    const date = new Date(day + "T12:00:00Z");
    bars.push({
      day,
      label:
        locale === "bs-BA" && mode === "week"
          ? ["Ned", "Pon", "Uto", "Sri", "Čet", "Pet", "Sub"][date.getUTCDay()]
          : short.format(date).replace(/\.$/, ""),
      date: long.format(date),
      count: groups.get(key(day)) || 0,
      current: key(day) === key(today),
    });
  }
  const max = Math.max(1, ...bars.map((bar) => bar.count));
  const progress = target ? Math.round((rows.length * 100) / target) : 0;
  return (
    <section className="activity-card">
      <svg
        viewBox="0 0 640 300"
        preserveAspectRatio="none"
        className="contours"
        aria-hidden="true"
      >
        {Array.from({ length: 26 }, (_, i) => (
          <path
            key={i}
            d={`M ${-60 + i * 9} 335 C 250 ${280 - i * 9} 330 ${370 - i * 13} 460 ${140 - i * 8} S 700 ${140 - i * 12} 740 -80`}
          />
        ))}
      </svg>
      <button type="button" className="activity-total" onClick={() => onOpen()}>
        <span>
          <ChartNoAxesColumn size={18} /> ESO reported{" "}
          <ArrowUpRight size={17} />
        </span>
        <strong key={start + rows.length}>
          {rows.length.toLocaleString(locale)}
        </strong>
        <small className="period-change">
          <b data-no-translate>
            {new Intl.NumberFormat(locale, {
              signDisplay: "exceptZero",
            }).format(rows.length - previous)}
          </b>
          <span>
            {mode === "week"
              ? "vs previous week"
              : mode === "month"
                ? "vs previous month"
                : "vs previous FY"}
          </span>
          <span data-no-translate>({previous.toLocaleString(locale)})</span>
        </small>
      </button>
      <div
        className="activity-chart"
        data-mode={mode}
        role="group"
        aria-label={byMonth ? "Reports by month" : "Reports by day"}
      >
        {bars.map(({ day, label, date, current, count }, index) => {
          const visible =
            mode !== "month" ||
            (index % 5 === 0 && index < bars.length - 3) ||
            index === bars.length - 1;
          return (
            <button
              key={day}
              type="button"
              className={current ? "today" : ""}
              aria-disabled={!count}
              tabIndex={count ? 0 : -1}
              title={date + " · " + count}
              aria-label={date + " · " + count}
              onClick={() => count && onOpen(key(day), date)}
              data-no-translate
            >
              <i>
                <em
                  style={{
                    height: count
                      ? Math.max(5, (100 * count) / max) + "%"
                      : "0%",
                  }}
                >
                  {count > 0 && <b>{count}</b>}
                </em>
              </i>
              <span>{visible ? label : ""}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="activity-target"
        onClick={() => onOpen()}
      >
        <span>
          <Target size={16} />
          {targetLabel}
        </span>
        <b>
          {rows.length} / {target}
        </b>
        <i>
          <em style={{ width: Math.min(100, progress) + "%" }} />
        </i>
        <strong>{target ? progress + "%" : "—"}</strong>
      </button>
    </section>
  );
}
