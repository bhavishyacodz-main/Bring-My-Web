-- Separate general WhatsApp communication consent from renewal and promotional consent.
ALTER TABLE public.gym_members
  ADD COLUMN IF NOT EXISTS whatsapp_general_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_general_consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS whatsapp_marketing_consent boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS whatsapp_marketing_consent_at timestamptz;

DO $consent$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.gym_members'::regclass
      AND conname = 'gym_members_general_consent_timestamp_consistent'
  ) THEN
    ALTER TABLE public.gym_members
      ADD CONSTRAINT gym_members_general_consent_timestamp_consistent
      CHECK (whatsapp_general_consent = (whatsapp_general_consent_at IS NOT NULL));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.gym_members'::regclass
      AND conname = 'gym_members_marketing_consent_timestamp_consistent'
  ) THEN
    ALTER TABLE public.gym_members
      ADD CONSTRAINT gym_members_marketing_consent_timestamp_consistent
      CHECK (whatsapp_marketing_consent = (whatsapp_marketing_consent_at IS NOT NULL));
  END IF;
END;
$consent$;

DO $consent$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.gym_members'::regclass
      AND conname = 'gym_members_marketing_requires_general_consent'
  ) THEN
    ALTER TABLE public.gym_members
      ADD CONSTRAINT gym_members_marketing_requires_general_consent
      CHECK (NOT whatsapp_marketing_consent OR whatsapp_general_consent);
  END IF;
END;
$consent$;

CREATE TABLE IF NOT EXISTS public.gym_communication_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  site_id uuid NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.gym_members(id) ON DELETE CASCADE,
  message_type text NOT NULL CHECK (message_type IN (
    'welcome', 'payment_reminder',
    'announcement', 'holiday', 'membership_offer', 'custom'
  )),
  message_text text NOT NULL CHECK (length(btrim(message_text)) BETWEEN 1 AND 1000),
  idempotency_key uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT gym_communication_logs_owner_idempotency_key_key UNIQUE (owner_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS gym_communication_logs_site_owner_recorded_idx
  ON public.gym_communication_logs (site_id, owner_id, recorded_at DESC, id DESC);

ALTER TABLE public.gym_communication_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS gym_communication_logs_owner_select ON public.gym_communication_logs;
CREATE POLICY gym_communication_logs_owner_select
  ON public.gym_communication_logs FOR SELECT TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.gym_members m
      WHERE m.id = gym_communication_logs.member_id
        AND m.site_id = gym_communication_logs.site_id
        AND m.owner_id = gym_communication_logs.owner_id
    )
  );

DROP POLICY IF EXISTS gym_communication_logs_owner_insert ON public.gym_communication_logs;
CREATE POLICY gym_communication_logs_owner_insert
  ON public.gym_communication_logs FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND public.gym_owner_write_allowed(gym_communication_logs.site_id)
    AND EXISTS (
      SELECT 1 FROM public.sites s
      WHERE s.id = gym_communication_logs.site_id
        AND s.user_id = (SELECT auth.uid())
        AND s.template_id = 'tpl_gym_membership_manager_v1'
    )
    AND EXISTS (
      SELECT 1 FROM public.gym_members m
      WHERE m.id = gym_communication_logs.member_id
        AND m.site_id = gym_communication_logs.site_id
        AND m.owner_id = gym_communication_logs.owner_id
    )
  );

REVOKE ALL ON public.gym_communication_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.gym_communication_logs TO authenticated;
