# Running BringMyWeb

Sign in with the owner's Google account on your deployment. Open `/dashboard/owner` and verify the authenticator code. On first use, follow the setup screen. If access fails, check the deployment branch, the signed-in Supabase user ID against BRINGMYWEB_OWNER_USER_IDS, and the selected project. Keep recovery access to your Google account, hosting, GitHub and Supabase.

## Daily checks

1. Open **Overview** and refresh. Live sales are fulfilled purchases this calendar month in India, before refunds, fees and commissions. Check Razorpay for settlements.
2. In **Customers**, paste the complete email or order ID, or search part of a website name. Check the site reference if the customer owns several websites. Expand the order to see the matching or latest checkout. Published version means a saved publication exists. Access can still be paused.
3. If a customer reports paying, compare their order with Razorpay. Created or attempted orders can be abandoned. For a captured Live payment with missing access, use **Payments → Check due payments**. Confirm only when ready for verified payments to activate access and publish. This checks a batch of up to 50 due attempts. Refresh and inspect the site and incident list. For unresolved captures, save the order ID for provider support. Avoid duplicate charges and leave verification holds in place.
4. For a discount or complimentary trial start from the customer's site row. Check the selected identity, terms and expiry before submitting. Return to results and verify the change. Use **Pricing** for catalog prices and **Audit log** for recorded changes.
5. Review **Refunds**. Check the original payment and prior refunds in Razorpay. Record completion only after provider success. In **Affiliates**, review requested payouts after the seven-day hold. Only the eligible first Live purchase earns 50%. Verify the payee, transfer once in your UPI app and record the confirmed 12-digit reference. If unsure, check bank history before retrying. See [payout instructions](affiliate-program.md).
6. Check **Ending in 7 days** for customers due to renew. The dashboard does not send reminders.

## Before launch and after changes

- **Setup** reports configuration presence. Confirm webhook delivery and scheduled check runs separately in provider and host logs. See [payment setup](commercial-payment-setup.md).
- Use a separate test account and Test keys on a non-production deployment. If sharing Bmw, drafts, trials and other writes still affect the same database. Keep customer sites out of testing.
- Try Google login, create a draft, upload an image, save, reopen, preview, cancel checkout and retry. Check successful Test checkout, public link in a private browser, enquiry isolation and billing history. Confirm Test purchases earn no commission. Verify a real authorized Live purchase separately before promising paid publishing.
- Run `npm run check:all` before releases. Keep the previous working deployment available for rollback. Verify database and media backups and test recovery in an isolated environment. Rolling back the app does not restore data.

## Owner page opens My Sites instead

Update the branch and restart the local dev server. Confirm NEXT_PUBLIC_SUPABASE_URL is set to the intended project's URL (Bmw uses https://noclvtkwkgyxatfjokra.supabase.co). Open /dashboard/owner. If the account is not authorized, the owner access screen shows the signed-in email and connected project. Use Switch Google account to choose the registered owner Google account. If both match, verify the Auth user UUID in the project's Users list and the server-only BRINGMYWEB_OWNER_USER_IDS setting. Do not grant access by email alone, disable MFA, or share keys. Only add a verified owner UUID from the intended project.
