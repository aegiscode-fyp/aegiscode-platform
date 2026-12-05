"""PDF rendering in worker processes.

WeasyPrint is pure Python and CPU-bound: in a thread it would hold the GIL for seconds and slow
every other request. Each render therefore runs in a small process pool, at most `workers` at a
time, with a time limit. Workers are recycled now and then so their memory cannot grow forever.
"""

import asyncio
import multiprocessing
from concurrent.futures import ProcessPoolExecutor
from typing import Any

from fastapi import Request

RENDER_TIMEOUT_SECONDS = 90
TASKS_PER_WORKER = 25


def _no_external_resources() -> Any:
    """A WeasyPrint fetcher that refuses every URL: no file://, http(s):// or data: loads, so
    nothing in a report can read local files or reach the network (SSRF)."""
    from weasyprint.urls import URLFetcher, URLFetchingError

    class NoFetch(URLFetcher):  # type: ignore[misc]
        def fetch(self, url: str, *args: object, **kwargs: object) -> Any:
            raise URLFetchingError(f"external resources are disabled: {url[:40]}")

    return NoFetch()


def render_pdf(html: str) -> bytes:
    """Runs inside a worker process."""
    from weasyprint import HTML

    pdf: bytes = HTML(string=html, base_url=None, url_fetcher=_no_external_resources()).write_pdf()
    return pdf


class RenderBusyError(Exception):
    """Every worker stayed busy for the whole time limit."""


class PdfRenderer:
    def __init__(self, workers: int) -> None:
        self.workers = workers
        self._pool: ProcessPoolExecutor | None = None
        self._slots: asyncio.Semaphore | None = None

    def _ensure_started(self) -> tuple[ProcessPoolExecutor, asyncio.Semaphore]:
        # Created on first use, inside the running event loop; the processes start lazily too.
        if self._pool is None or self._slots is None:
            self._pool = ProcessPoolExecutor(
                max_workers=self.workers,
                mp_context=multiprocessing.get_context("forkserver"),
                max_tasks_per_child=TASKS_PER_WORKER,
            )
            self._slots = asyncio.Semaphore(self.workers)
        return self._pool, self._slots

    async def render(self, html: str) -> bytes:
        pool, slots = self._ensure_started()
        async with asyncio.timeout(RENDER_TIMEOUT_SECONDS):
            async with slots:
                loop = asyncio.get_running_loop()
                return await loop.run_in_executor(pool, render_pdf, html)

    def close(self) -> None:
        if self._pool is not None:
            self._pool.shutdown(wait=False, cancel_futures=True)
        self._pool = None
        self._slots = None


def get_pdf_renderer(request: Request) -> PdfRenderer:
    renderer: PdfRenderer = request.app.state.pdf_renderer
    return renderer
