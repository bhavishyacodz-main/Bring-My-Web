set -e
P=$(dirname "$(command -v pg_ctl)")
D=$(mktemp -d)
$P/initdb -D "$D" -U postgres --locale=C -E UTF8 -A trust >/dev/null
$P/pg_ctl -D "$D" -l "$D/log" -o "-k '' -h 127.0.0.1 -p 55789 -c rental.test_only=yes" start
trap '$P/pg_ctl -D "$D" stop; rm -rf "$D"' EXIT
node tests/rentals/bootstrap-local.cjs
node tests/rentals/operations.postgres.mjs
