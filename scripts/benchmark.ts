import { writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import { Client, base } from "./client.js";
const client = new Client();
await client.login();
const me = await client.request("/api/me");
const project = process.env.PROJECT_ID ?? me.projects.at(-1)?.id;
if (!project) throw Error("Run npm run seed first or set PROJECT_ID");
const runs = Number(process.env.RUNS ?? 20);
if (!Number.isInteger(runs) || runs < 5 || runs > 100)
  throw Error("RUNS must be 5–100");
const measurements: Record<string, unknown> = {};
const now = new Date(),
  params = new URLSearchParams({
    from: new Date(now.getTime() - 30 * 86400000).toISOString(),
    to: now.toISOString(),
  });
const overview = await client.request(
  `/api/projects/${project}/overview?${params}`,
);
for (const report of ["overview", "events", "funnel", "retention"]) {
  const path = `/api/projects/${project}/${report}?${params}`;
  await client.request(path); // Warm-up excluded.
  const samples = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    await client.request(path);
    samples.push(performance.now() - t);
  }
  samples.sort((a, b) => a - b);
  measurements[report] = {
    samplesMs: samples,
    p50Ms: samples[Math.ceil(runs * 0.5) - 1],
    p95Ms: samples[Math.ceil(runs * 0.95) - 1],
  };
}
const output = {
  measuredAt: new Date().toISOString(),
  target: base,
  projectId: project,
  eventCount: overview.totals.events,
  runs,
  warmupPerReport: 1,
  concurrency: 1,
  environment: {
    platform: os.platform(),
    arch: os.arch(),
    node: process.version,
    cpus: os.cpus().length,
    memoryBytes: os.totalmem(),
  },
  scope:
    "Authenticated HTTP response including PostgreSQL membership check and ClickHouse query; warm cache, loopback if API_URL is local. Not a load or ingestion throughput test.",
  reports: measurements,
};
await mkdir("reports", { recursive: true });
await writeFile("reports/benchmark.json", JSON.stringify(output, null, 2));
console.log(JSON.stringify(output, null, 2));
