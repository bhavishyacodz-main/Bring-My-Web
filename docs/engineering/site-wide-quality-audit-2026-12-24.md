# BringMyWeb site-wide quality audit — 2026-12-24

## Scope and method

Audit target: `work/unified-studio-replacement`.

The repository tree contains 640 tracked files, including 20 application pages, 29 API route files, and 117 test files. This pass reviewed the route inventory, shared page/layout entry points, authentication and account forms, dashboard/catalogue/billing components, site and publication APIs, payment/webhook/owner APIs, public-site rendering and asset delivery, template document validation, launch-template styles, Creative Studio styles, and the existing quality/test runner.

This is a broad source-level audit, not a claim that all 640 files were manually reviewed line by line or that browser/runtime acceptance has passed.

## Confirmed fixes in this pass

### Creative Studio theme coverage

Added dark-mode overrides in `src/site-studio/editor/stack-mode-theme.css` for secondary editor surfaces that previously retained light-only styling:

- Stack Mode carousel manager, its fields, cards, buttons, preview and upload status.
- BioStudio item discovery and photo guidance panels.
- Sticky finish rows and BioStudio publishing guide.
- Crop-guide controls.

These selectors are scoped to editor UI; customer website preview styles remain separate.

### Image failure recovery across launch templates

- `src/features/templates/sample-preview.js`: `recoverSampleImage` now reports whether a curated sample fallback was actually applied.
- BioStudio: failed customer images now switch to an accessible unavailable/replacement placeholder instead of leaving a broken image.
- SkillBridge: image slots, header logos, and carousel slides now recover sample illustrations where available and otherwise show an unavailable fallback or hide the failed logo.
- Gym Membership Manager: the preceding audit pass added separate empty/missing/failed image handling and image-free public layouts.

### Customer theme isolation

Checked the launch-template stylesheets for BioStudio, Gym, and SkillBridge. Their public styles do not depend on account-level `:root[data-theme]`, `--background`, or `--text` selectors. The Gym-specific account-theme overrides were replaced with customer-owned Gym palette tokens in the preceding pass.

### Regression coverage added

- `tests/theme-and-enquiry-ui.test.tsx`: checks dark-mode selectors for secondary editor tools and guards customer-template/account-theme isolation.
- `tests/template-image-accessibility.test.ts`: checks sample fallback outcomes and failed-image recovery for BioStudio and SkillBridge.
- Earlier Gym and Unified Studio tests cover Gym branding, editable proof/plan copy, image failure states, navigation, and theme placement.

## Existing protections verified during source review

- Template documents are bounded by depth/node limits and customer URL fields are validated against safe destinations.
- Public-site snapshots validate publication/template availability and asset IDs against the published snapshot.
- Public assets are authorized through the public-site RPC contract and delivered with short-lived signed URLs; the public page sets a no-referrer policy.
- Site draft and publication writes use authenticated ownership, bounded request bodies, same-origin checks for mutations, and revision/conflict checks.
- Publication readiness and publish writes check entitlement and media references.
- Site deletion requires recent authentication and uses an RPC contract.
- Razorpay webhooks verify signatures; payment flows include idempotency/reconciliation paths.
- Owner commercial/refund endpoints check owner identity and step-up MFA.
- Public enquiry submission validates consent and payload bounds and includes a honeypot/rate-limit contract.
- Public-site structured data escapes `<` before insertion into its JSON-LD script.

These are source-level findings; they do not prove the hosted database, provider credentials, or live payment behaviour.

## Remaining acceptance work

1. Run the consolidated local check after these latest changes: typecheck, unit/component tests, lint, dead-code/safety checks, PostgreSQL/PGlite contracts, production build, and performance budgets.
2. Run browser acceptance against disposable local data, including the existing template-preview and rental operations suites.
3. Verify real mobile interactions on-device: touch-to-edit, scroll-versus-tap, crop/drag, keyboard/dock overlap, save/reopen, undo/redo, and preview/public parity.
4. Verify external deployment configuration and live provider integrations separately. No hosted services were changed in this audit.

## Change boundaries

- Target branch only: `work/unified-studio-replacement`.
- `main` remains at `7eca3516bc466fc136a48e5d9fb47ce0f57f6390`.
- No GitHub Actions were run.
- No Render deployment was triggered.
- No hosted Supabase data or schema was changed.
- No live Razorpay transaction was created.

## Verification status

Static source assertions and repository tree inspection were completed. The automated test suite and browser/device acceptance have **not** been run by this audit pass. Do not treat this report as a launch approval.
