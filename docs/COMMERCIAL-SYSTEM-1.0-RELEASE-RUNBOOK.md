# BringMyWeb Version 1.0 — Commercial release runbook

This runbook separates repository implementation from external acceptance. Completing code changes does not authorize production payment activation, deployment, or changes to a hosted database.

## Repository-side release preparation

- [ ] Confirm the release branch and review its complete diff.
- [ ] Confirm the migration directory contains the full ordered migration sequence and that the target database has the expected preceding schema.
- [ ] Apply the complete migration set to a disposable PostgreSQL/PGlite environment and run all commercial and template database assertions.
- [ ] Confirm hosted migration history is reconciled with source. The paused-template read/write/sitemap migrations are recorded as applied in the connected project. The forward `20261223153400_restore_free_account_draft_cap_six.sql` and `20261223153410_gym_profile_optional_email.sql` migrations follow the current hosted history and are source-only; approve them separately before hosted application.
- [ ] Run `npm run check:all` once after implementation is frozen.
- [ ] Review the resulting test, typecheck, lint, PostgreSQL and production-build output. Record failures without weakening tests or suppressing errors.
- [ ] Confirm the customer catalogue shows only the two approved launch templates: BioStudio and My SkillBridge. RentAnything remains unpublished and excluded from customer creation, checkout and publication until a separate release approval.
- [ ] Publish customer-readable Terms of Service, Privacy Policy, Refund/Cancellation Policy and support contact details; have the responsible business owner review the factual and legal terms before accepting payment.
- [ ] Keep `BILLING_LIVE_COMMERCIAL_APPROVED=false` until an authorised adult merchant has approved and published the customer policies, verified merchant identity and support channel.
- [ ] Ensure signup, checkout and the public footer link to the applicable policies before a customer pays.
- [ ] Confirm the owner console is inaccessible to non-owner accounts.
- [ ] Confirm no secret, service-role key, Razorpay secret or customer data is present in the repository diff.

## Approved Supabase environment

Before applying migrations to any hosted project, the owner must identify and approve the exact project reference and confirm it is the intended Version 1.0 database. Do not infer approval from an existing connection or a historical project reference.

Apply migrations in timestamp order. Verify the resulting migration history and inspect:
- Published template registry entries and exact schema versions.
- RLS and grants for billing, offer, refund, entitlement and owner audit tables.
- Service-role-only payment fulfilment and owner administrative RPCs.
- Active publishing entitlement checks for public snapshots, assets and enquiries.
- RentAnything operational expiry synchronization after entitlement insert, expiry update and deletion.
- Customer data and rental operational tables remain isolated by site and owner.

No production data migration or destructive reset is part of this release runbook.

## Razorpay Test Mode acceptance

Use only a dedicated Razorpay Test Mode account and a non-production deployment. Configure server-only environment variables from `.env.example`; never commit actual values. Set the webhook URL to `/api/billing/razorpay/webhook` and configure the `payment.captured` event with the matching webhook secret.

Complete these journeys with synthetic test customers and websites:
1. Start checkout for each of the two launch templates (BioStudio and My SkillBridge) across all five durations and verify the provider order amount equals the server-calculated INR price. RentAnything remains paused and must not be offered for checkout.
2. Verify standard checkout has no automatic first-purchase discount across all ten launch template/duration combinations. Separately verify an individually owner-issued offer, if configured for the test, is reserved and redeemed once. Confirm the trial policy with the business owner before release: the current implementation is one 24-hour trial per customer per template, while an earlier requirement described one 24-hour trial per customer account across all websites. Do not present these as equivalent or silently change the policy.
3. Complete a successful Test Mode payment and verify publishing is activated only after the signed webhook.
4. Disconnect or refresh the customer browser after payment submission, then use `POST /api/billing/orders/{orderId}/verify` to reconcile the exact provider order without opening another checkout.
5. Replay the same webhook and verify there is no duplicate entitlement or offer redemption.
6. Submit an invalid signature and mismatched amount/order and verify no entitlement is granted.
7. Verify customer A cannot view customer B's payment or refund history.
8. Submit a refund request within three days of successful payment, provide a valid mobile number, review it as owner, process it manually in the Test Mode provider dashboard, then record the actual provider refund reference only after Razorpay confirms the exact refund ID, original payment, amount and processed status.
9. Verify completed refund state ends or shortens publishing access and synchronizes RentAnything's operational access expiry. Verify requests outside the three-day window are rejected by the database RPC and do not create an approved refund.

Do not use live keys. Do not activate production payments as part of Test Mode acceptance.

## Template and customer journey acceptance

For each template, verify:
- Sign-in and site creation from the published catalogue.
- Template-specific Guided Studio onboarding and initial content.
- Draft save, reload/recovery and private preview.
- Desktop and mobile editor layout and published rendering.
- Site-owner isolation for drafts, media, publications and enquiries.
- Publishing is blocked without an active entitlement and resumes after a valid renewal.
- Expiry suspends public content without deleting the saved draft or publication history.

For RentAnything, additionally verify owner fleet setup, public availability search, request creation, private trip capability and owner operations remain unavailable to anonymous users except the intended public storefront/request surface. Confirm owner-controlled accepting state remains respected.

## Hosting and launch configuration

The hosting owner must verify:
- The production domain and canonical `APP_URL`.
- Supabase URL and publishable key point to the approved production project.
- Service-role key is configured only as a server secret.
- Owner user UUID allowlist is explicit and limited to authorized owners.
- Razorpay production credentials are not configured or enabled until separate commercial approval.
- RentAnything remains paused and unpublished for this launch. Its historical drafts and records must be preserved; do not reactivate its catalogue entry, commercial plans or publication access without separate approval.
- Authentication redirect URLs, email templates, cookie/security settings and storage CORS/origin policy match the production domain.
- Logs and monitoring do not expose secrets, payment credentials, customer content or private booking capabilities.

## Sign-off

Record the branch commit SHA, migration versions, test output, sandbox payment evidence, template journey evidence, owner approval and hosting configuration review. Any unresolved security, tenant-isolation, payment or data-integrity failure blocks launch.

**Current boundary:** this runbook is documentation only. It does not apply migrations, contact Razorpay, alter hosting, deploy the application or authorize live payments.
