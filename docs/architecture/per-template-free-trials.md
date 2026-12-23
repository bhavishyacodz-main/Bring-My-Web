# Per-template free publishing trials

## Identity and eligibility

- A template's permanent identity is its canonical `template_id` (the template package manifest ID and `site_template_registry.template_id`). Display names, descriptions, package versions and document schema versions do not define trial identity.
- The database serializes site creation by owner and canonical template ID. New duplicate websites are rejected at the database boundary; a retry with an existing site is resolved to that site by the application.
- Existing duplicate owner/template pairs are copied to `site_template_identity_conflicts`. The migration does not delete, merge, hide or rewrite those websites. Operators must review each recorded conflict before any future cleanup.
- `site_template_trial_redemptions` has a unique `(owner_id, template_id)` key. Its `site_id` is intentionally not a foreign key, so removing a website cannot erase the account's lifetime trial history.
- `site_template_first_publications` separately records the first successful publication source for each owner/template pair. This is not a trial redemption: a paid-first publication creates no ₹0 trial record, but it cannot reopen a first-publication trial after unpublishing or deleting/recreating the website.

## Activation and expiry

- Selecting a template, creating a draft, saving, previewing and editing do not create a redemption or entitlement.
- The first eligible authenticated publication RPC validates ownership, draft revision, template registry status, document size and media references before it creates a trial redemption. A direct paid first publication records its source through the paid-capture RPC but does not create a trial redemption.
- The trial redemption, the 24-hour `site_publish_entitlements` row, the first-publication marker and the immutable publication snapshot are written in one PostgreSQL transaction. A failed publication rolls all of them back.
- `clock_timestamp()` is captured once for `activated_at`; `expires_at` is exactly `activated_at + interval '24 hours'`.
- The browser cannot invoke the private activation function. Repeated requests are serialized by the site row and owner/template advisory lock, and the unique redemption key prevents a second grant.
- Public snapshot, asset and enquiry access continue to use the database entitlement predicate. Expiry is therefore enforced on every public request; no scheduled job is required. Drafts and owner-scoped business records remain available after expiry.

## Paid conversion

- A verified paid entitlement is separate from a trial redemption. Direct purchase before trial activation does not create a trial redemption; the immutable first-publication marker records the paid source so a later unpublish or website recreation cannot reopen the first-publication trial window.
- The existing paid entitlement grant function starts a new paid window at the later of the current time or the latest active entitlement expiry. When a customer pays during a trial, the paid plan begins at the trial's existing expiry, preserving the remaining trial time. If the trial has already expired, the paid plan starts immediately.
- Webhook and browser reconciliation continue to use the existing payment-attempt ledger, capture idempotency and atomic paid-publication transaction. Free trials do not create billing orders, provider orders or payment captures.

## Verification boundary

The migration and PGlite contract are committed to Git. They have not been applied to the hosted Supabase project. Hosted schema changes require a separately verified development database and an explicit migration application step.
