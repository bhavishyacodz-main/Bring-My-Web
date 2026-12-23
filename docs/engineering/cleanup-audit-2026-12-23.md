# BringMyWeb branch cleanup — 2026-12-23

Repository: `bhavishyacodz-main/Bring-My-Web`  
Branch: `work/unified-studio-replacement`  
Supabase project: `noclvtkwkgyxatfjokra`

## Completed GitHub changes

- Removed all 35 legacy source-file candidates from the static audit. Each path was checked after deletion and is absent from the branch.
- Preserved the active BioStudio editor modules, SkillBridge editor tools, current template packages, native/carousel part-library data, and `ActualLayoutCover.jsx`.
- Removed the disconnected old Supabase draft adapter and broken imported-website editor UI.
- Removed the old disconnected privacy/inbox UI and styles without changing active enquiry routes, consent validation, database policies or security functions.
- Removed superseded BioStudio and SkillBridge package renderers/schemas/styles while preserving their current `src/features/templates/packages/*/v1` packages.
- Removed unreferenced exports from existing modules: `bioRecoveryScope`, `resolveProfessionalLayout`, `creativeThemeVariables`, `createDraftService`, `createCarouselSection`, `createUniversalFormSection`, `insertUniversalFormBeforeFooter`, `BIO_PACKAGE`, and `addSiteSection`.
- Consolidated the two identical WhatsApp helpers into `src/lib/whatsapp-link.js`, updated both callers and added focused unit coverage.
- Removed the obsolete hard-coded pricing catalogue and its tests. Added exact BioStudio and SkillBridge price assertions to the full-migration PGlite billing contract, which also covers Gym's current 30/90/180-day prices.
- Removed the disconnected JavaScript Gym membership date helper after adding database-function coverage for January month-end, leap-year month-end, three-month expiry and next-day renewals.
- Split the unpublished RentAnything preview renderer and storefront into SSR-enabled dynamic chunks. The published launch template renderers remain statically available for their normal rendering path.
- Updated the README to include Gym Membership Manager and clarify the customer editor versus development preview.
- Added `npm run check:dead-code` and included it in `npm run check:all`. Removed a duplicated paused-template PostgreSQL test entry from the consolidated runner.

## Current Supabase verification

- 125 migration-history entries; zero duplicate version numbers. A full comparison against this branch found 123 migration files, 123 hosted versions, and no missing version in either direction.
- `public.billing_commercial_schema_status()` returned `true`.
- BioStudio, SkillBridge Education and Gym Membership Manager are published.
- RentAnything is unpublished and has zero active commercial plans.
- Active catalogue counts are BioStudio 5, SkillBridge 5 and Gym 3.
- The live site-creation RPC contains the six-draft free-account cap.
- Security Advisor currently reports 10 public and 43 authenticated executable `SECURITY DEFINER` functions plus the Free-plan leaked-password-protection warning. The new public asset batch RPC is deliberately callable by `anon` and `authenticated`, caps manifests at 500 IDs, and delegates each asset check to `is_public_site_asset`. These RPCs were not blanket-revoked: the current security review documents the required public use cases and owner checks. The project is on the Free plan, so native leaked-password protection remains unavailable.
- The ten anonymous `SECURITY DEFINER` RPCs are limited to public-site reads (`get_public_site_asset`, `get_public_site_assets`, `get_public_site_sitemap`, `get_public_site_snapshot`, `get_public_site_snapshot_by_identifier`), rental vehicle photos gated by a published entitled rental site, public Gym profile/plan reads, public Gym registration, and public enquiries. Their grants were retained because these are customer-facing unauthenticated flows; do not revoke them without replacing the corresponding route contract. Authenticated-only owner RPCs remain unavailable to anon.
- The no-policy RLS advisor entries include Supabase-managed `auth` and `storage` tables. Public application tables without policies were checked for anon/auth table SELECT: the billing attempt/capture/refund event tables, commercial plan versions, customer offers and owner audit log are service-role-only. No broad policy or grant changes were made.
- Performance Advisor currently reports 28 unused-index candidates, including rental, Gym, billing, and foreign-key support indexes. No indexes were dropped: the project and new template features have very limited traffic, so zero observed usage is not sufficient evidence that an index is unnecessary. Revisit after real workload/query-plan data is available.
- Four additive hosted migrations were applied: `20261223160344_gym_dashboard_bootstrap` (authenticated-only, SECURITY INVOKER, owner/RLS scoped), `20261223160607_public_site_asset_batch` (bounded public resolver that delegates to the existing published-asset gate), `20261223161020_my_sites_overview` and `20261223161211_my_sites_overview_ordering_fix` (authenticated-only, SECURITY INVOKER, owner/RLS scoped). No customer rows, payments or Auth settings were changed.

## Deliberately retained

- The development preview editor and its development-only files remain because browser and legacy acceptance tests depend on them. Migrating the preview to the customer editor needs a separate in-memory adapter and test migration; deleting the old engine now would remove coverage.
- The remaining Site Studio editor styles were not deleted or consolidated without visual regression evidence.
- RentAnything's registry data, rental operations, Fleet Studio, schema and database objects remain intact for future work and existing-data compatibility.
- Both identical Razorpay retry migration files remain because both distinct versions are already applied in the hosted ledger.
- Historical migration files and the documented timestamp drift remain untouched; the connected Supabase tools do not provide the CLI migration-repair operation.
- Historical development reports and handoff documents remain preserved.

## Validation status

The GitHub connector cannot run the repository's local Node, Vitest, PGlite or Next.js build commands, and GitHub Actions were not triggered. Therefore no post-change test/build pass is claimed.

After pulling this branch into the Termux checkout, run:

```bash
npm run check:all
```

This includes the new structural audit, TypeScript, unit/component tests, PostgreSQL/PGlite contracts and production build. It does not turn skipped browser or disposable local-Supabase integration checks into passes. If the command reports a failure, keep the output and fix that failure before treating the cleanup as verified.
