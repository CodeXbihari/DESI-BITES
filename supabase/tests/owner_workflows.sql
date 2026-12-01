begin;

insert into public.accounts(uid) values ('qa-owner'), ('qa-partner'), ('qa-customer');
insert into public.shops(id,name,fulfillment_options) values ('qa-shop','QA','{pickup,delivery}');
insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at)
values ('qa-shop','qa-owner','owner',true,'qa',now());
insert into public.menu_categories(shop_id,id,name,sort_order,is_active,image_asset_key,created_at,updated_at)
values ('qa-shop','menu','Fixture',0,true,'fixture',now(),now());
insert into public.orders(id,shop_id,customer_uid,fulfillment,status,status_version,payment_status,
  subtotal_paise,discount_paise,delivery_fee_paise,total_paise,created_at,updated_at)
values ('qa-pickup','qa-shop','qa-customer','pickup','food_ready',4,'paid',1000,0,0,1000,now(),now());

set local role authenticated;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-partner"}',true);
do $$
begin
  begin
    perform public.desii_register_phone_account();
    raise exception 'Registered a phone absent from the Firebase token';
  exception when check_violation then null;
  end;
  begin
    perform public.desii_edit_operator_catalog('qa-shop','category','menu',null,now(),'{"name":"unauthorized"}');
    raise exception 'Non-owner edited menu';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-owner"}',true);
do $$
begin
  begin
    perform public.desii_edit_staff('qa-shop','qa-partner','upsertStaff','QA Partner',true);
    raise exception 'Granted delivery access before the partner registered a phone';
  exception when check_violation then null;
  end;
end $$;

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-partner","phone_number":"+16505550100"}',true);
select public.desii_register_phone_account();

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-owner"}',true);
do $$
declare
  item text;
  category text;
  updated timestamptz;
begin
  category := public.desii_edit_operator_catalog('qa-shop','categoryCreate',null,null,null,'{"name":"Second","imageAssetKey":"fixture"}');
  item := public.desii_edit_operator_catalog('qa-shop','menuCreate',null,null,null,jsonb_build_object(
    'categoryId',category,'name','Test dish','description','','availabilityNote','','isVeg',true,'available',true,'pricePaise',1000));
  perform public.desii_edit_operator_catalog('qa-shop','menu',item,1,null,'{"pricePaise":1200,"available":false}');
  if not exists(select 1 from public.menu_items where shop_id='qa-shop' and id=item and price_paise=1200 and not available and revision=2)
    then raise exception 'Catalog update was not persisted'; end if;
  begin
    perform public.desii_edit_operator_catalog('qa-shop','menu',item,1,null,'{"pricePaise":1500}');
    raise exception 'Stale catalog write succeeded';
  exception when serialization_failure then null;
  end;
  select updated_at into updated from public.menu_categories where shop_id='qa-shop' and id=category;
  begin
    perform public.desii_edit_operator_catalog('qa-shop','category',category,null,updated,'{"name":" fixture "}');
    raise exception 'Duplicate category name succeeded';
  exception when check_violation then null;
  end;
  perform public.desii_edit_operator_catalog('qa-shop','category',category,null,updated,'{"isActive":false}');
  select updated_at into updated from public.shops where id='qa-shop';
  begin
    perform public.desii_edit_shop('qa-shop',updated,'{"deliveryEnabled":true}');
    raise exception 'Enabled delivery without an active zone';
  exception when check_violation then null;
  end;
  perform public.desii_edit_shop('qa-shop',updated,'{"deliveryEnabled":true,"deliveryZones":[{"id":"city","name":"City",
    "isActive":true,"pincodes":["800001"],"feePaise":500,"minimumOrderPaise":null,"freeDeliveryThresholdPaise":null}]}');
  if public.desii_shop_delivery_settings('qa-shop')->0->'pincodes'->>0 <> '800001' then
    raise exception 'Could not read delivery settings'; end if;
  if public.desii_edit_staff('qa-shop','qa-partner','upsertStaff','QA Partner',true)->'data'->>'active' is distinct from 'true' then
    raise exception 'Partner membership missing'; end if;
  if public.desii_edit_staff('qa-shop','qa-partner','staffActive',null,false)->'data'->>'active' is distinct from 'false' then
    raise exception 'Partner could not be deactivated'; end if;
  perform public.desii_edit_staff('qa-shop','qa-partner','removeStaff',null,null);
  if public.desii_delivery_team('qa-shop') <> '[]'::jsonb then raise exception 'Removed partner still visible'; end if;
  if not public.desii_close_fulfillment('qa-shop','qa-pickup','collected',null)
    or public.desii_close_fulfillment('qa-shop','qa-pickup','collected',null) then
    raise exception 'Pickup completion is missing or was applied twice'; end if;
  if not exists(select 1 from public.orders where id='qa-pickup' and status='completed' and pickup_status='collected') then
    raise exception 'Pickup was not completed'; end if;
end $$;
rollback;
