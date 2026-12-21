# RentAnything Auto Edition • recovered source checkpoint

Branch work/rentanything-auto-preview. The original working files were recovered after the documentation-only commit 92280c0c. Resume from this commit or its verified descendant. The base preview was 48410416.

## What is saved

The original simulation remains at /dev/template-previews/rent-anything-auto. The persistent pilot is separate. See src/features/rentals/rental-desk.tsx, the dashboard fleet route, published renderer, and supabase/migrations/20261221220000_rental_operations.sql. The pilot uses signed-in renters and operators, PostgreSQL reservations, shift and maintenance blocks, offers, simulated payment entries, handover, incidents, extensions, return and settlement. The catalogue switch requires NEXT_PUBLIC_RENTAL_PILOT=local and a loopback Supabase URL. Registry and rental.settings fixtures exist only in the isolated tests. No hosted activation or real transfers.

## Evidence and reproduction

During development 270 unit tests passed and a production build succeeded before the final small edits. The initial lint pass still had a Date.now error later replaced with a server flag. Repeat npm ci and npm run check:all on the final commit. The publication PGlite harness passed 34 assertions. Preview Chromium checks passed. Disposable PostgreSQL sessions verified car and driver contention, rollback, retry, late credit, expiry, ₹3,800 refund and ₹2,780 chauffeur fare. Mounted 360 and 1280 px browser tests passed request, reload, offer and acceptance with simulated auth and a direct PostgreSQL bridge. These are local results only.

For the extra disposable integration suite use an isolated Linux environment with Node 24, pg and esbuild on NODE_PATH, PostgreSQL binaries with btree_gist on PATH and LOCAL_CHROMIUM pointing to Chromium. From repository root run bash tests/rentals/run-local.sh then RENTAL_BROWSER=1 bash tests/rentals/run-local.sh. The harness creates synthetic auth and storage tables on loopback. Never run fixture scripts on a hosted project.

## Next steps

1. Recheck hosted development schema noclvtkwkgyxatfjokra. Publication tables were absent. Review the immutable publication prerequisite and rental migration before applying anything. Test actual Supabase Auth, RPC permissions and cross-site isolation.
2. Complete operator onboarding, service approval, entitlement and registry provisioning. Verify pause, expiry, late returns, disputed charges, protected inspection photos, guest access and reconciliation. Payment references currently simulate credits and refunds. No real UPI verification.
3. Follow the release matrix in RentAnything-Auto-Edition.md. Keep the shared gallery, live payments, Production and deployments unchanged until approved.
