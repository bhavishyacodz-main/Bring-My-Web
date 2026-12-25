# Whole-website and Supabase audit — refreshed 2026-12-25

## Scope and exact revision

- Repository: `bhavishyacodz-main/Bring-My-Web`
- Branch: `work/unified-studio-replacement`
- Latest source revision inspected: `c391bc55331427aff8357262044571bca390e442`
- Tree inventory: 820 entries; 21 App Router pages; 29 API route files; 105 test/spec files; 144 SQL migrations.
- Supabase project: `noclvtkwkgyxatfjokra` (ACTIVE_HEALTHY; PostgreSQL 17.12.0.010).

This is a repository inventory, targeted source review, deployment-configuration review and hosted-database metadata/catalog audit. It is not proof that every source line or customer journey was manually tested in a browser.

## Confirmed application corrections

- Gym payment acknowledgement output uses real newline separators.
- Acknowledgement download controls are limited to confirmed/paid payments; cancelled records do not show a misleading receipt action.
- Regression assertions cover paid/pending/cancelled acknowledgement states and readable line separation.
- Two stale test expectations were corrected: the setup checklist's visible heading and the editor validation button selector.
- Latest commit `c391bc5` closes the member-registration form after a successful registration.

The full local `npm run check:all` suite has not been executed against this exact HEAD in this audit. No test pass is claimed.

## Hosted migration parity

- Repository migration files: 144.
- Hosted migration records: 144.
- Source migrations missing from hosted history: 0.
- Hosted-only migration versions: 0.
- Exact version/name parity: no mismatch found, including the latest three migrations ending at `20261225145000_customer_template_availability`.

Do not re-apply already recorded migrations.

## Current hosted Supabase findings

### Security

The current Supabase security issue check reports:
- 10 anonymous-callable `SECURITY DEFINER` RPC warnings.
- 46 authenticated-callable `SECURITY DEFINER` RPC warnings.
- Leaked-password protection disabled.

A fresh read-only catalog query found 11 RLS-enabled public tables with no policies. For every one of those 11 tables, direct SELECT/INSERT/UPDATE/DELETE privileges were false for both `anon` and `authenticated`. This is not evidence of direct table exposure, but each table and its privileged function access still needs a deliberate review.

The anonymous RPC warnings include public-site, sitemap, Gym profile/plan/registration and public-enquiry functions. Review each function's predicates, fixed `search_path`, and data returned. Review authenticated privileged RPCs for owner/tenant checks. Do not blanket-revoke or add blanket policies: public workflows intentionally need some anonymous access.

### Performance and health

- Current Supabase issue checks returned no performance or health findings.
- An independent read-only PostgreSQL catalog query nevertheless found one foreign key without a valid leading-column index: `public.gym_communication_logs(member_id)`.
- The former `gym_payment_request_keys(owner_id)` finding is no longer present in the current catalog result.
- The index advisor and catalog result disagree for the remaining FK; verify with a query plan and migration replay before changing schema.

No hosted DDL was applied. Add the missing index through a reviewed source migration, validate it against a disposable database, and only then consider applying it after backup/restore readiness is verified.

## Hosting and release state

The prior hosting inventory found Render auto-deploy disabled for both the main and staging services, with deployed commits behind the source branch. No new deployment was triggered in this re-audit. Current live browser/mobile acceptance has not been established. GitHub combined status for HEAD `c391bc5` returned no status checks.

## Remaining work before release

1. Add and verify the `gym_communication_logs(member_id)` index in a reviewed source migration using a disposable PostgreSQL/Supabase environment.
2. Run `npm run check:all` at exact HEAD `c391bc55331427aff8357262044571bca390e442` and retain the complete logs.
3. Run full-migration PostgreSQL/RLS replay and Gym payment, reminder, membership snapshot, communication-consent and monthly-financial contracts.
4. Complete two-account tenant-isolation and authorization tests, including direct RPC calls and public-site asset boundaries.
5. Review the 56 privileged-function warnings individually and verify leaked-password protection availability/configuration without breaking intentional public endpoints.
6. Complete authenticated browser journeys and physical-device mobile/desktop acceptance for create, edit, save, reopen, preview, publish, enquiries and Gym Manager.
7. Re-verify Render environment groups, Auth/OAuth redirects, backup/PITR and an actual restore rehearsal.
8. Complete authorized Test Mode payment, webhook, duplicate-event, recovery/reconciliation and refund acceptance. Keep Live billing disabled until an authorized adult merchant has approved merchant identity, policies and support details.

## Change boundaries

- `main` was not modified.
- No Render deployment was triggered.
- No GitHub Actions workflow was run.
- No hosted Supabase migration, SQL DDL, privilege, setting or customer-data change was made.
- No payment or refund was created.
