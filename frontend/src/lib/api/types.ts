import type { components } from "./schema";

type Schemas = components["schemas"];

export type User = Schemas["UserOut"];
export type Organization = Schemas["OrganizationOut"];
export type Member = Schemas["MemberOut"];
export type Role = Schemas["Role"];
export type Project = Schemas["ProjectOut"];
export type ApiKeyStatus = Schemas["ApiKeyStatusOut"];
export type ApiKeyCreated = Schemas["ApiKeyCreatedOut"];
export type Finding = Schemas["FindingOut"];
export type FindingDetail = Schemas["FindingDetailOut"];
export type FindingStatus = Schemas["FindingStatus"];
export type Severity = Schemas["Severity"];
export type Engine = Schemas["Engine"];
export type Scan = Schemas["ScanOut"];
export type FindingsPage = Schemas["Page_FindingOut_"];
export type ScansPage = Schemas["Page_ScanOut_"];
export type ScanComparison = Schemas["ScanCompareOut"];

export const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info"];
export const FINDING_STATUSES: FindingStatus[] = ["open", "confirmed", "dismissed", "fixed"];
export const ENGINES: Engine[] = ["SAST", "DAST", "IAST"];
