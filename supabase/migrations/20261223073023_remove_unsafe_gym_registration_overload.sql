-- Remove the previous caller-supplied rate-key overload; only the normalized-phone throttle remains.
DROP FUNCTION IF EXISTS public.gym_public_register_member(uuid,text,text,text,text,boolean,text);
REVOKE ALL ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.gym_public_register_member(uuid,text,text,text,text,boolean) TO anon, authenticated;
