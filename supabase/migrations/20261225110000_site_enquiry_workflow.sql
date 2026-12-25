-- Enquiry inbox workflow metadata and owner-authorized state transitions.
-- This migration is source-controlled only; it is not applied to any hosted database here.

ALTER TABLE public.site_enquiries
  ADD COLUMN IF NOT EXISTS message_preview text
    GENERATED ALWAYS AS (pg_catalog.left(message, 240)) STORED,
  ADD COLUMN IF NOT EXISTS read_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS replied_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS archived_at timestamp with time zone;

CREATE INDEX IF NOT EXISTS site_enquiries_owner_created_at_idx
  ON public.site_enquiries (owner_id, created_at DESC, id ASC);
CREATE INDEX IF NOT EXISTS site_enquiries_owner_site_created_at_idx
  ON public.site_enquiries (owner_id, site_id, created_at DESC, id ASC);
CREATE INDEX IF NOT EXISTS site_enquiries_owner_unread_created_at_idx
  ON public.site_enquiries (owner_id, created_at DESC)
  WHERE read_at IS NULL AND archived_at IS NULL;
CREATE INDEX IF NOT EXISTS site_enquiries_owner_replied_created_at_idx
  ON public.site_enquiries (owner_id, created_at DESC)
  WHERE replied_at IS NOT NULL AND archived_at IS NULL;
CREATE INDEX IF NOT EXISTS site_enquiries_owner_archived_created_at_idx
  ON public.site_enquiries (owner_id, created_at DESC)
  WHERE archived_at IS NOT NULL;

CREATE OR REPLACE FUNCTION public.update_site_enquiry_workflow(p_enquiry_id uuid, p_action text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_updated integer;
BEGIN
  IF auth.uid() IS NULL OR p_enquiry_id IS NULL THEN
    RETURN false;
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('read', 'unread', 'replied', 'unreplied', 'archive', 'restore') THEN
    RAISE EXCEPTION 'Invalid enquiry workflow action' USING ERRCODE = '22023';
  END IF;

  UPDATE public.site_enquiries AS enquiry
  SET
    read_at = CASE
      WHEN p_action = 'read' THEN COALESCE(enquiry.read_at, pg_catalog.now())
      WHEN p_action = 'unread' THEN NULL
      ELSE enquiry.read_at
    END,
    replied_at = CASE
      WHEN p_action = 'replied' THEN COALESCE(enquiry.replied_at, pg_catalog.now())
      WHEN p_action = 'unreplied' THEN NULL
      ELSE enquiry.replied_at
    END,
    archived_at = CASE
      WHEN p_action = 'archive' THEN COALESCE(enquiry.archived_at, pg_catalog.now())
      WHEN p_action = 'restore' THEN NULL
      ELSE enquiry.archived_at
    END
  WHERE enquiry.id = p_enquiry_id AND enquiry.owner_id = auth.uid();

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated = 1;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_site_enquiry_workflow(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_site_enquiry_workflow(uuid, text) TO authenticated;

-- One owner-scoped aggregate replaces four independent exact-count requests and
-- returns complete distinct historical site IDs in the same database round trip.
CREATE OR REPLACE FUNCTION public.get_site_enquiry_summary(p_site_id uuid DEFAULT NULL)
RETURNS TABLE (
  active_count bigint,
  unread_count bigint,
  replied_count bigint,
  archived_count bigint,
  historical_site_ids uuid[]
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO ''
AS $function$
  WITH owner_enquiries AS MATERIALIZED (
    SELECT enquiry.site_id, enquiry.read_at, enquiry.replied_at, enquiry.archived_at
    FROM public.site_enquiries AS enquiry
    WHERE enquiry.owner_id = auth.uid()
  ),
  scoped_enquiries AS (
    SELECT owner_enquiries.*
    FROM owner_enquiries
    WHERE p_site_id IS NULL OR owner_enquiries.site_id = p_site_id
  )
  SELECT
    pg_catalog.count(*) FILTER (WHERE archived_at IS NULL),
    pg_catalog.count(*) FILTER (WHERE read_at IS NULL AND archived_at IS NULL),
    pg_catalog.count(*) FILTER (WHERE replied_at IS NOT NULL AND archived_at IS NULL),
    pg_catalog.count(*) FILTER (WHERE archived_at IS NOT NULL),
    COALESCE(
      (SELECT pg_catalog.array_agg(DISTINCT owner_enquiries.site_id) FROM owner_enquiries),
      ARRAY[]::uuid[]
    )
  FROM scoped_enquiries;
$function$;

REVOKE ALL ON FUNCTION public.get_site_enquiry_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_site_enquiry_summary(uuid) TO authenticated;

COMMENT ON COLUMN public.site_enquiries.message_preview IS
  'Generated, bounded preview of the original visitor message for inbox cards.';
COMMENT ON FUNCTION public.update_site_enquiry_workflow(uuid, text) IS
  'Owner-scoped state transition for read, replied and archive metadata; original visitor content is immutable.';
COMMENT ON FUNCTION public.get_site_enquiry_summary(uuid) IS
  'Owner-scoped aggregate counts and complete historical website IDs for the enquiry inbox.';
