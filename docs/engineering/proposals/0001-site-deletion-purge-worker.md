# Proposal 0001: Privileged, retryable site-deletion purge worker

- **Status:** Proposed; not implemented or approved for destructive execution
- **Date:** 2026-12-21
- **Scope:** Site deletion only. Account deletion is explicitly out of scope.
- **Decision owner:** BringMyWeb project

## 1. Executive decision

Do not add purge logic to a customer-facing Next.js route, the existing authenticated media service, or a browser action.

The recommended target is a separately deployed Node.js worker plus an isolated Storage gateway. The worker receives only a dedicated database login for job orchestration and never receives the Supabase service-role/secret key. The gateway is the only component holding the elevated Storage credential. This is isolation by architecture, not a true least-privilege Storage credential: Supabase secret/service-role keys bypass RLS and have broad project access. The gateway is therefore a high-trust, high-blast-radius component. It must derive its site scope from a short-lived database-issued job capability, list and delete only that site's objects, and never accept arbitrary bucket names or paths.

This split is intentionally stricter than placing a service-role key in a background worker. The database worker role can claim and advance deletion jobs but cannot read or mutate application tables directly. The Storage gateway can remove only explicitly authorized objects from the `site-media` bucket and cannot accept arbitrary bucket names or arbitrary paths.

This architecture adds infrastructure that does not exist today. It is a proposal, not a claim that the worker, gateway, database roles, queue, or migrations have been implemented.

## 2. Audited current architecture

The audit was performed against `rebuild/clean-slate` at `aa7a4e3e253346761eb0f2e5ec5862def7822cbd`.

### Runtime and deployment evidence

- `package.json` declares Next.js App Router, Node.js `>=24.24.0`, and `next start` as the production start command.
- Existing scripts cover development, build, lint, type checking, tests, and local database checks. There is no worker or cron script.
- The inspected root paths `render.yaml`, `vercel.json`, `Dockerfile`, and `Procfile` do not exist.
- The inspected paths `src/server/jobs/index.ts`, `src/server/queue/index.ts`, `src/app/api/cron/route.ts`, and `src/app/api/internal/route.ts` do not exist.
- `supabase/functions` and `supabase/config.toml` do not exist. The committed `supabase/config.jsonc` describes a local-only project and does not configure a scheduled Edge Function.
- No queue dependency is declared in `package.json`. No additional dependency is proposed in this document.
- The existing deployment context is a Render web service, but this repository does not define a Render Background Worker. No Render resource or configuration was changed during this audit.

These are targeted source/configuration checks, not a claim that every external hosting dashboard or account-level schedule was inspected.

### Existing Supabase boundary

- `src/lib/supabase/server.ts` creates a cookie-bound server client using the public Supabase URL and publishable key.
- `src/lib/supabase/client.ts` creates the browser client using the same public configuration.
- `src/lib/supabase/env.ts` validates only the public URL and `sb_publishable_` key.
- There is no existing `src/lib/supabase/admin.ts` or service-role client.
- The local Supabase config has email authentication and no deployed worker or Edge Function definition.
- The staged publication and deletion migrations are in Git only; this audit did not apply them or connect to hosted Supabase.

### Existing deletion and media safeguards

- `site_deletion_requests` currently supports only `pending` and `cancelled`, with a fixed 30-day grace interval.
- The request and cancellation RPCs lock the site before the request row. The HTTP route and RPC independently enforce recent authentication for customer request/cancel actions.
- A pending request blocks site writes, new media access, public snapshot resolution, and new public media URL issuance.
- `site_assets` and `site_publications` use restrictive foreign keys to prevent unsafe cascades.
- Publication rows reject ordinary UPDATE, DELETE, and TRUNCATE.
- `delete_site_asset_metadata` is an owner-facing operation and refuses to delete metadata while a draft or publication references the asset. It is not a purge primitive.
- The existing authenticated Storage policy intentionally refuses deletion for assets retained by publication history.
- The application uploads metadata before bytes. If upload cleanup is ambiguous or fails, metadata is retained for recovery rather than silently orphaning the object.
- The site deletion request row itself currently has an `ON DELETE RESTRICT` foreign key to `sites`. It must be deliberately handled in the final purge transaction; it cannot be left as-is and then expect the site row to delete.

## 3. Trust boundaries and threat model

### Components and credentials

1. **Next.js web application**
   - Continues to use only the publishable key and end-user sessions.
   - Cannot claim purge jobs, invoke purge finalization, remove retained media, or obtain an administrative credential.
   - Customer routes cannot set purge status or bypass immutable-publication triggers.

2. **Background worker**
   - Runs as a separate long-lived Node.js process, not as part of a Next.js request.
   - Receives a dedicated PostgreSQL login credential with no superuser, database-creation, role-creation, or RLS-bypass privileges.
   - Has no Supabase service-role key and no direct Storage Admin credential.
   - Can execute only the specifically granted job lifecycle functions in a private schema.
   - Polls on a bounded interval, supports graceful shutdown, and may run multiple replicas safely.

3. **Private Storage deletion gateway**
   - A Supabase Edge Function, or equivalent isolated private server-side component, holds the Supabase service-role key.
   - It is not a public customer API. It requires a worker-only authentication secret, strict request validation, and rate/size limits.
   - Before every removal batch it asks the database authorization function to validate the current lease, request state, grace deadline, bucket, site prefix, and exact object paths.
   - It can call Storage Admin only for bucket `site-media` and the approved object paths. It must never accept a caller-supplied bucket name or a free-form prefix.
   - The service-role key is never returned to the worker, web app, logs, or browser.

4. **PostgreSQL**
   - Owns the authoritative deletion state machine, leases, authorization decisions, audit events, and final database transaction.
   - The worker's database role receives EXECUTE on narrowly scoped functions only. It receives no direct SELECT/INSERT/UPDATE/DELETE/TRUNCATE on customer tables, publication history, Storage metadata, or Auth tables.
   - SECURITY DEFINER functions use an empty or explicitly fixed `search_path`, schema-qualified references, strict argument validation, and explicit EXECUTE grants.
   - Dedicated NOLOGIN function-owner roles own narrowly scoped functions; the migration/admin role is used only to provision them and is not the runtime function owner. Runtime logins are not members of owner roles. Function owners are not superusers, do not have BYPASSRLS, and do not own the application tables.

### Security invariants

- A customer JWT, including an authenticated owner JWT, can never claim or execute a purge.
- A worker database credential cannot directly delete a site, publication, asset row, Auth user, or Storage object.
- A Storage gateway request without a valid active lease is rejected.
- A valid lease is bound to one site, one deletion request, one worker claim, and the exact `site-media/<site-uuid>/` prefix.
- After lease replacement, a stale worker cannot obtain authorization for a new batch. A Storage request already authorized and in flight may still complete; the system must tolerate that bounded same-site operation as idempotent. Never promise instantaneous revocation of an external request.
- No caller can select an arbitrary bucket or pass an arbitrary Storage path.
- Publication immutability remains the default. Purge is an explicit, private, transaction-scoped exception for one authorized site only.
- A deletion request cannot become completed while any Storage object, asset metadata, publication row, or site row remains.
- A failed or ambiguous operation remains pending/purging and observable; it never reports successful deletion.

## 4. Runtime topology

Recommended deployment after separate approval:

```text
Render Background Worker (Node.js 24)
  |-- dedicated PostgreSQL login
  |     |-- claim / heartbeat / phase / retry / finalize RPCs only
  |
  |-- worker-only gateway credential
        |
        v
Private Storage deletion gateway (Supabase Edge Function)
  |-- validates signed request and active DB lease
  |-- validates site-media bucket + exact site prefix
  |-- uses service-role key internally
  |-- removes bounded Storage batches
        |
        v
Supabase Storage: site-media

PostgreSQL
  |-- deletion request state + leases
  |-- private purge capability
  |-- immutable operational audit events
  |-- narrowly granted SECURITY DEFINER functions
```

The web application remains separate and has no dependency on worker availability for normal requests. A worker outage delays purge; it must not make a pending site public or editable again.

A Render Background Worker is the preferred runner because the current deployment context is Render and a long-running process can poll, renew leases, handle SIGTERM, and resume after restarts. This is a design recommendation only. Do not create or alter Render resources until separately authorized. A platform-independent worker interface should keep the orchestration code portable.

## 5. State machine and durable work record

Extend the current site request row in a reviewed migration. Suggested states:

- `pending`: recovery window active; public serving and writes remain blocked.
- `cancelled`: owner cancelled before the deadline and before purge claim.
- `purging`: irreversible phase has begun; cancellation is no longer allowed.
- `completed`: all Storage and database deletion checks passed.
- `failed`: reserved for a non-retryable/manual-review condition. The site remains blocked and data is not falsely reported as deleted.

Retryable failures should normally remain in `purging` with a future `next_attempt_at`, not transition to a misleading terminal state.

Suggested operational columns (exact schema remains subject to migration review):

- `purge_phase`: constrained enum/text such as `inventory`, `remove_storage`, `verify_storage`, `remove_metadata`, `remove_publications`, `remove_site`, `complete`.
- `purge_started_at`, `completed_at`.
- `attempt_count`, `next_attempt_at`.
- `lease_token` (unguessable UUID), `lease_expires_at`.
- `last_error_code` from a small safe allowlist and `last_error_at`.
- Optional monotonic phase/batch cursor only if it cannot cause skipped objects.

Do not store raw exception strings, credentials, signed URLs, snapshots, email addresses, or unnecessary identity data in job metadata.

### Claim and lease protocol

- A claim RPC selects only expired `pending` requests or due `purging` retries.
- It uses row locking with `SKIP LOCKED`, a bounded claim count, and an unguessable lease token.
- It increments the attempt count and transitions an eligible request to `purging` atomically.
- Claiming and customer cancellation must use a consistent lock order: site row first, deletion-request row second. The current request/cancel functions already lock in that order. Do not introduce a worker claim path that takes the request lock first and then waits on the site row.
- The claim transaction is short. Never hold a database transaction or row lock while calling Storage over the network.
- Heartbeat, phase update, retry scheduling, and finalization RPCs all require the current lease token and verify that the lease has not expired.
- A lease expiry permits another worker to reclaim the job. The old worker's token becomes invalid immediately after replacement.
- The worker renews before a bounded operation and stops requesting new work when renewal fails. The gateway checks the current lease generation immediately before each Storage batch. A batch already accepted by Storage cannot be cancelled retroactively; its fixed site prefix and idempotent delete semantics make that in-flight completion safe.
- Use exponential backoff with a capped delay and jitter. Classify transient network/5xx/rate-limit failures separately from permanent authorization/schema/invariant failures.
- A manual-review state remains fail-closed and must page/alert operators; it must never auto-unpublish the site or reopen it.

## 6. Storage inventory and retry algorithm

Storage is not protected by relational foreign keys. The worker must remove bytes before deleting metadata.

1. Claim one site job and verify the active lease.
2. The private Storage gateway lists objects using the Storage API in the fixed `site-media` bucket, constrained to the exact `<site-uuid>/` prefix. The worker does not list Storage because it has no Storage credential.
3. The gateway selects a bounded batch from the Storage listing (never from caller-supplied paths), verifies each path remains under the token-bound site prefix, and removes it through the Storage API.
4. The gateway re-lists the same prefix and reconciles partial/ambiguous results. The final empty check uses Storage API inventory and may additionally read `storage.objects` metadata as a consistency check; it must never mutate Storage tables with SQL.
6. Repeat until the prefix is empty.
7. Only then allow the database cleanup RPC to delete asset metadata.

Important pagination rule: because deleting objects changes the collection, restart listing at the first page after each successful deletion batch. Do not keep advancing an offset through a shrinking list; that can skip objects. Use a stable key cursor only if the Storage API contract and ordering semantics are verified.

Idempotency rules:

- An already-absent object is success after verification.
- A timeout or ambiguous response is not assumed to be success; re-list the exact prefix and reconcile.
- Partial batch success is safe: the next attempt inventories the prefix again and removes what remains.
- An authorization error, wrong bucket, path outside the prefix, malformed object name, or unexpected provider response stops the job and records a safe error code.
- The worker must not construct paths from untrusted request body values. It uses the site UUID returned by the database claim and object names returned by Storage inventory.
- Never delete by broad bucket wipe, wildcard, owner ID, or caller-supplied arbitrary prefix.

The inventory must include objects even if metadata is unexpectedly missing. Conversely, metadata rows with no Storage object are handled as already-absent bytes and may be removed during the authorized metadata phase.

## 7. Privileged database cleanup and immutability exception

The final relational cleanup must be one database transaction and must not be implemented as a series of ordinary client table mutations.

### Required sequence

After Storage prefix verification:

1. Lock the site and deletion request in the canonical lock order.
2. Verify owner/site relationship, request state `purging`, grace deadline elapsed, active lease token, and that the Storage prefix has no remaining objects.
3. Create a transaction-scoped private purge capability for exactly this site and transaction.
4. Clear `sites.published_version` so the current-publication foreign key no longer references a publication row.
5. Delete the site's immutable publication rows using the narrowly scoped purge routine. The ordinary publication mutation trigger must reject every other caller and every other context.
6. Delete the site's asset metadata, after confirming no Storage objects remain.
7. Delete the site and its private relational records in a reviewed order that respects all foreign keys.
8. Write the minimal completion audit event in the same transaction.
9. Remove the live deletion request row only as part of this same successful transaction, after the completion event is durable. A failure at any step rolls back the whole relational phase.

### Critical capability design

Do not use a custom PostgreSQL GUC such as `set_config('app.purge_site_id', ...)` as the sole authorization signal. A caller able to execute SQL can often set custom GUCs itself; a forgeable setting is not a privilege boundary.

Instead, use a private capability table inaccessible to PUBLIC, anon, authenticated, and the worker login. The finalizer inserts a short-lived capability row bound to `pg_catalog.pg_current_xact_id()`, `pg_catalog.pg_backend_pid()`, exact site ID, request ID, and an operation allowlist. The capability is created and consumed in the same transaction. Only the finalizer's NOLOGIN function-owner role can invoke the private capability issuer; neither worker nor gateway login can write the capability table. RLS policies for the finalizer role and mutation triggers both require the exact active capability. The capability table is owned by a separate NOLOGIN role and is not exposed through the Data API. The publication trigger must be changed so DELETE is permitted only with the matching capability; UPDATE and TRUNCATE remain unconditionally rejected. The sites update guard must permit only the exact `published_version: value -> NULL` transition under its matching capability. No generic bypass flag is allowed.

The function must reject cross-site rows, stale leases, non-expired requests, and any attempt to use the capability for unrelated tables or operations. It must not expose a generic "disable immutability" switch.

### Deletion-request foreign key and audit retention

The current `site_deletion_requests.site_id ON DELETE RESTRICT` relationship prevents deleting the site while the request row exists. This must be addressed explicitly in the schema design.

Preferred direction: separate the live work/request row from a minimal append-only operational receipt. The receipt should not FK-reference the deleted site or Auth user. It should contain only an opaque request/receipt ID, event type, timestamps, safe phase/error codes, attempt count, and only the minimum pseudonymous correlation value approved by the retention policy. It must not retain website content, object paths, signed URLs, email, or credentials.

The exact retention duration and whether a pseudonymous subject reference is necessary are product/privacy decisions that must be approved before migration. Do not silently retain site IDs indefinitely or delete the only operational evidence without deciding the audit requirement.

## 8. Failure handling and observability

| Failure | Required behavior |
|---|---|
| Worker crashes before Storage work | Lease expires; another worker reclaims. |
| Storage request times out | Re-list exact prefix; reconcile before retry. |
| Some objects removed, others fail | Keep phase/job; retry remaining inventory only. |
| Storage returns already absent | Verify absence; count as success. |
| Gateway rejects lease/path | Stop; do not broaden permissions or retry blindly. |
| Database cleanup transaction fails | Transaction rolls back; Storage remains empty; retry DB phase. |
| Worker loses lease mid-run | Stop immediately; no further gateway or DB calls. |
| Repeated permanent failure | Mark manual-review/failed, alert operator, keep public serving blocked. |
| Worker deployment/restart | Graceful shutdown; lease expires and job resumes. |

Operational metrics should include eligible jobs, oldest overdue job age, active leases, expired leases, attempts by safe error code, Storage objects remaining, time spent per phase, and completed/failed counts. Logs should use opaque job IDs and safe error codes only. Do not log website snapshots, object signed URLs, tokens, raw customer content, or unnecessary PII.

Audit events should be append-only and include request, cancellation, purge start, retry scheduling, manual review, and completion. The event writer must not permit UPDATE/DELETE to ordinary roles. Retention and pseudonymization require a separate policy decision.

## 9. Cancellation and race safety

- Cancellation remains permitted only while status is `pending` and the grace deadline has not passed.
- The claim transaction and cancellation transaction must serialize on the site row and then the request row.
- Whichever transaction commits first wins: cancellation changes status to `cancelled`, or the worker changes status to `purging`. There is no state in which cancellation can succeed after purge has started.
- Once status is `purging`, no owner or ordinary support action can cancel it. A manual intervention must be a separately authenticated and audited operator procedure, not a hidden rollback button.
- A retry never changes the original request timestamp or extends the grace window.
- Existing signed URLs may remain usable until their documented expiry (up to five minutes for public image URLs and ten minutes for authenticated preview URLs). The 30-day delay means this is normally far shorter than the recovery window; do not promise immediate revocation unless a verified provider mechanism is added.

## 10. Implementation stages after review

1. **Approve the trust boundary and retention policy.** Decide whether the dedicated PostgreSQL login plus private Storage gateway is acceptable, who operates it, how credentials rotate, and how audit receipts expire.
2. **Write and review database contracts.** Design the state/lease/audit tables, private capability, grants, lock order, and claim/heartbeat/retry/finalize RPCs. No migration is applied until separately authorized.
3. **Build the Storage gateway.** Add strict internal authentication, lease verification, exact-prefix enforcement, bounded batch removal, and safe responses. Do not expose the service-role key to the worker or app.
4. **Build the worker process.** Add a separate process entry point and graceful shutdown. Keep it independent of Next.js request lifecycle and user sessions.
5. **Add local disposable verification.** Cover lease races, cancellation-vs-claim, stale worker rejection, partial Storage failures, missing objects, pagination, cross-site denial, immutability bypass denial, FK ordering, and full retry/resume behavior. Tests are mandatory before any production deployment.
6. **Review deployment separately.** Only after code and tests pass, separately authorize a non-production worker deployment and secret provisioning. No production resource or hosted database changes are implied by this proposal.
7. **Enable destructive processing last.** Require a reviewed runbook, alerting, dry-run inventory mode, explicit operational approval, and a gradual enablement gate.

## 11. Acceptance criteria before any destructive execution

- No service-role key exists in the Next.js web application or worker process.
- The worker database login has no direct customer-table DML and no RLS bypass.
- The Storage gateway rejects arbitrary bucket/path requests and verifies a live lease for each batch.
- Claim/cancel race is serialized with a consistent site-then-request lock order.
- Stale workers cannot perform Storage or database operations.
- Partial batch deletion, ambiguous timeouts, process restarts, and expired leases resume without skipping or deleting unrelated objects.
- Publication history remains immutable to every ordinary role and can be removed only by the one-site transaction-scoped purge capability.
- The final relational transaction handles the current-publication FK and deletion-request FK safely.
- Completion is recorded only after Storage and all relational invariants are verified.
- All failure states remain non-public and non-editable.
- Local disposable tests, security review, and an operator runbook pass before any deployment.
- No account deletion is included in the site purge worker.

## 12. Explicitly not done

This proposal adds no code, migration, dependency, secret, schedule, worker service, Edge Function, database role, queue, or destructive capability. It does not change the current pending/cancelled state machine. It does not delete customer data or contact hosted Supabase, Render, Production, or GitHub Actions.


## 13. Security review findings and mandatory design corrections

This section is the authoritative security review. It supersedes any conflicting or less-specific wording in Sections 1–12. The proposal remains unapproved for destructive implementation.

### 13.1 Critical: the current deletion gate is not ready for a `purging` state

The staged migration's `public.is_site_deletion_pending(site_id)` returns true only when the request status is exactly `pending`. The current site-update trigger, public snapshot resolver, public asset resolver, and Storage RLS policies also test only `status = 'pending'`.

If a worker changes the request to `purging` as currently proposed, those existing checks stop matching. That can reopen public serving, site updates, Storage reads, and Storage inserts while deletion is in progress. This is a release-blocking flaw.

Before adding the state transition, replace the narrow predicate with one authoritative deletion-blocked predicate and update every consumer. At minimum, `pending`, `purging`, and `manual_review` must remain blocked. Only a successful owner cancellation before claim may restore access. A completed site no longer has a site row. Do not use a generic `failed` state that accidentally falls outside the blocked predicate.

The audit also found that the current Storage insert policy uses an ordinary `EXISTS` check and does not serialize the Storage upload transaction with the request transition. An upload that passed its policy check immediately before the request committed could finish after an initial object inventory.

Add a write-quiescence barrier before any purge is claimable. Preferred design: a deletion-blocked marker on the site row, updated in the same transaction as request creation, plus a Storage insert authorization helper that takes a conflicting row lock on that same gate row and checks the marker. The request's update lock must wait for any Storage insert transaction already holding the shared lock; later uploads must wait and then observe the committed blocked marker. Cancellation clears the marker only after the request is cancelled. The existing site-update trigger must explicitly permit only the controlled marker transitions and the final capability-authorized publication-pointer clear. This lock-based policy helper must be proven to execute within the Storage API's transaction as expected before launch. If that cannot be established, route all uploads through a controlled server-side gateway or use another verifiable write-quiescence mechanism. A grace period alone is not a concurrency proof.

### 13.2 Privilege and role matrix

Do not let the migration role, `postgres`, `service_role`, or any table owner become the owner of runtime purge functions.

Use distinct roles, provisioned in a reviewed migration:

| Role | Login | Allowed authority |
|---|---:|---|
| `site_purge_worker` | Yes | Claim eligible jobs, heartbeat, release/reschedule and report safe operational errors. No customer-table DML; no Storage key; no finalization EXECUTE. |
| `site_purge_gateway` | Yes | Execute only lease/capability validation and finalization entry points. No direct customer-table DML. Holds the Storage gateway's database credential. |
| `site_purge_job_owner` | No | Owns job-orchestration SECURITY DEFINER functions and has narrowly scoped rights on private job/lease tables only. |
| `site_purge_executor` | No | Owns the final relational purge function. Has explicit DML grants on only the required application tables and no table ownership or BYPASSRLS. |
| `site_purge_capability_owner` | No | Owns the private capability table and narrowly scoped issue/check functions. No application-table DML. |

Every runtime login must be `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`, have no membership in owner roles, and have no `CREATE` privilege in trusted schemas. `NOINHERIT` is useful defense in depth but is not a substitute for removing role memberships and preventing `SET ROLE`. Do not grant `TRUNCATE`.

The executor role must not own `sites`, `site_assets`, or `site_publications`; otherwise it would normally bypass RLS. Give it only the exact table privileges required and add role-specific RLS policies that require the private transaction capability for the exact site and operation. The capability-check helper must itself be tightly owned, non-exposed, schema-qualified, and executable only where needed.

All new SECURITY DEFINER functions belong in a non-exposed private schema. Set a safe fixed `search_path` (prefer `''` and fully qualified names), schema-qualify every relation/function/operator that is not in `pg_catalog`, revoke default `PUBLIC` EXECUTE and all unneeded role grants in the same transaction that creates each function, and set safe default privileges for future functions. Explicitly grant EXECUTE only to the worker or gateway login that needs that exact entry point. The current Supabase config exposes `public` and `graphql_public`, not a new private schema; keep the purge schema out of the Data API. Runtime access should use the dedicated database connections, not expose private RPCs by adding the schema to PostgREST.

### 13.3 Storage gateway: scope, authentication, and blast radius

The worker cannot list Storage objects under the proposed credential model. Therefore the gateway, not the worker, must own inventory, pagination, deletion, and verification. It derives the site ID from the database-issued job capability and uses the fixed bucket constant `site-media`. The gateway returns only bounded progress counts to the worker, not arbitrary path authority.

The Storage API's current `remove` operation has a maximum batch size of 1,000 objects. Use smaller bounded batches selected by the gateway. Prefer the current cursor-based listing API where supported by the pinned SDK; otherwise verify the exact pagination semantics and restart inventory safely after a delete batch. Do not advance a mutable offset through a shrinking collection.

A Supabase Edge Function defaults to platform JWT verification. If the worker calls it with a custom job capability rather than an end-user JWT, the function configuration must explicitly disable `verify_jwt` and the handler must authenticate the capability itself before any privileged work. Do not mistake an `apikey` header or publishable/secret API key for caller identity. Use a short-lived, opaque, database-issued token bound to request ID, site ID, lease generation, audience, and expiry; store only a verifier/hash in the database. The gateway validates it through its dedicated database login and consumes a one-use batch authorization before calling Storage. Apply request-size limits, strict method/content-type checks, replay protection, rate limits, secret rotation, and redacted logs.

Important limitation: Supabase secret/service-role keys bypass RLS and are project-wide elevated credentials. Keeping one only inside the gateway reduces exposure but does not make it a bucket-scoped or site-scoped credential. The gateway code's fixed bucket and prefix checks are application controls, not a permission boundary enforced by the key. Treat compromise of the gateway or its key as a project-level incident. If that blast radius is unacceptable, do not launch this design as written: isolate customer media in a separate project/provider with independently scoped credentials or adopt a separately verified Storage authorization model. Never describe the service-role key as least privilege.

### 13.4 Lease fencing and in-flight requests

A database lease cannot atomically revoke an HTTP request already accepted by the Storage service. A lease check immediately before `remove()` is not a distributed transaction.

Use a monotonically increasing claim generation in addition to a random lease token. Every gateway batch authorization is bound to that generation, request ID, site ID, exact prefix, and a unique one-use batch ID. The gateway checks the current generation immediately before each batch. A replacement generation prevents the old worker from starting additional batches.

An already-authorized in-flight batch may complete after lease replacement. The system must explicitly allow for this: batch paths are fixed to the same site, the operation is idempotent, and no batch can address another site or bucket. Do not claim strict instantaneous fencing. Keep network timeouts and batch sizes bounded, and let the next lease holder reconcile the same site's prefix from the beginning.

The claim routine must lock the site/gate row first and the request row second, matching the existing request/cancel order. It must claim a `pending` row only when `grace_until <= now()`; it must not start purge at request creation. It must atomically transition to `purging`, increment the generation, and set the lease. Heartbeat, retry, release, and gateway authorization all compare the generation and expiry. The worker cannot call finalization.

### 13.5 Corrected Storage-to-database phase order

The Storage gateway lists and deletes through the Storage API only. Supabase documents the Storage schema as queryable metadata but read-only for mutation; deleting `storage.objects` rows with SQL can orphan provider objects. Never use SQL to remove Storage objects or metadata.

The final empty check must account for Storage object versioning. Supabase Storage versioning is currently a public-alpha feature; deleting a path may create a delete marker while older versions remain. Before launch, explicitly verify whether versioning is enabled for `site-media`. Either enforce versioning off for this bucket or enumerate and remove every current/archived version and delete marker using the supported Storage API, then verify no versions remain. A normal path-only removal is not sufficient if retained versions exist.

The gateway owns the complete sequence: list the exact prefix; remove bounded batches; reconcile ambiguous responses; repeat until the Storage API reports no objects or versions. The final database function may additionally query `storage.objects` as read-only metadata verification, but must never mutate that schema.

Do not hold a PostgreSQL transaction open while calling Storage. Once the write-quiescence barrier is proven, the gateway can drain the prefix. If the barrier cannot be proven, split metadata cleanup and final site-row removal into separate phases and perform a final Storage sweep after metadata removal; do not commit a site deletion based on a single pre-cleanup empty listing.

### 13.6 Transaction-scoped capability and existing triggers

The current publication mutation trigger raises unconditionally for both UPDATE and DELETE, and the TRUNCATE trigger raises unconditionally. Merely adding a capability table does not override that trigger. The publication trigger must be revised so only a DELETE with an exact active capability is allowed; UPDATE remains rejected, and TRUNCATE remains rejected for every role. The sites update trigger must similarly allow only the precise publication-pointer clear under a matching capability. All other site updates remain blocked while deletion is blocked.

Bind the capability to `pg_current_xact_id()`, backend PID, site ID, request ID, claim generation, and a narrow operation enum. Create and remove it within the finalizer transaction. The private helper checks all fields and returns false by default. Add matching RLS policies for the executor role; do not rely on triggers alone. No worker/gateway login may insert, update, delete, or select capability rows directly. The executor must not have TRUNCATE.

The finalizer is the only entry point that can create this capability. It rechecks grace expiry, request state, site ownership relation, active claim generation, lease validity, and Storage-empty attestation. Its function owner is the dedicated NOLOGIN executor role, not `postgres` or the migration role.

### 13.7 Known foreign-key closure and cleanup order

The current staged schemas explicitly show these relationships:

- `sites.user_id -> auth.users.id ON DELETE CASCADE`.
- `site_assets.site_id -> sites.id ON DELETE RESTRICT` and `site_assets.owner_id -> auth.users.id ON DELETE RESTRICT`.
- `site_publications.site_id -> sites.id ON DELETE RESTRICT` and `site_publications.created_by -> auth.users.id ON DELETE RESTRICT`.
- `sites(id, published_version) -> site_publications(site_id, publication_version)`, DEFERRABLE INITIALLY DEFERRED.
- `site_deletion_requests.site_id -> sites.id ON DELETE RESTRICT` and `site_deletion_requests.owner_id -> auth.users.id ON DELETE RESTRICT`.

For the known rows, after Storage is empty: clear `sites.published_version` under the exact update capability; delete publication history under the exact DELETE capability; delete asset metadata; write the completion receipt; delete the live deletion request row; then delete the site. The request row must be removed before the site because of its RESTRICT FK. Do not delete the Auth user as part of site purge.

This is not yet a complete FK inventory. The branch file retrieval available in this review confirms the listed schema relationships but does not prove that no other staged migration or future domain/billing table references `sites`. Before implementation, scan every migration/schema blob on the target branch and query `pg_constraint` on a disposable local schema to enumerate all inbound FKs. Any unrecognized FK blocks destructive implementation until its retention/deletion policy is designed. Never rely on `ON DELETE CASCADE` to remove Storage-backed or immutable records.

### 13.8 Audit receipts and retention

Use a separate append-only operational receipt keyed by an opaque `request_id`, with no FK to the deleted site or Auth user. Keep only event type, timestamp, safe phase/error code, attempt count, and the minimum approved pseudonymous correlation field. Do not store object paths, snapshots, signed URLs, raw errors, credentials, email, or website content.

Append-only means protected from ordinary application/runtime roles, not cryptographically tamper-proof against a database owner or project administrator. Revoke UPDATE, DELETE, and TRUNCATE from all runtime roles; keep the receipt table owned by a separate NOLOGIN role; expose a narrow append function; and define a retention/expiry policy with access controls before implementation. Do not invent an indefinite retention period. Expiry/deletion of receipts must itself be a documented, separately authorized retention process. Record the completion receipt in the same transaction that removes the live request/site rows.

### 13.9 Versioning, verification, and approval gates

The current Supabase changelog/docs reviewed for this proposal show no new breaking change that invalidates the general worker pattern. They do document: Edge Functions default to JWT verification; secret API keys are elevated and bypass RLS; Storage `remove` is limited to 1,000 objects per call; Storage metadata may be queried but must not be mutated with SQL; and Storage object versioning can retain archived versions.

Before destructive implementation is authorized, the design must pass: (1) a full inbound-FK inventory, (2) a proof/test of the Storage upload write barrier, (3) RLS and role-grant tests showing each runtime role can do only its listed operations, (4) cancellation-vs-claim and lease-replacement race tests, (5) gateway replay/path/bucket/versioning tests, (6) immutable-publication capability tests, and (7) retry/resume tests for partial and ambiguous Storage outcomes. No such tests or migrations were run during this review.

**Review outcome:** conditional design approval only after these corrections are accepted; no approval to implement or enable destructive deletion. The site purge remains a separate, explicitly authorized future task.


## 13.10 Complete static database dependency and privilege inventory

This inventory was completed against `rebuild/clean-slate` at commit `d2d5a90419dabc7180d5cc905be216d748c044ea`. The recursive Git tree was not truncated. It contained 17 ordered SQL migrations under `supabase/migrations`, six declarative public table definitions plus the public schema/function definitions, and `supabase/tests/rls.sql`. All 17 migration blobs were inspected for table/constraint, function, trigger, policy, grant and revoke declarations. This is a source audit only: no database was started, no SQL was executed, and no live `pg_catalog` state was queried.

### Public and managed tables in the staged schema

| Table | RLS | Site purge relationship |
|---|---:|---|
| `public.profiles` | Enabled | `id -> auth.users.id ON DELETE CASCADE`; account-profile lifecycle only. |
| `public.sites` | Enabled | Root customer site row; `user_id -> auth.users.id ON DELETE CASCADE`; referenced by assets, publications and deletion requests. |
| `public.site_template_registry` | Enabled | Global template catalogue; no site FK. |
| `public.site_template_schema_registry` | Enabled | Global immutable validation contracts; no site FK. |
| `public.site_assets` | Enabled | Site-owned Storage metadata; site and Auth references are RESTRICT. |
| `public.site_publications` | Enabled | Immutable publication snapshots; site and Auth references are RESTRICT. |
| `public.site_deletion_requests` | Enabled | One live request per site; site and Auth references are RESTRICT. |

The relevant managed tables outside `public` are `auth.users`, `storage.objects`, and the Storage bucket metadata. The application migrations do not create a site-specific domain, billing, subscription, order, or custom-host table. This statement is limited to the complete staged SQL history in this branch; it is not a claim about untracked or hosted database objects.

### Complete declared foreign-key closure

The migration history declares these site/account relationships:

| Child column | Parent | Delete action | Purge consequence |
|---|---|---|---|
| `profiles.id` | `auth.users.id` | CASCADE | Profile follows account deletion. |
| `sites.user_id` | `auth.users.id` | CASCADE | Auth deletion attempts to cascade into sites. |
| `site_assets.site_id` | `sites.id` | RESTRICT | Assets must be removed before site. |
| `site_assets.owner_id` | `auth.users.id` | RESTRICT | Auth deletion is blocked while asset metadata remains. |
| `site_publications.site_id` | `sites.id` | RESTRICT | Publication history must be removed before site. |
| `site_publications.created_by` | `auth.users.id` | RESTRICT | Auth deletion is blocked while publication rows remain. |
| `site_deletion_requests.site_id` | `sites.id` | RESTRICT | Live request must be removed before site. |
| `site_deletion_requests.owner_id` | `auth.users.id` | RESTRICT | Auth deletion is blocked while request remains. |
| `sites(id, published_version)` | `site_publications(site_id, publication_version)` | NO ACTION, DEFERRABLE INITIALLY DEFERRED | Clear pointer before deleting publication history; constraint is checked at transaction end. |

The asset references in `site_publications.asset_ids uuid[]` are **not foreign keys**. They are semantic references validated by publication/draft code and the `can_delete_site_media_object` / `delete_site_asset_metadata` routines. The purge must remove all publication rows before asset metadata, and must not mistake the array for referential integrity enforced by PostgreSQL.

The site template IDs/versions are text values, not foreign keys to either template registry. There are no other declared inbound foreign keys to `public.sites` or `public.site_assets` in the 17 staged migrations. Storage object rows have no declared FK to `site_assets`; correspondence is enforced by bucket/path metadata and Storage RLS, not relational FK integrity.

**Account deletion remains blocked by design:** the site FK cascades from Auth, but the asset, publication and deletion-request RESTRICT references prevent an account deletion from silently cascading through Storage-backed or retained records. Site purge must never delete an Auth user. Account deletion requires its own separate, reviewed workflow.

### Complete trigger inventory

| Trigger | Table/event | Function and effect |
|---|---|---|
| `profiles_set_updated_at` | `profiles`, BEFORE UPDATE | `set_updated_at()`; timestamp only, SECURITY INVOKER. |
| `sites_set_updated_at` | `sites`, BEFORE UPDATE | `set_updated_at()`; timestamp only, SECURITY INVOKER. |
| `on_auth_user_created` | `auth.users`, AFTER INSERT | `handle_new_user()`; SECURITY DEFINER creates profile. |
| `site_template_schema_registry_immutable` | schema registry, BEFORE UPDATE OR DELETE, row | `reject_template_schema_mutation()`; unconditional reject. No TRUNCATE trigger is declared. |
| `site_template_schema_registry_validate_insert` | schema registry, BEFORE INSERT, row | `validate_template_schema_registry_insert()`; SECURITY DEFINER validates schema contract and size. |
| `site_template_registry_require_schema` | template registry, BEFORE INSERT OR selected UPDATE columns, row | `require_published_template_schema()`; SECURITY DEFINER requires exact immutable validation schema for published template. |
| `site_publications_immutable_update_delete` | publications, BEFORE UPDATE OR DELETE, row | `reject_site_publication_mutation()`; SECURITY INVOKER, unconditional reject. |
| `site_publications_immutable_truncate` | publications, BEFORE TRUNCATE, statement | Same reject function; unconditional reject. |
| `sites_reject_update_during_deletion` | sites, BEFORE UPDATE, row | `reject_site_update_during_deletion()`; SECURITY DEFINER rejects every update while helper reports pending. |
| `site_assets_reject_insert_during_deletion` | site_assets, BEFORE INSERT, row | `reject_site_asset_insert_during_deletion()`; SECURITY DEFINER locks the site row FOR UPDATE and rejects insert while pending. |

There is no declared `BEFORE DELETE` guard on `sites` or `site_assets`. The publication table has a DELETE guard. The deletion-request table has no trigger protecting status transitions, row deletion, or TRUNCATE. These absences matter because privileged roles bypass RLS and can use table grants directly.

### Complete RLS policy inventory

All seven public application tables above enable RLS. None of the inspected migrations declares `FORCE ROW LEVEL SECURITY`. Therefore table owners bypass RLS, and Supabase's `service_role` bypasses RLS by role attribute. A policy is not a substitute for revoking table privileges.

| Table | Policies in final migration state |
|---|---|
| `profiles` | `profiles_select_own`, `profiles_insert_own`, `profiles_update_own`. No delete policy. |
| `sites` | `sites_select_own`, `sites_insert_own`, `sites_update_own`, `sites_delete_own`. Authenticated table grants are later narrowed to SELECT only; policies alone do not grant operations. |
| `site_template_registry` | No row policies. Access is intended for privileged template publication operations. |
| `site_template_schema_registry` | No row policies. Access is intended for privileged schema registration/validation. |
| `site_assets` | `site_assets_select_own`, `site_assets_insert_own`. The earlier `site_assets_delete_own` policy is dropped by the immutable-publications migration. |
| `site_publications` | `site_publications_select_own`. No customer write policy. |
| `site_deletion_requests` | `site_deletion_requests_select_own`. Request/cancel use SECURITY DEFINER RPCs. |

Storage policies on `storage.objects`:

- `site_media_select_own`: authenticated owner read of matching asset objects, blocked only for deletion status `pending`.
- `site_media_insert_own`: authenticated owner insert of matching asset objects, blocked only for deletion status `pending`; it does not lock the site/request row.
- `site_media_delete_own`: authenticated deletion through `can_delete_site_media_object`, with the final definition also excluding pending requests.
- `site_media_select_published`: anonymous read only when `is_public_site_media_object` says the object belongs to the current publication.

The final definitions of public snapshot and asset predicates check `is_site_deletion_pending`; direct anonymous Storage reads route through `is_public_site_media_object -> is_public_site_asset`. The authenticated Storage read/insert/delete policies and `site_assets_insert_own` contain their own direct `status = 'pending'` tests. Every one of these checks must be updated consistently for `purging` and `manual_review`. PostgreSQL permissive policies combine with OR, so a new restrictive policy does not override an older permissive policy; replace/drop old policies or use a deliberate restrictive-policy design and verify the effective policy set.

### SECURITY DEFINER function inventory and source-level grants

The staged migrations declare 20 distinct SECURITY DEFINER functions. All inspected definitions set `search_path = ''`; none declares an explicit owner change. Function ownership is therefore determined by the role executing each migration and cannot be proven from repository text alone.

**Customer or public callable functions:**

- `handle_new_user()`: granted to `supabase_auth_admin`; Auth trigger entry point.
- `save_site_draft(uuid,bigint,jsonb,integer)`: granted to `authenticated`.
- `create_site_draft(text,text,text,text,integer)`: final overload granted to `authenticated`; obsolete overloads are dropped.
- `publish_site_snapshot(uuid,bigint,bigint)` and `rollback_site_publication(uuid,bigint,bigint)`: granted to `authenticated`.
- `can_delete_site_media_object(text,text)`: granted to `authenticated`.
- `delete_site_asset_metadata(uuid,uuid)`: granted to `authenticated`.
- `get_public_site_snapshot(uuid)`, `is_public_site_asset(uuid,uuid)`, and `get_public_site_asset(uuid,uuid)`: granted to `anon, authenticated`.
- `is_public_site_media_object(text,text)`: granted to `anon`.
- `request_site_deletion(uuid)` and `cancel_site_deletion(uuid)`: granted to `authenticated`.

**Internal helper or trigger functions:**

- `is_site_deletion_pending(uuid)` and `has_recent_authentication()`: PUBLIC/anon/authenticated execute revoked; invoked by privileged routines.
- `reject_template_schema_mutation()`, `require_published_template_schema()`, `validate_template_schema_registry_insert()`, `reject_site_update_during_deletion()`, and `reject_site_asset_insert_during_deletion()`: execute revoked from PUBLIC/anon/authenticated; trigger entry points.
- `handle_new_user()` is additionally restricted to the Auth admin role as noted above.

The inventory is intentionally of distinct final function identities; several earlier migrations replace the same `save_site_draft`, `create_site_draft`, and schema-validation definitions. Non-SECURITY-DEFINER helpers include `set_updated_at()`, `reject_site_publication_mutation()`, `site_snapshot_asset_ids(jsonb)`, URL/JSON/template validators, and other pure validation routines. These are not purge authorization functions.

Source-level grant caveats:

1. Most function definitions revoke `PUBLIC` execute and grant the intended role. This is good practice, but the repository does not explicitly pin function ownership. A new purge migration must create functions under explicit NOLOGIN owners or `ALTER FUNCTION ... OWNER TO` reviewed roles, then reapply exact grants.
2. The private helper `is_site_deletion_pending` is intentionally not callable by authenticated clients. New role-owned functions will need explicit internal EXECUTE grants to their function owners where ownership differs.
3. The current `public` schema is exposed by the local Data API configuration; a purge-private schema must remain outside `api.schemas` and must not be exposed through PostgREST.
4. No staged migration sets `FORCE ROW LEVEL SECURITY`. A SECURITY DEFINER owner that owns a table can bypass RLS; purge function owners must not own application tables.

### Newly confirmed high-severity service_role privilege gaps

The earlier proposal warned that the gateway's service-role key has project-wide elevated authority. The complete migration review identifies specific table-level consequences that must be fixed before using that key in a Storage gateway:

- `public.sites`: the later bounded-privilege migration explicitly revokes all service_role table privileges, then grants SELECT, INSERT, UPDATE, **DELETE**. The migration that restricts direct site deletion revokes DELETE only from PUBLIC, anon and authenticated, not service_role. Because service_role bypasses RLS and there is no site BEFORE DELETE trigger, a service-role PostgREST request can directly delete a site whenever FK constraints permit.
- `public.site_assets`: the media migration grants service_role SELECT, INSERT, UPDATE, **DELETE**. There is no BEFORE DELETE trigger. This permits direct metadata deletion without first proving Storage bytes are gone, bypassing `delete_site_asset_metadata`.
- `public.site_deletion_requests`: the deletion migration explicitly grants service_role **ALL**. This includes direct status mutation/deletion and TRUNCATE privilege. There is no trigger protecting the request state machine. A service-role client can bypass request/cancel RPC invariants.
- `public.site_publications`: the migration explicitly grants SELECT to service_role but does not first revoke all privileges from service_role. Effective ACL may therefore include Supabase default privileges not visible in the migration text. Do not assume SELECT-only until effective ACL is inspected.
- `public.site_template_schema_registry`: the migration grants service_role SELECT, INSERT but does not first revoke all privileges from service_role. Again, effective default ACL must be inspected. Its UPDATE/DELETE trigger does not protect TRUNCATE.
- `public.site_template_registry`: the bounded migration explicitly narrows service_role to SELECT, INSERT, UPDATE, DELETE; this is global template authority, not a site purge capability.

**Mandatory remediation before the gateway is approved:** explicitly `REVOKE ALL` from service_role on `sites`, `site_assets`, `site_publications`, and `site_deletion_requests`, then grant only separately justified operations. At minimum, do not leave service_role DELETE on sites/assets, and do not leave ALL/TRUNCATE on deletion requests. For any table that intentionally remains accessible to service_role, explicitly revoke first and grant the exact minimum set; do not rely on additive GRANT statements to narrow inherited/default privileges. Preserve required non-purge application behavior and verify the final ACL using `aclexplode`, `has_table_privilege`, `pg_roles.rolbypassrls`, and `pg_class.relforcerowsecurity` on a disposable local database before rollout. These are design requirements only; no ACL change was made.

A Storage gateway using the Supabase service-role key must be treated as capable of calling the project's Data API as service_role, not merely Storage Admin methods. Revoke unnecessary application-table privileges even if the gateway code only imports Storage APIs. Do not expose a general PostgREST client or arbitrary SQL execution surface from the gateway.

### Additional lifecycle blockers and corrections

1. **State constraint:** `site_deletion_requests_status_check` currently permits only `pending` and `cancelled`. The proposed `purging`, `completed`, and `manual_review` states cannot be written until a reviewed migration replaces this constraint. There are no attempt count, next-attempt, lease token, lease generation, lease expiry, or safe error-code columns today.
2. **No request immutability:** no trigger protects request state, grace deadline, owner, or site identity. Restrict service_role and add private state-transition routines with strict legal transitions; do not let the gateway directly update the request row.
3. **No site DELETE guard:** current customer grants block authenticated direct deletion, but service_role has DELETE. Add a site DELETE guard requiring the final exact purge capability, and revoke service_role direct DELETE.
4. **No asset DELETE guard:** the metadata RPC checks Storage absence and publication references, but service_role can currently delete metadata directly. Revoke direct service_role DELETE and make the capability/RLS/trigger boundary enforce the intended purge-only route.
5. **No request TRUNCATE guard:** service_role currently has ALL on the request table. Remove TRUNCATE and all unnecessary direct DML. A row trigger cannot stop TRUNCATE.
6. **Storage write race:** the asset metadata BEFORE INSERT trigger locks the site row, but Storage object INSERT RLS does not. A Storage upload may pass its policy check before request commit and finish after it. The write-quiescence barrier must cover the Storage API transaction itself, not merely metadata insertion.
7. **Public URL residual:** the deletion migration comments that already-issued signed URLs remain bearer URLs for up to five minutes; the gate prevents new issuance but does not revoke existing tokens. The grace period normally exceeds this, but document the maximum URL lifetime and do not claim instantaneous revocation.
8. **Immutable template schema TRUNCATE:** the schema registry has an UPDATE/DELETE trigger but no TRUNCATE trigger. Its current service_role grants do not explicitly include TRUNCATE, but the effective ACL is uncertain because service_role is not revoked before GRANT. Verify and explicitly remove TRUNCATE.
9. **No complete live catalog proof:** static migration review finds no additional inbound site FK, but only a disposable local catalog inspection can establish effective owners, default privileges, inherited role membership, triggers/policies after migration application, and actual FK closure. Hosted inspection remains prohibited by the current task.

### Required cleanup closure, revised

After a verified Storage write-quiescence barrier and complete Storage/version inventory, the final relational transaction must:

1. Lock site/gate row, then request row; validate the active generation and unexpired lease.
2. Verify the exact site-media prefix has no objects or retained versions.
3. Issue the transaction-bound capability for this exact site/request/generation.
4. Clear `sites.published_version` (the deferred composite FK pointer).
5. Delete `site_publications` under the exact publication DELETE capability.
6. Delete `site_assets` metadata only after Storage is confirmed empty.
7. Append the minimal detached completion receipt.
8. Delete the live `site_deletion_requests` row.
9. Delete the `sites` row under the exact site DELETE capability.
10. Remove/consume the capability before commit; all operations roll back together on failure.

The final transaction must be the only place that can delete relational site state. The Storage gateway performs byte deletion outside the DB transaction and can retry safely. No direct service_role or worker table DML may bypass these gates.

**Updated audit outcome:** the staged schema is now statically enumerated, but the current service_role ACLs on sites, assets and deletion requests are a concrete blocker—not just an abstract risk. The proposal remains design-only. No purge implementation is approved.
