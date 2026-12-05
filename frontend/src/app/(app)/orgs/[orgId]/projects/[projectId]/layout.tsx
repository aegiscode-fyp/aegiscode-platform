import { notFound } from "next/navigation";

import { ProjectGuard } from "@/features/projects/components/project-guard";
import { isObjectId } from "@/lib/format";

export default async function ProjectLayout({
  children,
  params,
}: LayoutProps<"/orgs/[orgId]/projects/[projectId]">) {
  const { orgId, projectId } = await params;
  if (!isObjectId(projectId)) notFound();
  return (
    <ProjectGuard orgId={orgId} projectId={projectId}>
      {children}
    </ProjectGuard>
  );
}
