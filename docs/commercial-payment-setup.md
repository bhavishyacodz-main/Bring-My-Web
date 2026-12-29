# BringMyWeb Version 1.0 — Razorpay payment setup

The payment integration supports an explicit Test or Live mode. It defaults to Test Mode. A live payment environment is not enabled by repository changes: the deployment owner must separately approve and configure it.

## Server environment

Configure these values only in the server-side deployment environment or local `.env.local`:

- `RAZORPAY_MODE` — `test` (default) or explicitly `live`.
- `RAZORPAY_KEY_ID` — must match the selected mode: `rzp_test_` for test or `rzp_live_` for live.
- `RAZORPAY_KEY_SECRET` — matching secret for that exact key pair.
- `RAZORPAY_WEBHOOK_SECRET` — signing secret for the webhook configured in the same Razorpay mode.
- `BILLING_LIVE_COMMERCIAL_APPROVED` — must remain `false` or unset until the authorised merchant has approved and published the customer policies, merchant identity and verified support details. Live checkout fails closed unless this is explicitly `true`.
- `SUPABASE_SERVICE_ROLE_KEY` — server-only Supabase service-role key.
- `BRINGMYWEB_OWNER_USER_IDS` — comma-separated Auth user UUIDs permitted to use owner tools.

Never prefix server secrets with `NEXT_PUBLIC_`. Never commit real credentials. An unknown mode or a key prefix that does not match the selected mode causes checkout and webhook requests to fail closed. Changing `RAZORPAY_MODE` is an operational payment-environment change and must be reviewed as a coordinated key, secret, webhook and deployment change. Do not mix test and live credentials.

## Webhook

Configure the webhook URL for the same Razorpay mode:

`https://<host>/api/billing/razorpay/webhook`

Subscribe to `payment.captured` and `refund.processed`, and configure the corresponding mode's webhook signing secret. The refund event keeps an already-approved provider refund reconciled automatically; if it arrives before owner approval, the webhook defers it and the owner can still complete reconciliation from the refund console after approval.

The webhook:
1. Enforces a bounded request body.
2. Verifies HMAC against the exact raw request body.
3. Accepts only a structurally valid captured INR payment.
4. Fetches the corresponding provider order and checks paid status, amount and currency.
5. Calls the service-role-only database fulfilment function, which checks the local order and grants the saved entitlement snapshot transactionally.

Repeated delivery is idempotent. A provider-verified captured payment remains recoverable after local checkout expiry or an older failed/cancelled state, provided the provider order reference was attached to the local order.

Customers can also request authenticated reconciliation for one exact billing order at `POST /api/billing/orders/{orderId}/verify`. The server fetches that Razorpay order and its payments, checks the INR amount and currency, and calls the same idempotent fulfilment RPC only for a provider-confirmed captured payment. Browser callback messages and payment-history polling are not treated as proof of payment.

## Checkout concurrency and reconciliation

A short database lease serializes provider-order creation for a local billing order. Provider credentials and mode are validated before a local order or offer reservation is created. Provider creation failure cannot mark an already attached order failed. Only server-role code may change checkout state.

Provider-attached orders are not cancelled solely because the local 20-minute checkout timer elapsed. The checkout API reconciles the complete durable `billing_payment_attempts` history for the local billing order before exposing a payable checkout. Each provider order reference, amount and currency remains linked to the original billing order, including references created by older checkout flows. Both the checkout route and the order-specific verification route fetch and reconcile every recorded provider order; captured payments are sent through the idempotent fulfilment function even when their provider order is no longer the active reference. A retry extends and reuses an existing provider order only after the provider confirms either zero attempts on a `created` order or that every recorded attempt is final `failed`, with the provider attempt count matching the fetched payment list. Any authorised, captured, missing, mismatched or otherwise unresolved payment keeps checkout blocked. Legacy order-replacement RPCs are revoked; the current application does not clear or rotate an attached provider reference as part of the retry path.

Never manually alter billing order state or payment-attempt history to bypass reconciliation safety.

The historical `replace_failed_razorpay_billing_order` function remains in older migration history for compatibility, but later migrations revoke its execution. The durable attempt ledger and all-history reconciliation supersede the earlier single-reference verification design; there is no outstanding schema migration required for that specific issue.

Publishing entitlement extension is serialized per website inside the payment fulfilment transaction, so concurrent paid renewals calculate their start from the latest committed entitlement expiry.

## Refunds

Customers can view their own payment/refund history and submit refund requests. The owner reviews requests and manually initiates the refund in the matching Razorpay mode. Before the application records completion, it fetches the provider's refund list for the original payment and verifies:
- the exact Razorpay refund ID,
- the original payment ID,
- the approved full-refund amount, and
- provider status `processed`.

A manually typed reference alone is never accepted as proof of settlement. Automated refund initiation remains deferred.

## Owner financial security

Refund review/completion, personalized offer grants, pricing changes and complimentary access grants require an authenticated Supabase MFA session at assurance level `aal2`. Owner allowlisting alone is insufficient. The deployment owner must enroll and test the authorized owner account's MFA before using these operations.

## Controlled Live Mode activation checklist

Do not set `RAZORPAY_MODE=live` until all of the following have been separately approved and verified in the intended production environment:

1. Confirm the Razorpay live merchant account and settlement configuration.
2. Configure the matching `rzp_live_` key ID and secret only in server-side secret storage.
3. Create the live webhook endpoint and configure its distinct signing secret.
4. Verify the deployment uses `RAZORPAY_MODE=live` and that checkout and webhook both use the same live credentials.
5. Confirm the production `APP_URL`, approved Supabase project, owner MFA and monitoring.
6. Complete a small, authorized live payment and its captured webhook reconciliation under the merchant's approved launch procedure.
7. Verify provider refund lookup and a real refund reconciliation before enabling customer-scale payments.

Never use a live key in Test Mode or a test key in Live Mode. Never enable live payments merely by removing a key-prefix guard. No live activation, credential entry, real charge or deployment is performed by this repository change.

## Scheduled recovery and owner incident monitoring

Configure a scheduler to invoke `GET /api/internal/billing/reconcile` every 15 minutes and verify successful runs in the host logs. The schedule in the repository alone does not establish that the host runs it. Configure a random `CRON_SECRET` of at least 32 characters in the deployment environment; the scheduled request must carry it as a bearer token. The route checks the configured Razorpay mode against each durable payment attempt before calling the provider, processes a bounded batch, and relies on the database's transactional paid-site publication trigger so a captured payment and its first publication either commit together or remain retryable.

The private Owner Console now includes **Payment reconciliation incidents**. It reads durable `billing_payment_captures` rows with `duplicate_capture` or `refund_review_required` disposition, together with their billing order and provider-attempt context. Access requires the configured owner allowlist and an MFA step-up session. This is a read-only queue: it does not issue refunds, alter entitlements, or mark incidents resolved. Review the payment and refund state in the matching Razorpay mode before any manual correction.

The incident list shows the latest 100 recorded ledger incidents. An empty list means no matching capture incident is currently recorded; it does not prove provider settlement, webhook delivery, or scheduled reconciliation health. Monitor scheduled invocation results and provider webhook delivery separately.
