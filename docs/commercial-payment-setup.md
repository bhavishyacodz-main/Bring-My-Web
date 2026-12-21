# BringMyWeb Version 1.0 — Razorpay Test Mode setup

The billing integration is intentionally restricted to Razorpay Test Mode. Server routes reject live key IDs, and payment fulfilment is performed only by the signed webhook after a server-to-server provider order check.

## Server environment

Configure these values only in the server-side deployment environment or local `.env.local`:

- `SUPABASE_SERVICE_ROLE_KEY` — server-only Supabase service-role key.
- `RAZORPAY_KEY_ID` — must start with `rzp_test_`.
- `RAZORPAY_KEY_SECRET` — matching Test Mode key secret.
- `RAZORPAY_WEBHOOK_SECRET` — webhook signing secret configured in the Razorpay dashboard.
- `BRINGMYWEB_OWNER_USER_IDS` — comma-separated Auth user UUIDs permitted to use owner tools.

Never prefix server secrets with `NEXT_PUBLIC_`. Never commit real credentials. The owner allowlist must be explicitly configured; an empty value denies owner-console access.

## Test webhook

Configure the Razorpay Test Mode webhook URL:

`https://<test-host>/api/billing/razorpay/webhook`

Subscribe to `payment.captured` and use the matching webhook signing secret.

The webhook:
1. Enforces a bounded request body.
2. Verifies the HMAC against the exact raw request body.
3. Accepts only a structurally valid captured INR payment.
4. Fetches the corresponding Razorpay order from the provider and checks its paid status, amount and currency.
5. Calls the service-role-only database fulfilment function, which matches the local billing order, verifies the expected amount/currency and grants the saved entitlement snapshot transactionally.

Repeated delivery for the same captured payment is handled idempotently by the database fulfilment function. A conflicting payment for an already-paid order is rejected rather than silently attached.

## Customer checkout and refunds

The customer Billing & Plans workspace is implemented. It creates a server-priced local billing order, creates or reuses its Razorpay Test Mode order, and opens the Razorpay checkout script. The browser callback is informational only: it does not grant publishing access. The signed webhook is the authority for fulfilment.

Customers can view their own payment/refund history and submit a refund request against a paid order. The owner reviews requests and, after manually processing a refund in Razorpay Test Mode, records the provider refund reference in the owner console. The database completion function validates the approved full-refund amount and updates the billing order and publishing entitlement. Automated provider refund initiation is deliberately deferred.

## Release boundary

- No live keys or live payment acceptance during development.
- Do not claim checkout acceptance until the complete Razorpay Test Mode sandbox journey has been performed.
- Do not apply migrations to an unapproved or production Supabase project.
- Do not mark a refund completed until the provider confirms the refund and the owner records the real provider reference.
- Do not deploy or enable production payments as part of this setup guide.
