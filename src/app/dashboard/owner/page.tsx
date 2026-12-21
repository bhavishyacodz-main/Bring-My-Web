import type { Metadata } from "next";
import { requireOwnerUser } from "@/server/auth/require-owner";
import { OwnerRefundConsole } from "@/features/billing/owner-refund-console";

export const metadata: Metadata = { title: "Owner Console" };
export const dynamic = "force-dynamic";

export default async function OwnerPage() {
  await requireOwnerUser();
  return <OwnerRefundConsole />;
}
