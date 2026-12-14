begin;
-- Synthetic application records only: no Auth user, verified contact, token,
-- identity-map or password is fabricated. Sign-in accounts remain Day 6.
insert into public.accounts(uid) values('qa3-owner'),('qa3-customer-a'),('qa3-customer-b'),('qa3-agent') on conflict do nothing;
insert into public.customer_profiles(uid,display_name) values
 ('qa3-owner','Synthetic Restaurant Owner'),('qa3-customer-a','Synthetic Customer A'),
 ('qa3-customer-b','Synthetic Customer B'),('qa3-agent','Synthetic Delivery Agent') on conflict do nothing;
insert into public.shops(id,name,fulfillment_options,accepts_orders,delivery_enabled)
 values('qa3-restaurant','Synthetic Day 3 Restaurant','{pickup,delivery}',false,false) on conflict do nothing;
insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at) values
 ('qa3-restaurant','qa3-owner','owner',true,'staging-synthetic-seed',now()),
 ('qa3-restaurant','qa3-agent','delivery',true,'staging-synthetic-seed',now()) on conflict do nothing;
insert into public.customer_addresses(uid,id,label,address_line,area,city,pincode)
 values('qa3-customer-a','qa3-address-a','Home','Synthetic Test Address 1','Test Area','Test City','560001'),
 ('qa3-customer-b','qa3-address-b','Work','Synthetic Test Address 2','Test Area','Test City','560001') on conflict do nothing;
-- Seed the configured shop too, without altering its flags, owner or existing records.
insert into public.menu_categories(shop_id,id,name,sort_order,is_active,image_asset_key,created_at,updated_at)
 select s.id,'qa3-category','Synthetic Test Menu',900,true,'assets/images/menu/pizza.jpg',now(),now() from public.shops s
 where s.id in ('desi-bites-staging','qa3-restaurant') on conflict(shop_id,id) do update set image_asset_key=excluded.image_asset_key;
insert into public.menu_items(shop_id,id,category_id,name,description,price_paise,image_asset_key,availability_note,is_veg,available,published,sort_order,revision,created_at,updated_at)
 select s.id,'qa3-item-'||i,'qa3-category','Synthetic Dish '||i,'Staging-only synthetic menu item',5000+i*1000,'assets/images/menu/pizza.jpg','',true,i<>4,true,900+i,1,now(),now()
 from public.shops s cross join generate_series(1,4) i where s.id in ('desi-bites-staging','qa3-restaurant') on conflict(shop_id,id) do update set image_asset_key=excluded.image_asset_key;
commit;
