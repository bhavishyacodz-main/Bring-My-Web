import { redirect } from "next/navigation";

export default function AffiliateAdminEntry() {
  // The canonical destination enforces owner identity and MFA before reading any data.
  redirect("/dashboard/owner/affiliates");
}
