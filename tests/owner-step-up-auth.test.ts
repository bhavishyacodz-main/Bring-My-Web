import { expect, it, vi } from "vitest";
import { hasOwnerStepUp } from "@/server/auth/owner-step-up";

function authClient(user: boolean, level: string) {
  const getUser = vi
    .fn()
    .mockResolvedValue({
      data: { user: user ? { id: "valid" } : null },
      error: null,
    });
  const getAuthenticatorAssuranceLevel = vi
    .fn()
    .mockResolvedValue({ data: { currentLevel: level }, error: null });
  const client = { auth: { getUser, mfa: { getAuthenticatorAssuranceLevel } } };
  return {
    client: client as unknown as Parameters<typeof hasOwnerStepUp>[0],
    getUser,
    getAuthenticatorAssuranceLevel,
  };
}

it("authenticates the cookie-backed user before checking MFA", async () => {
  const c = authClient(true, "aal2");
  expect(await hasOwnerStepUp(c.client)).toBe(true);
  expect(c.getUser.mock.invocationCallOrder[0]).toBeLessThan(
    c.getAuthenticatorAssuranceLevel.mock.invocationCallOrder[0],
  );
});

it("fails closed for missing users or insufficient assurance", async () => {
  const noUser = authClient(false, "aal2");
  expect(await hasOwnerStepUp(noUser.client)).toBe(false);
  expect(noUser.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
  expect(await hasOwnerStepUp(authClient(true, "aal1").client)).toBe(false);
});
