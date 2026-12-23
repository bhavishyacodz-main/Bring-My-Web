# Hosted migration ledger reconciliation — 2026-12-23 (updated)

Project: `noclvtkwkgyxatfjokra`  
Branch: `work/unified-studio-replacement`

## Current live verification

Read-only checks against the connected hosted project on 2026-12-23 confirm:

- 121 migration-history entries.
- Zero duplicate migration version numbers in the live ledger.
- `public.billing_commercial_schema_status()` returns `true`.
- BioStudio, SkillBridge Education and Gym Membership Manager are published.
- RentAnything remains unpublished.
- Active commercial plans: BioStudio 5, SkillBridge 5, Gym 3; RentAnything 0 active.
- The live `create_site_draft_idempotent` function enforces the six-draft free-account limit (`v_draft_count >= 6`).

No hosted schema, migration-history or customer-data changes were made during this cleanup audit.

## Reconciled migration entries

The following later migrations are present in both the current branch and the live migration ledger:

- `20261223151756_reconcile_gym_reminder_rpc` — the replacement for the invalid hour-24 reminder migration.
- `20261223154151_restore_free_account_draft_cap_six` — restores the documented six-draft limit and is applied.
- `20261223154217_gym_profile_optional_email` — applied.

The previous report's `20261223153400_restore_free_account_draft_cap_six` filename is stale; the current source and applied ledger use `20261223154151`.

The following earlier filenames are not present in the current branch:

- `20261223240000_gym_reminder_resend_timestamp.sql`
- `20261224000200_reconcile_gym_reminder_rpc.sql`
- `20261224000200_remove_free_draft_cap.sql`

The conflicting 20261224000200 pair and the hour-24 filename therefore do not represent current branch files. The replacement reminder migration is already applied. The live ledger has no duplicate version numbers.

Two Razorpay retry migration files, `20261222152036_reuse_razorpay_order_for_safe_retry.sql` and `20261222152105_reuse_razorpay_order_for_safe_retry.sql`, have identical contents but distinct versions. Both versions are present in the hosted ledger. Preserve both historical files; do not delete or rewrite an applied migration merely to remove duplicate SQL content.

## Remaining historical timestamp drift

Ten source migrations have the same logical name as a hosted migration but a different timestamp:

- `revoke_public_site_asset_helper_client_execute`: source `20261222160127`, hosted `20261222161430`.
- `block_draft_writes_during_site_deletion`: source `20261222162700`, hosted `20261222163554`.
- `fix_gym_phone_normalization`: source `20261223080000`, hosted `20261223094000`.
- `paid_site_auto_publication`: source `20261223150000`, hosted `20261223062742`.
- `billing_attempt_reconciliation_cadence`: source `20261223170000`, hosted `20261223065502`.
- `atomic_paid_site_publication`: source `20261223180000`, hosted `20261223065509`.
- `generic_commercial_entitlement_contract`: source `20261223190000`, hosted `20261223065516`.
- `idempotent_publication_retries`: source `20261223200000`, hosted `20261223065822`.
- `align_gym_commercial_enquiry_constraints`: source `20261223210000`, hosted `20261223090537`.
- `gym_complete_expiry_and_financial_overviews`: source `20261223220000`, hosted `20261223090540`.

These are historical version-label differences, not proof that the live schema is missing the changes. Do not bulk-rename, mark versions applied, or re-run their SQL over the hosted database. The live commercial readiness check and critical function definitions were verified separately. A future migration-ledger repair should use a supported Supabase CLI migration-repair workflow after a per-migration source/schema comparison; the connected Supabase tools do not expose that repair operation.

## Safety and test gate

- Preserve all applied migration files and their exact contents.
- Keep the duplicate-content Razorpay migration pair because both versions are applied.
- Do not use the hosted project as a disposable integration-test database.
- The permanent `npm run check:dead-code` command now checks local import targets, migration timestamp validity, duplicate migration versions, duplicate source content, and production dependency references. It also emits review-only candidates for unreferenced files/exports; these candidates require human review because framework routes, dynamic imports and runtime lookups can be false positives.
- Run `npm run check:all` from the Termux checkout after pulling the branch. This remains necessary because the GitHub connector cannot execute the repository's local Node/Vitest/PGlite/Next build suite.
