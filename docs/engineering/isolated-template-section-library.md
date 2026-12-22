# Isolated Template Packages and Ready-Made Section Library

## Audit baseline — 2026-12-19

The clean-slate branch already contains two trusted, versioned packages:

- `tpl_biostudio_v1` — BioStudio, with its own renderer, stylesheet, schema, default document and design-preset module.
- `tpl_skillbridge_education_v1` — SkillBridge Education, with its own renderer, stylesheets, schema, default document and design-preset module.

The trusted registry resolves exact IDs/slugs, freezes bundled package data, validates starter documents, and keeps both packages unpublished. The shared editor and preview renderer resolve those packages through the trusted registry.

Existing design customisation is not uniform by design: BioStudio has its own palettes, global header/product/contact/footer choices and selected section layouts; SkillBridge has its own palettes and per-section layout combinations bundled in its named styles. These are valuable package-owned capabilities and must not be flattened into a universal design vocabulary.

## Audit findings

1. Package source isolation exists, but the editor-facing ready-made section choices are distributed across package-specific JavaScript modules and are not yet exposed through a common read-only discovery contract.
2. The existing choices differ between templates. A variant ID valid in one package must not become available to another package merely because the label or section name looks similar.
3. BioStudio's current section layout map covers hero, about and services, with separate global choices for header, products, contact and footer.
4. SkillBridge's named styles define section-specific layout variants for header, hero, trust bar, services, about, pricing, FAQ, enquiry form and footer.
5. The customer-facing product now exposes one Easy Editor. Historical `metadata.advancedEditor` values remain a renderer-compatibility concern, not a separate editor mode or a template readiness capability.
6. The inspected package contracts do not yet define a verified animation capability/preview contract. Animation controls must not be advertised as functional until package-owned motion definitions, renderer support, reduced-motion behaviour and tests exist.

## Implementation plan

### Step 1 — package-scoped section discovery (implemented)

- Add a read-only section-library contract that returns ready-made groups for one exact registered template.
- Build each package's catalogue from its existing package-owned choices; do not invent cross-template compatibility.
- Normalize package slug and stable ID to the same canonical package identity.
- Return immutable catalogues and fail closed for unknown package IDs, section groups and variants.
- Add tests proving isolation, alias resolution, unknown-template rejection and immutable results.

### Step 2 — safe editor integration (first UI slice implemented)

- Added `ReadyMadeSectionPicker` to the shared editor inspector. It only displays variants for the active template and selected section type.
- Only render choices returned for the active site's immutable template ID/version.
- Added an explicit Preview design action that renders a temporary document snapshot; Apply design is enabled only for the selected, previewed package-owned variant.
- Applying uses `applyReadyMadeSectionVariant`, which rejects unknown sections and cross-package variants, changes only the selected section layout, and leaves all other sections untouched. The editor commit path adds the change to existing undo history and clears redo history.
- The shared editor commit path validates the resulting document against the active trusted package schema and protects package-required sections. Legacy Advanced lock flags are not an Easy Editor authorization boundary; legacy rendering metadata remains read-only.
- Preserve the existing save/revision conflict and recovery boundaries.

### Step 3 — expand package-owned libraries

- Add more ready-made variants inside each package's own folder and tests.
- Add package-owned palette, typography, button, spacing, background and motion catalogues only where the renderer supports them.
- Give each option a stable ID, label, compatible section types, supported Easy Editor workflows and a versioned configuration schema.
- Add accessible reduced-motion handling before enabling animation choices.
- Keep business-purpose capabilities (enquiries, product purchase, bookings, etc.) separate from visual section variants.

### Step 4 — verification and release controls

- Run unit tests, typecheck, lint, production build and mounted browser tests.
- Run disposable local Supabase/Auth integration to protect draft persistence and revision conflicts.
- Keep all template publication statuses unchanged (unpublished) until a separate release review.
- Update this document and the dated daily report with exact-tip evidence.

## Implemented discovery and editor slice

Added `src/features/templates/section-library.ts` as a shared read-only discovery boundary. It derives BioStudio choices from BioStudio's own preset module and SkillBridge choices from SkillBridge's own style definitions. It exposes canonical-ID/slug lookup and package-scoped variant checks, without changing either template's schema, default document, renderer, publication status or customer data.

Added `tests/template-section-library.test.ts` to verify package isolation, canonical alias equivalence, template-specific variants, unknown-template rejection and immutable catalogue results.

This slice does not yet add editor UI, apply actions, new animations or publication changes. Those are subsequent steps and must be implemented and verified separately.


## Current editor contract — 2026-12-20

BringMyWeb now exposes Easy Editor only. Simple, Advanced Visual, and Professional workspace branches, their dedicated UI/model modules, and their mode-specific browser tests have been removed. Template-specific guided areas, package-owned design controls, ready-made section choices, schema-derived fields and collections, section management, responsive preview, validation, undo/redo, explicit draft saving, and revision-aware browser recovery remain in the shared workspace.

The renderer continues to read legacy `metadata.advancedEditor` visibility and responsive layout values so older saved documents keep their intended appearance. This is deliberately independent of the retired editor modules. Regression tests construct legacy metadata fixtures directly; no legacy mode UI is mounted or advertised.

The Easy-only refactor and updated browser acceptance checks require a fresh consolidated local verification. Historical CI notes above describe earlier branch states and are not evidence for the current branch tip.
