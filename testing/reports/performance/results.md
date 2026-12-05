# Performance results

Measured 2026-12-05T06:57:23+00:00 on Linux x86_64, Python 3.15.2. In-process ASGI client and a local MongoDB; no network hop.

| Measurement | Result | Target |
|---|---|---|
| Ingest one scan of 10,000 findings | 3.94 s | < 30 s |
| GET reports/summary, 10,000 open findings | median 65.7 ms (max 89.5) | < 300 ms |
| GET reports/trends (90d), 10,000 open findings | median 18.2 ms (max 19.3) | < 300 ms |
| GET reports/compliance (2025), 10,000 open findings | median 40.9 ms (max 43.0) | < 300 ms |
| GET findings list (page 1, 25 rows), 10,000 open findings | median 46.0 ms (max 64.7) | < 300 ms |
| JSON export, 10,000 findings | 0.92 s, 7.81 MB | complete file |
| PDF export (first 500 rows) | 3.93 s, 0.1 MB | complete file |
| Slowest other request during the PDF render | 1.4 ms | < 250 ms |
