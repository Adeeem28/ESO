const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      serviceWorkers: "allow",
    });
    page.setDefaultTimeout(9500);
    const errors = [],
      sent = [];
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    const base = process.env.TEST_URL || "http://localhost:3000";
    let user = {
      id: "a",
      companyId: "c",
      plantId: "p",
      plantName: "Test",
      department: "Ops",
      role: "Admin",
      active: true,
      name: "Demo",
      lastLocationId: "l",
      employeeId: "1",
    };
    const reports = [
      {
        id: "r",
        plantId: "p",
        esoNo: "ESO-1",
        status: "Open",
        assignedTo: "a",
        urgency: "Medium",
        description: "Loose guard",
        createdAt: new Date().toISOString(),
        location: "Area A",
      },
    ];
    let notes = ["new_eso", "task_assigned", "critical_eso"].map((type, i) => ({
      id: String(i),
      type,
      title: "Notice " + i,
      isRead: false,
      createdAt: new Date().toISOString(),
    }));
    let lost = true,
      offlineReload = false;
    await page.context().route("**/api/**", async (r) => {
      if (offlineReload) return r.abort("internetdisconnected");
      const req = r.request(),
        path = new URL(req.url()).pathname;
      let json = { reports, total: 1 };
      if (path === "/api/data")
        json = {
          currentUser: user,
          users: [user],
          reports,
          locations: [{ id: "l", name: "Area A", plantId: "p", active: true }],
          plants: [],
          departments: [],
          corporatePlants: [],
        };
      if (path === "/api/notifications") {
        if (req.method() === "PATCH")
          notes.find((x) => x.id === req.postDataJSON().id).isRead = true;
        json = { notifications: notes };
      }
      if (path === "/api/reports" && req.method() === "POST") {
        const data = req.postDataBuffer().toString();
        sent.push(data);
        if (data.includes("Old area"))
          return r.fulfill({ status: 400, json: { error: "Select location" } });
        if (lost) {
          lost = false;
          return r.abort("failed");
        }
        json = { ok: true };
      }
      if (path === "/api/reports/detail")
        json = {
          report: { id: "r", revision: 1, status: "open" },
          task: null,
          photos: [],
          audit: [],
          additionalLocations: [],
          legacyHistory: [],
          permissions: {},
        };
      await r.fulfill({ json });
    });
    await page.addInitScript(() => {
      sessionStorage.setItem("eso-install-offer-app", "seen");
      localStorage.setItem("eso-language", "en");
    });
    const $ = (s) => page.locator(s);
    const shot = async (name) => {
      await page.waitForTimeout(300);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      if (process.env.CAPTURE_ESO)
        await page.screenshot({ path: "work/daily-" + name + ".png" });
    };
    async function swipe(node, dx) {
      await node.evaluate((el, dx) => {
        for (const [type, x] of [
          ["touchstart", 150],
          ["touchmove", 150 + dx],
          ["touchend", 150 + dx],
        ]) {
          const t = new Touch({
            identifier: 1,
            target: el,
            clientX: x,
            clientY: 210,
          });
          el.dispatchEvent(
            new TouchEvent(type, {
              bubbles: true,
              cancelable: true,
              touches: type === "touchend" ? [] : [t],
              changedTouches: [t],
            }),
          );
        }
      }, dx);
    }
    await page.goto(base, { timeout: 60000 });
    await $(".executive-dashboard").waitFor();
    assert.equal(await $(".daily").count(), 0);
    await shot("dashboard");
    await $(".topbar [aria-label=Notifications]").click();
    await $(".daily-inbox section").first().waitFor();
    assert.deepEqual(
      await $(".daily-inbox section").evaluateAll((els) =>
        els.map((e) => e.dataset.group),
      ),
      ["Urgent", "Tasks", "Updates"],
    );
    await shot("notes");
    await swipe($(".notification-item").first(), -90);
    await $(".notification-item.read").waitFor();
    await $(".inbox-tabs button").last().click();
    assert.equal(await $(".notification-item").count(), 2);
    await $(".notifications-head .icon-btn").click();
    await $(".quick-tab").last().click();
    await $(".quick-panel-items").getByText("Corrective Action Tasks").click();
    await swipe($(".queue-card").first(), 80);
    await $(".queue-back").click();
    await $(".quick-tab").first().click();
    await $(".quick-tab").nth(1).click();
    await $(".quick-panel-items").getByText("All ESO Reports").click();
    const search = $(".report-filters input[type=search]");
    await search.fill("Loose");
    await $(".preset-save").click();
    await $(".preset-input input").fill("Guard");
    await $(".preset-input input").press("Enter");
    await $(".reset-filters").click();
    await $(".preset button").first().click();
    assert.equal(await search.inputValue(), "Loose");
    await shot("filters");
    await swipe($(".reports-table tbody tr").first(), -100);
    assert.equal(
      await $(".report-filters select").nth(1).inputValue(),
      "Area A",
    );
    await $(".quick-report").click();
    const desc = $(".eso-description-field textarea");
    await desc.fill("New guard fitted");
    await page
      .getByRole("button", { name: "Report & resolve", exact: true })
      .click();
    await $(".quick-resolve-fields textarea").fill("Installed guard");
    for (const input of await $(".photo-picker input[multiple]").all())
      await input.setInputFiles("public/icon-32.png");
    await page.waitForFunction(
      () => document.querySelectorAll(".eso-photo-grid img").length === 2,
    );
    await page.waitForTimeout(200);
    await page.reload();
    await $(".quick-report").click();
    await page.waitForFunction(
      () => document.querySelectorAll(".eso-photo-grid img").length === 2,
    );
    assert.equal(await desc.inputValue(), "New guard fitted");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.context().setOffline(true);
    await $(".eso-submit-actions button").click();
    await $(".sync-row b").waitFor();
    assert.equal(sent.length, 0);
    await shot("offline");
    await page.context().setOffline(false);
    await page.waitForFunction(() => document.querySelector(".sync-row b"));
    await page.waitForTimeout(450);
    await $(".sync-row button").first().click();
    await $(".sync-items button").last().click();
    await page.waitForFunction(() => !document.querySelector(".sync-row b"));
    assert.equal(sent.length, 2);
    const ids = sent.map(
      (body) => body.match(/name="submissionId"\r\n\r\n([^\r]+)/)[1],
    );
    assert.equal(ids[0], ids[1]);
    for (const key of [
      "beforeFiles",
      "afterFiles",
      "create_resolved",
      "Installed guard",
      "New guard fitted",
    ])
      assert.ok(sent[1].includes(key));
    await desc.fill("Draft for user A");
    await page.waitForTimeout(200);
    user = { ...user, id: "b", role: "Employee" };
    await page.reload();
    await $(".quick-report").click();
    assert.equal(await desc.inputValue(), "");
    offlineReload = true;
    await page.context().setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1300);
    await $(".offline-entry textarea").first().waitFor();
    await shot("restart");
    await $(".offline-entry .quick-resolve-choice button").last().click();
    await desc.fill("Safe storage at station B");
    await $(".offline-entry .eso-submit-actions button").click();
    await $(".sync-row b").waitFor();
    offlineReload = false;
    await page.context().setOffline(false);
    await $(
      ".app-shell:not(.offline-entry) .report-entry-page .eso-description-field textarea",
    ).waitFor();
    await page.waitForFunction(() => !document.querySelector(".sync-row b"));
    assert.equal(sent.length, 3);
    for (const key of ["observation", "Safe storage at station B", "c:p:b"])
      assert.ok(sent[2].includes(key));
    assert.equal(await desc.inputValue(), "");
    await page.reload();
    await $(".personal-dashboard").waitFor();
    assert.equal(await $(".daily").count(), 0);
    user = { ...user, id: "a", role: "Admin" };
    await page.reload();
    await $(".quick-report").click();
    assert.equal(await desc.inputValue(), "Draft for user A");
    await $(".draft-note button").click();
    await page.waitForFunction(() => !document.querySelector(".draft-note"));
    assert.equal(await desc.inputValue(), "");
    await page.context().setOffline(true);
    await desc.fill("Old area");
    await $(".eso-submit-actions button").click();
    await $(".sync-row b").waitFor();
    await desc.fill("Another report");
    await $(".draft-note").waitFor();
    await page.context().setOffline(false);
    await $(".sync-row button").first().click();
    const review = page.getByRole("button", { name: "Review report" });
    await review.click();
    await page
      .getByText("Finish or discard your current draft first.")
      .waitFor();
    assert.equal(await desc.inputValue(), "Another report");
    await $(".draft-note button").click();
    await page.waitForFunction(() => !document.querySelector(".draft-note"));
    await review.click();
    await page.waitForFunction(
      () =>
        document.querySelector(".eso-description-field textarea")?.value ===
        "Old area",
    );
    assert.equal(await $(".sync-row b").count(), 0);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.reload();
    await $(".executive-dashboard").waitFor();
    await shot("desktop");
    assert.deepEqual(errors, []);
    console.log(
      "PASS roles, notification groups, swipes, filter presets, restored photos, offline outbox, retry identity, account isolation, offline shell, automatic observation sync, discard, rejected item recovery",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
