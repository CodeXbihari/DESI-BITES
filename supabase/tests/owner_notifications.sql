begin;
insert into public.accounts(uid) values ('qa-owner'),('qa-customer');
insert into public.shops(id,name,fulfillment_options) values ('qa-shop','Fixture','{pickup}');
insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at)
values ('qa-shop','qa-owner','owner',true,'qa',now());
set local role authenticated;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-customer"}',true);
do $$
begin
  begin
    perform public.desii_notification_manage('{"op":"preferences","preferences":{
      "customerOrderUpdates":true,"staffDeliveryAssignments":false,"ownerNewOrders":true}}');
    raise exception 'Customer enabled owner notifications';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-owner"}',true);
do $$
begin
  if public.desii_notification_manage('{"op":"getPreferences"}')->'preferences'->>'ownerNewOrders' is distinct from 'false' then
    raise exception 'Owner alerts must be opt-in'; end if;
end $$;
select public.desii_notification_manage('{"op":"register","token":"qa-owner-token-6789","platform":"web"}');
select public.desii_notification_manage('{"op":"preferences","preferences":{
  "customerOrderUpdates":false,"staffDeliveryAssignments":false,"ownerNewOrders":true}}');
select public.desii_notification_manage('{"op":"preferences","preferences":{
  "customerOrderUpdates":true,"staffDeliveryAssignments":false}}');
reset role;
insert into public.orders(id,shop_id,customer_uid,fulfillment,status,status_version,payment_status,
  subtotal_paise,discount_paise,delivery_fee_paise,total_paise,created_at,updated_at)
values ('qa-paid','qa-shop','qa-customer','pickup','placed',1,'paid',1000,0,0,1000,now(),now()),
  ('qa-unpaid','qa-shop','qa-customer','pickup','placed',1,'unpaid',1000,0,0,1000,now(),now());
do $$
begin
  if exists(select 1 from desii_private.notification_outbox where order_id='qa-unpaid') then
    raise exception 'Unpaid order caused owner notification'; end if;
  if not exists(select 1 from desii_private.notification_outbox
      where order_id='qa-paid' and recipient_uid='qa-owner'
        and payload->>'audience'='owner' and payload->>'eventType'='new_paid_order') then
    raise exception 'Paid order did not queue a new-order alert for the opted-in owner'; end if;
  if not exists(select 1 from desii_private.claim_notification_delivery() where order_id='qa-paid'
      and payload->>'audience'='owner' and payload->>'platform'='web') then
    raise exception 'Owner Web Push job missing'; end if;
end $$;
rollback;
