import { PDFDocument, PageSizes, rgb, type PDFFont } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { type Analysis, duration, severity } from "./management";
import { formatClosureRate as pct } from "./reporting-rates";

const ink = "#112945",
  muted = "#526783",
  blue = "#205BE6",
  teal = "#00795E",
  red = "#BF3D38",
  line = "#DCE5F2",
  soft = "#F1F5FC",
  white = "#FFFFFF";
function color(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}
const num = (x: number | null) => (x === null ? "—" : x.toFixed(2));
export async function weeklyPdf(a: Analysis, plant: string) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle("ESO | " + plant + " | " + a.from + " - " + a.through);
  const fonts = await Promise.all(
    ["DejaVuSans", "DejaVuSans-Bold"].map(async (name) =>
      doc.embedFont(
        await readFile(
          path.join(
            process.cwd(),
            "node_modules/dejavu-fonts-ttf/ttf",
            name + ".ttf",
          ),
        ),
        { subset: true },
      ),
    ),
  );
  const [w, h] = PageSizes.A4;
  let page = doc.addPage(PageSizes.A4);
  function rect(
    x: number,
    y: number,
    width: number,
    height: number,
    fill: string,
  ) {
    if (width > 0)
      page.drawRectangle({
        x,
        y: h - y - height,
        width,
        height,
        color: color(fill),
      });
  }
  function text(
    value: string | number,
    x: number,
    y: number,
    size = 10,
    fill = ink,
    bold = false,
    max = 530,
    right = false,
  ) {
    const font: PDFFont = fonts[bold ? 1 : 0];
    let s = String(value).replace(/\s+/g, " ").trim();
    if (font.widthOfTextAtSize(s, size) > max) {
      let chars = Array.from(s).slice(0, 180);
      while (
        chars.length &&
        font.widthOfTextAtSize(chars.join("") + "…", size) > max
      )
        chars.pop();
      s = chars.join("") + "…";
    }
    page.drawText(s, {
      x: right ? x - font.widthOfTextAtSize(s, size) : x,
      y: h - y - size,
      size,
      font,
      color: color(fill),
    });
  }
  function header(title: string) {
    rect(0, 0, w, 91, ink);
    rect(0, 91, w, 3, blue);
    text("ESO    /    MANAGEMENT ANALYTICS", 32, 17, 9, "#90BFFF", true);
    text(plant, 563, 17, 10, white, true, 275, true);
    text(title, 32, 40, 21, white, true, 302);
    text(a.from + "   –   " + a.through, 563, 50, 11, white, false, 205, true);
    rect(32, 797, 531, 1, line);
    text(
      "ESO   /   " +
        plant +
        "   /   FY" +
        a.year +
        "     •     Europe/Sarajevo",
      32,
      809,
      8,
      muted,
      false,
      448,
    );
    text(
      "WEEKLY   /   " + String(doc.getPageCount()).padStart(2, "0"),
      563,
      809,
      8,
      blue,
      true,
      93,
      true,
    );
  }
  function heading(title: string, sub: string, y: number) {
    text(title, 32, y, 14, ink, true);
    text(sub, 32, y + 22, 9, muted);
  }
  function bar(
    x: number,
    y: number,
    n: number,
    max: number,
    width: number,
    c: string,
  ) {
    rect(x, y, width, 6, line);
    rect(x, y, max ? width * Math.min(1, n / max) : 0, 6, c);
  }
  function rowHeader(labels: string[], pos: number[], y: number) {
    rect(32, y, 531, 24, soft);
    labels.forEach((l, i) => text(l, pos[i], y + 6, 8, muted, true, 150, !!i));
  }
  header("Weekly performance");
  const cards = [
    ["Reported", a.reports.length, blue],
    ["Closed", a.closed.length, teal],
    ["Closure rate", pct(a.closure), teal],
    ["Avg. close time", duration(a.mean), ink],
  ] as const;
  cards.forEach(([label, n, c], i) => {
    const x = 32 + i * 135;
    rect(x, 115, 126, 67, soft);
    rect(x, 115, 126, 3, c);
    text(label, x + 10, 126, 9, muted, true);
    text(n, x + 10, 143, 19, c, true, 108);
  });
  text(
    "Closures include older reports. Average time covers " +
      a.timed.length +
      " valid closures, excluding good observations.",
    32,
    190,
    8.4,
    muted,
  );
  heading(
    "Location heatmap",
    "Open at week end among issues reported this week. Ranked by critical, then high urgency.",
    219,
  );
  const locPos = [40, 335, 388, 446, 501, 553];
  rowHeader(["Location", ...severity, "Total"], locPos, 258);
  a.hotspots.slice(0, 6).forEach((r, i) => {
    const y = 284 + i * 23;
    text(r.name, 40, y + 4, 9, ink, false, 232);
    r.cells.forEach((items, j) => {
      const x = locPos[j + 1];
      rect(
        x - 40,
        y,
        48,
        20,
        items.length ? ["#FCD5D6", "#FFE4CA", "#FFF1C7", "#DFF3EC"][j] : soft,
      );
      text(
        items.length,
        x,
        y + 3,
        9,
        items.length && j === 0 ? red : ink,
        true,
        39,
        true,
      );
    });
    text(r.items.length, 553, y + 4, 9, ink, true, 40, true);
  });
  if (!a.hotspots.length)
    text("No open issues from this week.", 40, 301, 10, teal);
  text(
    "Showing " +
      Math.min(6, a.hotspots.length) +
      " of " +
      a.hotspots.length +
      " locations   /   " +
      a.open.length +
      " open issues in total",
    32,
    429,
    8.5,
    muted,
  );
  heading(
    "Most frequent issues",
    "Pareto by description keywords. One group per report. Good observations excluded.",
    462,
  );
  rowHeader(
    ["Problem group", "Count", "Share", "Cumulative"],
    [40, 393, 465, 553],
    502,
  );
  a.pareto.slice(0, 8).forEach((r, i) => {
    const y = 533 + i * 26;
    text(r.name, 40, y, 9, ink, false, 150);
    bar(197, y + 4, r.items.length, a.pareto[0].items.length, 143, blue);
    text(r.items.length, 393, y, 9, ink, true, 47, true);
    text(pct(r.share), 465, y, 9, muted, false, 66, true);
    text(pct(r.cumulative), 553, y, 9, teal, true, 80, true);
  });
  if (!a.pareto.length)
    text("No issues reported this week.", 40, 547, 10, muted);
  text(
    "Showing " +
      Math.min(8, a.pareto.length) +
      " of " +
      a.pareto.length +
      " groups   /   " +
      a.problems.length +
      " issues in total",
    32,
    752,
    9,
    muted,
  );
  page = doc.addPage(PageSizes.A4);
  header("Fiscal year outlook");
  const [mtd, ytd] = a.summary.periods;
  heading(
    "Reporting rates",
    "Current active headcount: " +
      a.headcount +
      "   /   Contact rate is reports per employee per month.",
    115,
  );
  const cols = [40, 280, 355, 452, 552];
  rowHeader(["Period", "Reported", "Closed", "Contact", "Closure"], cols, 154);
  [mtd, ytd].forEach((p, i) => {
    const y = 186 + i * 23;
    [
      (i ? "YTD" : "MTD") + "   /   " + p.start,
      p.reported,
      p.closed,
      num(p.contactRate),
      pct(p.closureRate),
    ].forEach((t, j) =>
      text(
        t,
        cols[j],
        y,
        10,
        j === 3 ? blue : j === 4 ? teal : ink,
        j > 2,
        148,
        !!j,
      ),
    );
  });
  rect(32, 247, 531, 98, ink);
  text("FY" + a.year + "   /   TARGET FORECAST", 46, 258, 9, "#9AC3FF", true);
  text(
    a.ytd + " reported   /   " + a.target + " target",
    46,
    279,
    14,
    white,
    true,
    288,
  );
  text(a.forecast + " projected", 548, 279, 14, "#90F1CF", true, 167, true);
  bar(46, 308, a.ytd, a.target, 502, "#5591FF");
  text(
    "Linear projection using " +
      a.elapsed +
      " of " +
      a.totalDays +
      " days. Current staffing and monthly targets held constant.",
    46,
    321,
    8.3,
    white,
  );
  heading(
    "Monthly trend",
    "The last month ends on " +
      a.through +
      ". Rates are undefined when the denominator is zero.",
    373,
  );
  rowHeader(["Month", "Reported", "Closed", "Contact", "Closure"], cols, 414);
  a.months.forEach((m, i) => {
    const y = 446 + i * 25;
    if (i % 2) rect(32, y - 5, 531, 23, soft);
    [
      m.key,
      m.items.length,
      m.completed.length,
      num(m.contact),
      pct(m.closure),
    ].forEach((t, j) =>
      text(
        t,
        cols[j],
        y,
        10,
        j === 3 ? blue : j === 4 ? teal : ink,
        j > 2,
        112,
        !!j,
      ),
    );
  });
  text(
    "Closures are counted by completion date, so a closure rate above 100% is possible.",
    32,
    762,
    9,
    muted,
  );
  for (let start = 0; start < Math.max(1, a.departments.length); start += 20) {
    page = doc.addPage(PageSizes.A4);
    header("Department results");
    heading(
      "Weekly comparison",
      "By reporter's current department, including closures of earlier reports. Staff counts are current.",
      115,
    );
    const pos = [40, 276, 343, 401, 473, 553];
    rowHeader(
      ["Department", "Staff", "Reported", "Closed", "Per person", "Closure"],
      pos,
      159,
    );
    a.departments.slice(start, start + 20).forEach((d, i) => {
      const y = 194 + i * 27;
      if (i % 2) rect(32, y - 6, 531, 25, soft);
      [
        d.name,
        d.size,
        d.items.length,
        d.completed.length,
        num(d.contact),
        pct(d.closure),
      ].forEach((t, j) =>
        text(
          t,
          pos[j],
          y,
          9.5,
          j === 4 ? blue : j === 5 ? teal : ink,
          j > 3,
          j ? 62 : 194,
          !!j,
        ),
      );
    });
    if (!a.departments.length)
      text("No department data available.", 40, 200, 10, muted);
    text(
      "Per person = weekly reports / active staff. Closure = weekly closures / weekly reports.",
      32,
      754,
      9,
      muted,
    );
  }
  return doc.save();
}
