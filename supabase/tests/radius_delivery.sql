begin;
insert into public.accounts(uid) values ('qa-radius'), ('qa-radius-pickup'), ('qa-radius-owner');
insert into public.shops(id,name,accepts_orders,delivery_enabled,fulfillment_options,latitude,longitude,
  delivery_radius_meters,delivery_minimum_paise,delivery_fee_paise)
values ('qa-radius','Fixture',true,false,'{pickup,delivery}',12.916906491090993,77.51384859428826,3000,20000,0);
insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at)
values ('qa-radius','qa-radius-owner','owner',true,'qa',now());
insert into public.menu_categories(shop_id,id,name,sort_order,is_active,image_asset_key,created_at,updated_at)
values ('qa-radius','qa-category','Fixture',0,true,'fixture',now(),now());
insert into public.menu_items(shop_id,id,category_id,name,description,price_paise,image_asset_key,availability_note,
  is_veg,available,published,sort_order,revision,created_at,updated_at)
values ('qa-radius','qa-dish','qa-category','Fixture','',10000,'fixture','',true,true,true,0,1,now(),now());
insert into public.customer_addresses(uid,id,label,address_line,area,city,pincode)
values ('qa-radius','home','Home','Fixture','Fixture','Fixture','560001');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-radius-owner"}',true);
select public.desii_edit_shop('qa-radius',(select updated_at from public.shops where id='qa-radius'),'{"deliveryEnabled":true}');
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-radius"}',true);
do $$
declare
  items jsonb := '[{"menuItemId":"qa-dish","quantity":2}]';
  q jsonb;
begin
  begin
    perform public.desii_create_quote('qa-radius',items,'delivery','home');
    raise exception 'Delivery accepted without a pin';
  exception when sqlstate 'P3001' then null;
  end;
  begin
    perform public.desii_create_quote_with_destination('qa-radius',items,'home',12.943906491090993,77.51384859428826);
    raise exception 'Pin outside 3 km was accepted';
  exception when sqlstate 'P3002' then null;
  end;
  begin
    perform public.desii_create_quote_with_destination('qa-radius','[{"menuItemId":"qa-dish","quantity":1}]','home',12.916906491090993,77.51384859428826);
    raise exception 'Subtotal below ₹200 was accepted';
  exception when sqlstate 'P3003' then null;
  end;
  q := public.desii_create_quote_with_destination('qa-radius',items,'home',12.943876491090993,77.51384859428826);
  if (q->>'totalPaise')::int is distinct from 22099 or (q->>'deliveryFeePaise')::int is distinct from 2099 then
    raise exception 'Eligible delivery did not charge ₹7 per kilometre pro-rated by distance';
  end if;
end $$;

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-radius-pickup"}',true);
do $$
declare
  q jsonb;
begin
  q := public.desii_create_quote('qa-radius','[{"menuItemId":"qa-dish","quantity":1}]','pickup');
  if (q->>'totalPaise')::int is distinct from 10000 or (q->>'deliveryFeePaise')::int is distinct from 0 then
    raise exception 'Pickup must remain free of delivery charges';
  end if;
end $$;
rollback;
