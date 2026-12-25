import { beforeEach, describe, expect, it, vi } from "vitest";
const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
import { canCreateTemplate, listAvailableTemplateVersions } from "@/server/templates/customer-template-availability";
const gym = { id: "tpl_gym_membership_manager_v1", version: "1.0.2", documentSchemaVersion: 2 };
const current = { template_id: gym.id, template_version: gym.version, content_schema_version: 2, publication_status: "published" };
beforeEach(() => vi.resetAllMocks());
describe("customer catalogue version availability", () => {
  it("accepts only an exact published package and schema", () => {
    expect(canCreateTemplate(gym, [current])).toBe(true);
    expect(canCreateTemplate(gym, [{ ...current, template_version: "1.0.1" }])).toBe(false);
    expect(canCreateTemplate(gym, [{ ...current, content_schema_version: 1 }])).toBe(false);
    expect(canCreateTemplate(gym, [{ ...current, publication_status: "unpublished" }])).toBe(false);
    expect(canCreateTemplate(gym, [{ ...current, template_id: "other" }])).toBe(false);
    expect(canCreateTemplate(gym, null)).toBe(false);
    expect(canCreateTemplate(gym, [])).toBe(false);
  });
  it("requests only published metadata and fails closed if registry access is unavailable", async () => {
    const eq = vi.fn().mockResolvedValue({ data: [current], error: null });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });
    createClient.mockResolvedValue({ from });
    expect(await listAvailableTemplateVersions()).toEqual([current]);
    expect(from).toHaveBeenCalledWith("site_template_registry");
    expect(select).toHaveBeenCalledWith("template_id,template_version,content_schema_version,publication_status");
    expect(eq).toHaveBeenCalledWith("publication_status", "published");
    eq.mockResolvedValue({ data: null, error: { code: "42501" } });
    expect(await listAvailableTemplateVersions()).toBeNull();
    createClient.mockRejectedValue(new Error("offline"));
    expect(await listAvailableTemplateVersions()).toBeNull();
  });
});
