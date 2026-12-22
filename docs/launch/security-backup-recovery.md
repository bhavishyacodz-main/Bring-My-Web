# Production security, backup and recovery acceptance

Status: engineering review guide; NOT a production verification certificate.

## Evidence available in the rebuild

- Customer site API routes authenticate with Supabase `auth.getUser()` and check site ownership before serving owner-only site resources.
- Draft writes use an expected revision and return a conflict when the stored revision no longer matches.
- The site media implementation uses a private `site-media` bucket, a same-origin authenticated image route, short-lived signed URLs, owner/site-scoped metadata, bounded uploads and MIME signature checks.
- The disposable PGlite media contract harness applies the site media migrations and asserts that another owner cannot read the asset metadata or Storage object, forged ownership is rejected, and anonymous access is denied.
- The media lifecycle harness checks service-role direct destructive table privileges are absent and exercises publication/media/deletion lifecycle contracts.
- Owner financial actions are documented as requiring Supabase MFA assurance level `aal2`; allowlisting alone is insufficient.

These are source and local-contract observations. They do not prove the hosted Supabase project's deployed schema, live Storage settings, live RLS policies, current owner MFA enrolment, or end-to-end customer isolation.

## Required production Supabase verification

An authorised project owner must verify the exact production project reference before any change. Do not run migrations or SQL against production as part of this checklist.

1. Compare the production migration history with every reviewed migration in `supabase/migrations/`. Record the latest applied migration and any missing migration. Do not apply missing migrations until separately reviewed and approved.
2. Inspect RLS enabled status and policies for every customer-owned table, including profiles, sites, drafts/publications, assets, billing orders/refunds, enquiries, bookings and rental records.
3. Confirm customer policies bind rows to `auth.uid()` and do not trust client-supplied owner IDs.
4. Confirm anonymous users cannot read private drafts, profiles, billing records, private asset metadata, or owner-only operational data.
5. Confirm `site-media` is private, with the expected 3 MiB limit and JPEG/PNG/WebP/AVIF MIME allowlist. Confirm Storage object policies require matching site ownership and metadata.
6. Confirm service-role keys are server-only and no service-role key or Razorpay secret is present in browser bundles, public environment variables, repository history or logs.
7. Verify the configured owner UUID allowlist and test owner MFA at AAL2 using an authorised adult account holder. Do not grant owner access based only on an email address or client claim.
8. Run two-account isolation checks in the intended production environment using approved test accounts and synthetic data: account A must not enumerate, read, edit, publish, delete, or obtain signed media URLs for account B's resources. Do not use real customer data.

Record project reference, migration head, test date, operator, and evidence links in a release report. Redact all tokens, keys, customer data and signed URLs.

## Backup and disaster recovery

Backup configuration cannot be proven from application source. Supabase documents automatic daily database backups for Pro, Team and Enterprise projects (with plan-dependent retention); Free projects need regular off-site logical exports. PITR is an add-on for eligible plans. The project owner must verify the actual plan, current retention and latest successful restore point in **Database → Backups** and **Point in Time**. Database backups do not include Storage objects, so the private `site-media` bucket needs a separate backup/replication strategy.

Before launch, record:
- backup method and provider-documented retention window;
- whether point-in-time recovery is enabled and its retention window;
- database backup schedule and latest successful backup timestamp;
- Storage object backup/replication strategy for the private `site-media` bucket (database backups alone do not prove image recovery);
- recovery point objective (RPO) and recovery time objective (RTO), approved by the operator;
- the named adult recovery owner and escalation contact.

Perform a restore rehearsal into a separate, isolated recovery project. Never restore over production during a rehearsal. Verify restored schema/migration state, customer ownership boundaries, billing reconciliation records, published snapshots, media objects and signed-image access. Record elapsed recovery time and data-loss window. A backup is not accepted until a restore has been demonstrated.

## Incident and recovery sequence

1. Restrict affected access and preserve relevant audit/provider evidence.
2. Identify whether the incident affects Auth, database, Storage, deployment, payment reconciliation or a combination.
3. For database recovery, use the approved Supabase recovery procedure and restore to an isolated target first.
4. Restore Storage objects using the separately verified object backup/replication plan; reconcile object paths with `site_assets`.
5. Validate migration state and run owner-isolation, media-access, publication and billing consistency checks.
6. Obtain operator approval before any production cutover.
7. Record the incident, recovery point, recovery duration and customer communications.

## Current acceptance status

- Source-level owner checks and local media security contracts: present; execution not re-run during this review.
- Hosted Supabase RLS and migration parity: NOT VERIFIED.
- Production two-customer isolation: NOT VERIFIED.
- Production owner AAL2 enrolment: NOT VERIFIED.
- Backup/PITR settings and Storage backup: NOT VERIFIED.
- Restore rehearsal and measured RPO/RTO: NOT VERIFIED.


## Review update — 2026-12-22

### Hosted migration parity

The three previously missing launch-gate migrations were applied to the approved Supabase project `noclvtkwkgyxatfjokra`. Supabase recorded them in its migration history as:

| Repository migration | Hosted migration version | Purpose |
|---|---:|---|
| `20261222039000_pause_rentanything_for_initial_launch.sql` | `20261222082700` | Mark RentAnything unpublished |
| `20261222040000_enforce_paused_template_commercial_gates.sql` | `20261222082704` | Deactivate RentAnything plans and block activation/publication while paused |
| `20261222041000_block_checkout_for_unpublished_templates.sql` | `20261222082709` | Reject new/reused checkout for unpublished templates |

The hosted project is reported `ACTIVE_HEALTHY`. Migration history confirms these three migration records are present. This does not replace post-migration customer-flow testing.

A later repository follow-up added `20261222162700_block_draft_writes_during_site_deletion.sql` after correcting a duplicate migration timestamp. The connected project currently has 81 applied entries while the branch has 82 SQL migration files. This migration remains unapplied pending separate approval; do not treat the database as migration-parity complete.

### SECURITY DEFINER permission review

A live catalog query examined all exposed SECURITY DEFINER functions in the `public` schema. Every reviewed function has an empty fixed search path (`search_path=""`).

- 20 of the 24 functions executable by `authenticated` contain an `auth.uid()` check. The reviewed bodies bind site, asset, order, or deletion operations to the authenticated owner; these grants support the corresponding signed-in application operations and are not removed indiscriminately.
- The remaining authenticated-callable functions overlap with public read APIs. Public snapshot and asset getters only return the currently published, checksum-valid, entitled, non-deletion-pending snapshot or its referenced media. The rental photo getter additionally requires a current public snapshot and active rental access.
- The five `anon`-callable functions are deliberate public surfaces: public snapshot/asset access, public-media policy checks, active rental photo reads, and the SkillBridge public enquiry submission endpoint. The enquiry function checks current publication entitlement, restricts submissions to the SkillBridge template, validates consent and input, and enforces database-side rate limits.
- The storage helper functions return narrowly scoped booleans and check the authenticated user's ownership before authorising private media operations.

The Supabase linter will continue to report SECURITY DEFINER functions exposed to `anon` or `authenticated`. These warnings are not automatically vulnerabilities. Removing grants without replacing the relevant API or Storage-policy call path would break public sites, uploads, deletion, billing or publishing. The reviewed grants were therefore preserved rather than blanket-revoked.

This is a function-level permission/body review, not a formal penetration test. Re-run the linter after future schema changes and review any new SECURITY DEFINER function before granting execution.

### Auth and operational settings still requiring dashboard evidence

- Leaked-password protection remains reported as disabled. Supabase documents this feature as available on Pro plans and above. On an eligible plan, open **Supabase Dashboard → Authentication → Sign In / Providers → Email**, enable **Prevent use of leaked passwords**, save, and rerun the Security Advisor. If the project is on Free, this warning cannot be cleared without a plan change; retain strong minimum password length/character requirements as a fallback. This is a Supabase Auth setting, not a SQL migration, and the connected project-management actions available during this review do not expose an Auth password-security update operation.
- Production owner MFA enrollment at AAL2 is not confirmed.
- Backup/PITR entitlement, retention and latest successful backup timestamp are not exposed by the connected project readout used in this review.
- Storage object backup/replication and an isolated restore rehearsal remain unverified.
- A production two-account isolation test remains outstanding.

Do not mark these operational checks complete based only on this document.
