-- STAGING ONLY: review and apply explicitly to wfjsjsmbesykvvbcsqft after approval.
-- Kept outside the automatic migration directory. No existing IDs are rewritten.
begin;

create table desii_private.auth_identity_map (
  auth_user_id uuid primary key references auth.users(id),
  account_uid public.desii_id not null unique references public.accounts(uid),
  source text not null check (source in ('new_customer','operator_verified')),
  created_at timestamptz not null default now()
);
alter table desii_private.auth_identity_map enable row level security;
revoke all on desii_private.auth_identity_map from public, anon, authenticated;

-- A JWT reaches this function only after signature verification by Supabase.
-- Check issuer/role as well, so the historical Firebase provider cannot enter
-- the staging authorization path. Memberships remain the authority for roles.
create function desii_private.verified_supabase_subject() returns uuid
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

create function desii_private.application_uid() returns text
language sql stable security definer set search_path=''
as $$
  select m.account_uid::text from desii_private.auth_identity_map m
  where m.auth_user_id = desii_private.verified_supabase_subject();
$$;

-- Compatibility name for existing policies/RPCs. It now accepts only the
-- verified staging Supabase subject and performs no Firebase token exchange.
create or replace function desii_private.firebase_uid() returns text
language sql stable security definer set search_path=''
as $$ select desii_private.application_uid() $$;

create function public.desii_provision_identity() returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  subject uuid := desii_private.verified_supabase_subject();
  actor text;
  display_name text;
  phone text;
begin
  if subject is null then raise insufficient_privilege using message='Verified Supabase phone session required'; end if;
  perform pg_advisory_xact_lock(4105,hashtext(subject::text));
  select m.account_uid into actor from desii_private.auth_identity_map m where m.auth_user_id=subject;
  if actor is null then
    -- Never attach a legacy application identity by caller input or phone
    -- matching. Privileged/legacy mappings require a trusted operator review.
    actor := 'sb_' || replace(subject::text,'-','');
    insert into public.accounts(uid) values(actor);
    insert into desii_private.auth_identity_map(auth_user_id,account_uid,source)
      values(subject,actor,'new_customer');
  end if;
  select '+' || ltrim(u.phone,'+') into phone from auth.users u where u.id=subject;
  select p.display_name into display_name from public.customer_profiles p where p.uid=actor;
  return jsonb_build_object('accountUid',actor,'phoneNumber',phone,'displayName',display_name);
end;
$$;

-- Refresh phone observations from the trusted Auth row, never user metadata
-- or a phone number supplied by the frontend. Retain the historical table for
-- the existing owner team RPC until a later, separately reviewed cleanup.
create or replace function public.desii_register_phone_account() returns void
language plpgsql security definer set search_path=''
as $$
declare actor text := desii_private.application_uid(); phone text;
begin
  if actor is null then raise insufficient_privilege; end if;
  select '+' || ltrim(u.phone,'+') into phone from auth.users u where u.id=desii_private.verified_supabase_subject();
  insert into desii_private.firebase_phone_accounts(uid,phone_number,observed_at)
    values(actor,phone,statement_timestamp())
    on conflict(uid) do update set phone_number=excluded.phone_number,observed_at=excluded.observed_at;
end;
$$;

revoke all on function desii_private.verified_supabase_subject(),desii_private.application_uid(),
  desii_private.firebase_uid(),public.desii_provision_identity(),public.desii_register_phone_account()
  from public,anon,authenticated;
grant execute on function desii_private.application_uid(),desii_private.firebase_uid(),
  public.desii_provision_identity(),public.desii_register_phone_account() to authenticated;
-- No frontend write grants/policies on the identity map and no membership
-- inserts occur here. New customers cannot grant themselves staff access.

-- Hook replay ledger: contains hashes and delivery states, never OTPs/tokens.
create table desii_private.auth_sms_hook_deliveries (
  event_id text primary key,
  payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
  phone_hash text not null check(phone_hash ~ '^[0-9a-f]{64}$'),
  status text not null check(status in ('sending','sent','uncertain')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index auth_sms_hook_budget on desii_private.auth_sms_hook_deliveries(created_at,phone_hash);
alter table desii_private.auth_sms_hook_deliveries enable row level security;
revoke all on desii_private.auth_sms_hook_deliveries from public,anon,authenticated;
commit;
