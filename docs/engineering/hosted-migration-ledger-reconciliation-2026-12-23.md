# Hosted migration ledger reconciliation — 2026-12-23

Project: `noclvtkwkgyxatfjokra`  
Branch: `work/unified-studio-replacement`

## Verified state

- Latest read-only comparison: 126 SQL migration files in the branch and 119 migration entries in the hosted database.
- Three new paused-template migrations are aligned to the exact hosted versions:
  - `20261223153236_gate_public_reads_for_paused_templates.sql`
  - `20261223153258_gate_public_writes_for_paused_templates.sql`
  - `20261223153319_gate_paused_template_public_sitemap.sql`
- The old future-dated filenames for the first two migrations were removed.
- The paused-template PGlite regression script now references the aligned filenames and is included in `scripts/check-all.mjs`.

## Remaining migration-history differences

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

Five source migrations have no matching hosted version or same-name hosted record. Four are already superseded in the live schema: BioStudio public enquiries, optional Gym profile email, the older Gym reminder resend update, and the old billing-order return-contract migration. Do not reapply these older definitions over newer hosted functions.

The fifth is `20261223153400_restore_free_account_draft_cap_six.sql`. The hosted `remove_free_draft_cap` migration is applied and the live function currently has no six-draft restriction. The branch now contains a forward migration to restore the documented six-draft policy. **It has not been applied to Supabase.** Applying it would reverse the previously applied removal, so it requires an explicit commercial-policy decision. Do not apply it automatically.

## Important safety decision

Do not run `supabase db push` against the hosted project until the remaining version drift has been reconciled. Several pending source files redefine functions or constraints, and blindly applying them could overwrite newer hosted implementations. Do not mark all pending versions applied or rename them in bulk without comparing each SQL definition and its dependencies.

The available connected Supabase tools can inspect and apply migrations but do not expose the CLI's migration-repair operation. This is a migration-history/tooling limitation, not a reason to upgrade the Supabase plan.

## Test gate

The paused-template PGlite contract has been added to the consolidated runner. Run `npm run check:all` from the Termux checkout after pulling the latest branch. Browser acceptance and disposable local Supabase integration remain separate checks; do not use the hosted production database as a test database.
