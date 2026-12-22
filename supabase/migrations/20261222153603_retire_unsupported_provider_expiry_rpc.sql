-- The public Razorpay Orders API does not expose an "expired" order state.
-- The application reconciles only the documented created/attempted/paid states.
-- Keep the historical function definition for migration compatibility but make
-- accidental service-side use impossible.
REVOKE ALL ON FUNCTION public.expire_unpaid_billing_order(uuid,text,boolean)
  FROM PUBLIC,anon,authenticated,service_role;
