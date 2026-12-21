-- Local proof for an empty disposable PostgreSQL instance only.
-- This is not a migration. No personal data or service credentials.
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE demo_allocation (
 site_id text NOT NULL,
 resource_id text NOT NULL,
 during tstzrange NOT NULL,
 active boolean NOT NULL DEFAULT true,
 CHECK (NOT isempty(during) AND lower_inc(during) AND NOT upper_inc(during)
        AND NOT lower_inf(during) AND NOT upper_inf(during)),
 EXCLUDE USING gist (site_id WITH =, resource_id WITH =, during WITH &&)
 WHERE (active)
);
