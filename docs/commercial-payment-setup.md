# BringMyWeb Version 1.0 — Test Mode billing setup

The checkout API intentionally accepts **Razorpay Test Mode only**. It rejects live key IDs.

## Server environment

Set these values only in the server-side deployment environment or local .env.local:

- SUPABASE_SERVICE_ROLE_KEY — server-only Supabase service role key.
- RAZORPAY_KEY_ID — must start with rzp_test_.
- RAZORPAY_KEY_SECRET — matching Razorpay Test Mode key secret.
- RAZORPAY_WEBHOOK_SECRET — webhook signing secret configured in Razorpay.

Never prefix these variables with NEXT_PUBLIC_. Never commit real values.

## Webhook

Configure the Razorpay Test Mode webhook URL as:

https://<your-test-host>/api/billing/razorpay/webhook

Subscribe to payment.captured. The endpoint verifies the webhook HMAC, checks the Razorpay order against the provider API, and then fulfils the matching local billing order idempotently.

## Current boundary

- The API creates provider orders only with Test Mode keys.
- Payment fulfilment is server-side and webhook-only.
- A browser cannot attach an arbitrary Razorpay order ID to a billing order.
- The customer-facing checkout UI, refund workflow, and owner dashboard are separate implementation work.
- Do not configure live keys or advertise checkout as launch-ready until the full end-to-end acceptance suite has been run.
## Owner refund console

Set BRINGMYWEB_OWNER_USER_IDS to a comma-separated allowlist of Supabase Auth user UUIDs. The owner console is denied by default when this value is empty. Approved refunds are processed manually in Razorpay Test Mode; record the provider refund reference in the owner console only after the provider confirms the refund.
