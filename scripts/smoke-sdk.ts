import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { init } from "../packages/sdk/index.js";
import { Client, base } from "./client.js";
const client = new Client();
await client.register();
const me = await client.request("/api/me");
const project = await client.request("/api/projects", {
  workspaceId: me.workspaces[0].id,
  name: `SDK smoke ${randomUUID()}`,
  origins: ["http://localhost:5173"],
});
const tracker = init({
  key: project.key,
  endpoint: base + "/api/collect",
  consent: false,
});
try {
  tracker.track("ignored_without_consent");
  assert.equal(await tracker.flush(), false);
  tracker.setConsent(true);
  tracker.identify("sdk-smoke-user");
  tracker.page();
  tracker.track("signup", { plan: "pro" });
  tracker.track("purchase", { amount: 29 });
  assert.equal(await tracker.flush(), true);
  const events = await client.request(`/api/projects/${project.id}/events`);
  assert.equal(events.total, 3);
  assert.ok(
    events.rows.every((r: { userId: string }) => r.userId === "sdk-smoke-user"),
  );
  assert.ok(
    events.rows.some(
      (r: { name: string; properties: { plan?: string } }) =>
        r.name === "signup" && r.properties.plan === "pro",
    ),
  );
  console.log(
    "PASS: real SDK → Express collector → ClickHouse → authenticated event explorer; consent and identity verified",
  );
} finally {
  tracker.destroy();
}
