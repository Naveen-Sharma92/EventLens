# Verification record

Measured on 5 December 2026 using the local Docker Compose stack. These are observed results, not performance targets.

- TypeScript API and React checks: passed.
- Unit/HTTP contract tests: 11 passed (using persistence test doubles).
- SDK tests: 5 passed, including consent revocation while a request is in flight.
- Production API/dashboard build: passed.
- Compose configuration parsing: passed.
- Real PostgreSQL + ClickHouse integration: passed. Checks exact ingestion counts, country/property filters, funnel counts `[3, 2, 1]`, D1/D7 retention, and cross-tenant access denial.
- Full-stack HTTP smoke: passed through readiness, authentication, project creation, ingestion and all four analytics reports.
- Real JavaScript SDK smoke: passed through SDK → collector → ClickHouse → authenticated events, including consent, identity and event properties.
- Dependency audit: zero reported vulnerabilities across runtime and development dependencies at verification time.
- Browser checks: signed in to the real Docker app; switched projects and reports; expanded event properties; advanced event pagination; checked funnels, retention and incomplete observation days; applied country/property filters; created a project and verified its key appears once; checked empty-state behavior. Navigation was retested after fixing a stale-response rendering bug.

## Actual analytics benchmark

Raw samples: [verification.json](../reports/verification.json). Dataset: **7,462 events, 1,000 synthetic users**, deterministic seeder input seed 42. HTTP client: Windows x64, Node 20.19.0, 16 logical CPUs, about 15.7 GiB host RAM. Backend: Node 22 in Docker, PostgreSQL 17, ClickHouse 25.3.14.14. Target: loopback port 3001.

| Report    | p50 HTTP latency | p95 HTTP latency |
| --------- | ---------------: | ---------------: |
| Overview  |         16.45 ms |         18.65 ms |
| Events    |         14.19 ms |         16.15 ms |
| Funnel    |         16.02 ms |         20.41 ms |
| Retention |         21.87 ms |         26.45 ms |

Method: 20 sequential requests per report, concurrency 1, after one excluded warm-up. Each request includes a server-side session lookup, project membership check and actual analytical queries. p95 uses the nearest-rank sample. This is a small, warm-cache local dataset; it does not establish production capacity, cold-cache latency, concurrent performance or ingestion throughput. The earlier proposal's five-million-event and 5,000-events-per-second targets have **not** been tested or claimed.

## Reproduce

```powershell
docker compose up -d --build --wait
npm ci
npm run typecheck
npm test
npm run test:integration
npm run smoke
npm run smoke:sdk
npm run seed
npm run benchmark
```

The benchmark always writes new measurements to `reports/benchmark.json`. The checked-in `verification.json` is the original recorded run, so subsequent runs do not silently overwrite the documented evidence.
