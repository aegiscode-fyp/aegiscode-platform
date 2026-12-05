# Performance results

Measured 2026-12-05T04:24:30+00:00 on Linux x86_64, Python 3.14.4. In-process ASGI client and a local MongoDB; no network hop.

| Measurement | Result | Target |
|---|---|---|
| Ingest one scan of 10,000 findings | 3.19 s | < 30 s |
| GET reports/summary, 10,000 open findings | median 66.1 ms (max 78.2) | < 300 ms |
| GET reports/trends (90d), 10,000 open findings | median 18.9 ms (max 20.3) | < 300 ms |
| GET reports/compliance (2025), 10,000 open findings | median 41.4 ms (max 41.8) | < 300 ms |
| GET findings list (page 1, 25 rows), 10,000 open findings | median 48.0 ms (max 58.7) | < 300 ms |
| JSON export, 10,000 findings | 0.9 s, 7.81 MB | complete file |
| PDF export (first 500 rows) | 3.83 s, 0.1 MB | complete file |
| Slowest other request during the PDF render | 1.4 ms | < 250 ms |
