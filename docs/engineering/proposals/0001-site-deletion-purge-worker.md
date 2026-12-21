# Proposal 0001: Privileged, retryable site-deletion purge worker

- **Status:** Proposed; not implemented or approved for destructive execution
- **Date:** 2026-12-21
- **Scope:** Site deletion only. Account deletion is explicitly out of scope.
- **Decision owner:** BringMyWeb project

## 1. Executive decision

Do not add purge logic to a customer-facing Next.js route, the existing authenticated media service, or a browser action.

The recommended target is a separately deployed Node.js background worker on the existing hosting platform, with a dedicated database login restricted to a small set of SECURITY DEFINER job functions. The worker must not receive the Supabase service-role key. A narrowly scoped private Supabase Edge Function should be the only component holding the service-role key needed for Storage Admin removal. That Storage gateway must validate every request against the active database lease and an exact site-media object prefix before removing anything.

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
   - The database owner/migration role owns the privileged functions and private capability tables. The worker login does not own them.

### Security invariants

- A customer JWT, including an authenticated owner JWT, can never claim or execute a purge.
- A worker database credential cannot directly delete a site, publication, asset row, Auth user, or Storage object.
- A Storage gateway request without a valid active lease is rejected.
- A valid lease is bound to one site, one deletion request, one worker claim, and the exact `site-media/<site-uuid>/` prefix.
- A stale worker cannot continue after its lease is replaced.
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
- The worker renews before a bounded operation and stops work when renewal fails.
- Use exponential backoff with a capped delay and jitter. Classify transient network/5xx/rate-limit failures separately from permanent authorization/schema/invariant failures.
- A manual-review state remains fail-closed and must page/alert operators; it must never auto-unpublish the site or reopen it.

## 6. Storage inventory and retry algorithm

Storage is not protected by relational foreign keys. The worker must remove bytes before deleting metadata.

1. Claim one site job and verify the active lease.
2. List objects using the Storage API in bucket `site-media`, constrained to the exact `<site-uuid>/` prefix.
3. Process a small bounded batch (for example, 50–100 paths; final value determined by provider limits and observed latency).
4. Ask the private gateway to authorize the exact paths against the active lease and then remove them.
5. Verify the batch by listing again and, in the final verification step, checking the Storage metadata table for any remaining object under that exact prefix.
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

Instead, use a private capability table inaccessible to PUBLIC, anon, authenticated, and the worker login. The privileged SECURITY DEFINER purge function inserts a short-lived capability row bound to `txid_current()`, backend identity, and exact site ID; the publication/site guard triggers consult that table. The capability row is created and consumed inside the same transaction and cannot be inserted directly by the worker role. The function removes the capability before commit, with transaction rollback cleaning it up on error.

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
