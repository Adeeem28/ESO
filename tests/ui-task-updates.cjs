const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 850 },
      serviceWorkers: "block",
    });
    page.setDefaultTimeout(10000);
    const user = {
      id: "a",
      role: "Admin",
      employeeId: "100",
      department: "Assembly",
      name: "Test Admin",
      active: true,
      plantId: "p1",
      annualTarget: 20,
    };
    const employee = {
      ...user,
      id: "b",
      role: "Employee",
      name: "Ivić Ana",
      employeeId: "222",
    };
    let actor = user;
    const report = {
      id: "r",
      reporterId: "a",
      esoNo: "ESO-123",
      location: "Assembly",
      description: "Broken door",
      status: "Open",
      plantId: "p1",
      urgency: "High",
      revision: 1,
      createdAt: new Date().toISOString(),
    };
    let task = null,
      audit = [],
      observation = false;
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/api/**", async (route) => {
      const req = route.request(),
        path = new URL(req.url()).pathname;
      let json = { reports: [report], total: 1, notifications: [] };
      if (path === "/api/data")
        json = {
          currentUser: actor,
          users:
            actor === user
              ? [
                  user,
                  employee,
                  { ...employee, id: "c", active: false },
                  { ...employee, id: "d", plantId: "p2" },
                ]
              : [employee],
          reports: actor === user ? [report] : [],
          locations: [],
          departments: [],
          corporatePlants: [],
          plants: [],
        };
      if (path === "/api/reports/detail")
        json = {
          report: { ...report, status: task?.status || "open" },
          task,
          permissions: {
            comment: actor === employee && task?.status === "in_progress",
            start: actor === employee && task?.status === "assigned",
            reject: actor === user && report.status !== "Rejected",
            complete: actor === employee,
          },
          audit,
          legacyHistory: [],
          photos: [],
          additionalLocations: [],
        };
      if (path === "/api/maintenance") {
        const d = req.postDataJSON();
        assert.equal(d.version, report.revision);
        report.revision++;
        if (d.action === "assign") {
          assert.equal(d.assignedTo, "b");
          task = { assigned_to: "b", status: "assigned" };
          Object.assign(report, {
            assignedTo: "b",
            assignedToName: employee.name,
            status: "In Progress",
          });
        } else if (d.action === "start") task.status = "in_progress";
        else if (["reject", "comment"].includes(d.action)) {
          audit.push({
            id: audit.length + 1,
            action: d.action,
            new_values: { note: d.note },
            created_at: new Date().toISOString(),
            employees: { first_name: actor.name, last_name: "" },
          });
          if (d.action === "reject") {
            report.status = "Rejected";
            task.status = "rejected";
          }
        }
      }
      if (path === "/api/reports" && req.method() === "POST") {
        const body = req.postDataBuffer().toString();
        json = {ok:true};
        observation =
          body.includes("observation") &&
          body.includes("Area is clean") &&
          !body.includes("filename=");
      }
      return route.fulfill({ json });
    });
    await page.addInitScript(() => {
      sessionStorage.setItem("eso-install-offer-app", "seen");
      localStorage.setItem("eso-language", "en");
    });
    await page.goto(process.env.TEST_URL || "http://localhost:3250", {
      timeout: 60000,
    });
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const tasks = async () => {
      await page.locator(".quick-tab").last().click();
      await page.locator(".quick-panel-items button").last().click();
    };
    const shot = async (name) => {
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth + 1),name+" overflow");
      await page.waitForTimeout(350);
      if (process.env.CAPTURE_ESO)
        await page.screenshot({ path: "work/" + name + ".png" });
    };
    await page.locator(".reporting-rates").waitFor();
    await page.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: { writeText: async (t) => (window.sample = t) },
      }),
    );
    await click("Copy");
    assert.match(await page.evaluate(() => window.sample), /Contact rate/);
    await tasks();
    await click("All active");
    await click("ASSIGN");
    await page.locator(".assignee-picker input[type=search]").fill("ivic");
    assert.equal(await page.locator(".assignee-options label").count(), 1);
    await page.locator(".assignee-options label").click();
    await page.locator("input[type=datetime-local]").fill("2099-01-02T13:00");
    await shot("assignment");
    await page.locator(".assign-dialog .primary-btn").click();
    await page.locator(".assign-dialog").waitFor({ state: "hidden" });
    actor = employee;
    await page.reload();
    await tasks();
    await page.locator(".queue-pick").first().click();
    await click("START TASK");
    await click("Add comment");
    await page.locator(".task-notes textarea").fill("Waiting for parts");
    await click("Save comment");
    await page.locator(".note-history p").waitFor();
    await page.locator(".note-history p").click();
    await shot("comment");
    assert.equal(
      await page.locator(".note-history p").innerText(),
      "Waiting for parts",
    );
    await page.locator(".queue-back").first().click();
    await page.locator(".quick-report").click();
    await click("Good observation");
    assert.equal(await page.locator(".photo-picker").count(), 0);
    await page.locator(".eso-description-field textarea").fill("Area is clean");
    await click("Submit observation");
    await page.locator(".report-list-page").waitFor();
    assert.ok(observation);
    actor = user;
    await page.reload();
    await tasks();
    await click("All active");
    await page.locator(".queue-pick").first().click();
    await click("Reject ESO");
    assert.ok(
      await page
        .getByRole("button", { name: "Confirm rejection" })
        .isDisabled(),
    );
    await page.locator(".task-notes textarea").fill("Unrelated entry");
    await click("Confirm rejection");
    await page.getByText("Unrelated entry", { exact: true }).first().waitFor();
    assert.equal(report.status, "Rejected");
    assert.deepEqual(errors, []);
    console.log(
      "PASS copy rates, assign employee, progress note, text observation, rejection",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
