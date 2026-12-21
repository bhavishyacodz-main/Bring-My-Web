-- Enforce the agreed 3 MiB per-image limit in both Storage and metadata.
-- This migration is staged in Git only; it is not applied to hosted Supabase.
UPDATE storage.buckets
SET file_size_limit = 3145728
WHERE id = 'site-media';

ALTER TABLE public.site_assets
  DROP CONSTRAINT IF EXISTS site_assets_byte_size_check;

ALTER TABLE public.site_assets
  ADD CONSTRAINT site_assets_byte_size_check
  CHECK (byte_size BETWEEN 1 AND 3145728);
