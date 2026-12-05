import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { createApp } from "../src/app.js";
import { MemoryStore, RecordingAnalytics, fixtureEvent } from "./fixtures.js";
import { passwordHash, passwordMatches } from "../src/security.js";
async function setup() {
  const store = new MemoryStore(),
    analytics = new RecordingAnalytics(),
    app = createApp(store, analytics);
  const alice = request.agent(app),
    bob = request.agent(app);
  await alice
    .post("/api/auth/register")
    .send({ email: "alice@example.test", password: "password-alice-123" })
    .expect(201);
  await bob
    .post("/api/auth/register")
    .send({ email: "bob@example.test", password: "password-bob-123" })
    .expect(201);
  const a = (await alice.get("/api/me")).body,
    b = (await bob.get("/api/me")).body;
  const p = (
    await alice
      .post("/api/projects")
      .send({
        workspaceId: a.workspaces[0].id,
        name: "Web",
        origins: ["http://localhost:5173"],
      })
  ).body;
  return { store, analytics, app, alice, bob, a, b, p };
}
test("passwords are salted and constant-time verification rejects wrong passwords", async () => {
  const a = await passwordHash("a long password"),
    b = await passwordHash("a long password");
  assert.notEqual(a, b);
  assert.equal(await passwordMatches("a long password", a), true);
  assert.equal(await passwordMatches("wrong", a), false);
});
test("registration sets HttpOnly SameSite cookie; logout revokes access", async () => {
  const { alice, app } = await setup();
  await request(app).get("/api/me").expect(401);
  const login = await alice
    .post("/api/auth/login")
    .send({ email: "alice@example.test", password: "password-alice-123" })
    .expect(200);
  assert.match(String(login.headers["set-cookie"]), /HttpOnly/);
  assert.match(String(login.headers["set-cookie"]), /SameSite=Strict/);
  await alice.post("/api/auth/logout").send({}).expect(204);
  await alice.get("/api/me").expect(401);
});
test("all analytics routes enforce membership before reading and hide keys", async () => {
  const { alice, bob, p, analytics } = await setup();
  for (const report of ["overview", "events", "funnel", "retention"]) {
    await bob.get(`/api/projects/${p.id}/${report}`).expect(404);
    await alice.get(`/api/projects/${p.id}/${report}`).expect(200);
  }
  assert.deepEqual(analytics.reads, [p.id, p.id, p.id, p.id]);
  const me = (await alice.get("/api/me")).body;
  assert.equal(me.projects[0].key, undefined);
  assert.equal(me.projects[0].keyHash, undefined);
});
test("foreign workspace writes and key rotation are rejected", async () => {
  const { alice, bob, b, p } = await setup();
  await alice
    .post("/api/projects")
    .send({
      workspaceId: b.workspaces[0].id,
      name: "attack",
      origins: ["https://example.com"],
    })
    .expect(404);
  await bob.post(`/api/projects/${p.id}/key`).send({}).expect(404);
});
test("collection derives scope from the key; rejects origin, tenant override and invalid payload", async () => {
  const { app, p, analytics } = await setup();
  await request(app)
    .post("/api/collect")
    .send({ key: p.key, events: [fixtureEvent()] })
    .expect(202);
  assert.equal(analytics.writes[0]?.projectId, p.id);
  await request(app)
    .post("/api/collect")
    .set("Origin", "https://evil.example")
    .send({ key: p.key, events: [fixtureEvent()] })
    .expect(403);
  await request(app)
    .post("/api/collect")
    .send({ key: p.key, projectId: "other", events: [fixtureEvent()] })
    .expect(400);
  await request(app)
    .post("/api/collect")
    .send({ key: p.key, events: [fixtureEvent({ name: "" })] })
    .expect(400);
  await request(app)
    .post("/api/collect")
    .send({
      key: p.key,
      events: [fixtureEvent({ timestamp: "2099-01-01T00:00:00Z" })],
    })
    .expect(400);
  await request(app)
    .post("/api/collect")
    .send({
      key: p.key,
      events: Array.from({ length: 501 }, () => fixtureEvent()),
    })
    .expect(400);
  assert.equal(analytics.writes.length, 1);
});
test("key rotation invalidates old key and timestamps normalize to UTC", async () => {
  const { app, alice, p, analytics } = await setup();
  const key = (await alice.post(`/api/projects/${p.id}/key`).send({})).body.key;
  await request(app)
    .post("/api/collect")
    .send({ key: p.key, events: [fixtureEvent()] })
    .expect(401);
  const now = new Date().toISOString();
  await request(app)
    .post("/api/collect")
    .send({ key, events: [fixtureEvent({ timestamp: now })] })
    .expect(202);
  assert.equal(analytics.writes[0]?.events[0]?.timestamp, now);
});
test("range, pagination, funnel and property inputs are validated", async () => {
  const { alice, p } = await setup();
  for (const query of [
    "from=not-a-date",
    "page=-1",
    "from=2020-01-01T00:00:00Z&to=2026-01-01T00:00:00Z",
    "property=plan",
    "property=plan&value=%7B%7D",
  ])
    await alice.get(`/api/projects/${p.id}/events?${query}`).expect(400);
  await alice.get(`/api/projects/${p.id}/funnel?steps=only-one`).expect(400);
  await alice.get(`/api/projects/${p.id}/funnel?window=999999999`).expect(400);
});
test("CSRF origin check, body limit, malformed JSON, and readiness errors", async () => {
  const { alice, app, store } = await setup();
  await alice
    .post("/api/workspaces")
    .set("Origin", "https://evil.example")
    .send({ name: "bad" })
    .expect(403);
  await request(app)
    .post("/api/collect")
    .set("Content-Type", "application/json")
    .send("{")
    .expect(400);
  await request(app)
    .post("/api/collect")
    .send({ huge: "x".repeat(530000) })
    .expect(413);
  await request(app).get("/health/ready").expect(200);
  store.health = async () => {
    throw new Error("test outage");
  };
  await request(app).get("/health/ready").expect(503);
});
test("tracker is served as executable cross-origin JavaScript", async () => {
  const { app } = await setup();
  const r = await request(app).get("/sdk.js").expect(200);
  assert.match(r.text, /root.EventLens/);
  assert.equal(r.headers["cross-origin-resource-policy"], "cross-origin");
});
