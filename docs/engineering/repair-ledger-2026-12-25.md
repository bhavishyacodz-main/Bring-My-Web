# BringMyWeb repair ledger — 2026-12-25

## Scope and safety

- Repository: `bhavishyacodz-main/Bring-My-Web`
- Target branch: `work/unified-studio-replacement`
- `main` remains untouched.
- No deployment, GitHub Actions run, hosted Supabase mutation, payment, or secret change was performed.
- Work in this ledger is source-only. No test pass or launch-readiness claim is made.

## Phase 2–4 findings

| Finding | Disposition | Change / evidence |
|---|---|---|
| A22 — free creation disappears when plans are empty | Fixed | Free creation / return-to-editor action is now outside the paid-plan conditional. The pricing page also renders the free path when catalogue retrieval fails, while paid checkout remains unavailable. |
| A23 — Gym member/resource limits not displayed | No plan-cap defect found | The authoritative commercial plan shape and Gym pricing migration contain storage and operational registration safeguards, but no subscription member-cap field. The 500/day public-registration guard is an abuse-control limit, not a paid-plan capacity entitlement; it is not advertised as unlimited or as a plan cap. |
| A24 — duration state stale after URL context changes | Fixed in source | Pricing cards are remounted when their template/duration URL context changes. The normal pricing branch now passes the selected template into duration initialization. Browser acceptance remains unrun. |
| A25 — existing-site action trusts URL template | Fixed in source | Existing-site context is resolved from the authenticated owner's server-side site list. A URL template cannot make an unrelated site appear to match; failed ownership lookup falls back to the free template path. |
| A26 — duplicate no-renewal statement | Fixed | Removed the repeated card footer statement; the one-time/no-auto-renewal disclosure remains beside the selected price. |
| A27 — deletion callback conflates failures | Fixed in source | Callback now distinguishes expired verification, temporary verification outage, provider cancellation, account mismatch, and operation unavailability through safe internal categories. |
| A28 — temporary failure signs customer out | Fixed in source | Local sign-out is limited to a successfully verified wrong account / missing required Google identity. Temporary service failures and expired attempts preserve the session. |
| A29 — Google provider and freshness acceptance | Partially addressed; external acceptance required | The flow is initiated through Supabase Google OAuth with account selection and `max_age=0`; owner identity and `auth_time` checks remain mandatory. Real configured Google reauthentication has not been exercised here, so provider/freshness acceptance is not marked complete. |
| A30 — deletion attempt cookie integrity | Integrity fixed; single-use gate remains | Attempt payload is HMAC-SHA256 signed and verified in constant time, bound to action/site/owner/start time/nonce, and expires after five minutes. The token uses `SITE_DELETION_REAUTH_SECRET` or the server-only Supabase service-role key as signing material. Cookie clearing and one-time OAuth authorization codes limit replay, but there is not yet a durable server-side nonce-consumption record. |
| A31 — generic deletion recovery errors | Fixed in source | Safe error codes are passed to the dashboard and mapped to actionable, non-sensitive recovery messages. |
| A32 — sequential independent deletion verification reads | Fixed in source | `getUser()` and `getClaims()` are fetched concurrently after the authorization-code exchange. The exchange remains sequential because it establishes the session. |
| A33 — callback diagnostics | Fixed in source | Added sanitized structured callback logs with correlation ID, operation, safe failure category, and duration. No OAuth codes, tokens, cookies, or user identifiers are logged. |
| A34 — cookie persistence catch | Deferred; pattern is context-dependent | The catch is required for read-only Server Components and the root Proxy refreshes/persists rotated cookies. A full split between read-only and writable clients requires auditing all route/action callers; it was not changed speculatively. |
| A35 — shared Supabase request deadline | Deferred; requires operation-specific design | A blanket timeout can turn non-idempotent writes into ambiguous outcomes. Per-operation deadlines/retry rules need explicit idempotency and reconciliation contracts; no global abort policy was added. |

## Remaining release gates

### P0 — must be resolved before launch

1. **Hosted migration parity — confirmed read-only:** Supabase project `noclvtkwkgyxatfjokra` is `ACTIVE_HEALTHY` (PostgreSQL 17.12.0.010). The live migration ledger has 144 records; the current branch has 163 migration files; 19 source versions are absent from hosted history and there are no hosted-only versions. The missing files are listed below. No DDL, migration, permission, Auth setting, or data was changed. Reconcile each migration against live definitions and replay in an isolated database before any production change. Do not mark versions applied to make counts match, and do not batch-replay missing migrations.

   Missing source migrations:
   - `20261225150000_gym_communication_log_member_fk_index.sql`
   - `20261225160000_site_enquiry_workflow_and_idempotent_intake.sql`
   - `20261225160800_my_sites_unread_counts.sql`
   - `20261225161000_billing_centre_history_contract.sql`
   - `20261225161100_my_sites_unread_counts_include_zero.sql`
   - `20261225163000_idempotent_refund_request_recovery.sql`
   - `20261225170000_refund_exception_and_review_policy.sql`
   - `20261225180000_gym_registration_durable_limits_and_communication_guards.sql`
   - `20261225181000_gym_pending_payment_preview_amount_guard.sql`
   - `20261225182000_gym_tenant_identity_and_history_protection.sql`
   - `20261225183000_gym_public_complimentary_access_alignment.sql`
   - `20261225184000_gym_atomic_member_consent_update.sql`
   - `20261225185000_gym_payment_search_ids.sql`
   - `20261225185100_my_sites_site_rename.sql`
   - `20261225185500_gym_optional_member_contact_fields.sql`
   - `20261225186000_gym_public_optional_registration_fields.sql`
   - `20261225187000_gym_owner_write_access_source_parity.sql`
   - `20261225188000_gym_payment_request_keys_owner_fk_index.sql`
   - `20261225189000_gym_communication_history_tenant_fk.sql`

   The current Supabase Security Advisor reported zero critical findings. Warning-level findings include 10 anon-executable and 46 authenticated-executable SECURITY DEFINER functions, plus disabled leaked-password protection. The public RPCs inspected have fixed empty search paths and enforce publication/entitlement/ownership or registration controls; the advisor warning is not, by itself, proof of a vulnerability. The leaked-password setting is a hosted Auth configuration and was not changed.
2. **Razorpay runtime acceptance:** Source includes payment-attempt history, provider verification, webhook signature verification, idempotent completion RPCs, and reconciliation routes/tests. Test Mode end-to-end acceptance (capture, duplicate webhook, timeout, delayed reconciliation, refund and publication recovery) has not been run in this session. Live Mode remains disabled.
3. **Permanent website deletion:** Current customer deletion is a reversible 30-day pause/request workflow; it does not permanently purge site data or Storage. The repository proposal for an isolated purge worker and Storage gateway is explicitly proposed, not implemented. This requires a separately reviewed worker/gateway, database state machine and migration, isolated replay, operational monitoring, and explicit deployment authorization.
4. **RLS/RPC authorization:** Source contracts exist, but two-account tenant-isolation and privileged RPC acceptance against the intended production schema have not been run here.
5. **Gym commercial lifecycle:** Registration, pricing, order creation/capture, entitlement snapshots, publication, public access, duplicate payment, reconciliation/recovery and refunds require one end-to-end compatibility gate. No claim of completion without those tests.

### P1/P2 — inspect and verify

- Sign-out and session restoration across password and Google accounts.
- Enquiries dashboard and public intake workflow.
- Instagram in-app browser behavior.
- Creative Studio autosave and recovery.
- Mobile responsiveness and dark/light mode.
- API request volume, performance budgets and page-level loading.
- Public metadata, canonical URLs, sitemap and SEO.
- Cookie write behavior across every route handler/server action.
- Operation-specific Supabase/provider request deadlines.

## Verification state

- GitHub source reads and writes succeeded on the target branch.
- Focused tests were added/updated for pricing fallback, server-verified site context, deletion token tampering, stale verification, and temporary verification outages.
- Tests, typecheck, lint, PostgreSQL/PGlite contracts, browser acceptance, and production build were **not executed** in this connected session.
- No GitHub Actions workflow was triggered.
- No hosted Supabase state or customer data was changed.
