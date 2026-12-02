begin;

alter table public.customer_profiles drop constraint customer_profiles_display_name_check;
alter table public.customer_profiles add constraint customer_profiles_display_name_check
  check (char_length(display_name) <= 80 and (display_name = '' or btrim(display_name) <> ''));

create function public.desii_save_profile(new_display_name text, new_default_address_id text)
returns void language plpgsql security definer set search_path = ''
as $$
declare caller text := desii_private.firebase_uid();
begin
  if caller is null then raise insufficient_privilege; end if;
  insert into public.accounts (uid) values (caller) on conflict (uid) do nothing;
  insert into public.customer_profiles (uid, display_name, default_address_id)
    values (caller, new_display_name, new_default_address_id)
    on conflict (uid) do update set display_name = excluded.display_name,
      default_address_id = excluded.default_address_id, updated_at = statement_timestamp();
end;
$$;

create function public.desii_save_address(address_id text, address_label text, line text, address_area text,
  address_city text, postal_code text, instructions text)
returns void language plpgsql security definer set search_path = ''
as $$
declare caller text := desii_private.firebase_uid();
begin
  if caller is null then raise insufficient_privilege; end if;
  if instructions is null or char_length(instructions) > 500 then raise invalid_parameter_value; end if;
  insert into public.accounts (uid) values (caller) on conflict (uid) do nothing;
  insert into public.customer_addresses (uid, id, label, address_line, area, city, pincode, delivery_instructions)
    values (caller, address_id, address_label, line, address_area, address_city, postal_code, instructions)
    on conflict (uid, id) do update set label = excluded.label, address_line = excluded.address_line,
      area = excluded.area, city = excluded.city, pincode = excluded.pincode,
      delivery_instructions = excluded.delivery_instructions, updated_at = statement_timestamp();
end;
$$;

create function public.desii_update_menu_item(target_shop text, item_id text, expected_revision integer,
  new_price_paise bigint default null, new_available boolean default null)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not desii_private.is_shop_member(target_shop, 'owner') then raise insufficient_privilege; end if;
  if new_price_paise is null and new_available is null then raise invalid_parameter_value; end if;
  perform 1 from public.shops where id = target_shop for update;
  update public.menu_items set price_paise = coalesce(new_price_paise, price_paise),
    available = coalesce(new_available, available), revision = revision + 1, updated_at = statement_timestamp()
    where shop_id = target_shop and id = item_id and revision = expected_revision;
  if not found then raise serialization_failure using message = 'Menu item changed; refresh before retrying'; end if;
  update public.shops set menu_version = menu_version + 1, updated_at = statement_timestamp() where id = target_shop;
end;
$$;

revoke all on function public.desii_save_profile(text,text),
  public.desii_save_address(text,text,text,text,text,text,text),
  public.desii_update_menu_item(text,text,integer,bigint,boolean) from public, anon, authenticated;
grant execute on function public.desii_save_profile(text,text),
  public.desii_save_address(text,text,text,text,text,text,text),
  public.desii_update_menu_item(text,text,integer,bigint,boolean) to authenticated;

commit;
