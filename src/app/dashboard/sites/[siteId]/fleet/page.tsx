import { notFound } from "next/navigation";
import Link from "next/link";
import RentalDesk from "@/features/rentals/rental-desk";
import { requireUser } from "@/server/auth/require-user";
import { getSiteDraftForUser } from "@/server/sites/get-site-draft";

export default async function FleetPage({
  params,
}: {
  params: Promise<{ siteId: string }>;
}) {
  const user = await requireUser();
  const { siteId } = await params;
  const draft = await getSiteDraftForUser(user.id, siteId);
  if (draft?.templateId !== "tpl_rentanything_auto_v1") notFound();
  return (
    <main>
      <nav className="template-preview-toolbar">
        <Link href="/dashboard">← My sites</Link>
        <Link href={`/dashboard/sites/${siteId}/edit`}>Edit website</Link>
        <Link href={`/s/${siteId}`}>Open published site</Link>
      </nav>
      <RentalDesk key={siteId} site={siteId} content={draft.document} owner />
    </main>
  );
}
