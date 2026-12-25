# Responsive browser acceptance

The responsive browser suite is part of the opt-in browser acceptance run. It checks public and authenticated BringMyWeb pages in both themes at 9 viewport sizes, and fails on accidental document overflow, unnamed buttons, uncaught page errors, or browser-console errors.

## Prerequisites

1. Start the local Next.js app with the repository's normal local environment.
2. Install Chromium for the installed Playwright version: `npx playwright install chromium`.
3. Create a Playwright storage-state file from a local authenticated test account. Do not commit it.
4. Supply a general site ID, a Gym Membership Manager site ID, and the public path of a published Gym site.

## Environment

```sh
export BMW_BASE_URL=http://127.0.0.1:3000
export BMW_UI_STORAGE_STATE=/absolute/path/to/local-storage-state.json
export BMW_UI_SITE_ID=<local-test-site-uuid>
export BMW_UI_GYM_SITE_ID=<local-gym-site-uuid>
export BMW_UI_GYM_PUBLIC_PATH=/s/<published-gym-public-slug>
```

Run the dedicated suite:

```sh
npm run test:ui-responsive
```

It is also included in `npm run test:browser`, which is called by `npm run check:all` when `BMW_RUN_BROWSER=1`.

The suite intentionally fails at startup when required local test fixtures are missing. It does not silently skip protected pages or report unauthenticated redirects as passing tests. It does not use hosted production credentials or modify hosted Supabase.
