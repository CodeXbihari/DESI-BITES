begin;

alter table public.shop_members add column removed_at timestamptz;
alter table public.shop_members add check (removed_at is null or (role='delivery' and not active));
create table desii_private.firebase_phone_accounts (
  uid public.desii_id primary key references public.accounts(uid),
  phone_number text not null check (phone_number ~ '^\+[1-9][0-9]{7,14}$'),
  observed_at timestamptz not null
);
alter table desii_private.firebase_phone_accounts enable row level security;
revoke all on desii_private.firebase_phone_accounts from public, anon, authenticated;

create function public.desii_register_phone_account() returns void
language plpgsql security definer set search_path=''
as $$
declare
  actor text := desii_private.firebase_uid();
  phone text := auth.jwt()->>'phone_number';
begin
  if actor is null then raise insufficient_privilege; end if;
  if phone is null or phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise check_violation using message='Sign in with a verified Firebase phone number first';
  end if;
  insert into public.accounts(uid) values(actor) on conflict do nothing;
  insert into desii_private.firebase_phone_accounts values(actor,phone,statement_timestamp())
    on conflict(uid) do update set phone_number=excluded.phone_number,observed_at=excluded.observed_at;
end;
$$;

create function desii_private.lock_owner(target_shop text) returns text
language plpgsql security definer set search_path=''
as $$
declare actor text := desii_private.firebase_uid();
begin
  perform 1 from public.shop_members where shop_id=target_shop and uid=actor
    and role='owner' and active for share;
  if not found then raise insufficient_privilege using message='Active shop owner access required'; end if;
  return actor;
end;
$$;

create function public.desii_edit_operator_catalog(
  target_shop text, operation text, target_id text, expected_revision integer, expected_at timestamptz, patch jsonb
) returns text language plpgsql security definer set search_path=''
as $$
declare
  changed timestamptz := statement_timestamp();
  item public.menu_items%rowtype;
  cat public.menu_categories%rowtype;
  resource_id text := target_id;
  category_id text;
begin
  perform desii_private.lock_owner(target_shop);
  if jsonb_typeof(patch) is distinct from 'object' or patch='{}' then raise invalid_parameter_value; end if;
  perform 1 from public.shops where id=target_shop for update;
  if operation in ('menu','menuCreate') then
    if patch - 'name' - 'categoryId' - 'description' - 'pricePaise' - 'available' - 'isVeg' - 'availabilityNote' <> '{}'::jsonb
      or exists (select 1 from jsonb_each(patch) as field where jsonb_typeof(field.value) is distinct from
        case when field.key in ('available','isVeg') then 'boolean' when field.key='pricePaise' then 'number' else 'string' end)
      or char_length(patch->>'description')>2000 or char_length(patch->>'availabilityNote')>500 then raise invalid_parameter_value; end if;
    if operation='menu' then
      select * into item from public.menu_items where shop_id=target_shop and id=target_id;
      if not found or item.revision is distinct from expected_revision then
        raise serialization_failure using message='Menu item changed; refresh first';
      end if;
    end if;
    category_id := coalesce(patch->>'categoryId',item.category_id);
    select * into cat from public.menu_categories c where c.shop_id=target_shop and c.id=category_id;
    if not found or (operation='menuCreate' and not cat.is_active) then raise check_violation using message='Choose an existing eligible category'; end if;
    if operation='menu' then
      update public.menu_items set
        name=coalesce(patch->>'name',item.name), category_id=cat.id,
        price_paise=coalesce((patch->>'pricePaise')::bigint,item.price_paise),
        description=coalesce(patch->>'description',item.description), availability_note=coalesce(patch->>'availabilityNote',item.availability_note),
        is_veg=coalesce((patch->>'isVeg')::boolean,item.is_veg),available=coalesce((patch->>'available')::boolean,item.available),
        revision=revision+1,updated_at=changed
      where shop_id=target_shop and id=target_id;
    else
      resource_id := substr(replace(gen_random_uuid()::text,'-',''),1,20);
      insert into public.menu_items(shop_id,id,category_id,name,description,price_paise,image_asset_key,availability_note,
        is_veg,available,published,sort_order,revision,created_at,updated_at)
      values(target_shop,resource_id,cat.id,patch->>'name',patch->>'description',(patch->>'pricePaise')::bigint,
        cat.image_asset_key,patch->>'availabilityNote',(patch->>'isVeg')::boolean,(patch->>'available')::boolean,true,
        (select coalesce(max(sort_order),-1)+1 from public.menu_items where shop_id=target_shop),1,changed,changed);
    end if;
  elsif operation in ('category','categoryCreate') then
    if operation='category' then
      if patch - 'name' - 'isActive' <> '{}'::jsonb
        or (patch ? 'isActive' and jsonb_typeof(patch->'isActive') is distinct from 'boolean') then raise invalid_parameter_value; end if;
      select * into cat from public.menu_categories where shop_id=target_shop and id=target_id;
      if not found or cat.updated_at is distinct from expected_at then
        raise serialization_failure using message='Category changed; refresh first';
      end if;
    else
      if patch - 'name' - 'imageAssetKey' <> '{}'::jsonb or not exists(select 1 from public.menu_categories
        where shop_id=target_shop and image_asset_key=patch->>'imageAssetKey') then
        raise check_violation using message='Choose a category image already used by this shop';
      end if;
    end if;
    if patch ? 'name' and (jsonb_typeof(patch->'name') is distinct from 'string' or btrim(patch->>'name')=''
      or exists(select 1 from public.menu_categories where shop_id=target_shop and id is distinct from target_id
        and lower(btrim(normalize(name,NFKC)))=lower(btrim(normalize(patch->>'name',NFKC))))) then
      raise check_violation using message='Choose a unique category name';
    end if;
    if operation='category' then
      update public.menu_categories set name=coalesce(btrim(patch->>'name'),cat.name),
        is_active=coalesce((patch->>'isActive')::boolean,cat.is_active),updated_at=changed
        where shop_id=target_shop and id=target_id;
    else
      resource_id := substr(replace(gen_random_uuid()::text,'-',''),1,20);
      insert into public.menu_categories(shop_id,id,name,sort_order,is_active,image_asset_key,created_at,updated_at)
      values(target_shop,resource_id,btrim(patch->>'name'),(select coalesce(max(sort_order),-1)+1 from public.menu_categories
        where shop_id=target_shop),true,patch->>'imageAssetKey',changed,changed);
    end if;
  else raise invalid_parameter_value;
  end if;
  update public.shops set menu_version=menu_version+1,updated_at=changed where id=target_shop;
  return resource_id;
end;
$$;

create function public.desii_shop_delivery_settings(target_shop text) returns jsonb
language plpgsql stable security definer set search_path=''
as $$
begin
  if not desii_private.is_shop_member(target_shop,'owner') then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id',z.id,'name',z.name,'isActive',z.active,'feePaise',z.fee_paise,
    'freeDeliveryThresholdPaise',z.free_delivery_threshold_paise,'minimumOrderPaise',z.minimum_order_paise,
    'pincodes',(select coalesce(jsonb_agg(p.pincode order by p.pincode),'[]'::jsonb) from public.delivery_zone_pincodes p
      where p.shop_id=z.shop_id and p.zone_id=z.id)) order by z.id),'[]'::jsonb)
    from public.delivery_zones z where z.shop_id=target_shop);
end;
$$;

create function public.desii_edit_shop(target_shop text, expected_at timestamptz, patch jsonb) returns void
language plpgsql security definer set search_path=''
as $$
declare
  current_shop public.shops%rowtype;
  zone jsonb;
  new_delivery boolean;
begin
  perform desii_private.lock_owner(target_shop);
  select * into current_shop from public.shops where id=target_shop for update;
  if not found or current_shop.updated_at is distinct from expected_at then raise serialization_failure using message='Shop changed; refresh first'; end if;
  if jsonb_typeof(patch) is distinct from 'object' or patch='{}' or
    patch - 'acceptsOrders' - 'deliveryEnabled' - 'shopLocation' - 'deliveryZones' <> '{}'::jsonb
    or (patch ? 'acceptsOrders' and jsonb_typeof(patch->'acceptsOrders') is distinct from 'boolean')
    or (patch ? 'deliveryEnabled' and jsonb_typeof(patch->'deliveryEnabled') is distinct from 'boolean')
    or (patch ? 'shopLocation' and patch->'shopLocation' <> 'null'::jsonb and
      (jsonb_typeof(patch->'shopLocation'->'latitude') is distinct from 'number' or jsonb_typeof(patch->'shopLocation'->'longitude') is distinct from 'number')) then
    raise invalid_parameter_value;
  end if;
  if patch ? 'deliveryZones' then
    if jsonb_typeof(patch->'deliveryZones') is distinct from 'array'
      or jsonb_array_length(patch->'deliveryZones')>200 then raise invalid_parameter_value; end if;
    delete from public.delivery_zone_pincodes where shop_id=target_shop;
    delete from public.delivery_zones where shop_id=target_shop;
    for zone in select value from jsonb_array_elements(patch->'deliveryZones') loop
      if jsonb_typeof(zone->'pincodes') is distinct from 'array' or jsonb_array_length(zone->'pincodes') not between 1 and 500
        or jsonb_typeof(zone->'isActive') is distinct from 'boolean' or jsonb_typeof(zone->'feePaise') is distinct from 'number'
        or exists(select 1 from jsonb_array_elements(zone->'pincodes') item where jsonb_typeof(item) <> 'string') then
        raise invalid_parameter_value;
      end if;
      insert into public.delivery_zones(shop_id,id,name,fee_paise,free_delivery_threshold_paise,minimum_order_paise,active)
        values(target_shop,zone->>'id',zone->>'name',(zone->>'feePaise')::bigint,(zone->>'freeDeliveryThresholdPaise')::bigint,
          (zone->>'minimumOrderPaise')::bigint,(zone->>'isActive')::boolean);
      insert into public.delivery_zone_pincodes(shop_id,zone_id,zone_active,pincode)
        select target_shop,zone->>'id',(zone->>'isActive')::boolean,pincode
        from jsonb_array_elements_text(zone->'pincodes') pincode;
    end loop;
  end if;
  new_delivery := coalesce((patch->>'deliveryEnabled')::boolean,current_shop.delivery_enabled);
  if new_delivery and not exists(select 1 from public.delivery_zone_pincodes where shop_id=target_shop and zone_active) then
    raise check_violation using message='Configure an active delivery zone first';
  end if;
  update public.shops set accepts_orders=coalesce((patch->>'acceptsOrders')::boolean,current_shop.accepts_orders),delivery_enabled=new_delivery,
    latitude=case when patch ? 'shopLocation' then (patch->'shopLocation'->>'latitude')::double precision else current_shop.latitude end,
    longitude=case when patch ? 'shopLocation' then (patch->'shopLocation'->>'longitude')::double precision else current_shop.longitude end,
    updated_at=statement_timestamp() where id=target_shop;
end;
$$;

create function public.desii_edit_staff(target_shop text, partner text, operation text, display_name text, active boolean)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  actor text := desii_private.lock_owner(target_shop);
  prior public.shop_members%rowtype;
  phone text;
begin
  if partner is null or partner=actor then raise invalid_parameter_value; end if;
  select * into prior from public.shop_members m where m.shop_id=target_shop and m.uid=partner for update;
  if prior.role is not null and prior.role<>'delivery' then raise insufficient_privilege; end if;
  if operation='upsertStaff' then
    select p.phone_number into phone from desii_private.firebase_phone_accounts p where p.uid=partner;
    if not found then raise check_violation using message='The agent must sign in with their verified Firebase phone before assignment'; end if;
    if display_name is null or char_length(btrim(display_name)) not between 2 and 80 or active is null then raise invalid_parameter_value; end if;
    insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at) values(target_shop,partner,'delivery',active,actor,statement_timestamp())
      on conflict(shop_id,uid) do update set active=excluded.active,granted_by=excluded.granted_by,removed_at=null where shop_members.role='delivery';
    if not found then raise insufficient_privilege; end if;
    insert into desii_private.staff_contacts values(target_shop,partner,btrim(display_name),phone)
      on conflict(shop_id,uid) do update set display_name=excluded.display_name,phone_number=excluded.phone_number;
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
    'displayName',c.display_name,'phoneNumber',c.phone_number))) order by m.granted_at desc),'[]'::jsonb)
    from public.shop_members m left join desii_private.staff_contacts c on c.shop_id=m.shop_id and c.uid=m.uid
    where m.shop_id=target_shop and m.role='delivery' and m.removed_at is null);
end;
$$;

create function public.desii_close_fulfillment(target_shop text, target_order text, result text, expected_version integer)
returns boolean language plpgsql security definer set search_path=''
as $$
declare
  actor text := desii_private.lock_owner(target_shop);
  o public.orders%rowtype;
  a public.delivery_assignments%rowtype;
  new_status public.desii_order_status;
  changed timestamptz := statement_timestamp();
begin
  select * into o from public.orders where id=target_order and shop_id=target_shop for update;
  if not found then raise no_data_found; end if;
  if result in ('collected','cancelled') and o.fulfillment='pickup' then
    if o.pickup_status=result then return false; end if;
    if result='collected' and (o.status<>'food_ready' or o.payment_status<>'paid') then raise check_violation; end if;
    if o.status in ('completed','rejected','cancelled') then raise check_violation; end if;
    new_status := case when result='collected' then 'completed'::public.desii_order_status else 'cancelled'::public.desii_order_status end;
    update public.orders set pickup_status=result,status=new_status,status_version=status_version+1,updated_at=changed where id=o.id;
    insert into desii_private.pickup_history(order_id,status,actor_uid,created_at) values(o.id,result,actor,changed);
  elsif result='delivery-cancelled' and o.fulfillment='delivery' then
    select * into a from public.delivery_assignments where order_id=o.id for update;
    if not found then raise no_data_found; end if;
    if a.status='cancelled' and o.status='cancelled' then return false; end if;
    if a.status_version is distinct from expected_version then raise serialization_failure; end if;
    if a.status='delivered' or o.status in ('completed','rejected','cancelled') then raise check_violation; end if;
    new_status := 'cancelled';
    update public.delivery_assignments set status='cancelled',status_version=status_version+1 where order_id=o.id;
    insert into desii_private.delivery_history values(o.id,a.status_version+1,a.status,'cancelled',actor,changed);
    update public.orders set status=new_status,status_version=status_version+1,updated_at=changed where id=o.id;
  else raise invalid_parameter_value;
  end if;
  insert into public.order_status_history(order_id,version,from_status,to_status,actor_uid,actor_role,created_at)
    values(o.id,o.status_version+1,o.status,new_status,actor,'owner',changed);
  update desii_private.location_shares set active=false,latitude=null,longitude=null,accuracy_m=null,expires_at=changed,updated_at=changed
    where order_id=o.id and active;
  return true;
end;
$$;

revoke all on function desii_private.lock_owner(text) from public, anon, authenticated;
revoke all on function public.desii_register_phone_account(), public.desii_edit_operator_catalog(text,text,text,integer,timestamptz,jsonb),
  public.desii_edit_shop(text,timestamptz,jsonb),public.desii_shop_delivery_settings(text),public.desii_edit_staff(text,text,text,text,boolean),
  public.desii_close_fulfillment(text,text,text,integer) from public, anon, authenticated;
grant execute on function public.desii_register_phone_account(), public.desii_edit_operator_catalog(text,text,text,integer,timestamptz,jsonb),
  public.desii_edit_shop(text,timestamptz,jsonb),public.desii_shop_delivery_settings(text),public.desii_edit_staff(text,text,text,text,boolean),
  public.desii_close_fulfillment(text,text,text,integer) to authenticated;

commit;
