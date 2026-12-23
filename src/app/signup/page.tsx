import { redirect } from "next/navigation";
import { getSafeNextPath } from "@/server/auth/safe-next-path";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const nextPath = getSafeNextPath(
    typeof next === "string" ? next : null,
    "https://bringmyweb.invalid",
  );
  redirect("/login?message=google-only-signup&next=" + encodeURIComponent(nextPath));
}
