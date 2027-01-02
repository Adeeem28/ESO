const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 920 },
      serviceWorkers: "block",
      timezoneId: "Europe/Sarajevo",
    });
    page.setDefaultTimeout(9000);
    const now = "2027-01-08T08:00:00Z";
    await page.clock.setFixedTime(new Date(now));
    const errors = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    const user = {
      id: "a",
      role: "Admin",
      employeeId: "0100",
      active: true,
      name: "Demo User",
      plantId: "p",
      plantName: "Cazin",
      department: "Assembly",
    };
    const reports = [
      "Oštećena oznaka pješačkog prolaza",
      "Nedostaje držač za alat",
      "Provjeriti sigurnosni prekidač na liniji 3",
      "Zamijeniti rasvjetu",
      "Drugi tim",
      "Završeno",
    ].map((description, i) => ({
      id: String(i),
      reporterId: "a",
      description,
      plantId: "p",
      location: ["Skladište", "Montaža", "Proizvodnja"][i % 3],
      esoNo: "ESO-2027-0000" + (i + 1),
      revision: 1,
      status: i === 3 ? "Completed" : i === 4 ? "Open" : "In Progress",
      assignedTo: i === 4 ? undefined : i === 5 ? "b" : "a",
      assignedToName: i === 4 ? undefined : i === 5 ? "Ana" : user.name,
      urgency: ["High", "Medium", "Low"][i % 3],
      createdAt: "2027-01-05T07:30Z",
      dueAt: "2027-01-" + String(7 + i).padStart(2, "0") + "T11:00Z",
      completedAt: i === 3 ? now : undefined,
    }));
    const log = Array.from({ length: 6 }, (_, i) => ({
      id: String(i),
      action: "comment",
      created_at: "2027-01-0" + (7 - i) + "T08:30Z",
      employees: { first_name: "Demo", last_name: "User" },
      new_values: {
        note:
          i === 0
            ? "Postavljena privremena oznaka. Trajna traka stiže sutra."
            : "Pregledano na početku smjene.",
      },
    }));
    await page.route("**/api/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      let json = { reports, total: reports.length, notifications: [] };
      if (url.pathname === "/api/data")
        json = {
          currentUser: user,
          users: [user],
          reports,
          locations: [],
          departments: [],
          corporatePlants: [],
          plants: [],
        };
      if (url.pathname === "/api/reports/detail") {
        const r = reports[Number(url.searchParams.get("reportId"))],
          done = r.status === "Completed";
        json = {
          report: { ...r, status: done ? "completed" : "in_progress" },
          task: {
            assigned_to: r.assignedTo,
            status: done ? "completed" : "in_progress",
          },
          additionalLocations: [],
          audit: r.id === "0" ? log : [],
          legacyHistory: [],
          photos: [],
          permissions: {
            comment: !done && !!r.assignedTo,
            complete: !done,
            take: !r.assignedTo,
          },
        };
      }
      if (url.pathname === "/api/maintenance") {
        if (req.headers()["content-type"].includes("application/json")) {
          const body = req.postDataJSON();
          assert.equal(body.action, "take");
          Object.assign(reports[Number(body.reportId)], {
            assignedTo: user.id,
            assignedToName: user.name,
            status: "In Progress",
            revision: 2,
          });
          return route.fulfill({ json: {} });
        }
        const data = req.postDataBuffer().toString();
        assert.ok(data.includes("New marking installed"));
        Object.assign(reports[0], {
          status: "Completed",
          revision: 2,
          completedAt: now,
          correctiveAction: "New marking installed",
          resolvedByName: user.name,
        });
      }
      await route.fulfill({ json });
    });
    await page.addInitScript(() => {
      sessionStorage.setItem("eso-install-offer-app", "seen");
      localStorage.setItem("eso-language", "en");
      localStorage.setItem("eso-theme", "dark");
    });
    const $ = (s) => page.locator(s);
    const check = async (name) => {
      await page.waitForTimeout(300);
      assert.ok(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth + 1 &&
            [
              ...document.querySelectorAll(
                ".queue-card,.queue-reader,.queue-footer,.queue-head,.queue-list,.queue-body,.queue-main",
              ),
            ].every((e) => e.scrollWidth <= e.clientWidth + 1),
        ),
        name + " overflow",
      );
      if (process.env.CAPTURE_ESO)
        await page.screenshot({ path: "work/tasks-" + name + ".png" });
    };
    await page.goto(process.env.TEST_URL || "http://localhost:3000", {
      timeout: 60000,
    });
    await page
      .getByRole("button", { name: "Corrective Action Tasks", exact: true })
      .click();
    await $(".queue-footer button").first().waitFor();
    assert.deepEqual(await $(".queue-metrics strong").allTextContents(), [
      "3",
      "1",
      "1",
    ]);
    assert.match(await $(".queue-items").innerText(), /Tomorrow/);
    await check("desktop");
    await $(".queue-pick").nth(1).click();
    assert.match(await $(".queue-body h2").innerText(), /držač/);
    await $(".queue-toolbar input").fill("skladiste");
    assert.equal(await $(".queue-card").count(), 1);
    await $(".queue-toolbar input").fill("");
    await $(".queue-toolbar button").click();
    await $(".queue-priority button").last().click();
    assert.equal(await $(".queue-card").count(), 0);
    await $(".queue-empty button").click();
    await $(".queue-toolbar button").click();
    await $('[data-bucket="late"]').click();
    assert.equal(await $(".queue-card").count(), 1);
    await $('[data-bucket="active"]').click();
    await page.setViewportSize({ width: 930, height: 820 });
    await check("tablet");
    await page.setViewportSize({ width: 390, height: 844 });
    await $(".queue-reader").waitFor({ state: "hidden" });
    await check("mobile");
    await $(".queue-pick").first().click();
    await $(".queue-footer button").first().waitFor();
    await check("detail");
    await $(".queue-head button").last().click();
    await $(".modal-head").first().waitFor();
    await $(".modal-head > button").first().click();
    await $(".queue-owner button").click();
    await $(".assign-dialog .outline-btn").click();
    await $(".queue-footer .outline-btn").click();
    await $(".task-notes textarea").fill("Posted from mobile");
    await check("note");
    await $(".note-actions .outline-btn").click();
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 700 });
      await $(".queue-body").evaluate((e) => (e.scrollTop = e.scrollHeight));
      await check("detail-" + width);
      const box = await $(".queue-footer").boundingBox();
      assert.ok(Math.abs(box.y + box.height - 700) < 2);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await $(".queue-footer .primary-btn").click();
    await $(".queue-body textarea").fill("New marking installed");
    await check("resolve");
    const actions = await $(".form-actions button").evaluateAll((nodes) =>
      nodes.map((n) => n.getBoundingClientRect().y),
    );
    assert.equal(actions[0], actions[1]);
    await $(".queue-body .form-actions .primary-btn").click();
    await $(".queue-action").waitFor();
    await $(".queue-back").click();
    assert.deepEqual(await $(".queue-metrics strong").allTextContents(), [
      "2",
      "0",
      "2",
    ]);
    await $('[data-bucket="done"]').click();
    assert.equal(await $(".queue-card").count(), 2);
    await $(".work-tabs button").last().click();
    await $(".gemba-page").waitFor();
    await $(".work-tabs button").first().click();
    await $(".queue-pick").first().waitFor();
    await page.setViewportSize({ width: 320, height: 680 });
    await check("compact");
    for (const lang of ["bs", "de", "es"]) {
      await page.evaluate((lang) => {
        localStorage.setItem("eso-language", lang);
        document.documentElement.dataset.theme = "light";
        window.dispatchEvent(
          new CustomEvent("eso-language-change", {
            detail: { choice: lang, resolved: lang },
          }),
        );
      }, lang);
      await check("compact-" + lang);
      await $(".queue-pick").first().click();
      await $(".queue-footer button").first().waitFor();
      await check("open-" + lang);
      await $(".queue-back").click();
    }
    await $(".queue-groups button").nth(1).click();
    await $(".queue-pick").first().click();
    await $(".queue-footer .outline-btn").click();
    await page.waitForFunction(() =>
      document.querySelector(".queue-owner")?.textContent.includes("Demo User"),
    );
    assert.equal(await $(".queue-body h2").innerText(), reports[4].description);
    await $(".queue-back").click();
    user.role = "Employee";
    reports[5].status = "Completed";
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload();
    await page.getByRole("button", { name: "My Tasks", exact: true }).click();
    await $('[data-bucket="done"]').click();
    assert.equal(await $(".queue-card").count(), 2);
    assert.equal(await $(".queue-groups,.queue-assign").count(), 0);
    assert.ok(
      !(await $(".queue-items").innerText()).includes(reports[5].esoNo),
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS task scopes, deadlines, search, urgency, mobile, desktop, completion and Gemba Walk",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
