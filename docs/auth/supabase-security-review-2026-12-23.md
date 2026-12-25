# Supabase security review — 2026-12-23

Project: `noclvtkwkgyxatfjokra`  
Repository branch: `work/unified-studio-replacement`  
Scope: read-only review of exposed `SECURITY DEFINER` RPCs and the leaked-password-protection warning. No database permissions or Auth settings were changed during this review.

## Findings

### Public RPC warnings

Supabase initially reported 9 public (`anon`) executable `SECURITY DEFINER` functions. A later hosted migration added `get_public_site_assets(uuid, uuid[])`, bringing the current count to 10. This batch endpoint caps requests at 500 asset IDs and returns only rows passing `is_public_site_asset`, which checks the current publication, entitlement, deletion state, template availability and snapshot checksum. The public batch endpoint is intentionally callable by `anon` and `authenticated` for published-site image rendering. The original public functions are used by the public-site experience:

- `get_public_site_asset` — delegates visibility to `is_public_site_asset`.
- `get_public_site_sitemap` — returns published, entitled sites only.
- `get_public_site_snapshot` and `get_public_site_snapshot_by_identifier` — return the current published snapshot only when publication entitlement is active, deletion is not pending, and the snapshot checksum matches.
- `get_rental_resource_photos` — requires a current public site snapshot and active rental access.
- `gym_get_public_membership_plans` and `gym_get_public_profile` — require a published Gym site and active entitlement.
- `gym_public_register_member` — validates input, requires an eligible published/entitled Gym site, applies per-phone and per-site registration limits, and rejects duplicate registrations.
- `submit_public_site_enquiry` — requires an eligible published/entitled site, validates consent and input, applies rate limits, and supports a honeypot.

These are intentionally public-facing endpoints. Revoking `anon` execution would break public website rendering, public Gym registration, or enquiries. The warning is therefore documented as an accepted design warning, not treated as proof of an exploitable vulnerability. Revisit if any endpoint's response contract or eligibility predicate changes.

### Authenticated RPC warnings

At the 2026-12-25 read-only catalog recheck, the database reported 46 authenticated-executable `SECURITY DEFINER` functions (the ten public endpoints are also granted to authenticated callers). All 43 have an empty, fixed `search_path`. Static inspection found owner/authentication checks in the non-public RPC families: direct `auth.uid()` checks or the `gym_assert_owner_access` helper, which itself rejects missing sessions and verifies active Gym owner access. The ten public endpoints above are also executable by authenticated callers because they inherit the public use case.

Do not revoke authenticated execution wholesale: the editor, billing, media, site lifecycle, and Gym dashboard/payment flows rely on these RPCs. Recheck each function whenever a new RPC is added or its body is replaced.

### Critical and health checks

At review time, Supabase Security Advisor returned no critical findings, and the Health issue check returned no warning findings. This does not replace application-level penetration testing or a full RLS audit.

## Free-plan limitation: leaked password protection

Supabase's current password-security documentation says leaked-password protection (HaveIBeenPwned Pwned Passwords checks) is available on Pro and above. This project is on the Free plan, so enabling that server-side feature is not a free-plan option. This is a plan limitation, not a pending dashboard toggle. Do not try to imitate it with a client-only check: direct Auth API requests could bypass that check.

Free-plan fallback:
- Keep Google as the primary sign-in path.
- Keep Turnstile/CAPTCHA on password-based flows where configured, plus Supabase's available rate limits.
- Keep password length/complexity requirements as strong as the Free-plan Auth settings allow.
- Do not claim leaked-password screening is enabled.
- Revisit the native Supabase feature if the project moves to Pro.

## Verification limits and next checks

A follow-up check on 2026-12-23 confirms the hosted project is still on the Free plan and healthy, and its migration history contains 123 records. The two forward migrations for six-draft enforcement and optional Gym email are present in both hosted history and this branch. The latest security advisor still reports 11 RLS-enabled tables with no policies (with no direct `anon` or `authenticated` table grants), 10 intentionally public `SECURITY DEFINER` RPCs, 46 authenticated-callable `SECURITY DEFINER` RPCs, and leaked-password protection disabled. The no-policy tables are not directly exposed through table grants; the RPC warnings require continued function-by-function review rather than blanket revocation.

Supabase's current password-security documentation states that native leaked-password protection is available on Pro and above. It cannot be enabled while this project remains on Free. Do not treat this as a dashboard toggle still waiting to be clicked, and do not replace it with a browser-only password check.

The Google-only signup function is directly callable by `supabase_auth_admin` and rejects non-Google provider input, but the Auth Before User Created hook must still be enabled under Authentication → Hooks using `pg-functions://postgres/public/hook_bringmyweb_google_only_signup`. OAuth client credentials and redirect allowlists must also be configured in the Auth and Google Cloud dashboards.

This was a static database-definition/ACL review plus current Supabase Advisor checks. It did not execute adversarial RPC calls under real anon and authenticated JWTs, test cross-account ownership boundaries end-to-end, or run the repository test suite. The full `npm run check:all` remains required before release. Do not treat this report as launch approval.

## Follow-up: paused-template public access gates

After this review, two missing branch migrations were reconciled and applied to the hosted project:

- `20261223153236_gate_public_reads_for_paused_templates`
- `20261223153258_gate_public_writes_for_paused_templates`
- `20261223153319_gate_paused_template_public_sitemap`

The guards now cover published snapshots, public sitemap entries, public site assets, Gym public profile and membership-plan reads, Gym member registration, and public enquiries. The identifier-based public snapshot RPC delegates to the guarded snapshot function. The internal template-availability helper is not executable by `anon` or `authenticated`; public wrapper RPCs remain callable where required.

Live database verification returned:
- Public snapshot and sitemap RPCs remain callable by `anon`.
- The internal availability helper cannot be called directly by `anon`.
- The identifier wrapper delegates to the guarded snapshot RPC.
- Zero paused published sites were visible through the snapshot or sitemap queries at verification time.

The PGlite regression script `scripts/test-paused-template-public-reads-postgres.mjs` is now included in the consolidated `check:all` runner. It still needs to be executed in the user's Termux checkout; no GitHub Actions workflow was run.


## Free-plan security limitation

The remaining `auth_leaked_password_protection` warning cannot be enabled on this project while it stays on Supabase Free: Supabase documents leaked-password protection as Pro-and-above. No plan upgrade or Auth-setting change was made. See https://supabase.com/docs/guides/auth/password-security.


## Follow-up: 2026-12-25 read-only catalog recheck

The current Supabase Advisor check still reports 10 anonymous-callable and 46 authenticated-callable `SECURITY DEFINER` functions, plus the Free-plan leaked-password-protection warning. A direct catalog query independently confirmed all 46 exposed functions have a fixed empty `search_path`. A conservative static marker scan found one public wrapper without an inline authorization marker: `get_public_site_snapshot_by_identifier(text)`; its function body resolves an identifier and delegates the returned data to `get_public_site_snapshot(uuid)`, which applies publication entitlement, deletion-state, template-availability and snapshot-checksum checks.

The current RLS catalog query found 11 RLS-enabled public tables with no policies. For all 11, direct SELECT/INSERT/UPDATE/DELETE privileges are false for both `anon` and `authenticated`. This is a reduction from the earlier 17-table advisor finding; no blanket policies or grants were added.

The static review does not prove runtime authorization. Two-account JWT tests for the authenticated RPCs and direct anonymous tests for public endpoints remain required. Keep the intentional public wrappers callable, and do not bulk-revoke privileges based on the advisor warning alone.
