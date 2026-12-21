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

Backup configuration cannot be proven from application source. The Supabase project owner must verify the plan's actual backup/PITR entitlement and settings in the Supabase dashboard.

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
