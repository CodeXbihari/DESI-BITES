-- Execute only in staging through a trusted SQL connection. Uses an EXISTING
-- confirmed identity; does not create or verify an Auth user. All writes roll back.
-- Tests PostgreSQL role/claims enforcement, NOT JWT signature/API session issuance.
begin;
select set_config('request.jwt.claims',coalesce((select jsonb_build_object(
 'sub',u.id,'iss','https://wfjsjsmbesykvvbcsqft.supabase.co/auth/v1','aud','authenticated','role','authenticated')::text
 from auth.users u join desii_private.auth_identity_map m on m.auth_user_id=u.id
 where u.phone_confirmed_at is not null and u.phone ~ '^\+?91[6-9][0-9]{9}$'
 and not coalesce(u.is_anonymous,false) and (u.banned_until is null or u.banned_until<=now()) limit 1),'{}'),true);
do $$ begin if desii_private.application_uid() is null then raise exception 'No existing confirmed mapped staging identity; role test blocked'; end if; end $$;
insert into public.customer_addresses(uid,id,label,address_line,area,city,pincode)
 values(desii_private.application_uid(),'qa3-transient-own','Home','Synthetic transient test','Test','Test','560001') on conflict do nothing;
set local role authenticated;
do $$ begin
 if not exists(select 1 from public.customer_addresses where id='qa3-transient-own') then raise exception 'Own address denied'; end if;
 if exists(select 1 from public.customer_addresses where uid<>desii_private.application_uid()) then raise exception 'Cross customer address exposed'; end if;
 begin
  perform public.desii_edit_staff('qa3-restaurant','qa3-agent','staffActive',null,false);
  raise exception 'Unauthorized staff change accepted';
 exception when insufficient_privilege then null;end;
 begin
  insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at)
   values('qa3-restaurant',desii_private.application_uid(),'owner',true,'client',now());
  raise exception 'Self-role assignment accepted';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at)
 values('qa3-restaurant',desii_private.application_uid(),'owner',true,'transient-test',now()) on conflict do nothing;
set local role authenticated;
do $$ begin
 perform public.desii_delivery_team('qa3-restaurant');
 begin
  perform public.desii_delivery_team('qa3-nonmember-shop');
  raise exception 'Cross-shop owner read accepted';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
select jsonb_build_object('ownAddress',true,'crossCustomerDenied',true,'staffWriteDenied',true,
 'selfRoleDenied',true,'ownerTeamAllowed',true,'crossShopDenied',true,'realJwtSessionTested',false) as verification;
rollback;
