# BringMyWeb — Supabase security and migration audit

**Audit date:** 2026-12-22  
**Repository branch:** \`work/unified-studio-replacement\`  
**Supabase project:** BringMyWeb Clean Slate (\`ap-south-1\`, PostgreSQL 17.12)  
**Method:** read-only inspection through the connected GitHub and Supabase integrations. No hosted database writes were performed.

## Migration parity

The repository contains 81 SQL migration files and the connected database reports 81 applied migration entries. Matching the migration name independently of its timestamp prefix resolves the one ledger naming difference. The latest applied migration is the revocation of direct client execution on \`public.is_public_site_asset(uuid, uuid)\`.

No unapplied repository migration or database-only migration was found in this comparison.

## Table access and RLS

All 19 inspected ordinary tables in the \`public\` schema have row-level security enabled.

- No \`anon\` table privileges were found on customer, billing, entitlement, publication, enquiry, profile or site-asset tables.
- Anonymous reads are granted on \`commercial_plan_catalog\` only.
- Internal tables without policies (including payment attempts/captures, refund events, plan versions, customer offers, owner audit logs, publication overrides and template registries) have no direct \`anon\` or \`authenticated\` table privileges in the inspected grant matrix.
- Authenticated direct access is limited to the intended customer-facing reads and profile operations, with RLS enabled.

RLS being enabled is not by itself proof of cross-customer isolation. A two-independent-user integration test remains necessary to verify the effective policy behavior end-to-end.

## SECURITY DEFINER review

The Supabase advisor reports:
- 5 anonymous-executable SECURITY DEFINER functions.
- 24 authenticated-executable SECURITY DEFINER functions.
- 0 critical advisor findings in the retrieved critical-severity report.

The five anonymous-executable functions correspond to intentional public-site behavior:
- \`get_public_site_snapshot\` only returns the current publication when publication entitlement is active, deletion is not pending, and the snapshot checksum matches.
- \`get_public_site_asset\` delegates asset visibility to the internal publication-asset predicate.
- \`is_public_site_media_object\` is the public Storage-object visibility predicate.
- \`get_rental_resource_photos\` requires an active rental access record and an eligible public site snapshot.
- \`submit_public_site_enquiry\` accepts enquiries only for an entitled published SkillBridge site, validates consent and contact fields, uses a site row lock, and applies per-site/per-email hourly limits.

The inspected functions set an empty \`search_path\`. The internal helper \`is_public_site_asset\` has a repository migration revoking direct execution by PUBLIC, anon and authenticated; the applied migration ledger contains that migration. The public endpoints above should not be blanket-revoked: doing so would break intended public website behavior. Their authorization predicates and rate-limiting behavior still need integration tests.

The authenticated-executable warnings are not automatically vulnerabilities: several are intended authenticated RPCs for customer-owned site, publication, asset and billing operations. The inspected examples use \`auth.uid()\`, ownership predicates, and row locks where state mutation requires them. A full per-function threat-model review and adversarial two-account tests are still outstanding; do not silence these warnings by revoking all authenticated RPC execution.

## Remaining platform verification

- The organization subscription reports the Free tier.
- The project is currently \`ACTIVE_HEALTHY\`.
- The available project metadata and SQL/advisor interfaces did not provide verifiable backup/PITR configuration or a restore rehearsal. Those controls remain **unverified**, not passed.
- No hosted migration, DDL, data mutation, deployment or GitHub Actions run was triggered by this audit.

## Release gate

Before calling the database launch-ready, complete:
1. A two-user isolation test across sites, drafts, assets, publications, enquiries and billing records.
2. Anonymous-publication tests for unentitled, deleted, unpublished and valid published sites.
3. Rate-limit and abuse tests for the public enquiry endpoint.
4. A documented backup and restore plan appropriate to the project's subscription tier, followed by a restore rehearsal.
5. A full \`npm run check:all\` and browser-level publication/crop tests from a runnable checkout.
