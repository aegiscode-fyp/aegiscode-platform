# Performance results

Measured 2026-12-05T07:48:52+00:00 on Linux x86_64, Python 3.15.2. In-process ASGI client and a local MongoDB; no network hop.

| Measurement | Result | Target |
|---|---|---|
| Ingest one scan of 10,000 findings | 4.01 s | < 30 s |
| GET reports/summary, 10,000 open findings | median 67.8 ms (max 77.9) | < 300 ms |
| GET reports/trends (90d), 10,000 open findings | median 27.8 ms (max 49.1) | < 300 ms |
| GET reports/compliance (2025), 10,000 open findings | median 41.4 ms (max 52.5) | < 300 ms |
| GET findings list (page 1, 25 rows), 10,000 open findings | median 46.1 ms (max 74.5) | < 300 ms |
| JSON export, 10,000 findings | 0.9 s, 7.81 MB | complete file |
| PDF export (first 500 rows) | 3.99 s, 0.1 MB | complete file |
| Slowest other request during the PDF render | 3.1 ms | < 250 ms |
