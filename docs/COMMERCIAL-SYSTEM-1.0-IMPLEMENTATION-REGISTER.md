# Commercial System 1.0 — Implementation Register

Branch: `work/unified-studio-replacement`

This register records source-code implementation status. A migration file in Git does not prove that it has been applied to a database. A source implementation does not count as accepted until the consolidated local/database checks and owner review pass.

## Hosted database verification — 2026-12-23

- Connected Supabase project: `noclvtkwkgyxatfjokra` (`bhavishyacodz-main's Project`), PostgreSQL 17.12, status `ACTIVE_HEALTHY`.
- Reconciled two forward migrations against the live schema and applied them: `20261223154151_restore_free_account_draft_cap_six` and `20261223154217_gym_profile_optional_email`. Their source filenames on this branch now match the versions recorded by Supabase.
- Verified the hosted `public.create_site_draft_idempotent` definition contains the free-account six-unpublished-draft limit. The function remains executable by `authenticated` and is not executable by `anon` or `PUBLIC`. Existing idempotency checks remain before the cap check, so a retry of an already-created request returns its existing draft.
- Before applying the cap restoration, an aggregate read found no account with more than six unpublished drafts (maximum observed: six); no customer rows were modified.
- Verified the hosted `public.gym_setup_workspace` function already accepts an empty optional email while requiring valid gym name, WhatsApp number and location. The forward migration reasserts the same contract.
- The hosted migration history now records both forward migrations. The previously applied `remove_free_draft_cap` migration remains in history; the new migration supersedes its behavior without rewriting historical migration records.
- Google-only signup function logic was executed directly: Google provider input returns an empty success object and email provider input returns HTTP 403. The function is executable by `supabase_auth_admin`, not by `anon` or `authenticated`. Supabase SQL does not expose whether the Auth Before User Created hook is enabled, so hook activation, Google OAuth credentials/redirect allowlist and CAPTCHA configuration remain unverified. Function existence and direct logic tests do not prove that Auth invokes it.
- Supabase security checks completed after the migrations. The advisor reports 17 RLS-enabled tables with no policies; direct privilege checks confirm `anon` and `authenticated` have no table privileges on those tables. After the public asset batch RPC was added, it reports 10 public and 43 authenticated-callable SECURITY DEFINER RPC warnings. The bounded batch RPC delegates each returned asset to `is_public_site_asset`; other public endpoints are intentional, and owner-scoped RPCs check `auth.uid()` or the Gym owner-access helper. Do not blanket-revoke these functions. Native leaked-password protection is Pro and above, so it cannot be enabled on this Free-plan project.
- The connected tool session does not provide the repository's Node 24.24.0 runtime or a local checkout. The consolidated `npm run check:all`, browser acceptance and Razorpay Test Mode transaction have not been executed in this session. Do not represent source-contract tests as passing until run on the required toolchain.

## First-launch scope (Version 1.0)

Only the following is required to open the first controlled launch:

- Three customer templates: BioStudio, My SkillBridge and Gym Membership Manager. RentAnything remains registered but unpublished and excluded from customer creation, checkout and publication.
- One unified editor with customer onboarding, template configuration, section editing, draft save/recovery and private preview.
- Account authentication, tenant isolation and multiple websites per customer.
- Central catalogue with the approved 7/30/90/180/365-day prices.
- Eligible customers receive one 24-hour free publishing trial per template on its first successful publication. No payment method or automatic renewal is required. Separate owner-granted complimentary overrides remain audited.
- No automatic first-purchase discount. Standard catalogue prices apply unless a valid, individually owner-issued offer is explicitly attached to the customer/site and reserved server-side.
- Razorpay checkout with explicit Test Mode default and separately gated Live Mode configuration; server-side payment verification, signed/idempotent webhook fulfilment and delayed-capture reconciliation.
- Per-site publishing entitlement, renewal and expiry; expiry suspends public publishing without deleting customer data.
- Essential template resource limits that are actually enforced.
- Customer payment history and refund request; owner reviews and processes refunds manually, recording the provider reference only after processing. Refund requests require a mobile number and are accepted within three days of successful payment; owner approval remains separate.
- Small owner console for pricing, offers, complimentary access and refund review.
- Migration reconciliation, essential audit records, security checks and one consolidated acceptance run.

Explicitly deferred until after first launch: traffic analytics and traffic add-ons, affiliate programme and payouts, resource packs, custom domains, automated refund initiation, advanced revenue/cost analytics, broad customer CRM, advanced resource dashboards and non-launch templates.

Traffic allowances must not be advertised as a guaranteed or enforced customer entitlement until rolling traffic metering and enforcement are implemented. Existing internal catalogue fields may remain for compatibility, but the customer-facing pricing and plan UI must not promise traffic capacity in Version 1.0.

## Source audit snapshot

Audited baseline: `95d86fe013b48d430ff10ddd51b6d5e1412381dd`; follow-up implementation commits are recorded on the same feature branch.

| Area | Source status | Launch acceptance |
|---|---|---|
| Three-template pricing catalogue | Present in source and hosted database: BioStudio and My SkillBridge offer 7/30/90/180/365-day plans; Gym Membership Manager offers 30/90/180-day plans; RentAnything plan rows are retained but inactive | Hosted catalogue queried and verified; consolidated runtime acceptance pending |
| Plan feature snapshots | Present in billing orders and publishing entitlements | Pending |
| Free account draft cap | The applied forward migration `20261223154151_restore_free_account_draft_cap_six.sql` supersedes the earlier cap removal and restores six unpublished drafts for free accounts | Hosted function and migration record verified; consolidated runtime acceptance pending |
| Free draft storage | Database asset metadata function enforces shared 50 MiB free allowance | Pending |
| Complimentary publishing | Owner-only grant function and owner-console 24-hour approval workflow with reasoned audit record are present | Pending acceptance |
| Razorpay checkout | Authenticated, same-origin, bounded JSON order API; server-calculated price; explicit Test default and separately gated Live configuration; customer UI reports active mode | Pending provider sandbox acceptance |
| Payment webhook | Bounded raw body, exact-body HMAC verification, captured INR payload validation, provider order status/amount/currency lookup, and idempotent database fulfilment | Pending duplicate/replay and provider acceptance |
| Publishing entitlement | Grant/renewal/expiry foundation present; public snapshot and asset reads check active entitlement; RentAnything access expiry now follows site publishing entitlements | Pending expiry and public-route acceptance |
| Storage quota | Backend enforcement present | Pending lifecycle/usage display acceptance |
| Product/course/faculty limits | Database triggers/functions enforce active BioStudio and SkillBridge resource, enquiry and publication limits; RentAnything fleet, driver and booking functionality remains paused from customer launch | Pending edge-case acceptance |
| Traffic allowance | Metering and enforcement not included in first-launch scope; must not be advertised | **Deferred** |
| Customer billing | Billing workspace, server-priced checkout, private payment history, customer refund requests and refund status UI are present | Pending usability and server-data acceptance |
| Refunds | Customer request, owner review, manual provider processing and completion workflow present; review/completion write owner audit records atomically; completed refunds shorten/remove entitlement rows and synchronize RentAnything access | Provider API verification now checks the exact refund against the original payment and requires processed status; manual provider initiation and owner acceptance remain |
| Owner administration | Owner-only Pricing Centre, Customer Offer Centre, complimentary-access approval and refund console are present | Pending acceptance of the minimal owner and refund workflows; CRM, advanced reconciliation and broad resource-grant tools deferred |
| Automatic first-purchase discount | Removed from standard checkout. Standard catalogue prices apply to all five durations; individually issued owner offers remain optional and separately reserved/redeemed | Pending consolidated acceptance tests |
| Immutable plan versions | Initial immutable catalogue snapshots and versioned owner price changes are now implemented in source; billing orders already retain price and feature snapshots | Hosted migrations verified; plan-version runtime acceptance and tests pending |
| Resource usage dashboard | Advanced measured usage centre is not required for first launch; existing enforced resource limits remain required | **Deferred** |
| Affiliate programme | Not found | Post-launch |
| Resource packs | Not found; must remain unavailable until measured enforcement exists | Post-launch |
| Custom domain service | Not found | Post-launch |
| Administrative audit log | Reasoned audit records exist for price changes, offers, complimentary access, refund review and refund completion; refund state changes and audit writes are atomic | Pending acceptance |

## Commercial reliability and security follow-up

- The standard free publishing trial is **one 24-hour trial per eligible customer per template**, activated on that template's first successful publication. It is ₹0, requires no payment method and does not renew automatically. The database enforces per-template redemption; separately granted owner overrides are audited and remain owner-controlled.
- Added `20261222022000_refund_window_and_customer_phone.sql`: the customer refund RPC enforces the three-day post-payment request window and records a validated mobile number. Customer refund history uses bounded 25-row pagination; owner review remains a separate approval step.
- Added `20261222023000_refresh_launch_template_registry.sql`: registers the current BioStudio and SkillBridge 1.1.0 / schema 2 validation contracts as new immutable schema rows and refreshes the current starter-document registry entries. The PGlite template-contract harness now applies this migration and checks the current package versions.

- Added `20261222019000_billing_reconciliation_and_checkout_leases.sql`: checkout provider-order creation is serialized by a 30-second database lease; attached provider orders cannot be marked failed by a retry; only service-role code can mark provider-order-less attempts failed. Captured-payment fulfilment is not blocked by a stale legacy offer-reservation counter.
- Added `20261222020000_preserve_provider_attached_orders.sql`: local checkout expiry no longer cancels an order already attached to Razorpay. Attached pending orders remain recoverable and are reused until provider reconciliation; provider-verified captured payments can fulfil even after an older failed/cancelled transition.
- Added `20261222021000_reconcile_expired_unpaid_provider_orders.sql`: after the provider reports an attached order expired and the provider payment list contains no captured payment, trusted server reconciliation can cancel the stale order and release its offer reservation. Checkout checks provider order and payment status before allowing that transition. A provider-confirmed captured payment is fulfilled through the same idempotent database function.
- Payment fulfilment now takes a per-site advisory transaction lock before calculating the latest entitlement expiry, preventing concurrent renewal windows from overlapping.
- Checkout and webhook now share an explicit `RAZORPAY_MODE` setting. It defaults to `test`; `live` requires matching `rzp_live_` credentials and the matching webhook secret. No live credentials or environment activation were performed.
- Owner refund completion now looks up the refund through Razorpay for the original payment and checks exact refund ID, payment ID, full approved amount and `processed` status before the database records completion.
- Refund review/completion, pricing changes, personalized offers and complimentary access grants require Supabase MFA assurance level `aal2`. Owner allowlisting alone is no longer sufficient for these financial mutations. The owner console includes TOTP enrollment, QR/manual setup and an AAL2 challenge gate.
- Manual application and database verification workflows now target `work/unified-studio-replacement`. They remain manual and were not dispatched.
- Added route and migration source-contract coverage for checkout lease contention, explicit provider modes, refund settlement verification and MFA step-up. These tests have not been executed.

## Commercial pricing targets

- BioStudio / Essential: ₹79, ₹199, ₹499, ₹899, ₹1,499 for 7, 30, 90, 180, 365 days.
- My SkillBridge / Business: ₹129, ₹349, ₹899, ₹1,599, ₹2,799.
- Gym Membership Manager: ₹299, ₹499, ₹749 for 30, 90, 180 days. These are the gym owner's BringMyWeb access prices, separate from the gym's own member fees.
- RentAnything / Business Pro: ₹199, ₹599, ₹1,499, ₹2,699, ₹4,999.
- The standard 24-hour trial is ₹0 and is granted automatically to eligible customers on first successful publication per template. Separate owner-granted complimentary overrides remain individually approved and audited.
- No automatic renewal.
- No automatic first-purchase offer is active. Owner-issued offers remain optional and must be account-limited, auditable and calculated server-side.
- All monetary persistence and provider amounts must use integer paise or integer INR with explicit conversion at the provider boundary.

## Implementation notes

- Added `20261222012000_commercial_plan_versions_and_owner_audit.sql`, an owner-only pricing API, a Pricing Centre UI and route tests. Price changes create a new version snapshot and an owner audit record; existing billing orders retain their own purchase snapshot.
- Corrected a malformed Razorpay order-ID validation expression in `20261222010000_billing_orders_and_offers.sql`. The previous expression was missing its closing regex delimiter and `THEN`, which would prevent the migration from parsing. The hosted migration history includes the billing migration; the current billing schema readiness RPC returns true. The migration was not re-applied during this read-only audit.
- The owner pricing feature, immutable plan-version migration and exact fixed-price offer migration are present in hosted migration history. Consolidated automated acceptance and owner workflow acceptance remain pending.
- Historical fixed-price offer support remains available for individually issued owner offers. Automatic first-purchase pricing was removed from standard checkout; current standard prices are the source of truth. Per-order reservation tracking protects delayed capture and prevents one order from releasing another order's offer reservation.
- Added the owner Customer Offer Centre API and UI: owner-authenticated fixed-price and percentage grants, optional site scoping, validity windows, redemption caps and reasoned owner-audit records. Added route contract tests; tests remain unrun by request.
- Added owner-granted complimentary access API and console section, guarded by owner authentication, site/customer ownership checks and audited database policy. Added `20261222015000_atomic_complimentary_trial_audit.sql` so the grant and reasoned owner audit commit or roll back together. Acceptance tests remain pending.
- Added `20261222014000_first_launch_refund_audit.sql`: owner review and manually confirmed refund completion now record audit entries atomically with their refund state changes. The owner-authenticated routes pass the acting owner ID to the service-only RPCs. Provider API verification is implemented in source and requires provider sandbox acceptance; automated tests remain unrun in this session.
- Added `20261222018000_atomic_owner_offer_audit.sql`: fixed-price and percentage offer grants now run through one service-only RPC that creates the offer and its owner audit record in the same transaction. The owner API no longer relies on a second audit insert plus best-effort deactivation rollback. Route and migration-contract coverage were updated; tests remain unrun. The owner offer POST route also requires JSON, rejects oversized declared and streamed bodies, and validates the full offer payload before calling the RPC.
- RentAnything remains registered as unpublished in the current application template registry. Do not reactivate its customer catalogue entry, commercial plans or publication access without a separate release decision.

## Editor flow source verification

- The live website edit route mounts the Guided Studio/Easy Editor flow (not the separate schema editor workspace). The guided setup questions cover business/academy name, introduction and contact for BioStudio/SkillBridge, and business name, operating city, pickup point and policy for RentAnything; Smart Start then guides the remaining template-specific essentials. This is source inspection only, not an acceptance claim.

## Required first-launch completion sequence

1. Hide unmetered traffic allowances from customer-facing pricing and plan summaries; keep traffic add-ons disabled. Completed in public pricing and billing summaries.
2. Verify the standard first-publication trial is granted once per eligible customer per template, and separately verify the owner-granted complimentary-access workflow records the reason and audit entry atomically. Owner API and console section are present; acceptance remains pending.
3. The checkout response displays the server-calculated total and any valid individually issued owner offer before opening Razorpay; preserve the server-side order amount as the source of truth. A separate pre-order offer preview is not required for Version 1.0.
4. Confirm owner refund review can record a provider reference only after manual provider processing; never infer that a refund succeeded. Review and completion audit records are part of the same database transaction.
5. Verify rental expiry behavior: confirmed bookings remain manageable while new public booking requests stop.
6. Reconcile migrations only against the explicitly approved development project; do not touch Production.
7. Add/finish focused acceptance tests for auth, tenant ownership, payment idempotency, expiry, essential limits, offers, refunds and data retention.
8. After implementation is complete, run one consolidated `npm run check:all`, database acceptance suite and manual desktop/mobile journey.

All advanced systems listed as deferred above must stay out of the Version 1.0 critical path.

## Safety and release boundaries

- No live Razorpay keys or live payment acceptance during development.
- No Production Supabase mutations.
- No deployment or CI dispatch without explicit owner approval.
- Never advertise or sell a resource allowance that is not measured and enforced.
- Never show simulated payment, usage or entitlement values as real data.
- Preserve customer data after expiry; do not delete data merely because a quota is reached.
- Do not grant complimentary trials automatically.
- Do not mark a refund complete until provider confirmation is verified.
- Do not claim launch readiness until migration reconciliation and consolidated acceptance evidence are recorded.

## Progress rule

This file is a register, not a claim that any listed item is complete. Update statuses only when source evidence and the required acceptance evidence exist.


## Follow-up launch activation

- The earlier `20261222016000_rentanything_launch_activation.sql` activation was superseded for this launch by `20261222082704_enforce_paused_template_commercial_gates.sql`. The later migration deactivates RentAnything commercial plans and blocks publication while its database registry entry is unpublished. The application manifest also remains unpublished. Preserve historical rental code, drafts and records; do not enable customer access.
- Rental migration contract tests remain useful for a future separately approved reactivation, but they do not make RentAnything part of the current customer launch.
- The current source-of-truth launch catalogue is BioStudio and My SkillBridge only. RentAnything stays unpublished and must not be described as an available Version 1.0 customer template.


## Refund expiry synchronization hardening

- Added `20261222017000_rentanything_refund_expiry_sync.sql` after tracing the full-refund path: refund completion shortens or removes rows in `site_publish_entitlements`, so RentAnything's separate `rental.access` record must be recalculated rather than only extended on entitlement insert.
- The replacement trigger recalculates the maximum remaining site entitlement expiry after INSERT, expiry UPDATE, or DELETE. This covers initial access, renewal, current-entitlement shortening after refund, and removal of a future entitlement. It also reconciles stale rental access rows.
- Added migration source-contract tests for these trigger events and the non-extension behavior. Not run yet; database trigger syntax and transaction behavior remain part of the consolidated PostgreSQL acceptance gate.


## Publication API request hardening

- Publication creation now enforces a 4 KB streamed JSON request limit and requires JSON content type before parsing. Oversized or malformed requests are rejected before publication snapshot work.
- Added route contract coverage asserting oversized publication requests return HTTP 413 and do not call the publication service.
- This is source-level hardening only; route tests remain unrun pending the agreed consolidated acceptance pass.


## Payment and refund source audit follow-up

- Reconciled `docs/commercial-payment-setup.md` with the implemented customer checkout and refund workflow; the earlier note that customer UI was still separate work was stale.
- Source inspection confirms the customer browser callback is informational only and cannot grant publishing access. Fulfilment remains signed-webhook-only and the database function checks the local pending order, amount and currency before inserting an entitlement.
- Razorpay Test Mode provider sandbox execution, duplicate-delivery acceptance, real provider refund processing and environment configuration remain external acceptance tasks. No credentials were added, no provider calls were made, and no tests were run.


## Billing route coverage and provider resilience

- Added customer billing-order route contract tests for same-origin enforcement, authentication, JSON/content validation, Test Mode credential rejection, server-priced provider order creation and oversized streamed requests.
- Added captured-payment webhook route contract tests for Test Mode configuration, raw-body signature rejection, provider amount mismatch, successful server-side fulfilment ordering and oversized payload rejection.
- Razorpay order creation and provider-order lookup now have a 10-second request timeout so a stalled provider request cannot hold the checkout or webhook request indefinitely.
- These tests have been authored but intentionally not executed yet. They do not substitute for real Razorpay Test Mode sandbox acceptance.


## Final implementation preparation additions

- Added `docs/COMMERCIAL-SYSTEM-1.0-RELEASE-RUNBOOK.md` with the ordered repository, approved-database, Razorpay Test Mode, template journey and hosting acceptance gates. It explicitly prohibits inferring approval, deploying, or enabling live payments.
- Expanded `tests/razorpay.test.ts` to cover provider-order lookup and bounded provider request signals.
- The release runbook is an acceptance procedure, not evidence that external steps have been completed. Consolidated test execution remains intentionally deferred until the implementation audit is frozen.

- Added customer refund API route contract tests for authenticated history, owner scoping, same-origin writes, input validation, request-size enforcement and RPC submission.
- Added owner refund route contract tests for non-owner and cross-origin rejection, decision/reference validation, and authenticated actor propagation into atomic review/completion RPCs.

## Gym reminder reconciliation follow-up — 2026-12-23

- Read-only inspection of the connected hosted database found that `public.gym_log_reminder(uuid,text)` still used the earlier membership-selection implementation. It did not explicitly reject a NULL reminder type and could select an expired membership over a currently active membership.
- Added `20261223151756_reconcile_gym_reminder_rpc.sql` as a forward, idempotent replacement of the reminder RPC. It validates NULL and unsupported reminder types, preserves owner and WhatsApp-consent checks, prefers a currently active membership, blocks expired reminders when a future renewal exists, and refreshes the unique reminder marker timestamp on resend.
- Extended the disposable PGlite Gym dashboard contract to apply the reconciliation migration and assert NULL-type rejection. Extended the Vitest migration contract to assert the active-membership ordering, NULL guard, resend timestamp update and empty search path.
- The original `20261223235900_gym_reminder_resend_timestamp.sql` remains in source for historical continuity. The follow-up migration is intentionally later and reapplies the complete corrected function so the hosted migration runner can apply the fix in order.
- The source migration and disposable PGlite/Vitest contracts are committed. The hosted migration has now been applied and the live function definition plus NULL rejection were verified. The full Vitest and PGlite suites have not yet been executed.

## Hosted migration reconciliation audit — 2026-12-23 (read-only)

- The earlier read-only comparison found 122 source migration filenames against 119 hosted records before the two approved forward migrations were applied. No duplicate source migration versions were reported. After the applications, the hosted history contains 121 records. A fresh automated filename-by-filename parity report is still required.
- The initial audit found ten same-name timestamp mismatches. Eight were aligned to the exact hosted versions without changing SQL; the two older duplicate files for `revoke_public_site_asset_helper_client_execute` and `block_draft_writes_during_site_deletion` were removed because their exact hosted-version files were already present. No SQL from these historical migrations was reapplied.
- The two forward migrations `20261223154151_restore_free_account_draft_cap_six.sql` and `20261223154217_gym_profile_optional_email.sql` were applied to the authorized hosted project and verified in its migration history. The earlier source-only versions `20261223153400` and `20261223153410` are not present on this branch; do not recreate or apply them.
- The hosted `20261223152701_remove_free_draft_cap` migration remains in immutable history. Its later replacement, `20261223154151_restore_free_account_draft_cap_six.sql`, is now applied and verified. The live function enforces the six-unpublished-draft free-account limit and preserves idempotent retries.
- The `20261223151745_google_only_signup_policy.sql` migration is applied and its function was tested directly: Google provider input returns `{}`, while email and GitHub providers return the expected 403 rejection. Existing password sign-in remains available to existing identities. The hosted Auth Before User Created hook itself is not yet enabled or verified; Google provider credentials, OAuth redirect allowlists and CAPTCHA settings also require project Auth configuration and end-to-end OAuth acceptance.
- The Gym reminder reconciliation migration is applied and recorded as `20261223151756_reconcile_gym_reminder_rpc`. The live function was verified to reject NULL reminder types, prioritize active memberships, and retain an empty search_path. Behavioral acceptance tests remain pending.
- The two specifically approved migrations were applied after live-schema review. Other migration-history differences remain unreconciled; do not bulk-apply them. Supabase's current advisory scan still reports 9 anon-executable and 42 authenticated-executable SECURITY DEFINER functions plus leaked-password protection disabled; these are broader existing security findings and require individual review, not blanket permission revocation.
- The current hosted migration history contains 123 entries. The latest migrations `20261223154151`, `20261223154217`, `20261223160344` and `20261223160607` all have exact matching source files on this branch. The public asset batch RPC accepts at most 500 asset IDs and returns only rows passing `is_public_site_asset`; its `anon` and `authenticated` grants are intentional for published-site image rendering. The Gym bootstrap RPC is SECURITY INVOKER, uses an empty `search_path`, checks `auth.uid()` and exact Gym-site ownership, and is authenticated-only. A complete automated 123-to-source filename parity report has not been run; do not claim full historical parity until that comparison is generated.

## Paused-template public access — hosted migration reconciliation — 2026-12-23

- Source migrations are `20261223153236_gate_public_reads_for_paused_templates.sql`, `20261223153258_gate_public_writes_for_paused_templates.sql`, and `20261223153319_gate_paused_template_public_sitemap.sql`.
- A fresh hosted migration-history query returned all three versions as applied. Live function-definition inspection confirmed the shared exact-template availability helper, public snapshot and asset guards, Gym public profile/plan guards, Gym registration and public enquiry guards, and sitemap guard are present in the hosted project.
- The helper requires an exact match on template ID, template version and content-schema version with registry status `published`. The functions preserve publication entitlement, deletion-pending and snapshot checksum checks; the asset helper preserves owner, publication asset membership and rental photo checks.
- The Storage SELECT policy calls `private.is_public_site_media_object(bucket_id, name)`, which delegates to `public.is_public_site_asset(site_id, asset_id)`. The live policy therefore inherits the new guard without a policy rewrite.
- Additional public wrappers were inspected: `get_public_site_asset` delegates to the guarded asset helper; `get_public_site_snapshot_by_identifier` and `get_rental_resource_photos` delegate to the guarded snapshot function. The public RPCs identified in the current advisory scan are therefore covered by the guarded functions or their wrappers.
- The disposable PGlite regression harness covers published-versus-paused snapshot, sitemap, Storage media, Gym profile/plans, member registration and public enquiry behavior. It is wired into both `npm run test:postgres` and the consolidated `scripts/check-all.mjs` runner. These tests are authored but have not yet been executed in this environment.

## Free-account draft limit reconciliation — 2026-12-23

- The hosted migration history contains `20261223152701_remove_free_draft_cap`. Live inspection of `public.create_site_draft_idempotent` confirmed that the account-wide draft-count check was removed; the sites table retains the separate one-site-per-template identity trigger.
- Live privilege inspection confirmed `public.create_site_draft` is not executable by `anon` or `authenticated`, while `public.create_site_draft_idempotent` is authenticated-only. The restored cap remains on the only client-executable draft-creation path.
- The applied forward migration `20261223154151_restore_free_account_draft_cap_six.sql` restores the six-unpublished-draft cap for free accounts, preserves paid-account exemption, request idempotency, per-account advisory locking, and authenticated-only execution. The hosted function definition and post-application migration history were verified.
- Updated `scripts/test-free-account-draft-cap-postgres.mjs` to apply the restoration migration and assert the sixth/seventh draft boundary, idempotent retry and paid-account exemption. Added Vitest source-contract assertions.
- The restoration migration is committed to the rebuild branch only. It has **not** been applied to hosted Supabase. The hosted database currently has no six-draft cap until this forward migration is separately approved and applied.

## Public Storage and RPC audit — 2026-12-23

- The public Storage SELECT policy delegates to the guarded asset function as described above.
- Public asset metadata, snapshot-by-identifier and rental-photo wrappers were checked against their live definitions and confirmed to delegate to guarded functions.
- The public sitemap was separately replaced by the applied sitemap migration and verified in the live function definition.
- The remaining broad Supabase advisory findings (authenticated-executable SECURITY DEFINER functions and leaked-password protection disabled) are not treated as proof of exposure. Each function needs an individual authorization review; blanket revocation would break legitimate app operations. Auth password protection remains a Dashboard configuration task.
