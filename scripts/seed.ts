import { randomUUID } from "node:crypto";
import { Client, email, password, random } from "./client.js";
const client = new Client();
await client.register();
const me = await client.request("/api/me");
const project = await client.request("/api/projects", {
  workspaceId: me.workspaces[0].id,
  name: `Demo product ${new Date().toISOString().slice(0, 16)}`,
  origins: ["http://localhost:5173", "http://localhost:8080"],
});
const rng = random(Number(process.env.SEED ?? 42)),
  users = Number(process.env.USERS ?? 1000);
if (!Number.isInteger(users) || users < 1 || users > 500000)
  throw Error("USERS must be between 1 and 500000");
const start = new Date().setUTCHours(0, 0, 0, 0) - 29 * 86400000;
let batch: unknown[] = [],
  sent = 0;
const began = performance.now();
async function drain() {
  if (!batch.length) return;
  await client.request("/api/collect", { key: project.key, events: batch });
  sent += batch.length;
  batch = [];
}
async function emit(
  userId: string,
  sessionId: string,
  name: string,
  t: number,
  country: string,
  device: string,
  plan: string,
) {
  batch.push({
    eventId: randomUUID(),
    userId,
    sessionId,
    name,
    timestamp: new Date(t).toISOString(),
    country,
    device,
    properties: {
      plan,
      source: rng() > 0.5 ? "organic" : "referral",
      ...(name === "purchase" ? { amount: 29 } : {}),
    },
  });
  if (batch.length === 500) await drain();
}
for (let u = 0; u < users; u++) {
  const firstDay = Math.floor(rng() * 27),
    userId = `demo-user-${u}`,
    country = ["India", "United States", "Canada", "Germany"][
      Math.floor(rng() * 4)
    ]!,
    device = rng() < 0.65 ? "desktop" : "mobile",
    plan = rng() < 0.3 ? "pro" : "starter";
  for (let d = firstDay; d < 29; d++) {
    if (d !== firstDay && rng() > 0.28 * Math.exp(-(d - firstDay) / 35))
      continue;
    const t = start + d * 86400000 + Math.floor(rng() * 20 * 3600000),
      sessionId = randomUUID();
    await emit(userId, sessionId, "page_view", t, country, device, plan);
    if (rng() < 0.6)
      await emit(
        userId,
        sessionId,
        "feature_used",
        t + 10000,
        country,
        device,
        plan,
      );
    if (d === firstDay && rng() < 0.58) {
      await emit(userId, sessionId, "signup", t + 20000, country, device, plan);
      if (rng() < 0.38)
        await emit(
          userId,
          sessionId,
          "purchase",
          t + 40000,
          country,
          device,
          plan,
        );
    }
  }
}
await drain();
console.log(
  JSON.stringify(
    {
      email,
      password,
      projectId: project.id,
      events: sent,
      elapsedMs: Math.round(performance.now() - began),
      seed: Number(process.env.SEED ?? 42),
      note: "Synthetic data; fresh project on every run. Do not use demo credentials in production.",
    },
    null,
    2,
  ),
);
