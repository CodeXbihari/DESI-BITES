-- STAGING ONLY, separate approval required. This rollback denies access rather
-- than restoring Firebase authentication. It preserves identity/profile data.
begin;
revoke all on function public.desii_provision_identity() from public,anon,authenticated;
create or replace function desii_private.application_uid() returns text
language sql stable security definer set search_path=''
as $$ select null::text $$;
commit;
-- Also disable the staging Send SMS hook in Auth settings and stop the staging
-- test app under the separately approved operational rollback. Do not delete
-- auth.users, identity maps, profiles, memberships or delivery audit records.
