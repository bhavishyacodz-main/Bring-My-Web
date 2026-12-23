# Hosted migration ledger reconciliation — 2026-12-23

Project: `noclvtkwkgyxatfjokra`  
Branch: `work/unified-studio-replacement`

## Verified state

- Hosted Supabase reports 122 migration entries after the paused-template read, write, and sitemap migrations.
- The branch contains 125 migration SQL files.
- Three newly applied migrations have been aligned to their exact hosted versions:
  - `20261223153236_gate_public_reads_for_paused_templates.sql`
  - `20261223153258_gate_public_writes_for_paused_templates.sql`
  - `20261223153319_gate_paused_template_public_sitemap.sql`
- The two superseded future-dated migration filenames were removed.
- The paused-template PGlite regression script now references the aligned filenames and is included in `scripts/check-all.mjs`.

## Remaining source versions not present in the hosted ledger

The following source filenames still do not have an exact version match in the hosted migration ledger:

```
20261222027000_return_offer_id_from_billing_order.sql
20261222160127_revoke_public_site_asset_helper_client_execute.sql
20261222162700_block_draft_writes_during_site_deletion.sql
20261222163000_biostudio_public_enquiries.sql
20261223080000_fix_gym_phone_normalization.sql
20261223120500_gym_profile_optional_email.sql
20261223150000_paid_site_auto_publication.sql
20261223170000_billing_attempt_reconciliation_cadence.sql
20261223180000_atomic_paid_site_publication.sql
20261223190000_generic_commercial_entitlement_contract.sql
20261223200000_idempotent_publication_retries.sql
20261223210000_align_gym_commercial_enquiry_constraints.sql
20261223220000_gym_complete_expiry_and_financial_overviews.sql
20261223235900_gym_reminder_resend_timestamp.sql
```

Read-only checks confirmed that several of these objectives are already represented by other hosted migration versions or by later hosted function definitions. In particular, the internal public-asset predicate is not directly executable by clients; draft writes are guarded during deletion; the billing order return contract excludes `offer_id`; Gym phone normalization and optional email are present; the public enquiry function includes BioStudio; and reminder resend updates the recorded timestamp.

## Important safety decision

Do not run `supabase db push` against the hosted project until the remaining version drift has been reconciled. Some pending source files redefine functions or constraints, and blindly applying them could overwrite newer hosted implementations. Do not mark them all applied or rename them in bulk without comparing each SQL definition and its dependencies.

The remaining work requires a source-to-hosted-definition parity pass and, where appropriate, a carefully ordered migration-ledger repair. The available connected Supabase tools can inspect and apply migrations but do not expose the CLI's migration-repair operation. This is not a reason to upgrade the Supabase plan.

## Test gate

The paused-template PGlite contract has been added to the consolidated runner. Run `npm run check:all` from the Termux checkout after pulling the latest branch. Browser acceptance and disposable local Supabase integration remain separate checks; do not use the hosted production database as a test database.
