# RentAnything Auto Edition | Private preview

The bundled package `tpl_rentanything_auto_v1` is unpublished. It has no live renderer, customer catalogue entry, registered database template, booking endpoint, merchant account or real customer data. All operations are simulated in one browser tab. Reset demo or reload to clear them. The owner and renter tabs simulate two perspectives and provide no authentication boundary. Do not enter personal data.

## Run locally

Use the repository's Node version and lock file. Start the development server with local-only Supabase configuration. The app proxy requires a URL and a publishable-key-shaped value even when browsing the demo with no session.

```sh
npm ci
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_synthetic_local_only npm run dev -- --hostname 127.0.0.1
```

Open `/dev/template-previews/rent-anything-auto`. Use the editor to change business name, palette, hero and fleet layout. Bookings and amounts are separate from the editable website document.

## Walkthrough

1. Request a Creta for the default three days. Inspect the ₹7,497 fare and ₹5,000 deposit.
2. In Fleet Studio, choose Phone · Creta before offering the pending request. The first Creta is under maintenance and the second is now occupied. Try issuing the offer. Clear phone blocks and try again.
3. In My trips accept the sample offer. Verify the sample receipt in Fleet Studio, confirm the handover checklist, then simulate pickup.
4. Use the example return readings. The extra 100 km cost ₹800. The fuel cost is ₹400. Finish inspection and record a ₹3,800 settlement. No funds move.
5. Reset and choose With driver. The original dates conflict with the driver's time off. Choose the suggested later time, enter a fictional destination and request a quote. Send an offer and advance the clock 30 minutes to test expiry.

## Verify

```sh
npm test -- tests/rentals tests/templates.test.ts tests/template-catalogue.test.ts tests/template-section-library.test.ts
node tests/rentals/availability.postgres.mjs
node tests/rentals/preview.browser.mjs 3000
```

The last command requires the running development server and Playwright Chromium. Set LOCAL_CHROMIUM to a local browser executable if needed.

The PGlite test uses only an in-memory database. To repeat the independent PostgreSQL race, use a fresh disposable local database with btree_gist. Apply availability.fixture.sql only there. Begin a transaction on each connection. Insert the same site, vehicle and time range in session A and then B without committing A. B must wait. Commit A and check B receives exclusion violation 23P01, then roll B back. Repeat with a driver collision after inserting a different vehicle in B. That vehicle must be free after rollback. This fixture is a proof of the interval constraint only. It has no customer permissions, hold cleanup or hosted migrations.

## Before real bookings

Build site-scoped owner and guest permissions, authoritative server quotes and allocation transactions, real receipt reconciliation, private inspection storage, cancellation and incident flows. Enforce entitlement, operator and service eligibility separately. The simulation advances trip milestones on demand and does not implement a live scheduler. No data or fixture in this directory should be applied to a hosted project.
