"use client";
import { useState, useMemo, useRef } from "react";
import { Check, Copy, ChevronLeft, CalendarDays } from "lucide-react";
import { localDayStart, closurePeriodKeys } from "@/lib/fiscal-year";
import LocalizedDate from "./localized-date";
import { reportingRates } from "@/lib/reporting-rates";
import type { ESOReport } from "@/types";

export default function ReportingRates({
  rows,
  asOf,
  onMonthChange,
  plantId,
  plantName,
  headcount,
}: {
  rows: ESOReport[];
  asOf: string;
  onMonthChange: (offset: number) => void;
  plantId?: string;
  plantName?: string;
  headcount: number;
}) {
  const { today, periods, fiscalMonths } = useMemo(
    () =>
      reportingRates(rows, plantId, headcount, new Date(localDayStart(asOf))),
    [rows, plantId, headcount, asOf],
  );
  const current = closurePeriodKeys();
  const monthOffset =
    (Number(asOf.slice(0, 4)) - Number(current.today.slice(0, 4))) * 12 +
    Number(asOf.slice(5, 7)) -
    Number(current.today.slice(5, 7));
  const empty = periods[0].reported === 0 && periods[0].closed === 0;
  const panel = useRef<HTMLElement>(null);
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState("");
  const copy = async () => {
    if (!panel.current) return;
    const text = [
      panel.current.querySelector("h3")?.innerText,
      panel.current.querySelector(".rates-caption")?.textContent,
      ...Array.from(panel.current.querySelectorAll("tr"), (row) =>
        Array.from(row.cells, (cell) => cell.innerText).join("\t"),
      ),
      panel.current.querySelector("p")?.innerText,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setFallback("");
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setFallback(text);
    }
  };
  const contactRates = periods.map((p) =>
    p.contactRate === null ? "—" : p.contactRate.toFixed(2),
  );
  const metrics = [
    ["Reported", periods.map((p) => p.reported)],
    ["Contact rate", contactRates],
    ["Closed in period", periods.map((p) => p.closed)],
    ["Closed of reported", periods.map((p) => p.closedOfReported)],
    [
      "Closure rate",
      periods.map((p) =>
        p.closureRate === null ? "—" : (p.closureRate * 100).toFixed(1) + "%",
      ),
    ],
  ] as const;
  return (
    <section className="panel reporting-rates" ref={panel}>
      <div className="panel-head">
        <div>
          <h3>ESO reporting rates</h3>
          <span className="rates-caption">
            <span data-no-translate>{plantName || "ESO"}</span> · {today} ·{" "}
            <span className="rates-headcount">
              <span>Current active employees</span> {headcount}
            </span>
          </span>
        </div>
        <button type="button" className="outline-small" onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <div className="rates-month">
        <button
          type="button"
          onClick={() => onMonthChange(monthOffset - 1)}
          aria-label="Previous month"
        >
          <ChevronLeft size={16} />
          <span>Previous month</span>
        </button>
        <strong aria-live="polite">
          <LocalizedDate value={asOf + "T12:00:00Z"} format="monthYear" />
        </strong>
        <button
          type="button"
          onClick={() => onMonthChange(0)}
          disabled={today === current.today}
        >
          <CalendarDays size={16} />
          <span>This month</span>
        </button>
      </div>
      {empty && (
        <div className="rates-empty" role="status">
          No reports or closures this month through the selected date.
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th scope="col">Metric</th>
            {periods.map((p, i) => (
              <th scope="col" key={i}>
                <strong>{i === 0 ? "MTD" : "YTD"}</strong>
                <small>{p.start}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {metrics.map(([name, values]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {values.map((value, i) => (
                <td key={i}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <span>
          Contact rate measures reports per active employee. YTD is the monthly
          average through the selected date.
        </span>
        {headcount > 0 && (
          <>
            <strong className="rates-formula rates-mtd" data-no-translate>
              MTD = {periods[0].reported} ÷ {headcount} = {contactRates[0]}
            </strong>
            <strong className="rates-formula rates-ytd" data-no-translate>
              YTD = {periods[1].reported} ÷ {headcount} ÷ {fiscalMonths} ={" "}
              {contactRates[1]}
            </strong>
          </>
        )}{" "}
        <span>
          Closure rate is the share of reports submitted in the period that are
          closed by the selected date.
        </span>
      </p>
      {fallback && (
        <textarea
          aria-label="Copy"
          readOnly
          autoFocus
          onFocus={(e) => e.target.select()}
          rows={7}
          value={fallback}
        />
      )}
    </section>
  );
}
