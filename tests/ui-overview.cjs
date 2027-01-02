// Exercise the actual application against synthetic, isolated responses.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  });
  try {
    const page = await browser.newPage({
      serviceWorkers: "block",
      viewport: { width: 1440, height: 955 },
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const currentUser = {
      id: "m",
      role: "Super Admin",
      active: true,
      companyName: "BD",
      name: "Adem Hasanagic",
      department: "Engineering",
      employeeId: "105021",
      lastLocationId: "2",
      annualTarget: 24,
      plantName: "Cazin",
      plantId: "p1",
    };
    const users = Array.from({ length: 160 }, (_, i) => ({
      ...currentUser,
      id: "u" + i,
      name: ["Sara Alić", "Emir Delić", "Lana Kovač", "Amar Sedić"][i % 4],
      department: [
        "Assembly",
        "Engineering",
        "Maintenance",
        "Packaging",
        "Quality",
        "Warehouse",
      ][i % 6],
      role: "Employee",
      employeeId: "100" + i,
    }));
    const reports = [38, 59, 42, 76, 52, 21, 11, 20].flatMap((n, i) =>
      Array.from({ length: n }, (_, j) => ({
        id: i + "-" + j,
        esoNo: "ESO-2026-" + (1234 - i * 90 - j),
        createdAt: new Date(Date.UTC(2026, 10, 23 + i, 9)).toISOString(),
        reporterId: "u" + (j % 4),
        completedAt:
          j % 3 === 0
            ? new Date(Date.UTC(2026, 10, 23 + i, 13)).toISOString()
            : undefined,
        plantId: "p1",
        plantName: "Cazin",
        status:
          j % 3 === 0 ? "Completed" : j % 11 === 0 ? "In Progress" : "Open",
        urgency: j % 7 ? "Medium" : "Critical",
        overdue: j % 5 === 0 && j % 3 !== 0,
        location: "Assembly Area",
        category: "Safety",
        description: "Add guard rail to the work station.",
      })),
    );
    const leaders = users.slice(0, 5).map((u, i) => ({
      ...u,
      reportedYtd: 73 - i * 5,
      resolvedYtd: 60 - i,
      reportedThisMonth: 20 - i,
      resolvedThisMonth: 13 - i,
    }));
    const data = {
      currentUser,
      users: [currentUser, ...users],
      reports: reports.slice(0, 10),
      dashboard: { ytd: 319, plantReported: 319, plantClosed: 110 },
      locations: [
        {
          id: "1",
          name: "Skladište",
          plantId: "p1",
          plantName: "Cazin",
          active: true,
        },
        {
          id: "2",
          name: "Assembly 2",
          plantId: "p1",
          plantName: "Cazin",
          active: true,
        },
      ],
      plants: [],
      departments: [],
      corporatePlants: [],
      topEmployeeYtd: { ...leaders[0], count: 73 },
      tracking: {
        year: 2027,
        currentMonth: 11,
        reporterLeaderboard: leaders,
        resolverLeaderboard: leaders.slice(1),
        monthly: Array.from({ length: 12 }, (_, i) => ({
          label: String(i + 1),
          month: i + 1,
          reported: [9, 10].includes(i) ? i * 15 : 0,
          resolved: [9, 10].includes(i) ? i * 10 : 0,
        })),
      },
    };
    const teams = [18, 12, 6].map((n, i) => ({
      name: ["Orange", "Blue", "Green"][i],
      colorKey: ["orange", "blue", "green"][i],
      teamId: String(i),
      submissions: n,
      accepted: n,
      memberCount: 5,
    }));
    let login = false;
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({
        status: login ? 401 : 200,
        json: login
          ? {}
          : path === "/api/data"
            ? data
            : path === "/api/reports/detail"
              ? {
                  report: { id: "0-0", revision: 1 },
                  photos: [],
                  audit: [],
                  legacyHistory: [],
                  additionalLocations: [],
                  permissions: {},
                }
              : path === "/api/hunt"
                ? {
                    event: {
                      id: "1",
                      title: "November ESO Hunt",
                      status: "final",
                    },
                    leaderboard: teams,
                    teams,
                    annualLeaderboard: teams,
                    submissions: [],
                    events: [],
                    year: 2027,
                  }
                : path === "/api/notifications"
                  ? {
                      notifications: [
                        {
                          id: "n",
                          isRead: false,
                          title: "Report",
                          createdAt: new Date().toISOString(),
                        },
                      ],
                    }
                  : { reports, total: reports.length, events: [] },
      });
    });
    await page.addInitScript(() => {
      sessionStorage.setItem("eso-install-offer-app", "seen");
      sessionStorage.setItem("eso-install-offer-login", "seen");
    });
    await page.clock.setFixedTime(new Date("2026-11-29T10:00:00Z"));
    await page.goto(process.env.TEST_URL || "http://127.0.0.1:3000", {
      timeout: 60000,
    });
    const shot = async (name, width, height = 850) => {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(470);
      if (process.env.CAPTURE_ESO)
        await page.screenshot({ path: "work/" + name + ".png" });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        name + " overflows",
      );
    };
    await page.locator(".activity-total").waitFor();
    await shot("desktop", 1440, 960);
    await page.keyboard.press("Control+k");
    const search = page.locator(".workspace-search");
    await search.locator("input").fill("sara alic");
    await search
      .getByRole("button")
      .filter({ hasText: "Sara Alić" })
      .first()
      .click();
    await search.locator(".search-scope").waitFor();
    assert.ok((await search.locator(".search-results button").count()) > 1);
    await page.keyboard.press("Escape");
    await page.locator(".top-tools .tool-button").nth(1).click();
    await search.locator("input").fill("skladiste");
    await search.getByText("Skladište", { exact: false }).first().waitFor();
    await page.keyboard.press("Escape");
    await search.waitFor({ state: "hidden" });
    const pulse = page.locator(".executive-pulse-grid");
    assert.equal(
      await page.locator(".recent-info b").first().textContent(),
      reports.find((r) => r.id === "7-0").esoNo,
    );
    assert.match(
      await page.locator(".people-participation small").innerText(),
      /4 \/ 161/,
    );
    const bounds = await pulse
      .locator(":scope > .panel")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getBoundingClientRect().bottom),
      );
    assert.ok(Math.abs(bounds[0] - bounds[1]) <= 1);
    await pulse.scrollIntoViewIfNeeded();
    await shot("people-wide", 1440, 960);
    const trend = page.locator(".fiscal-trend");
    await trend.scrollIntoViewIfNeeded();
    await shot("trend-wide", 1440, 960);
    assert.equal(await page.locator(".trend-chart button").count(), 2);
    assert.equal(await page.locator(".trend-chart button:enabled").count(), 2);
    await page.locator(".trend-chart button").first().click();
    assert.deepEqual(await page.locator(".trend-summary b").allTextContents(), [
      "135",
      "90",
    ]);
    await page.setViewportSize({ width: 390, height: 850 });
    await trend.scrollIntoViewIfNeeded();
    await shot("trend-narrow", 390);
    await page.locator(".recent-activity").scrollIntoViewIfNeeded();
    await shot("activity-narrow", 390);
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      document
        .querySelector("main.content")
        .scrollTo({ top: 0, behavior: "instant" });
    });
    await shot("phone", 390);
    await page.locator(".top-tools .tool-button").nth(1).click();
    await search.locator("input").fill("guard rail");
    await shot("search", 390);
    await page.keyboard.press("Escape");
    await search.waitFor({ state: "hidden" });
    await page.locator(".reporting-rates").scrollIntoViewIfNeeded();
    await shot("rates", 390);
    const metrics = page.locator(".reporting-rates tbody tr");
    assert.equal(await metrics.nth(0).locator("td").first().innerText(), "299");
    assert.equal(
      await metrics.nth(1).locator("td").first().innerText(),
      "1.86",
    );
    assert.equal(await metrics.nth(1).locator("td").last().innerText(), "0.93");
    assert.equal(
      await page.locator(".rates-ytd").innerText(),
      "YTD = 299 ÷ 161 ÷ 2 = 0.93",
    );
    assert.equal(await metrics.nth(2).locator("td").first().innerText(), "102");
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      document
        .querySelector("main.content")
        .scrollTo({ top: 0, behavior: "instant" });
    });
    await page.locator(".mobile-menu").click();
    await page.locator(".sidebar.open").waitFor();
    await shot("menu", 390);
    await page.keyboard.press("Escape");
    await page.locator(".sidebar.open").waitFor({ state: "hidden" });
    await page.locator(".reporter-panel").scrollIntoViewIfNeeded();
    await shot("leaders", 390);
    assert.equal(
      await page
        .locator(".topbar")
        .evaluate((el) => el.getBoundingClientRect().top),
      0,
    );
    await page.evaluate(() => {
      window.scrollTo({ top: 0, behavior: "instant" });
      document
        .querySelector("main.content")
        .scrollTo({ top: 0, behavior: "instant" });
    });
    await shot("tablet", 820);
    await shot("small", 320);
    await shot("phone2", 430, 930);
    assert.equal(
      await page.locator(".activity-total strong").textContent(),
      "299",
    );
    assert.equal(await page.locator(".period-change b").textContent(),"+299");
    await page.locator(".activity-chart button").first().click();
    await page.locator(".kpi-modal").waitFor();
    assert.equal(await page.locator(".kpi-modal tbody tr").count(), 38);
    await shot("records", 390);
    await page.locator(".kpi-modal .report-excerpt").first().click();
    await page.locator(".detail-layer>.modal").waitFor();
    await shot("detail", 390);
    assert.ok(
      await page
        .locator(".detail-layer>.modal")
        .evaluate(
          (node) => node.getBoundingClientRect().height >= innerHeight - 1,
        ),
    );
    await page.keyboard.press("Escape");
    await page.locator(".detail-layer").waitFor({ state: "hidden" });
    await page.locator(".kpi-modal .filter-switch").click();
    await page
      .locator(".kpi-modal .report-filters select")
      .nth(2)
      .selectOption("Completed");
    assert.equal(await page.locator(".kpi-modal tbody tr").count(), 13);
    await page.locator(".reset-filters").click();
    assert.equal(await page.locator(".kpi-modal tbody tr").count(), 38);
    await page.locator(".kpi-modal .modal-head button").click();
    await page.getByRole("tab", { name: "Month" }).click();
    await shot("month", 390);
    assert.equal(await page.locator(".closure-dial strong").innerText(),"34.1%");
    assert.equal(
      await page.locator(".activity-total strong").textContent(),
      "319",
    );
    await page.locator(".rates-month button").first().click();
    assert.match(await page.locator(".rates-caption").innerText(),/2026-10-31/);
    assert.equal(await metrics.nth(0).locator("td").first().innerText(),"0");
    await page.locator(".rates-empty").waitFor();
    await shot("rates-empty",390);
    assert.ok(await page.locator(".rates-empty").evaluate(el=>el.getBoundingClientRect().top<innerHeight-65));
    await page.locator(".rates-month button").last().click();
    assert.equal(await metrics.nth(0).locator("td").first().innerText(),"299");
    assert.equal(await page.locator(".rates-mtd").innerText(),"MTD = 299 ÷ 161 = 1.86");
    assert.equal(await metrics.last().locator("td").first().innerText(),"34.1%");
    await page.getByRole("tab", { name: "FY" }).click();
    assert.equal(await page.locator(".activity-chart button").count(), 12);
    await page.locator(".top-tools button").first().click();
    await shot("dark", 390);
    await page.getByLabel("Previous period").click();
    assert.match(await page.locator(".rates-caption").innerText(), /2026-09-30/);
    assert.equal(
      await page.locator(".activity-total strong").textContent(),
      "0",
    );
    await page.locator(".top-tools button").first().click();
    await page.locator(".quick-report").click();
    await shot("report", 390);
    await page.locator(".eso-submit-actions").scrollIntoViewIfNeeded();
    await shot("photos", 390);
    assert.ok(
      await page.evaluate(
        () =>
          document
            .querySelector(".eso-submit-actions button")
            .getBoundingClientRect().bottom <=
          document.querySelector(".mobile-quick-nav").getBoundingClientRect()
            .top +
            1,
      ),
    );
    await page.locator("main.content").evaluate((el) => (el.scrollTop = 0));
    await page.locator('[data-level="high"]').click();
    assert.equal(
      await page.locator('[data-level="high"]').getAttribute("aria-pressed"),
      "true",
    );
    assert.ok(
      await page.evaluate(
        () =>
          document.querySelector("main.content").getBoundingClientRect()
            .bottom <=
          document.querySelector(".mobile-quick-nav").getBoundingClientRect()
            .top +
            1,
      ),
    );
    const primary = page.getByRole("combobox", { name: /Primary location/ });
    assert.equal(await primary.inputValue(), "Cazin • Assembly 2");
    await page.locator(".quick-resolve-choice button").nth(1).click();
    await shot("resolve", 390);
    assert.equal(await primary.inputValue(), "Cazin • Assembly 2");
    await page.locator(".quick-resolve-choice button").last().click();
    await shot("observation", 390);
    assert.equal(await primary.inputValue(), "Cazin • Assembly 2");
    await primary.click();
    assert.match(
      await page.getByRole("option").first().innerText(),
      /Assembly 2/,
    );
    await shot("location-search", 390);
    await primary.fill("not-a-location");
    await page.getByText("No matching locations").waitFor();
    await primary.press("Escape");
    assert.equal(await primary.inputValue(), "Cazin • Assembly 2");
    await primary.fill("skladiste");
    await primary.press("Enter");
    assert.equal(await primary.inputValue(), "Cazin • Skladište");
    await page.getByRole("button", { name: "Clear location" }).click();
    await page.keyboard.press("Escape");
    assert.equal(await primary.inputValue(), "");
    await page.locator(".quick-tabs button").nth(1).click();
    await page.locator(".quick-panel").getByText("Gemba Walk").click();
    await page.locator(".gemba-empty").waitFor();
    await shot("gemba", 390);
    const day = page.locator(".walk-date input");
    await page.locator(".walk-date button").first().click();
    assert.equal(await day.inputValue(), "2026-11-28");
    assert.equal(await page.locator(".photo-picker").count(), 0);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page
      .locator(".sidebar .nav-btn")
      .filter({ hasText: "ESO Hunt" })
      .click();
    await page.locator(".hunt-podium button").last().click();
    assert.equal(
      await page.locator(".hunt-own-team h3").textContent(),
      "Green",
    );
    await shot("hunt", 390);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page
      .locator(".sidebar .nav-btn")
      .filter({ hasText: "Employee Tracker" })
      .click();
    await page.locator(".profile-link").first().click();
    await shot("profile", 390);
    await page.keyboard.press("Escape");
    await page.locator(".quick-tabs button").first().click();
    await page.locator(".activity-total").waitFor();
    await page.evaluate(() => {
      localStorage.setItem("eso-language", "bs");
      window.dispatchEvent(
        new CustomEvent("eso-language-change", {
          detail: { choice: "bs", resolved: "bs" },
        }),
      );
    });
    await shot("bosnian", 375);
    currentUser.role = "Employee";
    data.reports = reports
      .filter((r) => r.reporterId === "u0")
      .slice(0, 5)
      .map((r) => ({ ...r, reporterId: "m" }));
    data.dashboard.ytd = 15;
    await page.reload();
    await page.locator(".employee-hero").waitFor();
    await shot("personal", 390);
    login = true;
    await page.reload();
    await page.locator(".login-card").waitFor();
    await shot("login", 390);
    await shot("login-sm", 320, 620);
    assert.deepEqual(errors, []);
    console.log(
      "PASS dashboard periods, mobile search, reset, chart drilldown, theme, report, employee and sign-in",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
