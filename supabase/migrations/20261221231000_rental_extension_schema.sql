-- Keep extension helper functions out of the exposed public Data API schema.
-- The existing exclusion constraint retains its operator class OIDs.
CREATE SCHEMA IF NOT EXISTS extensions;
ALTER EXTENSION btree_gist SET SCHEMA extensions;
