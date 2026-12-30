import "server-only";

import { redirect } from "next/navigation";
import { requireUser } from "./require-user";

// The initial platform owner is pinned to the verified Supabase auth user ID.
// Additional owner IDs may be added through the server-only environment variable.
const PRIMARY_OWNER_USER_IDS = new Set([
  "fb2b2cea-8306-4326-b8a4-0d1c6a71f71d",
]);

export function isOwnerUserId(userId: string): boolean {
  if (process.env.BMW_ENVIRONMENT !== "staging" && PRIMARY_OWNER_USER_IDS.has(userId)) return true;
  const configured = (process.env.BRINGMYWEB_OWNER_USER_IDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return configured.includes(userId);
}

export async function requireOwnerUser(path: "/dashboard/owner" | "/dashboard/owner/affiliates" = "/dashboard/owner") {
  const user = await requireUser(path);
  if (!isOwnerUserId(user.id)) redirect("/dashboard/owner/access?next=" + encodeURIComponent(path));
  return user;
}
