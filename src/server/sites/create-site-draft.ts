import { launchIds } from "@/features/templates/launch";
import { saveSiteDraft } from "./save-site-draft";
import { classLinkPrefix, educationId, starter } from "@/features/templates/classlink/model";
import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getTemplatePackage } from "@/features/templates/template-registry";
import { validateTemplateDocument } from "@/features/templates/validate-template-document";
import { makeSiteSlug } from "./site-slug";

export type CreateSiteDraftResult =
  | { ok: true; siteId: string; name: string; slug: string; existing?: boolean }
  | { ok: false; reason: "unavailable" | "invalid" | "limit"; message: string; field?: "name" };

export async function createSiteDraft(input: {
  ownerId: string;
  templateId: string;
  name: string;
  requestKey: string;
}): Promise<CreateSiteDraftResult> {
  const rawName = input.name;
  if (/[\u0000-\u001f\u007f-\u009f]/.test(rawName)) return { ok: false, reason: "invalid", field: "name", message: "Remove unsupported characters from the website name." };
  const name = rawName.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestKey)) {
    return { ok: false, reason: "invalid", message: "The website creation request is invalid. Please refresh and try again." };
  }
  if (!name || name.length > 80) {
    return { ok: false, reason: "invalid", field: "name", message: "Enter a website name between 1 and 80 characters." };
  }

  let listingId: string | undefined;
  let imported: import("@/features/templates/template-types").SiteDocument | undefined;
  if(input.templateId.startsWith("studio_")){
    const id=input.templateId.slice(7);
    const {designs}=await import("@/server/templates/studio");
    const listing=/^[a-f0-9-]{36}$/.test(id)?(await designs(false,id))[0]:undefined;
    if(!listing)return {ok:false,reason:"unavailable",message:"Design unavailable. Refresh the gallery."};
    const {seed}=await import("@/features/designs/package");
    const {designFor}=await import("@/features/templates/instant/model");
    listingId=listing.id;
    imported=seed(listing.package);
    input={...input,templateId:designFor(listing.package.base)!.id};
  }
  const template = getTemplatePackage(input.templateId);
  if (!template || !launchIds.includes(input.templateId) || template.manifest.publicationStatus !== "published") {
    return { ok: false, reason: "unavailable", message: "This template is not currently available for website creation." };
  }
  const validation = validateTemplateDocument(imported ?? template.defaultDocument, template);
  if (!validation.valid) {
    return {
      ok: false,
      reason: "unavailable",
      message: "This template is temporarily unavailable while its starter content is being checked. No website was created.",
    };
  }

  const supabase = await createClient();
  const slug = makeSiteSlug(input.templateId === educationId ? classLinkPrefix + name : name, input.requestKey);
  const { data, error } = await supabase.rpc(listingId?"create_studio_site_draft_idempotent":"create_site_draft_idempotent", {
    ...(listingId?{p_listing_id:listingId}:{}),
    p_name: name,
    p_slug: slug,
    p_template_id: template.manifest.id,
    p_expected_template_version: template.manifest.version,
    p_expected_content_schema_version: template.manifest.documentSchemaVersion,
    p_request_key: input.requestKey,
  });

  if (error) {
    if (error.code === "P0001" && error.message.includes("SITE_TEMPLATE_ALREADY_EXISTS")) {
      if(imported)return {ok:false,reason:"limit",message:"You already have a site using this template family. Open it in My Sites."};
      const candidates = supabase
        .from("sites")
        .select("id,name,slug,template_id")
        .eq("user_id", input.ownerId)
        .eq("template_id", template.manifest.id);
      if (input.templateId === educationId) candidates.like("slug", classLinkPrefix + "%");
      const { data: existing, error: existingError } = await candidates
        .order("updated_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(2);
      // Older accounts may contain duplicates from before the canonical
      // owner/template constraint was introduced. Never silently choose one.
      if (!existingError && Array.isArray(existing) && existing.length === 1) {
        const site = existing[0];
        if (typeof site.id === "string" && site.template_id === template.manifest.id &&
            typeof site.name === "string" && typeof site.slug === "string" &&
            (input.templateId !== educationId || site.slug.startsWith(classLinkPrefix))) {
          return { ok: true, siteId: site.id, name: site.name, slug: site.slug, existing: true };
        }
      }
      throw new Error("The existing website identity is ambiguous or could not be confirmed. Contact support before creating another.");
    }
    if (error.code === "23505") {
      return { ok: false, reason: "unavailable", message: "A website with this generated address already exists. Please try again." };
    }
    if (error.code === "22023" && error.message.includes("Creation request key was reused")) {
      return { ok: false, reason: "invalid", message: "This creation attempt was changed while it was being processed. Start a new website creation request." };
    }
    if (error.code === "P0001" && error.message.includes("FREE_DRAFT_LIMIT_REACHED")) {
      return { ok: false, reason: "limit", message: "Free accounts can keep up to six unpublished websites. Publish or delete an existing draft before creating another." };
    }
    if (error.code === "22023") {
      return { ok: false, reason: "unavailable", message: "This template is temporarily unavailable while its setup is being updated. Please try again later. No website was created." };
    }
    // The database raises 42501 when a code-published template has not yet
    // been approved in the authoritative customer-creation registry. This is
    // a deployment/configuration mismatch, not an uncertain draft write.
    if (error.code === "42501" && error.message.includes("Template is not approved for customer creation")) {
      return {
        ok: false,
        reason: "unavailable",
        message: "This template is temporarily unavailable. Please try again later.",
      };
    }
    throw new Error("The website draft could not be confirmed. Retry the same request safely; it will not create a duplicate.");
  }
  const created = Array.isArray(data) ? data[0] : null;
  if (!created || typeof created.id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(created.id) ||
      created.name !== name || created.slug !== slug ||
      created.template_id !== template.manifest.id ||
      created.template_version !== template.manifest.version ||
      Number(created.content_schema_version) !== template.manifest.documentSchemaVersion) {
    throw new Error("The website draft could not be confirmed against its requested identity and registered template version. Please try again.");
  }
  // Creation retries can return a draft already edited in another tab.
  // Only seed revision zero, with optimistic locking.
  if ((imported || input.templateId === educationId) && Number(created.revision) === 0) {
    const saved = await saveSiteDraft({
      userId: input.ownerId, siteId: created.id, expectedRevision: 0,
      document: imported ?? starter(template.defaultDocument, name),
    });
    if (!saved.ok && saved.reason !== "conflict") throw new Error("Could not initialise the draft.");
  }
  return { ok: true, siteId: created.id, name, slug };
}
