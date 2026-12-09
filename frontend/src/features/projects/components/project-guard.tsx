"use client";

import { SearchXIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { SearchIllustration } from "@/components/brand/illustrations";
import { EmptyState, ErrorState } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { useProject } from "@/features/projects/api";
import { ApiError, errorMessage } from "@/lib/api/errors";

/**
 * The URL carries both ids; the project decides which org it belongs to. A mismatched orgId
 * is corrected instead of trusted, so the UI never shows one org's name over another's data.
 */
export function ProjectGuard({
  orgId,
  projectId,
  children,
}: {
  orgId: string;
  projectId: string;
  children: ReactNode;
}) {
  const project = useProject(projectId);
  const router = useRouter();
  const pathname = usePathname();
  const actualOrgId = project.data?.orgId;

  useEffect(() => {
    if (actualOrgId && actualOrgId !== orgId) {
      router.replace(pathname.replace(`/orgs/${orgId}/`, `/orgs/${actualOrgId}/`));
    }
  }, [actualOrgId, orgId, pathname, router]);

  if (project.isError) {
    if (project.error instanceof ApiError && project.error.status === 404) {
      return (
        <EmptyState
          icon={SearchXIcon}
          illustration={<SearchIllustration />}
          title="Project not found"
          description="It may have been removed, or you are not a member of its organization."
          action={
            <Button asChild variant="outline">
              <Link href="/orgs">Back to organizations</Link>
            </Button>
          }
        />
      );
    }
    return <ErrorState message={errorMessage(project.error)} onRetry={() => void project.refetch()} />;
  }
  if (actualOrgId && actualOrgId !== orgId) return null;
  return children;
}
