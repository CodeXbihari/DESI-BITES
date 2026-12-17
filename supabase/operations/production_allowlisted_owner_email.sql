-- Targeted production correction for the explicitly owner-approved address.
-- Applied to production on 17 December 2026 at the user's request. Do not
-- reapply during normal releases. The RPC still requires a confirmed,
-- non-anonymous Supabase Auth
-- session; no client-provided email, UID, or role is trusted.
--
-- This is intentionally a standalone operation, not a tracked migration.
-- Do not run `supabase db push` to apply it.
begin;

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
  select m.account_uid::text into actor
    from desii_private.auth_identity_map m where m.auth_user_id=subject;
  select lower(u.email), coalesce(nullif(btrim(u.raw_user_meta_data->>'display_name'),''),
      nullif(split_part(u.email,'@',1),''), 'Customer')
    into account_email, candidate_name from auth.users u where u.id=subject;

  if actor is null then
    actor := 'sb_' || replace(subject::text,'-','');
    insert into public.accounts(uid) values(actor);
    insert into desii_private.auth_identity_map(auth_user_id,account_uid,source)
      values(subject,actor,'new_customer');
  end if;

  -- This exact address was explicitly designated by the app owner. The
  -- verified provider email is read from auth.users, then the role is stored
  -- as shop membership so every protected API still enforces authorization.
  if account_email = 'desiibites1@gmail.com' then
    insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at,removed_at)
      values('desi-bites-cafe',actor,'owner',true,actor,statement_timestamp(),null)
      on conflict (shop_id,uid) do update set role='owner',active=true,
        granted_by=excluded.granted_by,granted_at=statement_timestamp(),removed_at=null;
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

revoke all on function public.desii_provision_identity() from public,anon,authenticated;
grant execute on function public.desii_provision_identity() to authenticated;
commit;
