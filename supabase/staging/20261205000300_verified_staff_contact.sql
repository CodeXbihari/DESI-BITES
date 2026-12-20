-- Staging-only reviewed operation. No login/provider/session function changes.
begin;
alter table desii_private.staff_contacts add column if not exists email text;
create or replace function public.desii_edit_staff(target_shop text, partner text, operation text, display_name text, active boolean)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  actor text := desii_private.lock_owner(target_shop);
  prior public.shop_members%rowtype;
  phone text;
  verified_email text;
begin
  if partner is null then raise invalid_parameter_value; end if;
  -- For a new grant, resolve the email only through a confirmed Supabase Auth
  -- user already linked to an application identity. Never provision from a
  -- caller-supplied email or user metadata.
  if operation='upsertStaff' and position('@' in partner)>0 then
    select m.account_uid::text into partner
      from desii_private.auth_identity_map m join auth.users u on u.id=m.auth_user_id
      where lower(u.email)=lower(btrim(partner)) and u.email_confirmed_at is not null
        and not coalesce(u.is_anonymous,false)
        and (u.banned_until is null or u.banned_until<=statement_timestamp());
    if partner is null then
      raise check_violation using message='No verified account is linked to this email. Ask the agent to sign in with email OTP first.';
    end if;
  end if;
  if partner=actor then raise invalid_parameter_value; end if;
  select * into prior from public.shop_members m where m.shop_id=target_shop and m.uid=partner for update;
  if prior.role is not null and prior.role<>'delivery' then raise insufficient_privilege; end if;
  if operation='upsertStaff' then
    select p.phone_number into phone from desii_private.firebase_phone_accounts p where p.uid=partner;
    -- Accept only an existing trusted identity map and confirmed Auth email.
    -- User metadata and caller-supplied email are never an ownership proof.
    select lower(u.email) into verified_email from desii_private.auth_identity_map m
      join auth.users u on u.id=m.auth_user_id
      where m.account_uid=partner and u.email_confirmed_at is not null
        and u.email is not null and not coalesce(u.is_anonymous,false)
        and (u.banned_until is null or u.banned_until <= statement_timestamp());
    if phone is null and verified_email is null then
      raise check_violation using message='A verified, mapped account is required before delivery access can be granted';
    end if;
    if display_name is null or char_length(btrim(display_name)) not between 2 and 80 or active is null then raise invalid_parameter_value; end if;
    insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at) values(target_shop,partner,'delivery',active,actor,statement_timestamp())
      on conflict(shop_id,uid) do update set active=excluded.active,granted_by=excluded.granted_by,removed_at=null where shop_members.role='delivery';
    if not found then raise insufficient_privilege; end if;
    insert into desii_private.staff_contacts(shop_id,uid,display_name,phone_number,email) values(target_shop,partner,btrim(display_name),phone,verified_email)
      on conflict(shop_id,uid) do update set display_name=excluded.display_name,phone_number=excluded.phone_number,email=excluded.email;
  elsif operation in ('staffActive','removeStaff') then
    if prior.role is null or prior.removed_at is not null then raise no_data_found; end if;
    if operation='removeStaff' then active:=false; end if;
    if active is null then raise invalid_parameter_value; end if;
    update public.shop_members m set active=desii_edit_staff.active,
      removed_at=case when operation='removeStaff' then statement_timestamp() else null end
      where m.shop_id=target_shop and m.uid=partner;
  else raise invalid_parameter_value;
  end if;
  if not active then
    update desii_private.location_shares set active=false,latitude=null,longitude=null,accuracy_m=null,
      expires_at=statement_timestamp(),updated_at=statement_timestamp()
      where shop_id=target_shop and owner_uid=partner and kind='delivery' and location_shares.active;
  end if;
  if operation='removeStaff' then return jsonb_build_object('uid',partner,'removed',true); end if;
  return (select entry from jsonb_array_elements(public.desii_delivery_team(target_shop)) entry where entry->>'uid'=partner);
end;
$$;

create or replace function public.desii_delivery_team(target_shop text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not desii_private.is_shop_member(target_shop,'owner') then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('uid',m.uid,'data',jsonb_strip_nulls(jsonb_build_object(
    'role',m.role,'active',m.active,'grantedBy',m.granted_by,
    'grantedAt',jsonb_build_object('seconds',floor(extract(epoch from m.granted_at)),
      'nanoseconds',extract(microseconds from m.granted_at)::bigint % 1000000 * 1000),
    'displayName',c.display_name,'phoneNumber',c.phone_number,'email',c.email))) order by m.granted_at desc),'[]'::jsonb)
    from public.shop_members m left join desii_private.staff_contacts c on c.shop_id=m.shop_id and c.uid=m.uid
    where m.shop_id=target_shop and m.role='delivery' and m.removed_at is null);
end;
$$;

revoke all on function public.desii_edit_staff(text,text,text,text,boolean),public.desii_delivery_team(text) from public,anon;
grant execute on function public.desii_edit_staff(text,text,text,text,boolean),public.desii_delivery_team(text) to authenticated;
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    insert into supabase_migrations.schema_migrations(version,name,statements)
      values('20261205000300','verified_staff_contact',array[]::text[]) on conflict(version) do nothing;
  end if;
end $$;
commit;
