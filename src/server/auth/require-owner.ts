import "server-only";

import { redirect } from "next/navigation";
import { requireUser } from "./require-user";

export function isOwnerUserId(userId: string): boolean {
  const allowed = (process.env.BRINGMYWEB_OWNER_USER_IDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return allowed.includes(userId);
}

export async function requireOwnerUser() {
  const user = await requireUser("/dashboard/owner");
  if (!isOwnerUserId(user.id)) redirect("/dashboard");
  return user;
}
