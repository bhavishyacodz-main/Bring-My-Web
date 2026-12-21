import { notFound } from "next/navigation";
import Fleet from "@/features/rentals/fleet";
import { getSiteDraftForUser } from "@/server/sites/get-site-draft";
import { requireUser } from "@/server/auth/require-user";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fleet Studio" };

export default async function FleetPage({ params }: { params: Promise<{ siteId: string }> }) {
  const user = await requireUser();
  const draft = await getSiteDraftForUser(user.id, (await params).siteId);
  if (!draft || draft.templateId !== "tpl_rentanything_auto_v1") notFound();
  return <Fleet key={draft.id} site={draft.id} name={draft.name} />;
}
