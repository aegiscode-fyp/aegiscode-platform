"""Report export as JSON and PDF (FR-27, UC-07 steps 10-11, plan B8).

The whole file is built in memory before the response starts, so a failure never delivers a
partial file (UC-07 E5). PDF: Jinja2 (autoescaped) -> HTML -> WeasyPrint, with every external
resource fetch refused, run in a worker thread so the event loop is not blocked.
"""

import logging
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined, select_autoescape

from app.api.access import ProjectContext
from app.core.exceptions import AppError
from app.modules.findings.models import Finding
from app.modules.findings.repository import DESC, FindingFilter
from app.modules.findings.service import to_finding_out
from app.modules.reports.models import Report
from app.modules.reports.renderer import PdfRenderer
from app.modules.reports.schemas import (
    ComplianceStandard,
    ExportDocument,
    ExportedBy,
    ExportFilters,
    ExportFormat,
    ExportProject,
    ExportRecordOut,
)
from app.modules.reports.service import ReportService
from app.modules.users.repository import UserRepository
from app.shared.enums import Severity
from app.shared.time import utcnow

logger = logging.getLogger("aegiscode.reports")

MAX_EXPORT_FINDINGS = 20_000  # per export; JSON lists them all, up to this
# WeasyPrint needs about 10 ms per table row: 500 rows is about 15 pages and 5 seconds.
# The JSON export has every finding; the PDF says how many it lists.
MAX_PDF_ROWS = 500
SEVERITY_ORDER = [Severity.CRITICAL, Severity.HIGH, Severity.MEDIUM, Severity.LOW, Severity.INFO]
_SORT = [("severity_rank", -1), ("vulnerability_type", 1), ("_id", 1)]

_templates = Environment(
    loader=FileSystemLoader(Path(__file__).parent / "templates"),
    autoescape=select_autoescape(default=True, default_for_string=True),
    undefined=StrictUndefined,
    trim_blocks=True,
    lstrip_blocks=True,
)


class ExportFailedError(AppError):
    status_code = 500
    code = "export_failed"
    message = "The report could not be generated. Try again."


@dataclass(frozen=True, slots=True)
class ExportFile:
    body: bytes
    media_type: str
    filename: str
    finding_count: int
    truncated: bool


def slugify(name: str) -> str:
    """ASCII-only, so the file name is safe inside the Content-Disposition header."""
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:50].strip("-")
    return slug or "project"


class ExportService:
    def __init__(self, reports: ReportService, renderer: PdfRenderer) -> None:
        self.reports = reports
        self.renderer = renderer

    async def collect(
        self, ctx: ProjectContext, flt: FindingFilter, filters: ExportFilters
    ) -> ExportDocument:
        query = Finding.find(flt.query)
        count = await query.count()
        findings = await query.sort(_SORT).limit(MAX_EXPORT_FINDINGS).to_list()  # type: ignore[arg-type]
        return ExportDocument(
            generated_at=utcnow(),
            project=ExportProject(
                id=str(ctx.project_id),
                name=ctx.project.name,
                organization=ctx.org.org.name,
            ),
            filters=filters,
            summary=await self.reports.summary(ctx),
            compliance={s.value: await self.reports.compliance(ctx, s) for s in ComplianceStandard},
            finding_count=count,
            truncated=count > len(findings),
            findings=[to_finding_out(f) for f in findings],
        )

    async def build(
        self,
        ctx: ProjectContext,
        fmt: ExportFormat,
        standard: ComplianceStandard,
        flt: FindingFilter,
        filters: ExportFilters,
    ) -> ExportFile:
        try:
            document = await self.collect(ctx, flt, filters)
            filename = (
                f"aegiscode-{slugify(ctx.project.name)}-{document.generated_at:%Y%m%d}.{fmt.value}"
            )
            if fmt is ExportFormat.JSON:
                body = document.model_dump_json(by_alias=True, indent=2).encode()
                return ExportFile(
                    body, "application/json", filename, document.finding_count, document.truncated
                )
            html = self.render_html(document, standard)
            body = await self.renderer.render(html)
            if not body.startswith(b"%PDF-"):
                raise ValueError("renderer returned something that is not a PDF")
            return ExportFile(
                body, "application/pdf", filename, document.finding_count, document.truncated
            )
        except Exception as exc:
            # E5: log the cause, answer with a clean JSON error and no file at all.
            logger.exception("export failed for project %s (%s)", ctx.project_id, fmt.value)
            raise ExportFailedError() from exc

    def render_html(self, document: ExportDocument, standard: ComplianceStandard) -> str:
        severity = document.summary.severity
        top = max([1, *severity.values()])
        groups = []
        remaining = MAX_PDF_ROWS
        for level in SEVERITY_ORDER:
            rows = [f for f in document.findings if f.severity is level]
            if rows and remaining > 0:
                groups.append((level.value, rows[:remaining], len(rows)))
                remaining -= len(rows[:remaining])
        return _templates.get_template("report.html.j2").render(
            doc=document,
            compliance=document.compliance[standard.value],
            levels=[s.value for s in SEVERITY_ORDER],
            bars={s.value: round(severity.get(s.value, 0) / top * 300, 1) for s in SEVERITY_ORDER},
            open_total=sum(severity.values()),
            groups=groups,
            shown=sum(len(g[1]) for g in groups),
        )

    async def record(
        self,
        ctx: ProjectContext,
        fmt: ExportFormat,
        document_count: int,
        truncated: bool,
        filters: ExportFilters,
    ) -> None:
        await Report(
            project_id=ctx.project_id,
            org_id=ctx.project.org_id,
            format=fmt.value,
            generated_by=ctx.org.user_id,
            finding_count=document_count,
            truncated=truncated,
            filters=filters.model_dump(by_alias=True, exclude_none=True),
        ).insert()


async def recent_exports(ctx: ProjectContext, limit: int = 20) -> list[ExportRecordOut]:
    records = (
        await Report.find(Report.project_id == ctx.project_id)
        .sort([("generated_at", DESC), ("_id", DESC)])
        .limit(limit)
        .to_list()
    )
    users = await UserRepository().get_many({r.generated_by for r in records})
    out = []
    for r in records:
        assert r.id is not None  # noqa: S101
        user = users.get(r.generated_by)
        out.append(
            ExportRecordOut(
                id=r.id,
                format=ExportFormat(r.format),
                generated_at=r.generated_at,
                generated_by=ExportedBy(id=user.id, name=user.name) if user and user.id else None,
                finding_count=r.finding_count,
                truncated=r.truncated,
            )
        )
    return out


# The same names as the dashboard (frontend features/findings/components/badges.tsx).
_ACRONYMS = {
    "sql": "SQL", "nosql": "NoSQL", "xss": "XSS", "ssrf": "SSRF", "csrf": "CSRF", "xxe": "XXE",
    "dos": "DoS", "x": "X", "csp": "CSP", "http": "HTTP", "https": "HTTPS", "cors": "CORS",
    "hsts": "HSTS", "coep": "COEP", "coop": "COOP", "corp": "CORP", "url": "URL", "api": "API",
    "jwt": "JWT", "tls": "TLS", "ssl": "SSL",
}  # fmt: skip


def vulnerability_name(value: str) -> str:
    """ "sql-injection" -> "SQL injection", "hardcoded-secret" -> "Hardcoded secret"."""
    words = [
        _ACRONYMS.get(word, word.capitalize() if i == 0 else word)
        for i, word in enumerate(value.split("-"))
    ]
    return " ".join(words)


def format_dt(value: datetime) -> str:
    return value.strftime("%d %b %Y, %H:%M UTC")


_templates.filters["dt"] = format_dt
_templates.filters["vuln"] = vulnerability_name
