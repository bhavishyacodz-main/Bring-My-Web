import "server-only";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireUser(nextPath = "/dashboard") {
  const safeNextPath = nextPath.startsWith("/") && !nextPath.startsWith("//") && !nextPath.includes("\\")
    ? nextPath
    : "/dashboard";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error && (error.status === 0 || error.status === 429 || (error.status ?? -1) >= 500)) {
    redirect("/auth-unavailable?next=" + encodeURIComponent(safeNextPath));
  }
  if (error || !data.user) {
    redirect("/login?message=session-expired&next=" + encodeURIComponent(safeNextPath));
  }

  return data.user;
}
