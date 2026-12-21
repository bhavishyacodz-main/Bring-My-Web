-- Give every website a permanent, globally unique, customer-visible identifier.
-- The existing UUID remains the internal primary key and route identifier.
ALTER TABLE public.sites
  ADD COLUMN public_id text;

UPDATE public.sites
SET public_id = 'BMW-WEB-' || upper(gen_random_uuid()::text)
WHERE public_id IS NULL;

ALTER TABLE public.sites
  ALTER COLUMN public_id SET DEFAULT ('BMW-WEB-' || upper(replace(gen_random_uuid()::text, '-', ''))),
  ALTER COLUMN public_id SET NOT NULL;

ALTER TABLE public.sites
  ADD CONSTRAINT sites_public_id_format_check
    CHECK (public_id ~ '^BMW-WEB-[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}),
  ADD CONSTRAINT sites_public_id_unique UNIQUE (public_id);

COMMENT ON COLUMN public.sites.public_id IS
  'Permanent globally unique public reference for sharing and customer support. Not an authorization token.';
),
  ADD CONSTRAINT sites_public_id_unique UNIQUE (public_id);

COMMENT ON COLUMN public.sites.public_id IS
  'Permanent globally unique public reference for sharing and customer support. Not an authorization token.';
