# Whole-website and Supabase audit — 2026-12-25

## Scope and limits

- Repository: `bhavishyacodz-main/Bring-My-Web`
- Branch: `work/unified-studio-replacement`
- Branch HEAD at audit time: `4bd0fd35aecdc7be8575c2ce37316ff451d22105`
- Supabase production project selected by ADR 0002 and the 2026-12-24 report: `noclvtkwkgyxatfjokra` (PostgreSQL 17.12.0.010, ACTIVE_HEALTHY).
- Source inventory: 659 tracked files, 20 application pages and 29 API route files. This is an inventory and broad source review, not a claim that every file was manually reviewed line by line.
- Existing site-wide source audit: `docs/engineering/site-wide-quality-audit-2026-12-24.md`.

No GitHub Actions, deployments, hosted SQL, migrations, Supabase settings changes, payment transactions, or customer-data mutations were performed.

## Release-blocking source/database drift

The current branch contains 140 SQL migration files. The selected hosted project records 126 migrations. There are 14 source migrations absent from the hosted migration ledger; no hosted-only migration versions were found.

Pending source migrations:

1. `20261224100000_flexible_manual_gym_reminders.sql`
2. `20261224101000_gym_member_latest_membership_summary.sql`
3. `20261224102000_gym_latest_reminder_metadata_readonly.sql`
4. `20261225120000_gym_exact_membership_manual_reminders.sql`
5. `20261225121000_gym_payment_request_recovery.sql`
6. `20261225122000_gym_immutable_payment_terms_and_period_rpcs.sql`
7. `20261225124000_gym_atomic_manual_reminder_result.sql`
8. `20261225125000_gym_payment_recovery_readonly_after_expiry.sql`
9. `20261225130000_gym_dashboard_bootstrap_consistent_snapshot.sql`
10. `20261225131000_gym_member_phone_trunk_prefix.sql`
11. `20261225132000_gym_membership_term_snapshots.sql`
12. `20261225133000_gym_member_summary_plan_snapshots.sql`
13. `20261225140000_gym_monthly_financial_summary.sql`
14. `20261225141000_gym_template_schema_1_0_2.sql`

This is not merely a ledger discrepancy. The hosted `gym_payments` and `gym_memberships` tables do not yet expose `plan_name_snapshot` or `duration_months_snapshot`; `gym_reminder_logs` does not expose `idempotency_key`; and `gym_payment_request_keys` is absent. The current branch API selects the snapshot columns and calls RPCs introduced or replaced by these migrations, including:

- `gym_latest_reminder_metadata_readonly`
- `gym_member_latest_memberships_readonly`
- `gym_get_payment_request_key`
- `gym_complete_payment_request`
- `gym_preview_payment_period`
- `gym_record_payment_with_period`
- `gym_confirm_payment_with_period`
- `gym_log_manual_reminder`

The branch's `gym_dashboard_bootstrap` and financial-summary contracts are also newer than the hosted versions. Until the 14 migrations are applied to the selected project in the approved release process, the latest Gym dashboard/payment/reminder paths are not database-compatible with that hosted schema. Hosted migrations were deliberately not applied because the standing instruction is read-only.

## Gym template and editor review

- Gym package source schema is version 1.0.2 / document schema 2.
- The eight embedded section schemas in `20261225141000_gym_template_schema_1_0_2.sql` exactly match the eight sections in the package `source-schema.json`.
- Every string field and collection text field in the default Gym document has a corresponding schema property. The Easy Editor reads primitive fields and collection properties from the schema; image alt text is handled through the media picker.
- Public copy such as the hero, service, membership, testimonial, contact, enquiry and footer text is represented by editable document props. Remaining fixed strings are editor guidance or system feedback, not customer copy.
- This confirms source/schema coverage, not a live browser save/reopen test.

## Supabase findings

- Project status: `ACTIVE_HEALTHY`; PostgreSQL 17.12.0.010.
- Health advisor: no findings returned.
- Security advisor: 10 anon-callable and 43 authenticated-callable `SECURITY DEFINER` RPC warnings; 17 RLS-enabled tables without policies; leaked-password protection disabled.
- Performance advisor: 28 unused-index INFO notices. No indexes should be removed solely on this basis because low usage statistics are not sufficient evidence that billing, publication or Gym indexes are unnecessary.
- The 10 anonymous RPCs include public-site snapshot/asset/sitemap, Gym public profile/plans/registration and public enquiry endpoints. Do not blanket-revoke these; review their predicates and fixed search paths function by function.
- Previous security review documented that the no-policy tables had no direct anon/authenticated table grants at that time. A fresh direct privilege comparison was not performed in this read-only pass.
- Storage metadata lists one bucket and one object, but bucket row configuration (visibility, MIME and size policy) was not exposed by the available read-only metadata call.
- No Supabase Edge Functions are deployed; the app's backend routes are Next.js API routes.
- Auth hook activation, OAuth client/redirect settings, backup/PITR configuration and restore rehearsal remain unverified. Leaked-password protection is still reported disabled; the existing project review records this as a Free-plan limitation.

A level-filtered Supabase log query returned no rows tagged error/fatal/critical in the returned result. This is not a substitute for full log review or end-to-end tests.

## Render deployment state

- Render service `Bring-My-Web` is configured to the same repository and `work/unified-studio-replacement` branch, but auto-deploy is disabled.
- Its latest listed live deployment is commit `a0c1214f60962cdbde1a3774307112f47e7d892a` from 2026-12-20, not the current branch HEAD.
- The latest listed failed build on that service used an older `rebuild/clean-slate` commit from 2026-12-21. Its TypeScript errors are historical and do not establish a failure at the current branch tip.
- `bringmyweb-unified-staging` is also configured with auto-deploy disabled; its latest listed live deployment is commit `3705294ecd0c6265a04a24d7869056206b30f3ad` from 2026-12-22.
- Direct environment-variable listing for `Bring-My-Web` exposed only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. The Render tool omits variables supplied by linked environment groups, so service-role, APP_URL and Razorpay/cron configuration cannot be declared missing or present from this result. They remain to be checked in the Render dashboard.
- Current public page retrieval through the available browser fetch was unavailable. No current live browser/mobile acceptance was completed.

## Verification status and remaining gates

- Latest GitHub combined commit status for the branch HEAD returned no status checks.
- `npm run check:all` was not run in this audit session; the local repository checkout/dependencies and browser session were unavailable. Prior user-reported test output does not prove the latest branch tip.
- The existing Gym PGlite dashboard test executes the bootstrap and monthly financial migrations. The broader Gym integration test contains source-level assertions for the newer migration files; the new payment/reminder/snapshot migration family still needs disposable-database execution coverage.
- Required before launch: reconcile and apply the 14 pending migrations only with explicit approval; run the full current-HEAD `npm run check:all`; execute the Gym payment/reminder/snapshot migrations against disposable PostgreSQL/PGlite fixtures; complete two-user isolation tests; verify Auth hook/OAuth and environment-group configuration; verify backups and restore; complete mobile/desktop browser journeys; and complete authorized Test Mode payment/webhook/recovery/refund acceptance.
- Keep Live billing disabled until an authorized adult merchant has approved the merchant identity, policies and support details.

## Change boundaries

- `main` was not modified.
- No deployment or GitHub Actions run was triggered.
- No hosted Supabase SQL, migration, setting, data or privilege was changed.
- No payment was created and no customer record was modified.
