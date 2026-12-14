-- STAGING ONLY; first ban synthetic users with scripts/disable-staging-demo.mjs.
-- Preserve all users, mappings, application IDs and records for audit.
begin;
do $$ begin
  if not exists(select 1 from public.shops where id='desi-bites-staging')
    or exists(select 1 from public.shops where id='desi-bites-cafe') then
    raise exception 'Staging marker required; production rejected';
  end if;
end $$;
update desii_private.staging_demo_identities set enabled=false;
create or replace function desii_private.verified_supabase_subject() returns uuid
language sql stable security definer set search_path=''
as $$
  select u.id from auth.users u
  where auth.jwt()->>'iss' = 'https://wfjsjsmbesykvvbcsqft.supabase.co/auth/v1'
    and auth.jwt()->>'role' = 'authenticated'
    and auth.jwt()->>'aud' = 'authenticated'
    and u.id = auth.uid()
    and u.phone ~ '^\+?91[6-9][0-9]{9}$'
    and u.phone_confirmed_at is not null
    and not coalesce(u.is_anonymous,false)
    and (u.banned_until is null or u.banned_until <= statement_timestamp());
$$;
revoke all on function desii_private.verified_supabase_subject() from public,anon,authenticated;
commit;
