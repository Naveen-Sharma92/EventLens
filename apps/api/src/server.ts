import pg from "pg";
import { createClient } from "@clickhouse/client";
import { createApp } from "./app.js";
import { PostgresStore } from "./store.js";
import { ClickHouseAnalytics } from "./analytics.js";
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
  max: 10,
});
const clickhouse = createClient({
  url: process.env.CLICKHOUSE_URL ?? "http://localhost:8123",
  username: process.env.CLICKHOUSE_USER ?? "eventlens",
  password: process.env.CLICKHOUSE_PASSWORD,
  database: process.env.CLICKHOUSE_DATABASE ?? "eventlens",
  request_timeout: 20000,
});
const secureCookies =
  process.env.COOKIE_SECURE === "true" ||
  (process.env.NODE_ENV === "production" &&
    process.env.COOKIE_SECURE !== "false");
const server = createApp(
  new PostgresStore(pool),
  new ClickHouseAnalytics(clickhouse),
  {
    webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
    production: secureCookies,
  },
).listen(Number(process.env.PORT ?? 3001), () =>
  console.log("EventLens API listening"),
);
async function shutdown() {
  server.close(async () => {
    await Promise.all([pool.end(), clickhouse.close()]);
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
