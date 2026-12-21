# RentAnything Auto Edition | Private preview

The bundled package `tpl_rentanything_auto_v1` is visible in the gallery by default on the dedicated rental branch. The editor and development preview are deliberately simulated in one tab. The published renderer uses the separate database workflow described below. Reset demo or reload to clear them. The owner and renter tabs simulate two perspectives and provide no authentication boundary. Do not enter personal data.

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

## Persistent rental pilot

The migration `20261221230000_rental_operations.sql` adds an unpublished registry entry, a private rental schema and one public RPC. It requires the existing immutable publication schema. Never expose the rental schema via the Data API. Browser code needs only the standard public configuration. The signed-in owner is checked inside the database. The guest uses a random per-request capability in the POST body. Only its digest is stored. Treat browser storage as private, avoid logging request bodies, and use Forget on a shared device. Losing the browser data loses guest access. The operator can still locate the trip by phone and reference.

### Test locally

`npm run check:all` includes the isolated SQL suite. To run only the new database coverage use `node tests/rentals/operations.postgres.mjs`. This loads the branch migrations from scratch in memory. It uses synthetic Auth and Storage tables, two user identities, real database roles and the actual publication and rental functions.

For the browser test, stop any other process on local port 54321. Run a separate local Next.js server with the pilot enabled. Never point this test at a hosted deployment.

```sh
NEXT_PUBLIC_RENTAL_PILOT=true NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_synthetic_local_only npm run dev -- --hostname 127.0.0.1 --port 3745
```

Run `node tests/rentals/operations.browser.mjs 3745` from another terminal. It uses Chromium, a loopback HTTP test double for Supabase Auth and REST, and the same SQL as the pilot. The public site and Fleet Studio are real Next.js routes. To test the opt-out, set `NEXT_PUBLIC_RENTAL_PILOT=false` on both a fresh server and the preview test process. The test expects a 404 only in that mode.

### Operator flow

1. Create a rental site in a pilot environment. Edit the name, city, pickup point, colours, layout and instructions. Publish a saved version. Publishing and rolling back a version leave fleet and booking data intact.
2. In My Sites, open Fleet Studio. Add one row per physical car using a unique registration or fleet ID. Add each driver separately. Pause resources or add dated maintenance, phone reservations and time off under Calendar. A manual block reserves one resource for exactly the entered time. Include turnaround in manual blocks.
3. An administrator must separately approve a site, eligibility period and service modes. Use Settings to allow new requests. Pausing intake stops new enquiries and offers. Operators retain access to existing trips, payment reconciliation and returns.
4. Customers choose dates in IST. Self-drive uses each started 24-hour period. A driver trip requires a destination and an operator quote. Requests are unreserved. Offering locks the car and any driver together until the earlier of pickup and 30 minutes. The database releases elapsed holds on the next operation for that site.
5. Renter acceptance precedes payment reporting. A report opens a review window of at most two hours, capped at pickup. Verify the actual incoming amount and transaction ID independently before recording a receipt. A disputed or duplicate payment must be investigated. Late verified credits on expired or cancelled offers enter the refund queue without restoring reservations.
6. At pickup, check identity, licence and the vehicle. Log odometer and condition. At return, record the final reading and itemise additional charges. Distance and driver overtime are calculated automatically. Resolve open issues before closing. Send any refund externally and record its reference only after verifying it. Full cancellation refunds apply in this pilot.
7. Payments lists recorded transfers, including deposits. It is a recent cash-flow view, not a revenue or tax report. Guest status is available for 90 days after scheduled return. The dashboard includes active work, outstanding claims, disputes and recently created trips. This display window does not delete records.

### Release and recovery

- Apply only the new forward migration after verifying the intended environment and prerequisites. The migration creates no active merchant or entitled site. The rental branch defaults to an enabled gallery; set `NEXT_PUBLIC_RENTAL_PILOT=false` to hide it. Do not replay this test harness against a shared database.
- For an approved pilot, set the exact registry entry to published and build with `NEXT_PUBLIC_RENTAL_PILOT=true` (or leave it unset on this branch). This flag controls visibility across the build. Use an isolated environment. Provision only reviewed `rental.access` records with an expiry and approved service modes. The owner can only change intake. The SQL test fixture demonstrates provisioning with synthetic data.
- Keep `NEXT_PUBLIC_RENTAL_UPI` unset. The QR and UPI intent also require an administrator-configured payee. They initiate a direct payment only. There is no gateway verification, automatic debit, webhook, refund or payout. No merchant has been provisioned.
- Before real customers, confirm hosted Auth, PostgREST grants, tenant isolation, merchant identity, data retention and account deletion handling, operator coverage, abuse controls and the support process for a lost browser or unmatched transfer. Inspections store text and odometer readings only. No licence scans are collected.
- For rollback, pause intake first. Keep existing trip and settlement access until obligations are cleared. Unpublish the registry entry and disable the build flags before removing pilot visibility. Keep the database history intact. The site foreign key intentionally prevents silently cascading a deletion through financial records.
