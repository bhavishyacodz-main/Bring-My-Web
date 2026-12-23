CREATE TABLE public.site_template_trial_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  template_id text NOT NULL CHECK (template_id ~ '^[a-z][a-z0-9_-]{0,63}$'),
  site_id uuid NOT NULL,
  activated_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT site_template_trial_redemptions_window_check
    CHECK (expires_at = activated_at + interval '24 hours'),
  CONSTRAINT site_template_trial_redemptions_owner_template_unique
    UNIQUE (owner_id, template_id)
);

CREATE INDEX site_template_trial_redemptions_site_idx
  ON public.site_template_trial_redemptions (site_id, activated_at DESC);
CREATE INDEX site_template_trial_redemptions_owner_idx
  ON public.site_template_trial_redemptions (owner_id, activated_at DESC);

ALTER TABLE public.site_template_trial_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_template_trial_redemptions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.site_template_trial_redemptions TO authenticated;
CREATE POLICY site_template_trial_redemptions_select_own
  ON public.site_template_trial_redemptions FOR SELECT TO authenticated
  USING (owner_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.reject_site_trial_redemption_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  RAISE EXCEPTION 'Trial redemption history is immutable' USING ERRCODE = '42501';
END;
$function$;
REVOKE ALL ON FUNCTION public.reject_site_trial_redemption_mutation() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER site_template_trial_redemptions_immutable
  BEFORE UPDATE OR DELETE ON public.site_template_trial_redemptions
  FOR EACH ROW EXECUTE FUNCTION public.reject_site_trial_redemption_mutation();
