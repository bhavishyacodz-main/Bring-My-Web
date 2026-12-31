import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("shared website enquiry workflow", () => {
  const page = read("src/app/dashboard/enquiries/page.tsx");
  const actions = read("src/features/sites/enquiry-actions.tsx");
  const endpoint = read("src/app/api/dashboard/enquiries/[enquiryId]/route.ts");
  const messageComponent = read("src/features/sites/enquiry-message.tsx");
  const navigation = read("src/features/sites/workspace-navigation.tsx");
  const migration = read("supabase/migrations/20261225160000_site_enquiry_workflow_and_idempotent_intake.sql");
  const publicRoute = read("src/app/api/public/sites/[siteId]/enquiries/route.ts");
  const renderer = read("src/features/templates/published-template-renderer.tsx");
  const registry = read("src/features/templates/template-registry.ts");
  const styles = read("src/app/dashboard/enquiries/enquiries.css");

  it("adds independent read, replied and archive timestamps without changing visitor content", () => {
    for (const field of ["read_at", "replied_at", "archived_at", "updated_at"]) {
      expect(migration).toContain(`ADD COLUMN IF NOT EXISTS ${field}`);
    }
    expect(migration).toContain("guard_site_enquiry_workflow_update");
    expect(migration).toContain("REVOKE UPDATE ON public.site_enquiries");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.update_site_enquiry_workflow");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.update_site_enquiry_workflow(uuid, text)");
    expect(migration).toContain("NEW.message IS DISTINCT FROM OLD.message");
    expect(migration).toContain("NEW.owner_id IS DISTINCT FROM OLD.owner_id");
  });

  it("keeps workflow updates owner-scoped and validates actions on the server", () => {
    expect(endpoint).toContain("isSameOriginRequest(request)");
    expect(endpoint).toContain("ACTIONS.has");
    expect(endpoint).toContain('rpc("update_site_enquiry_workflow"');
    expect(endpoint).toContain('.eq("owner_id", user.id)');
    expect(endpoint).toContain('.eq("id", enquiryId)');
    expect(actions).toContain('"/api/dashboard/enquiries/"');
    expect(actions).toContain('"archive"');
    expect(actions).toContain('"restore"');
    expect(actions).toContain('"replied"');
  });

  it("makes public enquiry retries idempotent and rate-limits normalized phone numbers", () => {
    expect(migration).toContain("site_enquiries_site_submission_uidx");
    expect(migration).toContain("message_preview text GENERATED ALWAYS");
    expect(migration).toContain("p_submission_id uuid");
    expect(migration).toContain("ON CONFLICT (site_id, submission_id)");
    expect(migration).toContain("normalize_site_enquiry_phone(e.phone) = v_phone_digits");
    expect(migration).toContain("DROP FUNCTION IF EXISTS public.submit_public_site_enquiry");
    expect(publicRoute).toContain("p_submission_id: enquiry.submissionId");
    expect(renderer).toContain("submissionIds.current[storageKey]");
    expect(renderer).toContain('formId ? ":"+formId : ""');
    expect(renderer).toContain("window.sessionStorage.setItem(storageKey, candidate)");
    expect(renderer).toContain("window.sessionStorage.setItem(storageKey, nextSubmissionId)");
    expect(renderer).toContain("submissionInFlight.current");
    expect(renderer).toContain("AbortSignal.timeout(15000)");
  });

  it("uses compact pages, validated workflow filters and the shared owner website list", () => {
    expect(page).toContain("const PAGE_SIZE = 25");
    expect(page).toContain("invalidSearch");
    expect(page).toContain('if (!UUID_PATTERN.test(siteParam)) redirect("/dashboard")');
    expect(page).toContain("afterCursor");
    expect(page).toContain("encodeCursor");
    expect(page).not.toContain("params.page");
    expect(navigation).not.toContain("unread-count");
    expect(navigation).not.toContain("setInterval");
    expect(messageComponent).toContain("requestSequence.current");
    expect(page).toContain('params.status === "unread"');
    expect(page).toContain('params.status === "replied"');
    expect(page).toContain('params.status === "archived"');
    expect(page).toContain('.eq("owner_id", user.id)');
    expect(page).not.toContain("tpl_skillbridge_education_v1");
    expect(page).not.toContain("tpl_biostudio_v1");
    expect(page).not.toContain("tpl_gym_membership_manager_v1");
    expect(page).toContain("EnquiryContactActions");
    expect(page).toContain("EnquiryActions");
    expect(page).toContain("EnquiryMessage");
    expect(page).toContain("message_preview");
    expect(page).not.toContain("phone, message, created_at");
    expect(messageComponent).toContain("onToggle");
    expect(endpoint).toContain('.select("message")');
    expect(page).toContain("templateSupportsEnquiries");
    expect(page).toContain("historicalSiteIds");
    expect(registry).toContain("capabilities: { enquiries: true }");
    expect(styles).toContain("@media (max-width: 760px)");
    expect(styles).toContain("var(--ui-surface");
  });

  it("shows unread messages only inside the selected website", () => {
    expect(page).toContain('.is("read_at", null).is("archived_at", null)');
    expect(page).toContain('.eq("site_id", requestedSite)');
    expect(page).toContain('.eq("id", siteParam)');
    expect(navigation).not.toContain("workspace-enquiry-count");
    expect(navigation).not.toContain("/dashboard/enquiries");
    expect(endpoint).toContain('.eq("site_id", siteId)');
    expect(messageComponent).toContain('encodeURIComponent(siteId)');
    expect(actions).toContain('encodeURIComponent(siteId)');
  });
});
