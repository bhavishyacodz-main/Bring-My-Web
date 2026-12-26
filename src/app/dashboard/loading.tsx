import { PageLoading } from "@/components/ui/page-loading";

export default function DashboardLoading() {
  return (
    <PageLoading
      title="Loading your workspace"
      message="Preparing your sites, tools and account…"
      variant="workspace"
    />
  );
}
