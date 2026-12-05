# Performance results

Measured 2026-12-05T07:27:43+00:00 on Linux x86_64, Python 3.15.2. In-process ASGI client and a local MongoDB; no network hop.

| Measurement | Result | Target |
|---|---|---|
| Ingest one scan of 10,000 findings | 3.98 s | < 30 s |
| GET reports/summary, 10,000 open findings | median 70.9 ms (max 99.0) | < 300 ms |
| GET reports/trends (90d), 10,000 open findings | median 21.0 ms (max 28.9) | < 300 ms |
| GET reports/compliance (2025), 10,000 open findings | median 41.4 ms (max 48.1) | < 300 ms |
| GET findings list (page 1, 25 rows), 10,000 open findings | median 45.6 ms (max 63.0) | < 300 ms |
| JSON export, 10,000 findings | 1.08 s, 7.81 MB | complete file |
| PDF export (first 500 rows) | 4.54 s, 0.1 MB | complete file |
| Slowest other request during the PDF render | 5.0 ms | < 250 ms |
