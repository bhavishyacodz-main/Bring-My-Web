# Trusted Template Package Foundation

## Scope

Phase 1 of the clean-slate template-first flow establishes trusted, versioned package contracts and migrates the two launch templates from the legacy unified branch. It does not yet create sites or render customer-facing previews.

Implementation branch: `bhavishyacodz-main/Bring-My-Web` / `rebuild/clean-slate`.

Source repository: `black-jee/bringmyweb-backup`, branch `work/unified-activation`, tree `df3ae0d94f3dc206c12d376768836899f4210112`.

## Migrated packages

| Package | Stable ID | Version | Legacy schema blob | Legacy starter blob |
|---|---|---:|---|---|
| BioStudio | `tpl_biostudio_v1` | 1.0.0 | `97084aefd48a411930eb658d84bb5ab63737b433` | `882d54d73802315a63187c02e926c367cc787be1` |
| SkillBridge Education | `tpl_skillbridge_education_v1` | 1.0.0 | `1519f09050e85f90cdbc8e2fdaa7266a38b556cd` | `e539d25f11cb23693ec32a2de7dae01e262b8ebf` |

The original JSON schemas and default documents are preserved byte-for-byte under `src/features/templates/packages/<slug>/v1/`. The source design palettes and style/layout choices are migrated into `design-presets.ts`.

The old package renderer JSX and CSS have not yet been ported. These packages are marked unpublished in the new app until their new renderer/preview path is implemented and verified. Their upstream source status is retained as `active`; this is not equivalent to clean-slate release readiness.

## Contracts and registry

- `template-types.ts` defines JSON-only documents, editor modes, package identity, schema version, source provenance and mode readiness.
- `template-registry.ts` registers exactly the two approved launch packages. It resolves only exact package IDs or known slugs; no user-supplied module paths or dynamic imports are accepted.
- Bundled schema, default document and manifest identities are checked together at module initialization.
- Package data is recursively frozen; callers receive a deep JSON clone when starting a new draft.
- All four editor modes are represented in the product contract. Easy and Simple are schema-backed; Advanced is planned; Professional is limited by the source package capability contract. This does not claim those modes are already implemented in the new app.
- `validate-template-document.ts` checks root/site/section structure, section identity and uniqueness, allowed section types, required and singleton sections, package-specific section props, JSON-only metadata and unknown fields.
- `tests/templates.test.ts` covers the two exact packages, starter validation, ID/slug resolution, defensive cloning, unknown packages/sections, duplicate IDs, required sections and rejected extra fields.

## Publication gate

The upstream register lists BioStudio and SkillBridge Education as the two active launch templates. The clean-slate registry deliberately marks them `unpublished` until the new React renderers, accessible preview pages and mounted browser acceptance exist. `listPublishedTemplates()` therefore returns no customer-visible packages yet; internal package discovery remains available for migration tests.

## Verification status

A direct schema/default-document compatibility check was run against both original package files: BioStudio (8 document sections / 8 schema section definitions) and SkillBridge Education (14 document sections / 15 schema section definitions) both passed, with no validation issues. The extra SkillBridge schema section is optional.

CI workflow `50407273840` ran against the initial registry commit. Its TypeScript, lint, synthetic tests, dependency audit and production build steps completed successfully; the separate disposable local Supabase/Auth job was still in progress at the time of this report. Follow-up workflow `50407445941` targets the tightened validator commit and must complete before claiming the final Phase 1 CI result.

## Explicit exclusions

- No AI Assist UI, provider, model dependency, prompt or AI workflow.
- No site creation writes, template-version database migration, customer preview route or renderer yet.
- No legacy repository changes, Production `main`, hosted Supabase, secrets, deployments, payments or customer data changes.
