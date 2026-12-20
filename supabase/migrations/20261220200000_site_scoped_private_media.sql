-- Site-scoped private media assets. The application must create metadata before
-- uploading the matching object; storage policies require both records to agree.
-- Never make this bucket public: previews must use authorized signed URLs.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'site-media',
  'site-media',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/avif']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE TABLE public.site_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bucket_id text NOT NULL DEFAULT 'site-media',
  object_path text NOT NULL,
  mime_type text NOT NULL,
  byte_size bigint NOT NULL,
  alt_text text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_assets_bucket_check CHECK (bucket_id = 'site-media'),
  CONSTRAINT site_assets_object_path_check CHECK (
    object_path ~ ('^' || site_id::text || '/' || id::text || '/[A-Za-z0-9][A-Za-z0-9._-]{0,119}
  ),
  CONSTRAINT site_assets_mime_type_check CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif')),
  CONSTRAINT site_assets_byte_size_check CHECK (byte_size BETWEEN 1 AND 10485760),
  CONSTRAINT site_assets_alt_text_length_check CHECK (pg_catalog.char_length(alt_text) <= 500),
  CONSTRAINT site_assets_site_id_id_unique UNIQUE (site_id, id),
  CONSTRAINT site_assets_bucket_path_unique UNIQUE (bucket_id, object_path)
);

COMMENT ON TABLE public.site_assets IS
  'Private image metadata. Every asset belongs to one site and its authenticated owner; object bytes live in the private site-media bucket.';
COMMENT ON COLUMN public.site_assets.object_path IS
  'Canonical site UUID / asset UUID / sanitized filename path. Storage RLS verifies the same site and asset metadata row.';

ALTER TABLE public.site_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_assets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.site_assets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_assets TO service_role;

CREATE POLICY site_assets_select_own
  ON public.site_assets FOR SELECT TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY site_assets_insert_own
  ON public.site_assets FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY site_assets_delete_own
  ON public.site_assets FOR DELETE TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
    )
  );

-- No UPDATE policy or UPDATE grant: identity, ownership, path and content metadata
-- are immutable to browser clients. Alt-text edits will use a narrowly scoped API/RPC.

CREATE POLICY site_media_select_own
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'site-media'
    AND EXISTS (
      SELECT 1 FROM public.site_assets a
      JOIN public.sites s ON s.id = a.site_id AND s.user_id = (SELECT auth.uid())
      WHERE a.owner_id = (SELECT auth.uid())
        AND a.bucket_id = storage.objects.bucket_id
        AND a.object_path = storage.objects.name
        AND storage.objects.name LIKE a.site_id::text || '/' || a.id::text || '/%'
    )
  );

CREATE POLICY site_media_insert_own
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'site-media'
    AND EXISTS (
      SELECT 1 FROM public.site_assets a
      JOIN public.sites s ON s.id = a.site_id AND s.user_id = (SELECT auth.uid())
      WHERE a.owner_id = (SELECT auth.uid())
        AND a.bucket_id = storage.objects.bucket_id
        AND a.object_path = storage.objects.name
        AND storage.objects.name LIKE a.site_id::text || '/' || a.id::text || '/%'
    )
  );

CREATE POLICY site_media_delete_own
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'site-media'
    AND EXISTS (
      SELECT 1 FROM public.site_assets a
      JOIN public.sites s ON s.id = a.site_id AND s.user_id = (SELECT auth.uid())
      WHERE a.owner_id = (SELECT auth.uid())
        AND a.bucket_id = storage.objects.bucket_id
        AND a.object_path = storage.objects.name
        AND storage.objects.name LIKE a.site_id::text || '/' || a.id::text || '/%'
    )
  );
)
  ),
  CONSTRAINT site_assets_mime_type_check CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif')),
  CONSTRAINT site_assets_byte_size_check CHECK (byte_size BETWEEN 1 AND 10485760),
  CONSTRAINT site_assets_alt_text_length_check CHECK (pg_catalog.char_length(alt_text) <= 500),
  CONSTRAINT site_assets_site_id_id_unique UNIQUE (site_id, id),
  CONSTRAINT site_assets_bucket_path_unique UNIQUE (bucket_id, object_path)
);

COMMENT ON TABLE public.site_assets IS
  'Private image metadata. Every asset belongs to one site and its authenticated owner; object bytes live in the private site-media bucket.';
COMMENT ON COLUMN public.site_assets.object_path IS
  'Canonical site UUID / asset UUID / sanitized filename path. Storage RLS verifies the same site and asset metadata row.';

ALTER TABLE public.site_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_assets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.site_assets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_assets TO service_role;

CREATE POLICY site_assets_select_own
  ON public.site_assets FOR SELECT TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY site_assets_insert_own
  ON public.site_assets FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY site_assets_delete_own
  ON public.site_assets FOR DELETE TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = site_assets.site_id AND s.user_id = (SELECT auth.uid())
    )
  );

-- No UPDATE policy or UPDATE grant: identity, ownership, path and content metadata
-- are immutable to browser clients. Alt-text edits will use a narrowly scoped API/RPC.

CREATE POLICY site_media_select_own
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'site-media'
    AND EXISTS (
      SELECT 1 FROM public.site_assets a
      JOIN public.sites s ON s.id = a.site_id AND s.user_id = (SELECT auth.uid())
      WHERE a.owner_id = (SELECT auth.uid())
        AND a.bucket_id = storage.objects.bucket_id
        AND a.object_path = storage.objects.name
        AND storage.objects.name LIKE a.site_id::text || '/' || a.id::text || '/%'
    )
  );

CREATE POLICY site_media_insert_own
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'site-media'
    AND EXISTS (
      SELECT 1 FROM public.site_assets a
      JOIN public.sites s ON s.id = a.site_id AND s.user_id = (SELECT auth.uid())
      WHERE a.owner_id = (SELECT auth.uid())
        AND a.bucket_id = storage.objects.bucket_id
        AND a.object_path = storage.objects.name
        AND storage.objects.name LIKE a.site_id::text || '/' || a.id::text || '/%'
    )
  );

CREATE POLICY site_media_delete_own
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'site-media'
    AND EXISTS (
      SELECT 1 FROM public.site_assets a
      JOIN public.sites s ON s.id = a.site_id AND s.user_id = (SELECT auth.uid())
      WHERE a.owner_id = (SELECT auth.uid())
        AND a.bucket_id = storage.objects.bucket_id
        AND a.object_path = storage.objects.name
        AND storage.objects.name LIKE a.site_id::text || '/' || a.id::text || '/%'
    )
  );
