"use client";
import { useState, useMemo, useRef } from "react";
import { Check, Copy } from "lucide-react";
import { reportingRates } from "@/lib/reporting-rates";
import type { ESOReport } from "@/types";

export default function ReportingRates({
  rows,
  plantId,
  plantName,
  headcount,
}: {
  rows: ESOReport[];
  plantId?: string;
  plantName?: string;
  headcount: number;
}) {
  const { today, periods } = useMemo(
    () => reportingRates(rows, plantId, headcount),
    [rows, plantId, headcount],
  );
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
  const metrics = [
    ["Reported", periods.map((p) => p.reported)],
    [
      "Contact rate",
      periods.map((p) =>
        p.contactRate === null ? "—" : p.contactRate.toFixed(2),
      ),
    ],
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
            <span>Active employees</span> {headcount}
          </span>
        </div>
        <button type="button" className="outline-small" onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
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
        Contact rate is reports per active employee. Closure rate is the share
        of reports submitted in the period that are now closed.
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
