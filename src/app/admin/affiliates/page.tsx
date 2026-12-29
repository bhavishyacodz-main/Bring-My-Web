import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/require-user";
import { isOwnerUserId } from "@/server/auth/require-owner";

export default async function AffiliateAdminEntry() {
  const user = await requireUser("/admin/affiliates");
  if (!isOwnerUserId(user.id)) redirect("/dashboard");
  // The existing protected page also checks MFA before loading any payout data.
  redirect("/dashboard/owner/affiliates");
}
