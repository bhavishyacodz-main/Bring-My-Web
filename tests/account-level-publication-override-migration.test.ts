import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
const accountOverride = readFileSync(resolve(process.cwd(), "supabase/migrations/20261222032000_account_level_complimentary_access.sql"), "utf8");
describe("account-level publication override migration", () => {
  it("does not fail on a fresh project before the designated account exists", () => {
    expect(accountOverride).toContain("INSERT INTO public.site_publish_account_overrides(owner_id, reason)");
    expect(accountOverride).toContain("SELECT u.id, 'Complimentary publishing access explicitly requested for this account.'");
    expect(accountOverride).toContain("FROM auth.users AS u");
    expect(accountOverride).toContain("ON CONFLICT (owner_id) DO NOTHING");
    expect(accountOverride).not.toMatch(/INSERT INTO public\.site_publish_account_overrides\(owner_id, reason\)\s*VALUES/i);
  });
});
