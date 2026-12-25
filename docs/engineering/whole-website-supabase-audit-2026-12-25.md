# Whole-website and Supabase audit — refreshed 2026-12-25

## Scope and exact revision

- Repository: `bhavishyacodz-main/Bring-My-Web`
- Branch: `work/unified-studio-replacement`
- Source revision inspected: `259f356a5afea115f885db71a5dc92b9784f9023`
- Tree inventory: 820 entries; 21 App Router pages; 29 API route files; 105 test/spec files; 144 SQL migrations.
- Supabase project: `noclvtkwkgyxatfjokra` (ACTIVE_HEALTHY; PostgreSQL 17.12.0.010).

This is a broad repository, deployment-configuration and hosted-database metadata audit. It is not a claim that every source line or every customer journey was manually tested in a browser.

## Confirmed corrections in this audit session

- Fixed Gym payment acknowledgement output to use real newline separators instead of literal backslash-n characters.
- Restricted acknowledgement download controls to confirmed/paid payments; cancelled records no longer show a misleading receipt action.
- Added regression assertions for paid/pending/cancelled acknowledgement states and readable line separation.
- Corrected two stale test expectations: the setup checklist's actual visible heading and the editor validation button's CSS selector.

These source changes are committed on the target branch. The full local test suite has not yet been executed against the resulting head.

## Hosted migration parity

- Repository migration files: 144.
- Hosted migration records: 144.
- Source migrations missing from hosted history: 0.
- Hosted-only migration versions: 0.
- Exact version/name parity: no mismatch found.

The prior audit's 14-migration drift finding is superseded by this current read-only comparison. Do not re-apply those migrations.

## Current hosted Supabase findings

### Security advisor

- 10 anonymous-callable SECURITY DEFINER RPC warnings.
- 46 authenticated-callable SECURITY DEFINER RPC warnings.
- Leaked-password protection is disabled.
- 17 RLS-enabled tables have no policies.

The 17 no-policy tables were individually checked for direct table privileges: the `anon` and `authenticated` roles have no SELECT, INSERT, UPDATE or DELETE privileges on those tables. The advisor warnings therefore require careful function-by-function and schema-by-schema review; they are not grounds for blanket policy creation or mass revocation.

The 10 anonymous-callable RPCs include intended public-site, sitemap, Gym profile/plan/registration and public-enquiry operations. Their public predicates and fixed search paths still warrant function-level review. Authenticated-callable privileged RPCs similarly need owner/tenant predicate review. No blanket permission changes were made.

### Performance advisor

- Two unindexed foreign keys:
  - `gym_communication_logs.member_id`
  - `gym_payment_request_keys.owner_id`
- 28 unused-index notices.

Catalog inspection confirmed the two missing leading-column indexes. The existing composite indexes do not cover these foreign keys because the referenced columns are not leading index columns. Add the two indexes through a reviewed source migration, test it against a disposable database, then apply it only after backup/restore readiness is verified.

Do not drop the 28 unused indexes solely from advisor output. Usage statistics and production query plans must be considered, particularly for billing, reconciliation, publication and tenant isolation.

### Health

The current health issue query returned no findings.

## Hosting and release state

- Render service `Bring-My-Web` points at `work/unified-studio-replacement`, with auto-deploy disabled.
- Its latest listed live deployment remains commit `a0c1214f60962cdbde1a3774307112f47e7d892a` from 2026-12-20.
- Its newer listed failed builds are older commits from 2026-12-21; they do not establish that the current branch head fails to build.
- `bringmyweb-unified-staging` auto-deploy is also disabled; its latest listed live deployment remains `3705294ecd0c6265a04a24d7869056206b30f3ad` from 2026-12-22.
- Direct page retrieval through the available browser fetch was unavailable; no current live browser/mobile acceptance is claimed.
- GitHub combined status for the inspected branch head returned no status checks.

## Remaining work before release

1. Add and verify the two missing FK indexes in a new reviewed migration. Use the project's local Supabase migration workflow and disposable database; do not edit hosted schema directly as a substitute.
2. Run `npm run check:all` at the exact current branch head and retain the full logs. No pass is claimed yet.
3. Run fresh full-migration PostgreSQL/RLS replay and the Gym payment, reminder, membership snapshot and monthly-financial contracts.
4. Complete two-account tenant-isolation and authorization tests, including direct RPC calls and public-site asset boundaries.
5. Verify leaked-password protection availability/configuration and complete the privileged RPC review without breaking intended public endpoints.
6. Complete local authenticated/browser journeys and physical-device mobile/desktop acceptance for create, edit, save, reopen, preview, publish, enquiries and Gym Manager.
7. Verify Render environment groups, Auth/OAuth redirects, backup/PITR and an actual restore rehearsal.
8. Complete authorized Test Mode payment, webhook, duplicate-event, recovery/reconciliation and refund acceptance. Keep Live billing disabled until an authorized adult merchant has approved merchant identity, policies and support details.

## Change boundaries

- `main` was not modified.
- No Render deployment was triggered.
- No GitHub Actions workflow was run.
- No hosted Supabase migration, SQL DDL, privilege, setting or customer-data change was made.
- No payment or refund was created.
