begin;

-- Keep the UUID order id as the permanent internal identifier. This separate
-- shop/day counter gives customers and staff a compact number that restarts
-- at 001 every day in the shop's configured timezone.
create table desii_private.order_daily_counters (
  shop_id public.desii_id not null references public.shops(id) on delete cascade,
  order_day date not null,
  last_number integer not null check (last_number > 0),
  primary key (shop_id, order_day)
);

revoke all on table desii_private.order_daily_counters from public, anon, authenticated;

alter table public.orders
  add column order_day date,
  add column daily_order_number integer;

with numbered as (
  select o.id, (o.created_at at time zone coalesce(nullif(s.timezone, ''), 'Asia/Kolkata'))::date as order_day,
    row_number() over (
      partition by o.shop_id, (o.created_at at time zone coalesce(nullif(s.timezone, ''), 'Asia/Kolkata'))::date
      order by o.created_at, o.id
    )::integer as daily_order_number
  from public.orders o join public.shops s on s.id = o.shop_id
)
update public.orders o
set order_day = numbered.order_day, daily_order_number = numbered.daily_order_number
from numbered where numbered.id = o.id;

insert into desii_private.order_daily_counters (shop_id, order_day, last_number)
select shop_id, order_day, max(daily_order_number)
from public.orders group by shop_id, order_day;

alter table public.orders
  alter column order_day set not null,
  alter column daily_order_number set not null,
  add constraint orders_daily_number_positive check (daily_order_number > 0),
  add constraint orders_daily_number_unique unique (shop_id, order_day, daily_order_number);

create function desii_private.assign_daily_order_number() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  shop_timezone text;
begin
  select coalesce(nullif(s.timezone, ''), 'Asia/Kolkata') into shop_timezone
  from public.shops s where s.id = new.shop_id;
  if shop_timezone is null then
    raise foreign_key_violation using message = 'Order shop was not found.';
  end if;

  new.order_day := (new.created_at at time zone shop_timezone)::date;
  insert into desii_private.order_daily_counters as counter (shop_id, order_day, last_number)
  values (new.shop_id, new.order_day, 1)
  on conflict (shop_id, order_day) do update
    set last_number = counter.last_number + 1
  returning last_number into new.daily_order_number;
  return new;
end;
$$;

revoke all on function desii_private.assign_daily_order_number() from public, anon, authenticated;
create trigger orders_assign_daily_number
before insert on public.orders
for each row execute function desii_private.assign_daily_order_number();

commit;
