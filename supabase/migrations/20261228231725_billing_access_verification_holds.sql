-- Record the original access window before a merchant pauses a paid grant.
-- Keep billing orders, receipts, captures and publication history intact.
-- Holds are applied individually by the database owner, never on migration.
CREATE TABLE private.billing_access_holds (
  entitlement_id uuid PRIMARY KEY,
  original_starts_at timestamptz NOT NULL,
  original_expires_at timestamptz NOT NULL,
  paused_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  provider_mode text NOT NULL CHECK (provider_mode IN ('unknown', 'test', 'live')),
  reason text NOT NULL CHECK (length(btrim(reason)) > 0),
  released_at timestamptz,
  CHECK (original_starts_at < paused_at AND paused_at < original_expires_at),
  CHECK (released_at IS NULL OR released_at >= paused_at)
);
ALTER TABLE private.billing_access_holds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.billing_access_holds FROM PUBLIC, anon, authenticated, service_role;
