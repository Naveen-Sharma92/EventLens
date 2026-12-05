import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "./client.js";
const client = new Client();
await client.register();
assert.equal((await client.request("/health/ready")).status, "ready");
const me = await client.request("/api/me");
const project = await client.request("/api/projects", {
  workspaceId: me.workspaces[0].id,
  name: `Smoke ${randomUUID()}`,
  origins: ["http://localhost:5173"],
});
const now = Date.now() - 60000;
const events = ["page_view", "signup", "purchase"].map((name, i) => ({
  eventId: randomUUID(),
  name,
  userId: "smoke-user",
  sessionId: "smoke-session",
  timestamp: new Date(now + i * 1000).toISOString(),
  country: "India",
  device: "desktop",
  properties: { plan: "pro" },
}));
assert.equal(
  (await client.request("/api/collect", { key: project.key, events })).accepted,
  3,
);
const overview = await client.request(`/api/projects/${project.id}/overview`);
assert.equal(overview.totals.events, 3);
assert.equal(overview.totals.users, 1);
assert.equal(
  (await client.request(`/api/projects/${project.id}/events`)).rows.length,
  3,
);
assert.deepEqual(
  (await client.request(`/api/projects/${project.id}/funnel`)).steps.map(
    (s: { users: number }) => s.users,
  ),
  [1, 1, 1],
);
assert.equal(
  (await client.request(`/api/projects/${project.id}/retention`)).rows.length,
  1,
);
console.log(
  "PASS: readiness → registration/login → project → collect → overview → events → funnel → retention",
);
