# ADR 0004: Customer site and account deletion lifecycle

- **Status:** Site deletion-request gate implemented; destructive purge and account deletion remain deferred
- **Date:** 2026-12-21
- **Decision owners:** BringMyWeb project

## Context

BringMyWeb stores editable site drafts, private Storage objects, asset metadata, immutable publication snapshots, publication lineage, and a minimal profile linked to Supabase Auth. A customer deletion request must not leave a public website or orphaned Storage bytes, and it must not silently rewrite immutable history.

At the baseline audit there was no deletion workflow. The site-only reversible request API and fail-closed gate are now implemented as described below; there is still no customer-facing deletion UI, account-deletion workflow, Auth Admin workflow, or scheduled purge worker. Direct destructive site deletion remains revoked.

## Existing database behavior and constraints

- `profiles.id` references `auth.users.id ON DELETE CASCADE`; profile creation is tied atomically to Auth user creation.
- `sites.user_id` references `auth.users.id ON DELETE CASCADE` in the initial schema, but authenticated direct site deletion is revoked by a later migration.
- The publication migration changes `site_assets.site_id` and `site_assets.owner_id` to `ON DELETE RESTRICT`. This prevents a site or Auth-user cascade from silently removing metadata while leaving Storage bytes behind.
- `site_publications.site_id` and `site_publications.created_by` are `ON DELETE RESTRICT`. Publication history therefore blocks site and account deletion.
- Publication rows reject ordinary UPDATE, DELETE, and TRUNCATE operations. A deletion workflow cannot simply cascade through this history.
- Storage objects are not protected by PostgreSQL foreign keys. Database deletion alone cannot prove that private object bytes were removed.
- Public media uses short-lived signed URLs. The current published-image redirect signs for five minutes; authenticated media URLs use ten minutes. Removing public access must stop new URL issuance immediately, while already-issued URLs may remain usable until expiry unless Storage offers a stronger revocation mechanism.

These constraints are safety barriers, not a complete deletion workflow. They intentionally make destructive operations fail rather than silently produce partial deletion.

## Proposed customer policy

### Site deletion

1. Require a recently reauthenticated owner and an explicit confirmation naming the site. Reject requests for sites not owned by the caller with the same not-found response used elsewhere.
2. Immediately mark the site as deletion-pending and make every public snapshot and public asset resolver fail closed for that site. Do not wait for the grace period to unpublish it.
3. Stop draft edits, uploads, publishing, rollback, domain changes, and new signed-URL issuance for the pending site.
4. Offer a configurable recovery window; the initial product proposal is 30 days. During that period, keep data private and recoverable only by the same verified owner cancelling the request.
5. At expiry, a privileged worker removes Storage objects in bounded, retryable batches while metadata still identifies each object. It then removes publication history through a narrowly scoped purge capability, removes asset metadata, removes the site and its private records, and marks the request complete.
6. A retry must be idempotent. Missing objects are treated as already removed; unexpected Storage or database failures leave the request pending and observable rather than reporting success.

### Account deletion

1. Require recent reauthentication and explicit confirmation. Explain that all sites, drafts, publication history, media, profile data, and account access will be removed after the recovery window.
2. Create one account deletion request and immediately disable application access and public serving for every owned site. Revoke sessions/refresh tokens using the Auth administrative workflow; do not assume deleting the Auth user alone invalidates already-issued access tokens.
3. Prevent new site creation, draft writes, uploads, publication, rollback, and custom-domain changes while the account is pending deletion.
4. Use the same configurable 30-day initial recovery window. Cancellation must be authenticated, audited, and allowed only before irreversible purge begins.
5. After the window, purge every owned site's Storage objects and private records, then its immutable publication history via the controlled purge capability, site records, profile, and finally the Auth user. Process sites independently so one failed Storage deletion does not cause an unsafe partial cascade.
6. Complete only after every owned site is purged and Auth confirms user deletion. Keep a minimal non-content operational record of completion only if the retention policy requires it; do not retain snapshots or media under a vague analytics exception.

### Retention and exceptions

- Pending deletion means **not publicly served**, even while encrypted/private recovery data is retained.
- The 30-day window is a product proposal, not a statement of legal requirements. Configure it and review it against applicable privacy, tax, payment, fraud, and consumer-protection obligations before launch.
- Legal holds or legally required financial records must be isolated from website content and media. They must have a documented purpose, minimum fields, access restrictions, and expiry. Do not keep an entire website snapshot merely because one transaction record must be retained.
- Backups may expire on their documented backup-retention schedule; customer-facing copy must distinguish live-system deletion from backup expiry.
- Do not promise immediate invalidation of already-issued signed URLs. Unpublishing prevents new public and private signed URL issuance immediately; previously issued public image URLs may remain usable for up to five minutes and authenticated preview URLs for up to ten minutes, unless a verified revocation mechanism is introduced.

## Implemented reversible request phase

Migration `20261221220000_site_deletion_requests.sql` adds a site-scoped request record with only `pending` and `cancelled` states and a 30-day recovery deadline. The 30-day interval is currently fixed in the RPC and must become an approved configuration before launch if product policy needs to vary it. The owner-checked `request_site_deletion` RPC is idempotent: repeating a pending request returns its original deadline rather than extending it. `cancel_site_deletion` is owner-checked and rejects cancellation at or after the deadline.

A pending request immediately fails closed across the immutable public snapshot resolver, public asset resolver, and anonymous Storage media policy. It also blocks new authenticated Storage reads, so no new private preview signed URLs are issued. A database trigger rejects all updates to the site row while pending, covering the existing draft-save, publish, and rollback RPCs. Asset metadata insertion also locks the site row and checks pending state; Storage select/insert/delete policies reject new access or mutation while pending. The owner may cancel within the recovery window, which restores the existing publication without rewriting immutable history.

The API is limited to `POST /api/sites/[siteId]/deletion` (request) and `DELETE` on the same resource (cancel). It uses same-origin checks, server-verified authentication, and a verified JWT `auth_time` no older than 15 minutes at both the HTTP and database RPC boundaries, plus owner-scoped RPCs and private no-store responses. No account-deletion endpoint or customer-facing destructive UI is added.

This phase does **not** delete snapshots, metadata, Storage objects, sites, profiles, or Auth users. After the recovery deadline the request remains pending and public serving remains disabled; cancellation is no longer permitted. A separately reviewed purge worker is still required before the product may promise completion of deletion.

## Implemented reversible request phase

Migration `20261221220000_site_deletion_requests.sql` adds a site-scoped request record with only `pending` and `cancelled` states and a 30-day recovery deadline. The owner-checked `request_site_deletion` RPC is idempotent: repeating a pending request returns its original deadline rather than extending it. `cancel_site_deletion` is owner-checked and rejects cancellation at or after the deadline.

A pending request immediately fails closed across the immutable public snapshot resolver, public asset resolver, and anonymous Storage media policy. A database trigger rejects all updates to the site row while pending, covering the existing draft-save, publish, and rollback RPCs. Asset metadata insertion also locks the site row and checks pending state; Storage select/insert/delete policies reject new access or mutation while pending. The owner may cancel within the recovery window, which restores the existing publication without rewriting immutable history.

The API is limited to `POST /api/sites/[siteId]/deletion` (request) and `DELETE` on the same resource (cancel). It uses same-origin checks, server-verified authentication, owner-scoped RPCs, and private no-store responses. No account-deletion endpoint or customer-facing destructive UI is added.

This phase does **not** delete snapshots, metadata, Storage objects, sites, profiles, or Auth users. After the recovery deadline the request remains pending and public serving remains disabled; cancellation is no longer permitted. A separately reviewed purge worker is still required before the product may promise completion of deletion.

## Required implementation architecture

1. Extend the implemented site-only `pending`/`cancelled` request model only when designing the separate privileged purge lifecycle; future states must include purging, completed, and failed/retryable, with safe failure metadata. Never store passwords, access tokens, or unnecessary identity data in it.
2. The site-level write and public-serving gate is implemented. Extend it to account-level creation and all owned sites only as part of a separately reviewed account-deletion workflow. A UI-only disabled state is insufficient.
3. Keep deletion orchestration out of browser code. A server-side worker using narrowly scoped administrative credentials must own Storage cleanup and Auth Admin operations. Never expose a service-role or secret key to the client.
4. Preserve normal publication immutability. Introduce a private, transaction-scoped purge authorization that permits deletion only for the exact site/account being purged and only to the privileged purge routine. Ordinary authenticated users, anon, and normal application RPCs must never be able to set or invoke that capability.
5. Ensure the purge routine removes Storage objects before metadata and removes publication rows before site/Auth foreign-key parents. It must verify ownership, pending state, and elapsed recovery deadline in the same transaction as the database phase.
6. Record a minimal append-only operational audit event for request, cancellation, purge start, retry, and completion. Do not log snapshot content, object signed URLs, credentials, or unnecessary PII.
7. Existing local PGlite and route contracts cover owner isolation, public fail-closed behavior, request/cancel transitions, duplicate requests, recent reauthentication, origin checks, and no-store responses. Extend them for retry after partial Storage cleanup, immutable-history purge authorization, and complete account/site FK cleanup when the separate purge worker is designed.

## Explicit non-goals until the workflow is implemented

- Do not restore direct authenticated DELETE privileges on `sites`, `site_assets`, or `site_publications`.
- Do not weaken publication immutability globally or add a browser-callable history-delete RPC.
- Do not rely on Auth-user cascade as a substitute for Storage deletion.
- Do not add a destructive account-deletion button before the request state, public-serving gate, worker, retry behavior, and tests exist.
- Do not apply this design to a hosted Supabase project as part of the documentation change.

## Acceptance gates

- A pending deletion immediately makes all owned sites and public media unresolvable.
- A different user cannot request, cancel, inspect, or purge another user's site/account.
- Retained publication assets remain available during the recovery period but are not publicly served while deletion is pending.
- Failed Storage removal never causes metadata/history deletion or a false completion status.
- Ordinary publication history remains immutable; only the privileged, scoped purge path can erase it.
- A completed account deletion leaves no live site, publication snapshot, asset metadata, Storage object, profile, or Auth user owned by that account, except explicitly documented legal-retention records.
- The worker is idempotent and resumes safely after interruption.
