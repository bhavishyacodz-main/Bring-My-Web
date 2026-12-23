# BringMyWeb performance baseline — 2026-12-23

Branch: `work/unified-studio-replacement`  
Supabase project: `noclvtkwkgyxatfjokra`

## Implemented

- Public `/s/*` pages and `/api/public/*` requests bypass the Supabase session-refresh proxy. Private application routes retain the proxy and server-side user authorization.
- Published BioStudio, Gym and SkillBridge templates are dynamically imported as separate SSR-capable chunks.
- Gym dashboard first render uses the owner-scoped `gym_dashboard_bootstrap(uuid)` RPC. The RPC is `SECURITY INVOKER`, has a fixed empty search path, checks `auth.uid()` and the site owner, and is granted only to authenticated users.
- Public site media uses a bounded batch authorization RPC followed by Supabase Storage `createSignedUrls`. The batch RPC returns only assets still referenced by the current entitled publication, and rejects manifests larger than 500 IDs. The existing per-asset endpoint remains as a fallback and for social metadata.
- Published pages remain force-dynamic with `revalidate = 0`: entitlement, deletion and publication availability are checked live. Signed media URLs expire after five minutes.
- Detailed Gym member, payment and reminder histories remain lazy-loaded.

## Current source-size baseline

| Stylesheet | Bytes | Approx. KiB | Budget |
|---|---:|---:|---:|
| `src/app/globals.css` | 174,750 | 170.7 | 180 KiB |
| BioStudio | 19,232 | 18.8 | 24 KiB |
| Gym | 16,346 | 16.0 | 20 KiB |
| SkillBridge | 51,025 | 49.8 | 55 KiB |

The budgets are regression ceilings, not evidence that the stylesheets have been fully split by route.

## Performance check

Run:

```bash
npm run check:performance
```

It checks the source-level performance contracts, stylesheet budgets, and bundled image sizes. If a production build already exists, it also reports aggregate JavaScript/CSS chunk sizes and the five largest JavaScript chunks.

`npm run check:all` now runs the performance check immediately after the production build.

## Not yet measured

The GitHub connector cannot run the local Next.js build, browser profiling or Lighthouse in this repository. No real Render cold/warm response time, Core Web Vitals, mobile LCP/INP/CLS, or production JavaScript transfer size is claimed here.

The next local verification is `npm run check:all` from the Termux checkout. Then run Lighthouse against a running deployment for each published template and compare mobile results before and after these changes. Keep public-site caching disabled unless live entitlement and deletion checks remain in the request path.
