const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const { management } = require("../lib/management.ts"),
  { weeklyPdf } = require("../lib/weekly-pdf.ts");
const { writeFileSync, mkdirSync } = require("node:fs");
(async () => {
  const out = "work/management";
  mkdirSync(out, { recursive: true });
  const now = new Date("2027-09-20T10:00:00Z");
  const plantName = "Cazin";
  const currentUser = {
    id: "0",
    plantId: "p",
    companyId: "c",
    role: "Management",
    plantName,
    department: "Management",
    name: "Demo",
    employeeId: "1",
    active: true,
    annualTarget: 24,
  };
  const users = Array.from({ length: 146 }, (_, i) => ({
    ...currentUser,
    id: String(i),
    department: [
      "Assembly",
      "Maintenance",
      "Engineering",
      "EHS",
      "Quality",
      "Warehouse",
      "CI",
      "Packaging",
      "Završna obrada",
      "Proizvodnja",
    ][i % 10],
  }));
  const reports = Array.from({ length: 3384 }, (_, i) => {
    const createdAt = new Date(+now - ((i * 127) % 354) * 86400000 - i * 3000);
    const closed = i % 3 !== 0 && +createdAt + 3600000 * (1 + (i % 101)) < +now;
    return {
      id: String(i),
      esoNo: "ESO-" + (10000 - i),
      reporterId: String(i % 146),
      createdAt: createdAt.toISOString(),
      location: [
        "Assembly Area",
        "Linija 2",
        "Extruder",
        "Skladište",
        "Hodnik prema skladištu",
        "Pakovanje",
        "Šivaća ćelija",
        "Engineering",
      ][i % 8],
      plantId: "p",
      status: closed ? "Completed" : "Open",
      completedAt: closed
        ? new Date(+createdAt + 3600000 * (1 + (i % 101))).toISOString()
        : null,
      description: [
        "Oštećena oznaka",
        "Nedostaje oznaka",
        "Prolaz blokiran",
        "Ulje curi",
        "Upaljena rasvjeta",
        "Kabl na podu",
        "Prolaz zakrčen",
        "Proliveno ulje",
        "Nedostaje oznaka",
        "Nedostaje oznaka",
        "Otpad na podu",
        "Aparat za gašenje požara",
        "Nedostaju rukavice",
      ][i % 13],
      urgency:
        i % 11 === 0
          ? "Critical"
          : i % 7 === 0
            ? "High"
            : i % 5 === 0
              ? "Low"
              : "Medium",
      category: "Safety",
      revision: 1,
    };
  });
  const bytes = await weeklyPdf(
    management(reports, users, "p", undefined, "previous", now),
    plantName + " · DEMO",
  );
  assert.equal(Buffer.from(bytes.slice(0, 4)).toString(), "%PDF");
  writeFileSync(out + "/sample.pdf", bytes);
  if (process.env.PDF_ONLY) return;
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  });
  try {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: "block",
      reducedMotion: "reduce",
    });
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    p.setDefaultTimeout(9000);
    await p.clock.setFixedTime(now);
    await p.addInitScript(() => {
      sessionStorage.setItem("eso-install-offer-app", "seen");
      if (!localStorage.getItem("eso-language"))
        localStorage.setItem("eso-language", "en");
    });
    await p.route("**/api/**", (r) => {
      const path = new URL(r.request().url()).pathname;
      if (path === "/api/management/weekly")
        return r.fulfill({
          body: Buffer.from(bytes),
          contentType: "application/pdf",
        });
      return r.fulfill({
        json:
          path === "/api/data"
            ? {
                currentUser,
                users,
                reports: reports.slice(0, 10),
                plants: [],
                locations: [],
                departments: [],
                corporatePlants: [],
              }
            : path === "/api/notifications"
              ? { notifications: [] }
              : { reports },
      });
    });
    await p.goto(process.env.TEST_URL || "http://localhost:3000/", {
      timeout: 30000,
    });
    const $ = (s) => p.locator(s);
    await $(".quick-tab").nth(1).click();
    await $(".quick-panel-items").getByText("Management Analytics").click();
    await $(".ma-forecast").waitFor();
    await p.evaluate(() => document.fonts.ready);
    async function shot(name) {
      await p.waitForTimeout(380);
      const overflow = await p.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            ".ma,.ma-panel,.ma-kpis,.ma-columns,.ma-matrix,.ma-forecast,.ma-tools",
          ),
        )
          .filter((n) => n.scrollWidth > n.clientWidth + 2)
          .map((n) => n.className),
      );
      if (process.env.CAPTURE_ESO)
        await p.screenshot({ path: out + "/" + name + ".png" });
      assert.deepEqual(overflow, [], name);
    }
    await shot("mobile");
    await $(".ma-heat").evaluate((el) => el.scrollIntoView({ block: "start" }));
    await shot("matrix");
    await $(".ma-matrix button[data-level]:enabled").first().click();
    await $(".kpi-modal").waitFor();
    await $(".kpi-modal .modal-head button").click();
    await $(".ma-pareto button").first().click();
    await $(".kpi-modal tbody tr").first().waitFor();
    await $(".kpi-modal .modal-head button").click();
    await $(".ma-tools button").nth(1).click();
    assert.equal(
      await $(".ma-kpis button b").first().innerText(),
      String(
        management(reports, users, "p", undefined, "previous", now).reports
          .length,
      ),
    );
    await $(".ma-tools button").last().click();
    await $(".ma-series.contact button").first().click();
    assert.equal(await $(".ma-month strong").innerText(), "2026-10");
    await $(".ma-sort button").last().click();
    await $(".ma-teams .ma-expand").click();
    assert.equal(await $(".ma-teams .ma-columns").count(), 11);
    await $(".ma-trend").evaluate((el) =>
      el.scrollIntoView({ block: "start" }),
    );
    await shot("trend");
    await $(".ma-heading").evaluate((el) =>
      el.scrollIntoView({ block: "start" }),
    );
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      $(".ma-download").click(),
    ]);
    assert.equal(download.suggestedFilename(), "ESO-weekly-2027-09-13.pdf");
    await p.setViewportSize({ width: 1440, height: 990 });
    await shot("desktop");
    for (const [width, lang] of [
      [320, "de"],
      [390, "bs"],
      [768, "es"],
      [1280, "en"],
    ]) {
      await p.evaluate((lang) => {
        localStorage.setItem("eso-language", lang);
        localStorage.setItem("eso-theme", "dark");
      }, lang);
      await p.setViewportSize({ width, height: 844 });
      await p.reload();
      await $(".quick-tab").nth(1).click();
      await $(".quick-panel-items button").nth(3).click();
      await $(".ma-forecast").waitFor();
      await p.waitForFunction(
        (lang) => document.documentElement.lang === lang,
        lang,
      );
      await shot("dark-" + width);
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS management navigation, scope, filters, heatmap and Pareto detail, department sort, monthly trend, PDF, responsive views",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
