// Dedicated disposable databases only. This test creates unique users/projects and leaves fixtures.
import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import pg from "pg";
import { createClient } from "@clickhouse/client";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { PostgresStore } from "../src/store.js";
import { ClickHouseAnalytics } from "../src/analytics.js";
import { fixtureEvent } from "./fixtures.js";
test("real PostgreSQL + ClickHouse ingestion, filters, funnels, retention and tenant isolation", async () => {
  const pool = new pg.Pool({
    connectionString:
      process.env.DATABASE_URL ??
      "postgres://eventlens:local-postgres-change-me@localhost:5432/eventlens",
    connectionTimeoutMillis: 5000,
  });
  const ch = createClient({
    url: process.env.CLICKHOUSE_URL ?? "http://localhost:8123",
    username: process.env.CLICKHOUSE_USER ?? "eventlens",
    password: process.env.CLICKHOUSE_PASSWORD ?? "local-clickhouse-change-me",
    database: "eventlens",
  });
  try {
    await pool.query(
      await readFile(
        new URL("../../../db/postgres/001-init.sql", import.meta.url),
        "utf8",
      ),
    );
    const app = createApp(new PostgresStore(pool), new ClickHouseAnalytics(ch)),
      a = request.agent(app),
      b = request.agent(app);
    const email = `integration-${randomUUID()}@example.test`,
      password = "integration-password-123";
    await a.post("/api/auth/register").send({ email, password }).expect(201);
    await b
      .post("/api/auth/register")
      .send({ email: `b-${email}`, password })
      .expect(201);
    const me = (await a.get("/api/me")).body;
    const project = (
      await a
        .post("/api/projects")
        .send({
          workspaceId: me.workspaces[0].id,
          name: "Integration",
          origins: ["http://localhost:5173"],
        })
    ).body;
    const midnight = new Date().setUTCHours(0, 0, 0, 0),
      day = (d: number, m = 0) =>
        new Date(midnight + d * 86400000 + m * 60000).toISOString();
    const events = [
      fixtureEvent({ userId: "u1", name: "page_view", timestamp: day(-15) }),
      fixtureEvent({ userId: "u1", name: "signup", timestamp: day(-15, 1) }),
      fixtureEvent({ userId: "u1", name: "purchase", timestamp: day(-15, 2) }),
      fixtureEvent({ userId: "u1", timestamp: day(-14) }),
      fixtureEvent({ userId: "u1", timestamp: day(-8) }),
      fixtureEvent({ userId: "u2", timestamp: day(-15), country: "Canada" }),
      fixtureEvent({
        userId: "u2",
        name: "signup",
        timestamp: day(-14),
        country: "Canada",
      }),
      fixtureEvent({ userId: "u3", timestamp: day(-8) }),
    ];
    await request(app)
      .post("/api/collect")
      .send({ key: project.key, events })
      .expect(202);
    const query = new URLSearchParams({ from: day(-30), to: day(1) });
    const route = (r: string) => `/api/projects/${project.id}/${r}?${query}`;
    const overview = (await a.get(route("overview")).expect(200)).body;
    assert.equal(overview.totals.events, 8);
    assert.equal(overview.totals.users, 3);
    assert.equal(overview.totals.purchasers, 1);
    const filtered = (
      await a.get(route("overview") + "&country=Canada").expect(200)
    ).body;
    assert.equal(filtered.totals.events, 2);
    const props = (
      await a
        .get(route("events") + "&property=plan&value=%22pro%22")
        .expect(200)
    ).body;
    assert.equal(props.total, 8);
    const funnel = (
      await a
        .get(route("funnel") + "&steps=page_view,signup,purchase")
        .expect(200)
    ).body;
    assert.deepEqual(
      funnel.steps.map((s: { users: number }) => s.users),
      [3, 2, 1],
    );
    const retention = (await a.get(route("retention")).expect(200)).body;
    const cohort = retention.rows.find(
      (r: { cohort: string }) => r.cohort === day(-15).slice(0, 10),
    );
    assert.equal(Number(cohort.size), 2);
    assert.equal(Number(cohort.d1), 2);
    assert.equal(Number(cohort.d7), 1);
    for (const report of ["overview", "events", "funnel", "retention"])
      await b.get(route(report)).expect(404);
    assert.equal((await b.get("/api/me")).body.projects.length, 0);
  } finally {
    await pool.end();
    await ch.close();
  }
});
