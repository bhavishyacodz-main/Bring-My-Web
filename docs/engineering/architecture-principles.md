# Architecture Principles

These principles apply to every major BringMyWeb subsystem: identity, website building, publishing, entitlements, payments, refunds, affiliates, administration, storage, notifications, and integrations.

## 1. Modular boundaries

- Give each domain a clear responsibility and documented interface.
- Keep business rules out of UI components and provider-specific transport code.
- Prefer explicit contracts between modules over hidden cross-module dependencies.
- Avoid circular dependencies and shared mutable state.

## 2. Flexibility without overengineering

- Make genuine business policies configurable where change is likely (for example, plan durations, eligibility, provider selection, fee rules, and feature availability).
- Keep configuration validated, typed, versioned where appropriate, and auditable.
- Do not create speculative plugin systems or abstraction layers without a real use case.
- Prefer a small stable interface with replaceable implementations.

## 3. Provider independence

For external services such as payment, email, messaging, analytics, and file delivery:

- Separate domain workflows from provider adapters.
- Define normalized internal request/result/error contracts.
- Keep provider identifiers and raw payloads alongside normalized records when required for reconciliation and support.
- Make provider capabilities explicit; do not pretend all providers support identical features.
- Select providers through controlled server-side configuration, never untrusted client input.

## 4. Reliable workflows and external side effects

- Model long-running workflows with explicit states and allowed transitions.
- Make retries safe through idempotency keys, uniqueness constraints, and deduplication.
- Treat webhooks as untrusted, repeatable, potentially delayed or out-of-order inputs.
- Record attempts, outcomes, provider references, and reconciliation evidence.
- Use transactional outbox/inbox patterns or equivalent durable coordination when a database transaction must coordinate with an external side effect.
- Never infer that a provider-side payment, refund, email, or payout succeeded merely because an internal row was written.

## 5. Security and tenancy

- Enforce authorization on the server and in the database; UI hiding is not access control.
- Define tenant ownership and access rules explicitly for every customer-owned resource.
- Use least privilege, deny-by-default policies, and narrowly scoped privileged operations.
- Never expose privileged keys or trust client-supplied prices, entitlements, roles, or provider status.
- Keep secrets out of source control, client bundles, and diagnostic output.

## 6. Data integrity and evolution

- Use database constraints for invariants that must hold under concurrency.
- Store money in integer minor units with an explicit currency.
- Preserve auditable financial ledgers rather than relying only on mutable balance snapshots.
- Use ordered, forward-only migrations from a clean authoritative baseline.
- Plan compatibility and backfills explicitly before changing persisted contracts.

## 7. Observability and recovery

- Use structured logs with correlation identifiers and safe redaction.
- Record audit events for sensitive administrative and financial actions.
- Define timeouts, bounded retries, dead-letter/manual-review paths, and reconciliation procedures.
- Document operational runbooks and recovery/rollback limits.

## 8. Verification

- Test domain logic independently from providers.
- Use mocks and synthetic fixtures for repeatable tests.
- Test concurrency, duplicate delivery, retries, invalid transitions, and partial failures.
- Separate static inspection, unit/integration tests, database execution, provider-signed tests, and browser acceptance evidence.
- A feature is complete only when its required verification evidence is recorded.

## 9. Frontend framework boundary

The approved application foundation is **Next.js App Router + React + TypeScript** (see ADR 0001).

- Use server rendering/static generation for public pages where it improves delivery and discoverability.
- Use client components for genuinely interactive experiences, including the visual editor.
- Treat server/client component boundaries and caching behavior as explicit design decisions.
- Keep tenant-specific and personalized responses out of shared caches unless isolation is proven.
- Keep core business rules independent of React and Next.js: payments, subscriptions/entitlements, affiliates, publishing lifecycle, authorization policy, and financial reconciliation.
- Next.js is not a requirement to host on Vercel; Render remains a viable target.
- Do not assume the framework automatically provides security, performance, or correct authorization.

## 10. Decision rule

Choose the simplest design that satisfies current requirements while preserving a credible path to likely future needs. Record material architecture decisions and their trade-offs. Do not sacrifice correctness or security for abstraction, and do not hardcode policies merely to ship faster.
