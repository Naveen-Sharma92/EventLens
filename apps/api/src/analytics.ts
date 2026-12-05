import type { ClickHouseClient } from "@clickhouse/client";
import type { Analytics, EventInput, Filter } from "./contracts.js";
// All values, including tenant scope and property keys, are bound parameters.
export function where(projectId: string, f: Filter) {
  const params: Record<string, string | number> = {
    projectId,
    from: f.from,
    to: f.to,
  };
  const terms = [
    "project_id={projectId:UUID}",
    "timestamp>=parseDateTime64BestEffort({from:String})",
    "timestamp<parseDateTime64BestEffort({to:String})",
  ];
  for (const field of ["country", "device"] as const)
    if (f[field]) {
      terms.push(`${field}={${field}:String}`);
      params[field] = f[field];
    }
  if (f.event) {
    terms.push("name={event:String}");
    params.event = f.event;
  }
  if (f.property && f.value !== undefined) {
    terms.push("JSONExtractRaw(properties,{property:String})={value:String}");
    params.property = f.property;
    params.value = JSON.stringify(JSON.parse(f.value));
  }
  return { sql: terms.join(" AND "), params };
}
export class ClickHouseAnalytics implements Analytics {
  constructor(readonly client: ClickHouseClient) {}
  private async query<T extends Record<string, unknown>>(
    query: string,
    query_params: Record<string, string | number>,
  ) {
    return (
      await this.client.query({
        query,
        query_params,
        format: "JSONEachRow",
        clickhouse_settings: {
          max_execution_time: 15,
          max_result_rows: "10000",
          result_overflow_mode: "throw",
        },
      })
    ).json<T>();
  }
  async ingest(projectId: string, events: EventInput[]) {
    await this.client.insert({
      table: "events",
      format: "JSONEachRow",
      values: events.map((e) => ({
        project_id: projectId,
        event_id: e.eventId,
        name: e.name,
        user_id: e.userId,
        session_id: e.sessionId,
        timestamp: e.timestamp.replace("T", " ").replace("Z", ""),
        country: e.country,
        device: e.device,
        properties: JSON.stringify(e.properties),
      })),
    });
  }
  async overview(projectId: string, f: Filter) {
    const { sql, params } = where(projectId, f);
    const [totals, series, topEvents] = await Promise.all([
      this.query(
        `SELECT count() AS events,uniqExact(user_id) AS users,uniqExact(tuple(user_id,session_id)) AS sessions,
        uniqExactIf(user_id,name='purchase') AS purchasers FROM events WHERE ${sql}`,
        params,
      ),
      this.query(
        `SELECT toString(toDate(timestamp)) AS day,count() AS events,uniqExact(user_id) AS users FROM events WHERE ${sql} GROUP BY day ORDER BY day`,
        params,
      ),
      this.query(
        `SELECT name,count() AS events,uniqExact(user_id) AS users FROM events WHERE ${sql} GROUP BY name ORDER BY events DESC LIMIT 20`,
        params,
      ),
    ]);
    const row = totals[0] ?? {};
    const users = Number(row.users ?? 0),
      purchasers = Number(row.purchasers ?? 0);
    return {
      totals: {
        events: Number(row.events ?? 0),
        users,
        sessions: Number(row.sessions ?? 0),
        purchasers,
        conversion: users ? (100 * purchasers) / users : 0,
      },
      series,
      topEvents,
    };
  }
  async events(projectId: string, f: Filter, page: number) {
    const { sql, params } = where(projectId, f);
    const [rows, total, names] = await Promise.all([
      this.query(
        `SELECT timestamp,event_id AS eventId,name,user_id AS userId,session_id AS sessionId,country,device,properties FROM events WHERE ${sql} ORDER BY timestamp DESC,event_id LIMIT 50 OFFSET {offset:UInt32}`,
        { ...params, offset: page * 50 },
      ),
      this.query(`SELECT count() AS count FROM events WHERE ${sql}`, params),
      this.query(
        `SELECT DISTINCT name FROM events WHERE project_id={projectId:UUID} ORDER BY name LIMIT 200`,
        { projectId },
      ),
    ]);
    return {
      rows: rows.map((r) => ({
        ...r,
        properties: JSON.parse(String(r.properties)),
      })),
      total: Number(total[0]?.count ?? 0),
      page,
      names: names.map((r) => r.name),
    };
  }
  async funnel(projectId: string, f: Filter, steps: string[], window: number) {
    // Event filtering is intentionally removed: a funnel needs all selected steps.
    const { sql, params } = where(projectId, { ...f, event: undefined });
    steps.forEach((s, i) => (params[`step${i}`] = s));
    params.window = window * 1000;
    const conditions = steps.map((_, i) => `name={step${i}:String}`).join(",");
    const rows = await this.query(
      `SELECT level,count() AS users FROM (
      SELECT user_id,windowFunnel({window:UInt64},'strict_increase')(toUInt64(toUnixTimestamp64Milli(timestamp)),${conditions}) AS level
      FROM events WHERE ${sql} GROUP BY user_id
    ) GROUP BY level`,
      params,
    );
    const counts = steps.map((_, i) =>
      rows.reduce(
        (sum, r) => sum + (Number(r.level) >= i + 1 ? Number(r.users) : 0),
        0,
      ),
    );
    return {
      windowSeconds: window,
      steps: steps.map((name, i) => ({
        name,
        users: counts[i],
        conversion: counts[0] ? (100 * counts[i]!) / counts[0] : 0,
        dropOff:
          i && counts[i - 1]
            ? (100 * (counts[i - 1]! - counts[i]!)) / counts[i - 1]!
            : 0,
      })),
    };
  }
  async retention(projectId: string, f: Filter) {
    const { sql, params } = where(projectId, { ...f, event: undefined });
    // Cohorts mean first observed activity IN THE SELECTED WINDOW after segmentation.
    // Read activity once, then calculate unique users by cohort and exact day offset.
    return {
      definition:
        "First activity in selected date range (UTC); exact-day return; any event",
      rows: await this.query(
        `WITH activity AS (
      SELECT user_id,toDate(timestamp) AS day FROM events WHERE ${sql} GROUP BY user_id,day
    ), starts AS (SELECT user_id,min(day) AS cohort FROM activity GROUP BY user_id)
    SELECT toString(s.cohort) AS cohort,uniqExact(a.user_id) AS size,
      uniqExactIf(a.user_id,dateDiff('day',s.cohort,a.day)=1) AS d1,
      uniqExactIf(a.user_id,dateDiff('day',s.cohort,a.day)=7) AS d7,
      uniqExactIf(a.user_id,dateDiff('day',s.cohort,a.day)=14) AS d14,
      uniqExactIf(a.user_id,dateDiff('day',s.cohort,a.day)=28) AS d28
    FROM activity a INNER JOIN starts s ON a.user_id=s.user_id GROUP BY s.cohort ORDER BY s.cohort`,
        params,
      ),
    };
  }
  async health() {
    await this.client.query({ query: "SELECT 1", format: "JSONEachRow" });
  }
}
