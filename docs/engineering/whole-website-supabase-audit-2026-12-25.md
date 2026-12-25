# Whole-website and Supabase audit — refreshed 2026-12-25

## Exact revision and scope

- Repository: `bhavishyacodz-main/Bring-My-Web`
- Branch: `work/unified-studio-replacement`
- Inspected source HEAD: `4203253bc3ed6239a7c687830004185c62a49ff8`
- Branch comparison: 5,685 commits ahead of `main`, zero behind. `main` was not modified.
- Repository migration inventory: 163 SQL migration files.
- Supabase project: `noclvtkwkgyxatfjokra`, PostgreSQL 17.12.
- Hosted migration ledger: 144 versions; latest `20261225145000`.

This report records a fresh repository inventory, selected application and migration source inspection, read-only hosted catalog queries, and current Supabase Advisor output. It does not claim full source review, runtime acceptance, or launch readiness.

## Work completed in this continuation

- Added the four existing Gym PostgreSQL contracts to `check:all` after finding they were present in `test:postgres` but absent from the consolidated runner.
- Scanned PostgreSQL test fixtures for migration-file references and fixed a stale My Sites unread-count migration filename that would have caused `readFileSync` to fail before its test assertions.
- Verified every command path in `test:postgres` exists in the repository, and all five new PostgreSQL contracts are wired into both runners.
- Added a source-only migration for `gym_payment_request_keys(owner_id)`, the second FK index reported missing by Supabase Advisor.
- Added a PGlite contract for the owner FK index and included it in both `check:all` and `test:postgres`.
- Added a tenant-composite foreign key for Gym communication history with deferred `NO ACTION` deletion semantics. It rejects cross-tenant member references and prevents member deletion from erasing communication history, while allowing site deletion to cascade both rows in one transaction.
- Added a PGlite contract for cross-tenant rejection, member-history retention, and site-deletion cascade; included it in both consolidated runners. The contract also checks the communication member-FK index migration.
- Reviewed live references to the `private` schema: the public functions that reference it are `SECURITY DEFINER` with fixed empty `search_path`. Added a source migration revoking `USAGE` from `anon` and `authenticated`, plus a PGlite contract proving a reviewed definer RPC can still call its private helper.
- Made Gym communication-log timestamps database-owned in `20261225180000_gym_registration_durable_limits_and_communication_guards.sql`. The trigger overwrites any supplied `recorded_at` with `clock_timestamp()`.
- Removed the client-generated `recorded_at` field from the Gym API insert. The database is now the source of truth for the history timestamp.
- Added a PGlite contract for the actual communication-trigger function body. It checks server timestamp replacement, promotional consent, and payment-reminder eligibility.
- Strengthened the source-only Gym tenant identity migration: explicitly revoke column-level updates to `gym_profiles.site_id` and `gym_profiles.owner_id`; make profile `id` immutable; generate profile `created_at` on insert; and revoke direct authenticated updates to `profiles.created_at`.
- Added a PGlite contract for immutable profile identity and server-generated creation time. It preserves the existing same-ID profile upsert behavior.
- Added the profile and communication contracts to both consolidated and PostgreSQL test runners.

These are source changes only. The tests were not executed in this connected session; no test pass is claimed.

## Migration parity — unresolved and release-blocking

The current exact comparison is:

| Measure | Count |
|---|---:|
| Source migration files | 163 |
| Hosted migration records | 144 |
| Source versions absent from hosted history | 19 |
| Hosted-only versions | 0 |

The 19 source versions absent from the hosted ledger are:

1. `20261225150000_gym_communication_log_member_fk_index`
2. `20261225160000_site_enquiry_workflow_and_idempotent_intake`
3. `20261225160800_my_sites_unread_counts`
4. `20261225161000_billing_centre_history_contract`
5. `20261225161100_my_sites_unread_counts_include_zero`
6. `20261225163000_idempotent_refund_request_recovery`
7. `20261225170000_refund_exception_and_review_policy`
8. `20261225180000_gym_registration_durable_limits_and_communication_guards`
9. `20261225181000_gym_pending_payment_preview_amount_guard`
10. `20261225182000_gym_tenant_identity_and_history_protection`
11. `20261225183000_gym_public_complimentary_access_alignment`
12. `20261225184000_gym_atomic_member_consent_update`
13. `20261225185000_gym_payment_search_ids`
14. `20261225185100_my_sites_site_rename`
15. `20261225185500_gym_optional_member_contact_fields`
16. `20261225186000_gym_public_optional_registration_fields`
17. `20261225187000_gym_owner_write_access_source_parity`
18. `20261225188000_gym_payment_request_keys_owner_fk_index`
19. `20261225189000_gym_communication_history_tenant_fk`

A missing migration record does not prove that none of its SQL effects were manually introduced. The live catalog was therefore checked for selected expected objects:

- `site_enquiries` does not have the workflow/idempotency columns introduced by the source migration.
- `billing_orders` does not have the site-name snapshot columns introduced by the billing history migration.
- `get_site_enquiry_summary`, `rename_site`, `gym_update_member`, and `gym_payment_search_ids` were not found in the live function catalog.
- The live catalog does contain `get_my_sites_overview`, `gym_owner_write_allowed`, the two- and three-argument refund request functions, and the refund review function. Their live bodies must be compared with the source migration versions before deciding whether any migration is safe to replay.
- The live `gym_communication_logs_member_id_fkey` remains a single-column FK to `gym_members(id)` with `ON DELETE CASCADE`; it does not enforce the full `(member_id, site_id, owner_id)` tenant tuple. Source migration `20261225189000_gym_communication_history_tenant_fk.sql` now adds a preflight, composite FK and deferred history-retention behavior, but it is not applied to hosted Supabase.

Do not mark migrations as applied merely to equalize counts. Do not replay the 19 missing versions against production as a batch. First reconcile exact live definitions, dependency order, existing data constraints, migration checksums, and idempotency in a disposable PostgreSQL/Supabase database.

## Fresh hosted Supabase catalog and Advisor

- Public application tables: 31; RLS enabled on all 31.
- RLS-enabled tables without policies: 11 in `public` plus 6 in `rental` (17 Advisor notices). These are not automatically vulnerabilities. The previous direct-privilege audit found no direct `anon` or `authenticated` table privileges on those no-policy tables; do not add broad policies just to silence the INFO notice.
- Private schema: one table, `private.gym_registration_rate_secret`, has RLS disabled. Direct table SELECT/INSERT privileges for `anon` and `authenticated` are false, but both roles currently have schema `USAGE`. Source migration `20261225182000_gym_tenant_identity_and_history_protection.sql` now revokes schema `USAGE` from client roles after a catalog review found the public functions referencing private objects are `SECURITY DEFINER` with fixed empty `search_path`. A PGlite contract covers namespace isolation and definer-helper continuity. This is still source-only and needs isolated replay.
- SECURITY DEFINER warnings: 10 functions executable by `anon`; 46 executable by `authenticated`. Public site reads, public Gym registration and public enquiries have deliberate anonymous use cases. Do not blanket-revoke these functions. The function-by-function authorization contract and two-account tests remain required.
- The previously inspected SECURITY DEFINER functions have fixed empty `search_path` settings. Recheck changed function bodies and grants when replaying migrations.
- Unindexed FK notices: `gym_communication_logs(member_id)` and `gym_payment_request_keys(owner_id)`. Source migrations/tests now cover both indexes, but neither source migration has been applied to hosted Supabase.
- 25 unused-index INFO candidates remain. No indexes were dropped; low observed use is not sufficient evidence that an index is unnecessary.
- Leaked-password protection remains disabled. The prior security review records that native protection is unavailable on this project's Free plan. Recheck plan availability before release; do not claim it is enabled.
- The current issue response reports the security, performance and health checks as completed. The Health category has no reported finding in this response.

## Remaining database and application risks

1. The 19-version migration gap must be reconciled and replayed in an isolated database.
2. The current live Gym communication log FK permits a member deletion to cascade-delete communication history. A reviewed source migration now provides the composite tenant FK and deferred retention behavior; it still needs isolated replay and live-data preflight before deployment.
3. The source-only communication trigger now owns timestamps, but the live database has not received it. Authenticated callers still have direct INSERT grants on communication fields in the live catalog.
4. The source-only profile and Gym identity hardening has not been applied. Live column privileges still include authenticated UPDATE on `gym_profiles.owner_id`, `gym_profiles.site_id`, and `profiles.created_at`; `profiles.id` also has UPDATE privilege. The new profile trigger prevents an actual ID change once replayed.
5. The source migration now revokes private-schema `USAGE` from client roles; verify the migration and definer-helper continuity in isolated replay before applying.
6. Two-account tenant isolation, anonymous public RPC output boundaries, consent race conditions, duplicate payment/webhook behavior, refund recovery, and concurrent writes need runtime acceptance.
7. Backup/PITR settings and an actual isolated restore rehearsal remain unverified.
8. Auth Before User Created hook activation, Google OAuth credentials/redirects, browser acceptance, and physical-device mobile acceptance remain external gates.
9. Razorpay Test Mode success, interrupted checkout, duplicate webhook, delayed reconciliation, publication retry and refund journeys remain unverified. Live Mode must remain disabled until an authorized adult merchant has approved merchant identity, policies and support details.

## Change boundaries

- No hosted Supabase migration, SQL DDL, privilege, Auth setting or customer-data change was made.
- No deployment or GitHub Actions run was triggered.
- No payment or refund was created.
- `main` was not modified.
- No claim of zero errors, complete database parity, or launch readiness is made.
