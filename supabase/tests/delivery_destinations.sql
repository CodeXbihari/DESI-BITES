begin;
insert into public.accounts(uid) values ('qa-owner'),('qa-rider'),('qa-customer'),('qa-other');
insert into public.shops(id,name,accepts_orders,delivery_enabled,fulfillment_options)
  values ('qa-destination','Fixture',true,true,'{delivery}');
insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at)
  values ('qa-destination','qa-owner','owner',true,'qa',now()),
    ('qa-destination','qa-rider','delivery',true,'qa',now()),
    ('qa-destination','qa-other','delivery',true,'qa',now());
insert into public.menu_categories(shop_id,id,name,sort_order,is_active,image_asset_key,created_at,updated_at)
  values ('qa-destination','qa-category','Fixture',0,true,'fixture',now(),now());
insert into public.menu_items(shop_id,id,category_id,name,description,price_paise,image_asset_key,availability_note,
  is_veg,available,published,sort_order,revision,created_at,updated_at)
  values ('qa-destination','qa-dish','qa-category','Fixture','',1000,'fixture','',true,true,true,0,1,now(),now());
insert into public.delivery_zones(shop_id,id,name,fee_paise,active) values ('qa-destination','qa-zone','Fixture',0,true);
insert into public.delivery_zone_pincodes(shop_id,zone_id,zone_active,pincode) values ('qa-destination','qa-zone',true,'800001');
insert into public.customer_addresses(uid,id,label,address_line,area,city,pincode)
  values ('qa-customer','home','Home','Fixture','Fixture','Fixture','800001');
insert into desii_private.notification_preferences(uid,settings,updated_at)
values ('qa-customer','{"customerOrderUpdates":true,"staffDeliveryAssignments":false}',now()),
  ('qa-owner','{"customerOrderUpdates":false,"staffDeliveryAssignments":false,"ownerNewOrders":true}',now());

set local role authenticated;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-customer"}',true);
do $$
declare q jsonb;
begin
  begin
    perform public.desii_create_quote_with_destination('qa-destination','[]','home',100,0);
    raise exception 'Invalid drop-off coordinates accepted';
  exception when invalid_parameter_value then null;
  end;
  q := public.desii_create_quote_with_destination('qa-destination','[{"menuItemId":"qa-dish","quantity":1}]','home',25.6,85.1);
  if q::text like '%85.1%' then raise exception 'Quote contained precise location'; end if;
  perform set_config('desii.destination_quote',q->>'quoteId',true);
end $$;
reset role;
insert into desii_private.payment_intents(id,quote_id,shop_id,customer_uid,amount_paise,provider_id,
  provider_order_id,provider_payment_id,status,created_at,updated_at,verified_at)
select 'qa-destination-payment',id,shop_id,customer_uid,amount_paise,'razorpay','qa-provider-order','qa-provider-payment',
  'paid',created_at,now(),now() from desii_private.quotes where id=current_setting('desii.destination_quote');

set local role authenticated;
select set_config('desii.destination_order',public.desii_confirm_paid_order(current_setting('desii.destination_quote'),repeat('a',32)),true);
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-owner"}',true);
do $$
declare o text := current_setting('desii.destination_order');
begin
  perform public.desii_advance_order(o,1,'accepted');
  perform public.desii_advance_order(o,2,'preparing');
  perform public.desii_advance_order(o,3,'packed');
  perform public.desii_advance_order(o,4,'food_ready');
  perform public.desii_assign_delivery(o,'qa-rider',0);
  if public.desii_delivery_destinations('qa-destination') <> '[]'::jsonb then raise exception 'Owner received drop-off pin'; end if;
end $$;

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-rider"}',true);
do $$
declare o text := current_setting('desii.destination_order');
begin
  if public.desii_delivery_destinations('qa-destination') <> '[]'::jsonb then raise exception 'Pin available before pickup'; end if;
  perform public.desii_advance_delivery(o,1,'accepted');
  perform public.desii_advance_delivery(o,2,'picked_up');
  if (public.desii_delivery_destinations('qa-destination')->0->>'longitude')::numeric is distinct from 85.1
    then raise exception 'Assigned delivery agent could not read drop-off'; end if;
end $$;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-other"}',true);
do $$
begin
  if public.desii_delivery_destinations('qa-destination') <> '[]'::jsonb then raise exception 'Other agent received drop-off'; end if;
end $$;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-rider"}',true);
select public.desii_advance_delivery(current_setting('desii.destination_order'),3,'out_for_delivery');
select public.desii_share_location(current_setting('desii.destination_order'),'delivery','start',true);
select public.desii_share_location(current_setting('desii.destination_order'),'delivery','update',null,25.6,85.1,10);
select public.desii_share_location(current_setting('desii.destination_order'),'delivery','update',null,25.6,85.10001,10);
select public.desii_advance_delivery(current_setting('desii.destination_order'),4,'delivered');
reset role;
insert into desii_private.payment_refunds(id,intent_id,amount_paise,status,created_at,updated_at)
  values ('qa-refund','qa-destination-payment',100,'pending',now(),now());
update desii_private.payment_refunds set status='processed' where id='qa-refund';
do $$
declare o text := current_setting('desii.destination_order');
begin
  if exists(select 1 from desii_private.quote_destinations where quote_id=current_setting('desii.destination_quote'))
    then raise exception 'Completed delivery retained precise coordinates'; end if;
  if (select count(*) from desii_private.notification_outbox where order_id=o
      and payload->>'eventType'='delivery_arriving' and recipient_uid='qa-customer')<>1 then
    raise exception 'Arrival event was missing or repeated';
  end if;
  if not exists(select 1 from desii_private.notification_outbox where order_id=o
      and payload->>'eventType'='delivery_ready_assignment' and recipient_uid='qa-rider')
    or not exists(select 1 from desii_private.notification_outbox where order_id=o
      and payload->>'eventType'='paid_order_placed' and recipient_uid='qa-customer')
    or (select count(*) from desii_private.notification_outbox where order_id=o
      and payload->>'eventType'='refund_processed' and recipient_uid in ('qa-customer','qa-owner'))<>2 then
    raise exception 'Missing paid, assignment or refund notification';
  end if;
end $$;
rollback;
