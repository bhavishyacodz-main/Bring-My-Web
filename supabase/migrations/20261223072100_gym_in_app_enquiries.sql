-- Gym prospects use the in-app enquiry workflow, not WhatsApp-only enquiries.
ALTER TABLE public.commercial_plan_catalog DROP CONSTRAINT commercial_plan_catalog_enquiries_check;
ALTER TABLE public.commercial_plan_catalog ADD CONSTRAINT commercial_plan_catalog_enquiries_check CHECK (
  (enquiries_mode='limited' AND enquiries_per_30_days IS NOT NULL AND enquiries_per_30_days>=0)
  OR (enquiries_mode IN ('whatsapp-based','in-app') AND enquiries_per_30_days IS NULL)
);
UPDATE public.commercial_plan_catalog
SET enquiries_mode='in-app',enquiries_per_30_days=NULL
WHERE template_id='tpl_gym_membership_manager_v1';
