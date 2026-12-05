CREATE DATABASE IF NOT EXISTS eventlens;
CREATE TABLE IF NOT EXISTS eventlens.events (
  project_id UUID, event_id UUID, name LowCardinality(String),
  user_id String, session_id String, timestamp DateTime64(3, 'UTC'),
  country LowCardinality(String), device LowCardinality(String), properties String
) ENGINE = MergeTree
PARTITION BY toYYYYMM(timestamp)
ORDER BY (project_id, toDate(timestamp), name, user_id, timestamp)
TTL toDateTime(timestamp) + INTERVAL 366 DAY DELETE;
