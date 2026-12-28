# BringMyWeb partner program

## Activation

Deploy affiliate001 with the canonical HTTPS APP_URL (or RENDER_EXTERNAL_URL), the existing Supabase public settings and server-only SUPABASE_SERVICE_ROLE_KEY. Confirm the canonical origin points at this release before distributing links. Google sign-in must return to that origin through /auth/callback.

Migration 20261228234724_affiliate_program.sql is additive. It creates private records and two server-only RPCs and leaves checkout and customer entitlements unchanged. Confirm migration history before applying to another environment. The service role must stay on the server.

## Invite a partner

Share /affiliate with potential partners. They sign in, review the terms and create their link. Existing customers can open My Sites → Refer & earn. Only share messages with people who want to receive them. Include the commission disclosure.

Partners share /invite/<code> with prospective customers. The invitee signs in, then explicitly accepts before checkout. Opening a link, previewing it in a chat, or continuing directly does not create a referral. No tracking cookie is required. Each customer gets one attribution, which cannot be replaced or restarted. Existing pending, paid or refunded orders block new attribution. A pending checkout can therefore prevent new attribution even when no funds have moved.

## Earnings

The first fulfilled Live capture within 30 days of acceptance earns half the actual discounted INR amount, including paise. Test and unknown modes earn nothing. Free trials do not earn commission. Further purchases across all templates earn nothing. A ₹499 sale earns ₹249.50 once. Time labels use India time.

Pending covers the seven-day hold plus requested and processing payouts. A pending refund blocks payment. A completed refund reverses unpaid earnings. A flagged capture or a refund during processing or after payout needs manual review. There is no automatic recovery of money already transferred. Review provider disputes separately in Razorpay.

## Payout checklist

1. The partner opens an available referral, checks their receiving UPI ID and submits a request. UPI format validation does not verify account ownership.
2. Open Owner Console → Review affiliate payouts after MFA. Check the order, capture, any open disputes, partner identity and prior transfers. Self-approval is blocked. The partner code identifies the account without showing customer details.
3. Choose Start review. Only the reserving owner can finish it. Refresh immediately before payment to check that the request is still processing. Use a single tab and verify the payee in your UPI app.
4. Transfer the exact displayed amount outside BringMyWeb once. Verify success with the bank. Enter the 12-digit UPI reference, check confirmation and record the transfer. This form does not send money or independently confirm bank settlement.
5. If the outcome is uncertain, leave it in processing and reconcile the bank history. Never repeat a transfer based solely on the web status. Return only confirmed unpaid requests, with a correction note. A corrected request gets a fresh review ID. Escalate a locked reviewer, suspected abuse or a late refund for manual reconciliation before further action.

Run node tests/affiliate.postgres.mjs for the synthetic billing lifecycle and npm test for authorization checks. Verify Google sign-in on the actual deployment before sharing links. Never mark Test captures as Live in a hosted project.
