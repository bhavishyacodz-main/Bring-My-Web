-- Enforce Google-only creation of new BringMyWeb accounts.
-- Existing email/password identities remain able to authenticate. This function
-- must be enabled as Supabase Auth's Before User Created hook in project settings.

create or replace function public.hook_bringmyweb_google_only_signup(event jsonb)
returns jsonb
language plpgsql
immutable
security invoker
set search_path = pg_catalog, public
as $$
declare
  signup_provider text;
begin
  signup_provider := event #>> '{user,app_metadata,provider}';

  if signup_provider is distinct from 'google' then
    return jsonb_build_object(
      'error',
      jsonb_build_object(
        'message', 'New BringMyWeb accounts must use Google sign-in.',
        'http_code', 403
      )
    );
  end if;

  return '{}'::jsonb;
end;
$$;

revoke all on function public.hook_bringmyweb_google_only_signup(jsonb)
  from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_bringmyweb_google_only_signup(jsonb)
  to supabase_auth_admin;
