# Commercial System 1.0 — Implementation Register

Branch: `work/unified-studio-replacement`

This register records source-code implementation status. A migration file in Git does not prove that it has been applied to a database. A source implementation does not count as accepted until the consolidated local/database checks and owner review pass.

## Launch scope

Launch-critical:
- Central pricing catalogue and duration pricing for the three launch templates.
- Free account, draft, editor and private-preview allowances.
- Owner-approved complimentary publishing only.
- Razorpay Test Mode checkout, provider verification, signed webhook fulfilment and idempotent entitlement grant.
- Per-site publishing entitlement, renewal and expiry enforcement.
- Customer billing history and refund request workflow.
- Backend resource enforcement and honest customer usage visibility.
- Private owner controls for pricing, offers, customers, resource grants, payments and refunds.
- Tenant isolation, audit trail, migration reconciliation and end-to-end acceptance evidence.

Post-launch / not a launch blocker unless required for an accepted launch workflow:
- Affiliate onboarding, commissions and manual payouts.
- Optional resource-pack checkout (must not be sold until metering and enforcement are complete).
- Custom domain sales and registration.
- Advanced revenue analytics and infrastructure cost dashboards.
- Additional templates, Forge and AI Assist.

## Source audit snapshot

Audited baseline: `95d86fe013b48d430ff10ddd51b6d5e1412381dd`; follow-up implementation commits are recorded on the same feature branch.

| Area | Source status | Launch acceptance |
|---|---|---|
| Three-template pricing catalogue | Present: database-backed `commercial_plan_catalog`; 7/30/90/180/365-day price rows | Pending consolidated DB checks |
| Plan feature snapshots | Present in billing orders and publishing entitlements | Pending |
| Free account draft cap | Database function enforces 3 drafts | Pending |
| Free draft storage | Database asset metadata function enforces shared 50 MiB free allowance | Pending |
| Complimentary publishing | Owner-only grant function; no automatic account trial | Pending |
| Razorpay Test Mode checkout | Order creation and server-side amount calculation present | Pending provider sandbox acceptance |
| Payment webhook | HMAC verification, provider order lookup and fulfilment RPC present | Pending duplicate/replay and provider acceptance |
| Publishing entitlement | Grant/renewal/expiry foundation present | Pending expiry and public-route acceptance |
| Storage quota | Backend enforcement present | Pending lifecycle/usage display acceptance |
| Product/course/faculty/rental limits | Several database triggers/functions present | Pending edge-case acceptance |
| Traffic allowance | No complete metering and enforcement evidence found | **Blocker** |
| Customer billing | Billing workspace, payment history and refund request UI present | Pending usability and server-data acceptance |
| Refunds | Request/review/manual provider-reference workflow present | Provider-confirmed refund automation/verification is not established |
| Owner administration | Owner-only Pricing Centre, Customer Offer Centre (fixed/percentage grants with reasoned audit records), and refund console are present | **Blocker**: customer/site lookup, complimentary/resource grants, payment reconciliation, MFA and broader financial audit controls |
| First-purchase launch offers | Exact ₹99/₹199/₹399 30-day fixed-price snapshots and serialized first-purchase reservation/redemption implemented in migration source; percentage offers remain supported | Pending migration, concurrency and checkout acceptance tests |
| Immutable plan versions | Initial immutable catalogue snapshots and versioned owner price changes are now implemented in source; billing orders already retain price and feature snapshots | Pending migration reconciliation, version-link acceptance and tests |
| Resource usage dashboard | No complete measured traffic + all-resource customer view found | **Blocker** |
| Affiliate programme | Not found | Post-launch |
| Resource packs | Not found; must remain unavailable until measured enforcement exists | Post-launch |
| Custom domain service | Not found | Post-launch |
| Administrative audit log | Complete financial-action audit trail not established | **Blocker** |

## Commercial pricing targets

- BioStudio / Essential: ₹79, ₹199, ₹499, ₹899, ₹1,499 for 7, 30, 90, 180, 365 days.
- My SkillBridge / Business: ₹129, ₹349, ₹899, ₹1,599, ₹2,799.
- RentAnything / Business Pro: ₹199, ₹599, ₹1,499, ₹2,699, ₹4,999.
- The 24-hour trial is ₹0 and must be individually owner-approved.
- No automatic renewal.
- The first-purchase launch offers are ₹99 / ₹199 / ₹399 for 30 days and must be account-limited, auditable and calculated server-side.
- All monetary persistence and provider amounts must use integer paise or integer INR with explicit conversion at the provider boundary.

## Implementation notes

- Added `20261222012000_commercial_plan_versions_and_owner_audit.sql`, an owner-only pricing API, a Pricing Centre UI and route tests. Price changes create a new version snapshot and an owner audit record; existing billing orders retain their own purchase snapshot.
- Corrected a malformed Razorpay order-ID validation expression in `20261222010000_billing_orders_and_offers.sql`. The previous expression was missing its closing regex delimiter and `THEN`, which would prevent the migration from parsing. The correction has not yet been applied to any database.
- The owner pricing feature, immutable plan-version migration and exact fixed-price offer migration have not been run through consolidated checks or applied to the approved development database.
- Added `20261222013000_exact_launch_price_offers.sql`: fixed-price offer fields are snapshotted separately from percentage discounts; first qualifying 30-day checkout can receive ₹99 / ₹199 / ₹399; account-level advisory locking prevents concurrent first-purchase eligibility races; reservations are redeemed by the existing signed-webhook fulfilment path. No provider or database activation occurred.\n- Added the owner Customer Offer Centre API and UI: owner-authenticated fixed-price and percentage grants, optional site scoping, validity windows, redemption caps and reasoned owner-audit records. Added route contract tests; tests remain unrun by request.

## Required implementation sequence

1. Reconcile the existing entitlement, pricing, billing, refund and resource migrations against the approved development database. Do not apply migrations to Production.
2. Implement immutable plan versions and owner-managed pricing/offer controls; preserve the exact purchased snapshot on each order and entitlement.
3. Owner-managed fixed-price/percentage offer grants are now implemented with owner authentication and audit records; still complete customer-visible eligibility preview and validate first-purchase eligibility and redemption.
4. Complete traffic measurement and enforce rolling 30-day traffic allowances; expose measured usage. Keep traffic add-ons unavailable until verified.
5. Complete customer resource centre for storage, traffic, products/courses/faculty or vehicles/drivers, enquiries and bookings.
6. Complete owner launch console: pricing, template mapping and offers are present; still implement customer/site lookup, complimentary access, resource grants, payment reconciliation and MFA.
7. Complete refund provider confirmation and ensure entitlement/commission effects are transactional and auditable.
8. Verify rental expiry behavior: existing confirmed bookings remain manageable; new public booking requests are blocked.
9. Add acceptance tests for ownership, idempotency, expiry, limits, refunds, offers, owner access and data retention.
10. Run one consolidated `npm run check:all`, database acceptance suite and manual desktop/mobile journey only after implementation batches are complete.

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
