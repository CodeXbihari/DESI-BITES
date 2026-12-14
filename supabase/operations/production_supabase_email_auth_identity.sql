-- PRODUCTION: additive email-auth identity support after explicit approval.
-- Preserve the current Firebase UID path during the transition. This file is
-- outside supabase/migrations; never run db push with pending migrations.
-- COD migration is intentionally excluded and untouched.
begin;

create table if not exists desii_private.auth_identity_map (
  auth_user_id uuid primary key references auth.users(id),
  account_uid public.desii_id not null unique references public.accounts(uid),
  source text not null check (source in ('new_customer','operator_verified')),
  created_at timestamptz not null default now()
);
alter table desii_private.auth_identity_map enable row level security;
revoke all on desii_private.auth_identity_map from public, anon, authenticated;

create or replace function desii_private.verified_supabase_subject() returns uuid
language sql stable security definer set search_path=''
as $$
  select u.id
  from auth.users u
  where auth.jwt()->>'iss' = 'https://cxqulxxpaorglpwowaoq.supabase.co/auth/v1'
    and auth.jwt()->>'role' = 'authenticated'
    and auth.jwt()->>'aud' = 'authenticated'
    and u.id = auth.uid()
    and u.email is not null
    and u.email_confirmed_at is not null
    and not coalesce(u.is_anonymous,false)
    and (u.banned_until is null or u.banned_until <= statement_timestamp());
$$;

create or replace function desii_private.application_uid() returns text
language sql stable security definer set search_path=''
as $$
  select m.account_uid::text
  from desii_private.auth_identity_map m
  where m.auth_user_id = desii_private.verified_supabase_subject();
$$;

create or replace function desii_private.firebase_uid() returns text
language sql stable security definer set search_path=''
as $$
  select case
    -- Keep existing Firebase Auth sessions and account IDs working until the
    -- production client cutover has been separately tested and approved.
    when token->>'iss' = 'https://securetoken.google.com/desi-bytes-dbc89'
      and token->>'aud' = 'desi-bytes-dbc89'
      and token->>'sub' ~ '^[A-Za-z0-9_-]{1,128}$'
    then token->>'sub'
    -- Supabase users resolve only through the trusted identity map populated
    -- by the server-side provisioning RPC below.
    when token->>'iss' = 'https://cxqulxxpaorglpwowaoq.supabase.co/auth/v1'
      and token->>'role' = 'authenticated'
      and token->>'aud' = 'authenticated'
    then (select desii_private.application_uid())
  end
  from (select auth.jwt() as token) jwt
$$;

create or replace function public.desii_provision_identity() returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  subject uuid := desii_private.verified_supabase_subject();
  actor text;
  account_email text;
  account_phone text;
  candidate_name text;
begin
  if subject is null then
    raise insufficient_privilege using message='Verified Supabase email session required';
  end if;
  perform pg_advisory_xact_lock(4105,hashtext(subject::text));
  select m.account_uid::text into actor from desii_private.auth_identity_map m where m.auth_user_id=subject;
  select lower(u.email), coalesce(nullif(btrim(u.raw_user_meta_data->>'display_name'),''),
      nullif(split_part(u.email,'@',1),''), 'Customer')
    into account_email, candidate_name from auth.users u where u.id=subject;
  if actor is null then
    actor := 'sb_' || replace(subject::text,'-','');
    insert into public.accounts(uid) values(actor);
    insert into desii_private.auth_identity_map(auth_user_id,account_uid,source)
      values(subject,actor,'new_customer');
  end if;
  select p.phone_number into account_phone
    from desii_private.firebase_phone_accounts p where p.uid=actor;
  candidate_name := left(btrim(candidate_name),80);
  insert into public.customer_profiles(uid,display_name) values(actor,candidate_name)
    on conflict(uid) do nothing;
  return jsonb_build_object('accountUid',actor,'email',account_email,'phoneNumber',account_phone,
    'displayName',(select p.display_name from public.customer_profiles p where p.uid=actor));
end;
$$;

revoke all on function desii_private.verified_supabase_subject(),
  desii_private.application_uid(),desii_private.firebase_uid(),
  public.desii_provision_identity() from public,anon,authenticated;
grant execute on function desii_private.application_uid(),desii_private.firebase_uid(),
  public.desii_provision_identity() to authenticated;
commit;
