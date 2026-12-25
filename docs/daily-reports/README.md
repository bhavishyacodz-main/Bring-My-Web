# Daily Engineering Reports

This directory is the chronological record of BringMyWeb rebuild work.

## Rules

- Create one report per working day using `YYYY-MM-DD.md`.
- Update the current day's report as work progresses; do not rewrite or erase prior-day history.
- Record completed work, changed paths, branch and commit SHAs, database/migration activity, tests and exact outcomes, security/release checks, failures and corrections, blockers, decisions/approvals, and the next precise continuation point.
- Distinguish verified facts from assumptions and unverified work.
- Never include secrets, tokens, passwords, private keys, or sensitive customer/payment data.
- A report is an evidence log, not a claim that an entire phase is complete.

## Reports

- [2026-12-19](./2026-12-19.md) — Repository initialization and rebuild governance.
- [2026-12-22](./2026-12-22.md) — Rebuild migration parity, billing schema access, security advisor review, and remaining release gates.
- [2026-12-24](./2026-12-24.md) — exact 126/126 hosted migration parity, live security review, source audit and user-reported passing `check:all`.
- [2026-12-25](./2026-12-25.md) — 163/144 migration ledger refresh, Gym timestamp/identity hardening, FK index and communication tenant-retention contracts, and outstanding isolation/release gates.
