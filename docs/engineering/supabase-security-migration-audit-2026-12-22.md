# BringMyWeb — Supabase security and migration audit

**Audit date:** 2026-12-22  
**Repository branch:** `work/unified-studio-replacement`  
**Verified connected Supabase project:** `noclvtkwkgyxatfjokra` (PostgreSQL 17.12, `eu-west-2`, `ACTIVE_HEALTHY`)  
**Method:** read-only SQL, migration-history, project-metadata and advisor inspection, plus source review. No customer/payment records were changed.

## Scope correction

An earlier version of this audit labelled its target as “BringMyWeb Clean Slate” in `ap-south-1`. The `Code` Supabase connection lists project `noclvtkwkgyxatfjokra`, in `eu-west-2`, named “bhavishyacodz-main's Project”; this remains the explicitly documented target for this audit. A separate `C001` connection also exposes an active project named “BringMyWeb Clean Slate” (`olemtatwnboxbgoxvgsb`, `ap-south-1`). That second project reports 82 applied migrations, including the draft-deletion guard as version `20261222163101`; it is not the target of the findings below. The existence of both similarly scoped projects is now recorded to prevent an accidental migration against the wrong database. Treat statements in earlier audits that cannot be independently re-established below as unverified for `noclvtkwkgyxatfjokra`.

## Migration parity

- The repository contains 82 SQL migration files under `supabase/migrations/`.
- The connected rebuild database reports 82 applied migration entries after applying the pending migration on 2026-12-22.
- The last source migration, `20261222160127_revoke_public_site_asset_helper_client_execute.sql`, was applied as hosted migration version `20261222161430`; this is a migration-ledger timestamp difference, not an extra repository migration.
- The formerly pending source migration `20261222162700_block_draft_writes_during_site_deletion.sql` was applied to `noclvtkwkgyxatfjokra` as hosted migration version `20261222163554`.
- Post-apply verification confirmed the replacement `save_site_draft` function checks pending site deletion and reserved media, permits `authenticated` execution, and denies `anon` execution.
- Read-only privilege checks confirm `anon` and `authenticated` cannot execute `public.is_public_site_asset(uuid, uuid)`.
- The approved public RPCs `public.get_public_site_asset(uuid, uuid)` and `public.get_public_site_snapshot(uuid)` remain executable by `anon`.
- No customer/payment records were modified during this follow-up.

## Table access and RLS

The current read-only query found 9 public RLS-enabled tables without policies.

- None of those 9 tables grants direct `SELECT` to `anon`.
- None grants direct `SELECT` to `authenticated`.
- 6 grant direct `SELECT` to `service_role`; the remaining 3 are not directly selectable by that role through ordinary table grants in the inspected privilege check.
- This is a grant check, not a complete proof of cross-customer isolation. A two-independent-user integration test remains necessary across sites, drafts, assets, publications, enquiries and billing records.

## SECURITY DEFINER review

A current read-only query of public-schema functions found 68 `SECURITY DEFINER` functions:

- 5 are executable by `anon`.
- 24 are executable by `authenticated`.
- 18 are executable by `service_role`.

The anonymous entry points and authenticated RPCs must be reviewed function by function. Do not revoke all execute grants: public website snapshot/asset/media/enquiry paths and authenticated customer-owned site, draft, publication, asset and billing workflows intentionally use privileged RPCs. The internal asset predicate is not a public endpoint and its direct client execution has been revoked.

The current advisor still reports leaked-password protection disabled. This remains a dashboard-level Auth setting that was not changed. Enable it in Supabase Dashboard → Authentication → Settings → Password Security, then rerun the security advisor. The available connector did not expose a supported Auth-setting mutation.

## Performance and platform verification

- The performance advisor reports 22 unused-index notices. Do not drop indexes solely from this notice: the rebuild database has limited workload history and several indexes may serve infrequent but important billing, publication, or rental queries.
- The connected project is `ACTIVE_HEALTHY`.
- Backup/PITR configuration and a restore rehearsal could not be verified through the available project metadata and SQL/advisor interfaces. Those controls remain **unverified**, not passed.
- A full local `npm run check:all`, browser-level publication/crop tests, and adversarial two-account integration tests have not been run at the current branch tip. The connected Razorpay account returned no orders or payments in the latest read-only check; the available Razorpay connector exposes retrieval tools only, not order creation or checkout simulation.

## Release gate

Before calling the database launch-ready, complete:

1. Enable leaked-password protection and re-check the advisor.
2. Complete function-by-function threat-model review of the 5 anon- and 24 authenticated-executable public-schema SECURITY DEFINER functions.
3. Run two-user isolation tests across sites, drafts, assets, publications, enquiries and billing records.
4. Run anonymous-publication tests for unentitled, deleted, unpublished and valid published sites.
5. Run rate-limit and abuse tests for the public enquiry endpoint.
6. Verify backup/PITR settings for the correct subscription tier and perform a restore rehearsal.
7. Run the full `npm run check:all` and browser-level publication/crop tests from a runnable checkout.
8. Complete a real Razorpay Test Mode checkout and webhook/reconciliation cycle using the application's configured Test credentials; no Live payment should be attempted.
