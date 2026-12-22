# Historical Technology Snapshot

## Purpose

This is a limited, read-only snapshot of the historical source tree to inform clean-slate decisions. It is not an endorsement to copy the old architecture, dependencies, deployment setup, or database migrations.

## Inspected source reference

- Repository: `black-jee/bringmyweb-backup`
- Branch inspected: `work/unified-activation`
- Branch HEAD observed: `df3ae0d94f3dc206c12d376768836899f4210112`
- Commit date reported by GitHub: 2026-12-16
- Tree SHA: `94afbf1f001cacbef05f0273e13e31c157733ea8`
- The branch endpoint was read directly. No changes were made to the historical repository.

## Observed application stack

The inspected branch's `package.json` and `vite.config.js` indicate:

- React 19.1.1 and React DOM 19.1.1
- Vite 6.4.6 with the React plugin
- TypeScript 5.8.3 as a development dependency
- Supabase JavaScript client 2.57.0
- Browser icon package: lucide-react 0.468.0
- ESM package configuration
- Vite build scripts and a large collection of Node/Deno test scripts
- Supabase Edge Function source and SQL migration/proposal directories are present in the repository.

## Important limitations

- This is a source snapshot, not proof that every listed package or function is deployed or operational.
- The old project contains extensive release gates, test scripts, provider integrations, and migration/proposal history. Their presence does not prove correctness or successful execution.
- The historical source is being used to identify product capabilities and potentially reusable implementation ideas, not as a template to copy wholesale.
- No old source code has been copied into the new repository.
- No old customer, payment, affiliate, or other production data has been imported.

## Decision still required

Before scaffolding the new application, choose whether React + Vite remains the frontend foundation or whether a different framework should be selected after architecture review. Backend responsibilities and provider integrations should be designed independently of this frontend decision.
