# Whole-website and Supabase audit — refreshed 2026-12-25

## Scope and exact revision

- Repository: `bhavishyacodz-main/Bring-My-Web`
- Branch: `work/unified-studio-replacement`
- Application and migration source revision inspected: `dccc543f6920b5563446f10a8dae907cd4763b72` (subsequent commits in this batch only update audit documentation).
- Repository inventory: 21 App Router pages; 29 API route files; 105 test/spec files; 145 SQL migrations.
- Supabase project: `noclvtkwkgyxatfjokra` (previously confirmed ACTIVE_HEALTHY; PostgreSQL 17.12.0.010).

This is a repository inventory, targeted source review and hosted-database catalog/advisor audit. It is not proof that every source line or every customer journey was manually tested in a browser.

## Changes made in this continuation

- Added source migration `20261225150000_gym_communication_log_member_fk_index.sql` to create `gym_communication_logs(member_id)`, the missing leading-column index for the member foreign key.
- Added a Vitest migration-contract assertion that checks the index name and indexed column.
- The new migration is source-only at present. It is not in hosted migration history and was not applied to the hosted project. It still needs full-migration replay against a disposable PostgreSQL/Supabase database before it can be considered verified.

Earlier confirmed corrections remain:
- Gym payment acknowledgement output uses real newline separators.
- Acknowledgement download controls are limited to confirmed/paid payments; cancelled records do not show a misleading receipt action.
- Regression assertions cover paid/pending/cancelled acknowledgement states and readable line separation.
- Stale test expectations for the setup checklist heading and editor validation selector were corrected.
- Gym member-registration form closes after successful registration.

The full local `npm run check:all` suite has not been executed against this exact HEAD. No test pass is claimed.

## Hosted migration parity

- Repository migration files: 145.
- Hosted migration records: 144.
- Source migrations missing from hosted history: `20261225150000_gym_communication_log_member_fk_index`.
- Hosted-only migration versions: 0.
- All 144 previously applied migration versions and names match exactly.

Do not re-apply any of the 144 migrations already recorded by the hosted project. The new index migration requires disposable-database replay and backup/restore readiness before any hosted application.

## Current hosted Supabase findings

### Security

The latest read-only catalog review found 46 public-schema `SECURITY DEFINER` functions executable by `authenticated`, of which 10 are also executable by `anon`. All 46 have a fixed empty `search_path`.

Static guard-marker screening found only `get_public_site_snapshot_by_identifier(text)` without an inline auth/owner/public-eligibility marker; its body resolves the identifier and delegates all returned data to `get_public_site_snapshot(uuid)`, which applies publication entitlement, deletion-state, template-availability and snapshot-checksum predicates. This is a delegated public read, not an owner RPC.

The ten anonymous-callable functions correspond to intentionally public site assets/sitemap/snapshot, rental public photo, Gym public profile/plans/registration and public enquiry workflows. Their public predicates and output contracts must remain covered by direct anon-role tests. The authenticated functions cover site lifecycle, billing, media and Gym owner operations; the prior source review found explicit auth/owner helper checks, but adversarial two-account JWT tests are still outstanding. Static pattern screening is not a substitute for runtime authorization tests.

A fresh catalog query found 11 RLS-enabled public tables with no policies. For every one of those 11 tables, direct SELECT/INSERT/UPDATE/DELETE privileges were false for both `anon` and `authenticated`. No blanket policies or permission changes were made.

Supabase's security issue check previously reported leaked-password protection disabled. The repository's security review documents that native leaked-password protection is unavailable on the project's Free plan; do not claim it can be enabled by toggling a setting. Recheck current plan/feature availability before release.

### Performance and health

- Current Supabase issue checks returned no performance or health findings.
- Independent PostgreSQL catalog inspection found `public.gym_communication_logs(member_id)` without a valid leading-column index.
- Source migration and a regression assertion have now been added for that index, but the migration has not been replayed or applied.
- Do not remove unused indexes solely from advisor output. Use production query plans and usage statistics before proposing removals.

## Hosting and release state

Fresh Render inspection confirms both services target `work/unified-studio-replacement` with auto-deploy disabled. Production `Bring-My-Web` is still serving commit `a0c1214f60962cdbde1a3774307112f47e7d892a` (2026-12-20); its two newest later builds are failed on older commits `6445fab` and `72545bd`. Staging is still serving `3705294ecd0c6265a04a24d7869056206b30f3ad` (2026-12-22). No deployment was triggered. Current live browser/mobile acceptance has not been established. GitHub combined status for the latest inspected source revision returned no status checks.

## Remaining work before release

1. Replay all migrations, including the new index migration, against a disposable PostgreSQL/Supabase environment; verify the FK index and run Gym DB contracts.
2. Run `npm run check:all` at exact source HEAD `dccc543f6920b5563446f10a8dae907cd4763b72` and retain complete logs.
3. Complete two-account tenant-isolation and authorization tests for authenticated RPCs, plus direct anonymous tests for the ten public RPCs and public-site asset boundaries.
4. Review the full definitions and grants of all 46 privileged functions whenever any body or grant changes; static catalog review confirms fixed empty search paths, but runtime exploit-resistance is not yet proven.
5. Recheck leaked-password protection against current plan/feature availability and keep the Free-plan limitation documented if unchanged.
6. Complete authenticated browser journeys and physical-device mobile/desktop acceptance for create, edit, save, reopen, preview, publish, enquiries and Gym Manager.
7. Re-verify Render environment groups, Auth/OAuth redirects, backup/PITR and an actual restore rehearsal.
8. Complete authorized Test Mode payment, webhook, duplicate-event, recovery/reconciliation and refund acceptance. Keep Live billing disabled until an authorized adult merchant has approved merchant identity, policies and support details.

## Change boundaries

- `main` was not modified.
- No Render deployment was triggered.
- No GitHub Actions workflow was run.
- No hosted Supabase migration, SQL DDL, privilege, setting or customer-data change was made.
- No payment or refund was created.
