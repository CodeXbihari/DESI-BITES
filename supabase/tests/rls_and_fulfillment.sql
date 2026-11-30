begin;

insert into public.accounts (uid) values ('qa-owner'), ('qa-rider'), ('qa-customer'), ('qa-other');
insert into public.shops (id, name, fulfillment_options) values ('qa-shop', 'Integration test', '{delivery}');
insert into public.shop_members (shop_id, uid, role, active, granted_by, granted_at) values
  ('qa-shop', 'qa-owner', 'owner', true, 'qa', now()),
  ('qa-shop', 'qa-rider', 'delivery', true, 'qa', now());
insert into public.orders (id, shop_id, customer_uid, fulfillment, status, status_version, payment_status,
  subtotal_paise, discount_paise, delivery_fee_paise, total_paise, address_snapshot, created_at, updated_at)
values ('qa-order', 'qa-shop', 'qa-customer', 'delivery', 'placed', 1, 'paid', 1000, 0, 100, 1100,
  '{"label":"Home","addressLine":"Fixture","area":"Fixture","city":"Fixture","pincode":"800001","deliveryInstructions":""}', now(), now());

set local role authenticated;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-customer"}', true);
do $$
begin
  if (select count(*) from public.orders where id = 'qa-order') <> 1 then raise exception 'Customer order missing'; end if;
  insert into public.customer_addresses (uid,id,label,address_line,area,city,pincode)
    values ('qa-customer','home','Home','Fixture','Fixture','Fixture','800001');
  insert into public.customer_profiles (uid,display_name,default_address_id)
    values ('qa-customer','Fixture','home');
  delete from public.customer_addresses where uid = 'qa-customer' and id = 'home';
  if (select default_address_id is not null from public.customer_profiles where uid = 'qa-customer') then
    raise exception 'Address deletion left a dangling default';
  end if;
  begin
    perform public.desii_advance_order('qa-order',1,'accepted');
    raise exception 'Customer executed an administrator operation';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.customer_addresses (uid,id,label,address_line,area,city,pincode)
      values ('qa-other','home','Home','Fixture','Fixture','Fixture','800001');
    raise exception 'Cross-account address write succeeded';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-owner"}', true);
do $$
begin
  begin
    perform public.desii_advance_order('qa-order',1,'food_ready');
    raise exception 'Order skipped kitchen steps';
  exception when check_violation then null;
  end;
  perform public.desii_advance_order('qa-order',1,'accepted');
  if public.desii_advance_order('qa-order',1,'accepted') then raise exception 'Admin retry was reapplied'; end if;
  perform public.desii_advance_order('qa-order',2,'preparing');
  perform public.desii_advance_order('qa-order',3,'packed');
  perform public.desii_advance_order('qa-order',4,'food_ready');
  if public.desii_assign_delivery('qa-order','qa-rider',0) <> 1 then raise exception 'Assignment failed'; end if;
end;
$$;

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-rider"}', true);
do $$
begin
  if (select count(*) from public.orders where id = 'qa-order') <> 1 then raise exception 'Assigned order missing'; end if;
  perform public.desii_advance_delivery('qa-order',1,'accepted');
  perform public.desii_advance_delivery('qa-order',2,'picked_up');
  begin
    perform public.desii_share_location('qa-order','delivery','start',false);
    raise exception 'Location sharing started without consent';
  exception when invalid_parameter_value then null;
  end;
  perform public.desii_share_location('qa-order','delivery','start',true);
  perform public.desii_share_location('qa-order','delivery','update',null,25.6,85.1,14);
end;
$$;

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-other"}', true);
do $$
begin
  if exists (select 1 from public.order_change_events where order_id = 'qa-order')
    or public.desii_read_location('qa-order','delivery') is not null then
    raise exception 'Unrelated customer saw restricted tracking';
  end if;
end;
$$;

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-customer"}', true);
do $$
begin
  if (select count(*) from public.order_change_events where order_id = 'qa-order') <> 3
    or (public.desii_read_location('qa-order','delivery')->>'latitude')::numeric is distinct from 25.6 then
    raise exception 'Customer tracking update missing';
  end if;
end;
$$;

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-rider"}', true);
do $$
begin
  perform public.desii_advance_delivery('qa-order',3,'out_for_delivery');
  perform public.desii_advance_delivery('qa-order',4,'delivered');
  if (select status from public.orders where id = 'qa-order') <> 'completed'
    or public.desii_read_location('qa-order','delivery') is not null then raise exception 'Delivery did not close location'; end if;
end;
$$;

select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/another-project","aud":"another-project","sub":"qa-owner"}', true);
do $$
begin
  if exists (select 1 from public.orders where id = 'qa-order') then raise exception 'Different Firebase project could read orders'; end if;
end;
$$;
rollback;
