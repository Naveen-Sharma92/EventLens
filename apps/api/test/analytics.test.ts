import test from "node:test";
import assert from "node:assert/strict";
import { where, ClickHouseAnalytics } from "../src/analytics.js";
import type { ClickHouseClient } from "@clickhouse/client";
const id = "bb030135-f153-40e8-abd4-0ddbed8dbb12",
  f = { from: "2026-01-01T00:00:00Z", to: "2026-02-01T00:00:00Z" };
test("SQL builder binds tenant, timestamps and hostile filter strings", () => {
  const hostile = "x' OR 1=1 --",
    { sql, params } = where(id, {
      ...f,
      country: hostile,
      event: hostile,
      property: hostile,
      value: '"pro"',
    });
  assert.match(sql, /project_id=\{projectId:UUID\}/);
  assert.equal(sql.includes(hostile), false);
  assert.equal(params.country, hostile);
  assert.equal(params.projectId, id);
});
test("funnel maps reached levels to monotonically decreasing unique user counts", async () => {
  const queries: { query: string; query_params: Record<string, unknown> }[] =
    [];
  const client = {
    query: async (args: {
      query: string;
      query_params: Record<string, unknown>;
    }) => {
      queries.push(args);
      return {
        json: async () => [
          { level: 0, users: "10" },
          { level: 1, users: "5" },
          { level: 2, users: "3" },
          { level: 3, users: "2" },
        ],
      };
    },
  } as unknown as ClickHouseClient;
  const data = (await new ClickHouseAnalytics(client).funnel(
    id,
    { ...f, event: "purchase" },
    ["page_view", "signup", "purchase"],
    86400,
  )) as { steps: { users: number; conversion: number; dropOff: number }[] };
  assert.deepEqual(
    data.steps.map((s) => s.users),
    [10, 5, 2],
  );
  assert.equal(data.steps[2]?.conversion, 20);
  assert.equal(data.steps[2]?.dropOff, 60);
  assert.equal(queries[0]?.query_params.event, undefined);
  assert.match(queries[0]!.query, /'strict_increase'/);
});
