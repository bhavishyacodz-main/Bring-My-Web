# Branch and Release Policy

## Branch roles

| Branch | Role | Rule |
| --- | --- | --- |
| `main` | Production | Only reviewed, tested, explicitly approved release changes. |
| `rebuild/clean-slate` | Development | Active clean-slate implementation and integration branch. |

## Development flow

1. Implement and test work on `rebuild/clean-slate` or a short-lived task branch based on it.
2. Keep changes scoped, reviewable, and documented.
3. Verify the exact commit, changed files, tests, and relevant migration state.
4. Prepare a release summary and rollback/recovery notes.
5. Promote to `main` only after explicit owner approval.

## Database safety

- The designated Supabase project is Production, not a general-purpose test database.
- Use local/isolated database instances, mocks, and synthetic fixtures for destructive or repeatable tests.
- Do not replay historical migrations into the clean-slate database.
- Build one authoritative baseline from verified product requirements, then add ordered forward migrations.
- Verify migration application state from the target database before reporting success.

## Payment and external side-effect safety

- Provider test mode is the initial payment integration target.
- Live payment processing, real refunds, payouts, and externally visible financial actions require explicit approval.
- Verify webhook signatures, idempotency, event ordering/retries, reconciliation, and auditability.
- Never treat an internal database status alone as proof that a provider-side financial action occurred.

## Release gate

A release is not ready solely because it builds. Require relevant automated tests, migration verification, security review, end-to-end acceptance evidence, operational configuration review, and a documented recovery path. A deployment or promotion is a separate action requiring approval.
