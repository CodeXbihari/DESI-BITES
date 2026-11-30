begin;

create function desii_private.firebase_uid()
returns text language sql stable set search_path = ''
as $$
  select case
    when token->>'iss' = 'https://securetoken.google.com/desi-bytes-dbc89'
      and token->>'aud' = 'desi-bytes-dbc89'
      and token->>'sub' ~ '^[A-Za-z0-9_-]{1,128}$'
    then token->>'sub'
  end
  from (select auth.jwt() as token) jwt;
$$;

create function desii_private.is_shop_member(target_shop text, required_role public.desii_shop_role)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.shop_members m
    where m.shop_id = target_shop and m.uid = desii_private.firebase_uid()
      and m.role = required_role and m.active
  );
$$;

create function desii_private.can_read_order(target_order text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.orders o
    where o.id = target_order and (
      o.customer_uid = desii_private.firebase_uid()
      or desii_private.is_shop_member(o.shop_id, 'owner')
      or (desii_private.is_shop_member(o.shop_id, 'delivery') and exists (
        select 1 from public.delivery_assignments a
        where a.order_id = o.id and a.partner_uid = desii_private.firebase_uid()
      ))
    )
  );
$$;

-- Keep coordinates in a private table. Realtime emits a refetch signal only.
create table public.order_change_events (
  order_id public.desii_id references public.orders(id),
  shop_id public.desii_id not null,
  kind text check (kind in ('order', 'assignment', 'location')),
  changed_at timestamptz not null default clock_timestamp(),
  primary key (order_id, kind),
  foreign key (order_id, shop_id) references public.orders(id, shop_id)
);
create index order_change_events_shop on public.order_change_events (shop_id, changed_at desc);
alter table public.order_change_events enable row level security;
revoke all on public.order_change_events from public, anon, authenticated;

create function desii_private.emit_order_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare target_id text;
begin
  if tg_table_name = 'orders' then
    target_id := new.id;
  else
    target_id := new.order_id;
  end if;
  insert into public.order_change_events (order_id, shop_id, kind)
  values (target_id, new.shop_id, tg_argv[0])
  on conflict (order_id, kind) do update set changed_at = clock_timestamp();
  return new;
end;
$$;

create trigger publish_order_change after insert or update on public.orders
for each row execute function desii_private.emit_order_change('order');
create trigger publish_assignment_change after insert or update on public.delivery_assignments
for each row execute function desii_private.emit_order_change('assignment');
create trigger publish_location_change after insert or update on desii_private.location_shares
for each row execute function desii_private.emit_order_change('location');

-- Registration derives identity from the verified subject, never from input.
create function public.desii_register_customer()
returns void language plpgsql security definer set search_path = ''
as $$
declare authenticated_uid text := desii_private.firebase_uid();
begin
  if authenticated_uid is null then raise insufficient_privilege using message = 'Verified Firebase session required'; end if;
  insert into public.accounts (uid) values (authenticated_uid) on conflict (uid) do nothing;
end;
$$;

revoke all on all routines in schema desii_private from public, anon, authenticated;
grant usage on schema desii_private to authenticated;
grant execute on function desii_private.firebase_uid() to authenticated;
grant execute on function desii_private.is_shop_member(text, public.desii_shop_role) to authenticated;
grant execute on function desii_private.can_read_order(text) to authenticated;
revoke all on function public.desii_register_customer() from public, anon, authenticated;
grant execute on function public.desii_register_customer() to authenticated;

grant select on public.shops, public.accounts, public.shop_members, public.menu_categories, public.menu_items,
  public.customer_profiles, public.customer_addresses, public.orders,
  public.order_items, public.order_status_history, public.delivery_assignments, public.order_change_events
  to authenticated;
grant insert (uid, display_name, default_address_id), update (display_name, default_address_id, updated_at)
  on public.customer_profiles to authenticated;
grant insert (uid, id, label, address_line, area, city, pincode, delivery_instructions),
  update (label, address_line, area, city, pincode, delivery_instructions, updated_at)
  on public.customer_addresses to authenticated;
grant delete on public.customer_addresses to authenticated;

create policy shops_authenticated_read on public.shops for select to authenticated
  using ((select desii_private.firebase_uid()) is not null);
create policy own_account on public.accounts for select to authenticated
  using (uid = (select desii_private.firebase_uid()));
create policy member_self_read on public.shop_members for select to authenticated
  using (uid = (select desii_private.firebase_uid()));

create policy menu_categories_read on public.menu_categories for select to authenticated
  using ((select desii_private.firebase_uid()) is not null
    and (is_active or desii_private.is_shop_member(shop_id, 'owner')));
create policy menu_items_read on public.menu_items for select to authenticated
  using ((select desii_private.firebase_uid()) is not null and (
    desii_private.is_shop_member(shop_id, 'owner')
    or (published and exists (
      select 1 from public.menu_categories c where c.shop_id = menu_items.shop_id
        and c.id = menu_items.category_id and c.is_active
    ))
  ));

create policy profiles_self_read on public.customer_profiles for select to authenticated
  using (uid = (select desii_private.firebase_uid()));
create policy profiles_self_insert on public.customer_profiles for insert to authenticated
  with check (uid = (select desii_private.firebase_uid()));
create policy profiles_self_update on public.customer_profiles for update to authenticated
  using (uid = (select desii_private.firebase_uid())) with check (uid = (select desii_private.firebase_uid()));
create policy addresses_self_all on public.customer_addresses for all to authenticated
  using (uid = (select desii_private.firebase_uid())) with check (uid = (select desii_private.firebase_uid()));

create policy orders_visible on public.orders for select to authenticated
  using (desii_private.can_read_order(id));
create policy order_lines_visible on public.order_items for select to authenticated
  using (desii_private.can_read_order(order_id));
create policy order_history_visible on public.order_status_history for select to authenticated
  using (desii_private.can_read_order(order_id));
create policy order_assignments_visible on public.delivery_assignments for select to authenticated
  using (desii_private.can_read_order(order_id));
create policy order_signals_visible on public.order_change_events for select to authenticated
  using (desii_private.can_read_order(order_id));

alter publication supabase_realtime add table public.order_change_events;

commit;
