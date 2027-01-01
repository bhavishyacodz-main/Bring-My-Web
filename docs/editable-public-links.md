# Editable public website links

Customers can open **My Sites → published website → Edit website link**, or use the shortcut after publishing/payment.

The new address is on the existing BringMyWeb origin, e.g. `/s/my-shop`. This does not configure external custom domains or DNS. The stable UUID and original generated address remain valid, and previously chosen aliases resolve to the same publication with its current canonical metadata. Public reads still require publishing access and must not expose paused, expired, private or deletion-pending websites.

Names are 3–48 lowercase ASCII letters, numbers and single hyphens between words; UUIDs and legacy generated suffixes are reserved. A site may reserve up to five custom names and reuse any previously reserved name. Deleted-site names remain reserved to prevent takeover of old links.

## Release

- Migration: `supabase/migrations/20270101151114_editable_public_website_links.sql`.
- Apply only after reviewing the actual BMW-Staging migration history, using the explicit procedure in [staging-production-workflow.md](staging-production-workflow.md). Do not use blind db push or apply to production before staging acceptance.
- The migration is additive and does not change existing site identities, payment records, entitlements or publication snapshots.
- Before rollout: run `node tests/public-link.postgres.mjs`, `npm test`, `npm run typecheck`, and the release checks. Test the actual staging app with two synthetic accounts: publish, change link twice, attempt duplicate and foreign ownership, check old links and a subpage in a signed-out browser, and verify QR/copy/share use the current URL.

### BMW-Staging release record — 1 January 2027

- Feature implementation: `feature/template-engine-v2`, commit `13584f49582baac91995c6442f4964e40116a926`.
- Original Git migration blob: `f92914bd78e64ad3e1d149f379e3c2ad82cd18dd`; SHA-256 `1c494f73566a792307a6e312cc33f3295f021f8720944dbcb56538cd67d62d46`.
- Applied to BMW-Staging (`gybhwscrnbzalhrgvgqi`) through the migration connector as `20270101152139`, name `bmw_staging_20270101151114_editable_public_website_links`. **Already applied: do not replay or blindly push the original migration.** Previous migration: `20270101074828` (`studio_gallery_plans`).
- Pre/post counts matched: 8 sites, 3 Auth users, 3 orders, 2 publications, 3 entitlements and 2 sitemap entries. Both existing public links and UUID links still resolve; unknown addresses do not resolve.
- A rollback-only staging transaction exercised two owner link changes, the My Sites projection, foreign-owner rejection, and anonymous resolution of the old generated address, previous custom alias and current custom alias. No custom names or test changes persisted (zero alias rows and zero custom addresses after verification).
- Alias RLS enabled, direct authenticated alias access and direct site-slug updates denied; anonymous execution of the rename RPC denied. The security advisor flags the intentionally private RLS table without an access policy (INFO) and authenticated execution of the owner-checked SECURITY DEFINER RPC (WARN); access checks above and disposable integration tests passed. These are not claims of an entirely clean project security advisor.
- No hosted backup/restore point was verified. The migration is transactional and additive; no production migration, deployment, or real payment was initiated. Interactive authenticated staging browser acceptance (including mobile, dark/light, copy/share/QR and actual payment/publish) remains pending.
