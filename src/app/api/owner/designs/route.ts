import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isOwnerUserId } from "@/server/auth/require-owner";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";
import { isSameOriginRequest } from "@/lib/security/request-origin";
import { readBoundedRequestText } from "@/lib/security/read-bounded-request-text";
import {
  MAX_PACKAGE_REQUEST_BYTES,
  assertPackageSize,
} from "@/features/designs/limits";
import { defaultImageCount } from "@/features/designs/package";
import { validatedStudioPackage } from "@/features/designs/validate-draft";
const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return fail("Invalid origin", 403);
  const client = await createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user || !isOwnerUserId(user.id) || !(await hasOwnerStepUp(client)))
    return fail("Verify your owner account again.", 403);
  const body = await readBoundedRequestText(req, MAX_PACKAGE_REQUEST_BYTES);
  if (!body.ok) return fail("Maximum request size is 320 KB.", body.status);
  const table = createServiceClient().from("studio_designs");
  try {
    const x = JSON.parse(body.text);
    if (x.action === "save") {
      assertPackageSize(x.package);
      const p = validatedStudioPackage(x.package);
      assertPackageSize(p);
      if (defaultImageCount(p) && x.imageRightsConfirmed !== true)
        return fail("Confirm permission to reuse the external default images.");
      if (p.menu?.items.some((item) => !item.name.trim() || !item.price))
        return fail("Give each menu item a name and price before saving.");
      const { data, error } = await table
        .insert({
          slug: p.slug,
          package: p,
          created_by: user.id,
        })
        .select("id")
        .single();
      if (error?.code === "23514")
        return fail(
          "Database rejected the package size or structure. Make sure the latest template SDK migration is applied.",
          409,
        );
      if (error || !data)
        return fail(
          "Could not save the design. Check the package size and connection.",
          503,
        );
      return Response.json({ ok: true, id: data.id });
    } else if (
      (x.action === "list" || x.action === "hide") &&
      typeof x.id === "string"
    ) {
      if (x.action === "list") {
        const { data: existing, error: lookupError } = await table
          .select("package")
          .eq("id", x.id)
          .single();
        if (lookupError || !existing)
          return fail("Design unavailable. Refresh saved versions.", 404);
        validatedStudioPackage(existing.package);
      }
      const { error } = await table
        .update({ listed: x.action === "list" })
        .eq("id", x.id)
        .select("id")
        .single();
      if (error)
        return fail(
          error.code === "23505"
            ? "Hide the current version of this slug first."
            : "Could not update listing.",
          409,
        );
    } else return fail("Invalid operation");
    return Response.json({ ok: true });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Invalid package");
  }
}
