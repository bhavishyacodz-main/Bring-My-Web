# Editable public website links

Customers can open **My Sites → published website → Edit website link**, or use the shortcut after publishing/payment.

The new address is on the existing BringMyWeb origin, e.g. `/s/my-shop`. This does not configure external custom domains or DNS. The stable UUID and original generated address remain valid, and previously chosen aliases resolve to the same publication with its current canonical metadata. Public reads still require publishing access and must not expose paused, expired, private or deletion-pending websites.

Names are 3–48 lowercase ASCII letters, numbers and single hyphens between words; UUIDs and legacy generated suffixes are reserved. A site may reserve up to five custom names and reuse any previously reserved name. Deleted-site names remain reserved to prevent takeover of old links.

## Release

- Migration: `supabase/migrations/20270101151114_editable_public_website_links.sql`.
- Apply only after reviewing the actual BMW-Staging migration history, using the explicit procedure in [staging-production-workflow.md](staging-production-workflow.md). Do not use blind db push or apply to production before staging acceptance.
- The migration is additive and does not change existing site identities, payment records, entitlements or publication snapshots.
- Before rollout: run `node tests/public-link.postgres.mjs`, `npm test`, `npm run typecheck`, and the release checks. Test the actual staging app with two synthetic accounts: publish, change link twice, attempt duplicate and foreign ownership, check old links and a subpage in a signed-out browser, and verify QR/copy/share use the current URL.
