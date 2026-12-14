-- TEMPORARY STAGING ONLY. Explicit application, never automatic db push.
-- Existing phone identity, memberships and application IDs are preserved.
begin;
do $$ begin
  if not exists(select 1 from public.shops where id='desi-bites-staging')
    or exists(select 1 from public.shops where id='desi-bites-cafe') then
    raise exception 'Staging marker required; production rejected';
  end if;
end $$;
create table if not exists desii_private.staging_demo_identities (
  auth_user_id uuid primary key references auth.users(id),
  expires_at timestamptz not null default (now()+interval '7 days'),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
alter table desii_private.staging_demo_identities enable row level security;
revoke all on desii_private.staging_demo_identities from public,anon,authenticated;
create or replace function desii_private.verified_supabase_subject() returns uuid
language sql stable security definer set search_path=''
as $$
  select u.id from auth.users u
  where auth.jwt()->>'iss' = 'https://wfjsjsmbesykvvbcsqft.supabase.co/auth/v1'
    and auth.jwt()->>'role' = 'authenticated'
    and auth.jwt()->>'aud' = 'authenticated'
    and u.id = auth.uid()
    and not coalesce(u.is_anonymous,false)
    and (u.banned_until is null or u.banned_until <= statement_timestamp())
    and (
      (u.phone ~ '^\+?91[6-9][0-9]{9}$' and u.phone_confirmed_at is not null)
      or (u.email_confirmed_at is not null and u.email like '%@demo.desi-bites.invalid'
        and exists(select 1 from desii_private.staging_demo_identities d
          join desii_private.auth_identity_map m on m.auth_user_id=d.auth_user_id
          where d.auth_user_id=u.id and d.enabled and d.expires_at>statement_timestamp()))
    );
$$;
revoke all on function desii_private.verified_supabase_subject() from public,anon,authenticated;
do $$ begin
  insert into supabase_migrations.schema_migrations(version,name,statements)
    values('20261205000400','temporary_staging_demo_auth',array[]::text[]) on conflict(version) do nothing;
end $$;
commit;
