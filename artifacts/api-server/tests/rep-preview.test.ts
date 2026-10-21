import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";

// Opt-in: this suite creates fictional identities only in its disposable DB.
const enabled = process.env.REP_PREVIEW_TEST === "1";
const suite = enabled ? describe : describe.skip;

suite("read-only rep portal preview", () => {
  let server: Server;
  let base: string;
  let pool: any;
  let dbm: any;
  const ids: Record<string, number> = {};
  const cookies: Record<string, string> = {};
  const tag = `preview-${Date.now()}`;
  const names = {
    manager: `Preview Manager ${tag}`,
    rep: `Preview Rep ${tag}`,
    other: `Other Rep ${tag}`,
    foreign: `Foreign Rep ${tag}`,
    legacy: `Legacy Manager ${tag}`,
  };
  const password = "FictionalPreviewOnly123!";

  async function request(
    path: string,
    cookie = cookies.manager,
    method = "GET",
    body?: unknown,
  ) {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = method === "HEAD" ? null : await res.json().catch(() => null);
    return { status: res.status, data, headers: res.headers };
  }
  function preview(path: string, target = ids.rep) {
    return `/api/rep-preview/${target}${path}`;
  }
  async function snapshot() {
    const names = (
      await pool.query(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
      )
    ).rows.map((row: any) => row.tablename as string);
    const result: Record<string, unknown> = {};
    for (const name of names)
      result[name] = (
        await pool.query(
          `SELECT row_to_json(t) AS row FROM "${name.replaceAll('"', '""')}" t ORDER BY row_to_json(t)::text`,
        )
      ).rows;
    return result;
  }

  before(async () => {
    assert.match(
      process.env.DATABASE_URL ?? "",
      /^postgres(?:ql)?:\/\/[^/]*\/route_blitzer_rep_preview_test(?:\?|$)/,
      "Never run preview fixtures on live data",
    );
    process.env.SESSION_SECRET ||= "fictional-preview-test-secret-only";
    process.env.NODE_ENV = "test";
    dbm = await import("@workspace/db");
    pool = dbm.pool;
    const { hashPassword } = await import("../src/lib/password");
    for (const [key, username] of Object.entries(names)) {
      ids[key] = (
        await pool.query(
          `INSERT INTO users(username,first_name,last_name,role,password_hash,must_reset) VALUES($1,$2,'Fixture',$3,$4,false) RETURNING id`,
          [
            username,
            key === "rep" ? "John" : key,
            ["manager", "legacy"].includes(key) ? "manager" : "rep",
            hashPassword(password),
          ],
        )
      ).rows[0].id;
    }
    for (const suffix of ["a", "b"]) {
      ids[`workspace${suffix}`] = (
        await pool.query(
          `INSERT INTO workspaces(name,slug,state_code) VALUES($1,$1,'GA') RETURNING id`,
          [`${tag}-${suffix}`],
        )
      ).rows[0].id;
      ids[`team${suffix}`] = (
        await pool.query(
          `INSERT INTO teams(workspace_id,name,slug) VALUES($1,$2,$2) RETURNING id`,
          [ids[`workspace${suffix}`], `${tag}-${suffix}`],
        )
      ).rows[0].id;
      ids[`campaign${suffix}`] = (
        await pool.query(
          `INSERT INTO blitz_campaigns(workspace_id,team_id,market_slug,name,slug,status,start_date,end_date) VALUES($1,$2,'atlanta',$3,$3,'active',CURRENT_DATE-1,CURRENT_DATE+7) RETURNING id`,
          [ids[`workspace${suffix}`], ids[`team${suffix}`], `${tag}-${suffix}`],
        )
      ).rows[0].id;
    }
    for (const key of ["manager", "rep", "other", "foreign"]) {
      const suffix = key === "foreign" ? "b" : "a";
      ids[`${key}Membership`] = (
        await pool.query(
          `INSERT INTO team_memberships(team_id,user_id,role,status) VALUES($1,$2,$3,'active') RETURNING id`,
          [
            ids[`team${suffix}`],
            ids[key],
            key === "manager" ? "leader" : "rep",
          ],
        )
      ).rows[0].id;
      await pool.query(
        `INSERT INTO blitz_campaign_members(blitz_campaign_id,team_membership_id,campaign_role,participation_status) VALUES($1,$2,$3,'selected')`,
        [
          ids[`campaign${suffix}`],
          ids[`${key}Membership`],
          key === "manager" ? "manager" : "rep",
        ],
      );
    }
    for (const key of ["rep", "other", "foreign"]) {
      const suffix = key === "foreign" ? "b" : "a";
      ids[`${key}Neighborhood`] = (
        await pool.query(
          `INSERT INTO neighborhoods(name,city,zip,latitude,longitude) VALUES($1,'Fictional Fixture','30084',33.85,-84.2) RETURNING id`,
          [`${tag}-${key}`],
        )
      ).rows[0].id;
      await pool.query(
        `INSERT INTO blitz_campaign_targets(blitz_campaign_id,neighborhood_id,status) VALUES($1,$2,'selected')`,
        [ids[`campaign${suffix}`], ids[`${key}Neighborhood`]],
      );
      await pool.query(
        `INSERT INTO neighborhood_assignments(neighborhood_id,rep_user_id,assignment_type,assigned_by_user_id) VALUES($1,$2,'primary',$3)`,
        [ids[`${key}Neighborhood`], ids[key], ids.manager],
      );
      ids[`${key}Home`] = (
        await pool.query(
          `INSERT INTO homes(neighborhood_id,blitz_campaign_id,display_address,normalized_address,latitude,longitude,last_rep_user_id,last_rep_name) VALUES($1,$2,$3,$3,33.85,-84.2,$4,$5) RETURNING id`,
          [
            ids[`${key}Neighborhood`],
            ids[`campaign${suffix}`],
            `900 ${key} Fictional Fixture Lane`,
            ids[key],
            names[key as keyof typeof names],
          ],
        )
      ).rows[0].id;
      ids[`${key}Visit`] = (
        await pool.query(
          `INSERT INTO home_visits(neighborhood_id,home_id,blitz_campaign_id,rep_user_id,rep_name,street_address,outcome,notes) VALUES($1,$2,$3,$4,$5,$6,'book','Synthetic fixture note') RETURNING id`,
          [
            ids[`${key}Neighborhood`],
            ids[`${key}Home`],
            ids[`campaign${suffix}`],
            ids[key],
            names[key as keyof typeof names],
            `900 ${key} Fictional Fixture Lane`,
          ],
        )
      ).rows[0].id;
      ids[`${key}Appointment`] = (
        await pool.query(
          `INSERT INTO appointments(home_visit_id,home_id,closer_user_id,created_by_user_id,scheduled_at,location_address) VALUES($1,$2,$3,$3,NOW()+INTERVAL '1 hour',$4) RETURNING id`,
          [
            ids[`${key}Visit`],
            ids[`${key}Home`],
            ids[key],
            `900 ${key} Fictional Fixture Lane`,
          ],
        )
      ).rows[0].id;
    }
    const app = (await import("../src/app")).default;
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    for (const [key, username] of Object.entries(names)) {
      const res = await request("/api/auth/login", "", "POST", {
        username,
        password,
      });
      assert.equal(res.status, 200);
      cookies[key] = res.headers.get("set-cookie")!.split(";")[0];
    }
  });

  after(async () => {
    if (server)
      await new Promise<void>((resolve) => server.close(() => resolve()));
    if (!pool) return;
    // All fixture records are bound to the exact ids created above.
    const userIds = [
      ids.manager,
      ids.rep,
      ids.other,
      ids.foreign,
      ids.legacy,
    ].filter(Boolean);
    const neighborhoodIds = [
      ids.repNeighborhood,
      ids.otherNeighborhood,
      ids.foreignNeighborhood,
    ].filter(Boolean);
    await pool.query(
      `DELETE FROM appointments WHERE created_by_user_id=ANY($1::int[])`,
      [userIds],
    );
    await pool.query(`DELETE FROM blitz_campaigns WHERE id=ANY($1::int[])`, [
      [ids.campaigna, ids.campaignb].filter(Boolean),
    ]);
    await pool.query(`DELETE FROM neighborhoods WHERE id=ANY($1::int[])`, [
      neighborhoodIds,
    ]);
    await pool.query(
      `DELETE FROM team_memberships WHERE user_id=ANY($1::int[])`,
      [userIds],
    );
    await pool.query(`DELETE FROM teams WHERE id=ANY($1::int[])`, [
      [ids.teama, ids.teamb].filter(Boolean),
    ]);
    await pool.query(`DELETE FROM workspaces WHERE id=ANY($1::int[])`, [
      [ids.workspacea, ids.workspaceb].filter(Boolean),
    ]);
    await pool.query(`DELETE FROM users WHERE id=ANY($1::int[])`, [userIds]);
    await pool.end();
  });

  it("authorizes the leader, exposes rep context, never replaces the manager cookie", async () => {
    const res = await request(preview("/auth/me"));
    assert.equal(res.status, 200);
    assert.equal(res.data.userId, ids.rep);
    assert.equal(res.data.role, "rep");
    assert.equal(res.data.readOnlyPreview.actorUserId, ids.manager);
    assert.equal(res.data.readOnlyPreview.targetName, "John Fixture");
    assert.equal(res.headers.get("set-cookie"), null);
    assert.match(res.headers.get("cache-control")!, /no-store/);
    const manager = await request("/api/auth/me");
    assert.equal(manager.data.userId, ids.manager);
    assert.equal(manager.data.role, "manager");
    assert.equal(manager.data.readOnlyPreview, null);
  });

  it("rejects unauthenticated callers, reps, legacy managers and foreign-team/manager targets", async () => {
    assert.equal((await request(preview("/auth/me"), "")).status, 401);
    assert.equal(
      (await request(preview("/auth/me"), cookies.other)).status,
      403,
    );
    assert.equal(
      (await request(preview("/auth/me"), cookies.legacy)).status,
      403,
    );
    assert.equal((await request(preview("/auth/me", ids.foreign))).status, 404);
    assert.equal((await request(preview("/auth/me", ids.manager))).status, 404);
    assert.equal((await request(preview("/auth/me", 999999999))).status, 404);
  });

  it("validates literal ids before lookup and rejects all non-allowlisted reads", async () => {
    for (const id of ["0", "-1", "1e2", "01", "1.0", "abc", "9007199254740992"])
      assert.equal(
        (await request(`/api/rep-preview/${id}/auth/me`)).status,
        400,
        id,
      );
    for (const path of [
      "/manager/users",
      "/manager/summary",
      "/agent/context",
      "/auth/invite/test",
      "/suggestions/stream",
      "/teams/current",
      "/made-up",
    ])
      assert.equal((await request(preview(path))).status, 403, path);
  });

  it("uses the selected rep's existing data scope and cannot widen via repName or a foreign campaign", async () => {
    const homes = await request(
      preview(
        `/homes?campaignId=${ids.campaigna}&repName=${encodeURIComponent(names.other)}`,
      ),
    );
    assert.equal(homes.status, 200, JSON.stringify(homes.data));
    assert.deepEqual(
      homes.data.map((row: any) => row.id),
      [ids.repHome],
    );
    assert.equal(
      (
        await request(
          preview(`/homes/${ids.otherHome}?campaignId=${ids.campaigna}`),
        )
      ).status,
      404,
    );
    assert.equal(
      (await request(preview(`/homes?campaignId=${ids.campaignb}`))).status,
      404,
    );
    const appointments = await request(
      preview(`/appointments?scope=mine&campaignId=${ids.campaigna}`),
    );
    assert.equal(appointments.status, 200);
    assert.deepEqual(
      appointments.data.map((row: any) => row.id),
      [ids.repAppointment],
    );
    const xp = await request(
      preview(`/coach/xp-summary?repName=${encodeURIComponent(names.other)}`),
    );
    assert.equal(xp.status, 200);
    assert.equal(
      xp.data.repUserId,
      ids.rep,
      "nested sessionContext must not restore manager scope",
    );
  });

  it("blocks POST, PUT, PATCH, DELETE and auth writes and leaves all records unchanged", async () => {
    const beforeRows = await snapshot();
    for (const [method, path] of [
      ["POST", "/visits"],
      ["POST", "/appointments"],
      ["PATCH", `/appointments/${ids.repAppointment}`],
      ["DELETE", `/visits/${ids.repVisit}`],
      ["PUT", "/availability"],
      ["PATCH", "/home-tasks/1"],
      ["POST", "/auth/login"],
      ["POST", "/auth/logout"],
      ["POST", "/auth/change-password"],
      ["POST", "/field-capture/presence"],
      ["POST", "/future-new-route"],
    ]) {
      const res = await request(preview(path), cookies.manager, method, {
        notes: "MUST NOT BE SAVED",
        outcome: "lost",
        password: "MUST-NOT-CHANGE",
      });
      assert.equal(res.status, 403, `${method} ${path}`);
      assert.equal(res.data.code, "REP_PREVIEW_READ_ONLY");
      assert.equal(res.headers.get("set-cookie"), null);
    }
    await request(preview("/auth/me"));
    await request(preview(`/homes?campaignId=${ids.campaigna}`));
    assert.deepEqual(await snapshot(), beforeRows);
  });

  it("supports paused reps but revokes access immediately after deactivation or manager demotion", async () => {
    await pool.query(
      `UPDATE team_memberships SET status='paused' WHERE id=$1`,
      [ids.repMembership],
    );
    assert.equal((await request(preview("/auth/me"))).status, 200);
    await pool.query(
      `UPDATE team_memberships SET status='deactivated' WHERE id=$1`,
      [ids.repMembership],
    );
    assert.equal((await request(preview("/auth/me"))).status, 404);
    await pool.query(
      `UPDATE team_memberships SET status='active' WHERE id=$1`,
      [ids.repMembership],
    );
    await pool.query(`UPDATE team_memberships SET role='rep' WHERE id=$1`, [
      ids.managerMembership,
    ]);
    assert.equal((await request(preview("/auth/me"))).status, 403);
    await pool.query(`UPDATE team_memberships SET role='leader' WHERE id=$1`, [
      ids.managerMembership,
    ]);
    assert.equal((await request(preview("/auth/me"))).status, 200);
  });

  it("preserves pilot endpoint prohibitions through preview URLs", async () => {
    const old = process.env.PULSIA_GEORGIA_PILOT;
    process.env.PULSIA_GEORGIA_PILOT = "true";
    try {
      assert.equal((await request(preview("/coach/xp-summary"))).status, 404);
    } finally {
      if (old === undefined) delete process.env.PULSIA_GEORGIA_PILOT;
      else process.env.PULSIA_GEORGIA_PILOT = old;
    }
  });

  it(
    "opens the rep in a separate browser tab; scopes navigation, disables editing, returns as manager",
    { skip: !process.env.PLAYWRIGHT_MODULE },
    async () => {
      const { chromium } = await import(process.env.PLAYWRIGHT_MODULE!);
      const browser = await chromium.launch({
        executablePath: "/opt/google/chrome/chrome",
        headless: true,
        args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
      });
      try {
        const context = await browser.newContext({
          viewport: { width: 1280, height: 900 },
        });
        await context.addCookies([
          {
            name: "rb_session",
            value: cookies.manager.slice("rb_session=".length),
            url: base,
          },
        ]);
        const manager = await context.newPage();
        manager.on("pageerror", (error: Error) =>
          console.error("MANAGER PAGE ERROR", error.message),
        );
        await manager.goto(`${base}/team`);
        const link = manager.getByRole("link", {
          name: "View rep portal for John Fixture",
          exact: true,
        });
        try {
          await link.waitFor({ timeout: 15000 });
        } catch (error) {
          console.error(
            "MANAGER PAGE",
            await manager.locator("body").innerText(),
          );
          throw error;
        }
        const popupPromise = context.waitForEvent("page");
        await link.click();
        const page = await popupPromise;
        const unscoped: string[] = [],
          writes: string[] = [],
          errors: string[] = [];
        page.on("request", (req: any) => {
          const url = new URL(req.url());
          if (url.pathname.startsWith("/api/")) {
            if (!url.pathname.startsWith(`/api/rep-preview/${ids.rep}/`))
              unscoped.push(url.pathname);
            if (!["GET", "HEAD"].includes(req.method()))
              writes.push(req.method() + " " + url.pathname);
          }
        });
        page.on("pageerror", (error: Error) => errors.push(error.message));
        await page
          .getByRole("region", { name: "Read-only rep preview" })
          .waitFor();
        await page
          .getByRole("heading", { name: "Field · Rep portal preview" })
          .waitFor();
        await page
          .getByRole("button", { name: /900 rep Fictional Fixture Lane/ })
          .click();
        await page
          .getByRole("region", { name: "Read-only door details" })
          .waitFor();
        assert.equal(
          await page
            .getByText("Synthetic fixture note", { exact: true })
            .count(),
          1,
        );
        assert.match(page.url(), new RegExp(`/rep-preview/${ids.rep}/`));
        for (const [tab, heading] of [
          ["Visits", "Rep Board"],
          ["Jobs", "Jobs"],
          ["Coaching", "Coaching"],
          ["Training", "Pulsia Field training"],
        ]) {
          await page.getByRole("link").filter({ hasText: tab }).first().click();
          await page
            .getByRole("heading", { name: heading, exact: true })
            .waitFor();
          await page
            .getByRole("region", { name: "Read-only rep preview" })
            .waitFor();
        }
        assert.equal(
          await page.getByRole("checkbox").first().isDisabled(),
          true,
        );
        assert.equal(
          await page
            .getByText("Device-local completion unavailable", { exact: true })
            .count(),
          1,
        );
        await page
          .getByRole("link")
          .filter({ hasText: "Calendar" })
          .first()
          .click();
        await page
          .getByRole("heading", { name: "Calendar", exact: true })
          .waitFor();
        assert.equal(
          await page
            .getByRole("button", { name: "My Availability", exact: true })
            .isDisabled(),
          true,
        );
        assert.equal(
          await page
            .getByRole("button", { name: "Previous week", exact: true })
            .isEnabled(),
          true,
        );
        await page
          .getByRole("button", { name: "Previous week", exact: true })
          .click();
        assert.match(
          page.url(),
          new RegExp(`/rep-preview/${ids.rep}/calendar`),
        );
        await page.setViewportSize({ width: 390, height: 844 });
        await page.screenshot({
          path:
            process.env.REP_PREVIEW_SCREENSHOT ?? "/tmp/rep-preview-mobile.png",
          fullPage: true,
        });
        const beforeRows = await snapshot();
        const blocked = await page.evaluate(async () => {
          const res = await fetch("/api/visits", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ notes: "BLOCKED" }),
          });
          return { status: res.status, data: await res.json() };
        });
        assert.equal(blocked.status, 403);
        assert.equal(blocked.data.code, "REP_PREVIEW_READ_ONLY");
        assert.deepEqual(await snapshot(), beforeRows);
        assert.deepEqual(unscoped, []);
        assert.deepEqual(writes, []);
        assert.deepEqual(errors, []);
        const managerMe = await manager.evaluate(async () =>
          (await fetch("/api/auth/me")).json(),
        );
        assert.equal(managerMe.userId, ids.manager);
        assert.equal(managerMe.role, "manager");
        await page
          .getByRole("link", {
            name: "Exit preview · Return to Team",
            exact: true,
          })
          .click();
        await page
          .getByRole("heading", { name: "Canonical Team Roster", exact: true })
          .waitFor();
        assert.equal(
          await page
            .getByRole("region", { name: "Read-only rep preview" })
            .count(),
          0,
        );
        assert.equal(
          (
            await page.evaluate(async () =>
              (await fetch("/api/auth/me")).json(),
            )
          ).userId,
          ids.manager,
        );
      } finally {
        await browser.close();
      }
    },
  );
});
