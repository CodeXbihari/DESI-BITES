begin;

create schema desii_private;
revoke all on schema desii_private from public, anon, authenticated;

create domain public.desii_id as text check (value ~ '^[A-Za-z0-9_-]{1,128}$');
create domain public.desii_pincode as text check (value ~ '^[1-9][0-9]{5}$');
create domain public.desii_paise as bigint check (value between 0 and 9007199254740991);
create type public.desii_fulfillment as enum ('pickup', 'delivery');
create type public.desii_order_status as enum
  ('placed', 'accepted', 'rejected', 'preparing', 'packed', 'food_ready', 'completed', 'cancelled');
create type public.desii_delivery_status as enum
  ('assigned', 'accepted', 'picked_up', 'out_for_delivery', 'delivered', 'cancelled');
create type public.desii_payment_status as enum ('unpaid', 'pending', 'paid', 'failed', 'refunded');
create type public.desii_shop_role as enum ('owner', 'delivery');

create table public.shops (
  id public.desii_id primary key,
  name text not null check (char_length(name) between 1 and 200),
  currency text not null default 'INR' check (currency = 'INR'),
  timezone text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  accepts_orders boolean not null default false,
  delivery_enabled boolean not null default false,
  fulfillment_options public.desii_fulfillment[] not null check (cardinality(fulfillment_options) between 1 and 2),
  menu_version integer not null default 1 check (menu_version > 0),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((latitude is null) = (longitude is null)),
  check (not delivery_enabled or 'delivery' = any(fulfillment_options))
);

create table desii_private.shop_settings (
  shop_id public.desii_id primary key references public.shops(id),
  contact_email text,
  updated_at timestamptz not null default now()
);

-- Keep Firebase Auth IDs intact. An authenticated user can register only
-- their own subject through the RPC in the access migration.
create table public.accounts (
  uid public.desii_id primary key,
  created_at timestamptz not null default now()
);

create table public.shop_members (
  shop_id public.desii_id references public.shops(id),
  uid public.desii_id references public.accounts(uid),
  role public.desii_shop_role not null,
  active boolean not null,
  granted_by text not null,
  granted_at timestamptz not null,
  primary key (shop_id, uid)
);
create index shop_members_active_uid on public.shop_members (uid, shop_id) where active;

create table desii_private.staff_contacts (
  shop_id public.desii_id,
  uid public.desii_id,
  display_name text,
  phone_number text check (phone_number ~ '^\+[1-9][0-9]{7,14}$'),
  primary key (shop_id, uid),
  foreign key (shop_id, uid) references public.shop_members(shop_id, uid)
);

create table public.menu_categories (
  shop_id public.desii_id references public.shops(id),
  id public.desii_id,
  name text not null check (char_length(name) between 1 and 120),
  sort_order integer not null check (sort_order >= 0),
  is_active boolean not null,
  image_asset_key text not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (shop_id, id)
);
create index menu_categories_active_sort on public.menu_categories (shop_id, sort_order, id) where is_active;

create table public.menu_items (
  shop_id public.desii_id,
  id public.desii_id,
  category_id public.desii_id not null,
  name text not null check (char_length(name) between 1 and 200),
  description text not null,
  price_paise public.desii_paise not null check (price_paise > 0),
  image_asset_key text not null,
  availability_note text not null,
  is_veg boolean not null,
  available boolean not null,
  published boolean not null,
  sort_order integer not null check (sort_order >= 0),
  revision integer not null check (revision > 0),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  primary key (shop_id, id),
  foreign key (shop_id, category_id) references public.menu_categories(shop_id, id)
);
create index menu_items_published_sort on public.menu_items (shop_id, sort_order, id) where published;
create index menu_items_category_sort on public.menu_items (shop_id, category_id, sort_order, id);

create table public.customer_profiles (
  uid public.desii_id primary key references public.accounts(uid),
  display_name text not null check (char_length(display_name) between 1 and 120),
  default_address_id public.desii_id,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.customer_addresses (
  uid public.desii_id references public.accounts(uid),
  id public.desii_id,
  label text not null check (label in ('Home', 'Work', 'Other')),
  address_line text not null check (char_length(address_line) between 1 and 400),
  area text not null check (char_length(area) between 1 and 120),
  city text not null check (char_length(city) between 1 and 120),
  pincode public.desii_pincode not null,
  delivery_instructions text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (uid, id)
);
alter table public.customer_profiles add constraint customer_default_address
  foreign key (uid, default_address_id) references public.customer_addresses(uid, id)
  on delete set null (default_address_id);

create table public.delivery_zones (
  shop_id public.desii_id references public.shops(id),
  id public.desii_id,
  name text not null check (char_length(name) between 1 and 120),
  fee_paise public.desii_paise not null,
  free_delivery_threshold_paise public.desii_paise,
  minimum_order_paise public.desii_paise,
  active boolean not null,
  primary key (shop_id, id),
  unique (shop_id, id, active)
);
create table public.delivery_zone_pincodes (
  shop_id public.desii_id,
  zone_id public.desii_id,
  zone_active boolean not null,
  pincode public.desii_pincode,
  primary key (shop_id, zone_id, pincode),
  foreign key (shop_id, zone_id, zone_active) references public.delivery_zones(shop_id, id, active) on update cascade
);
create unique index delivery_pincode_one_active_zone on public.delivery_zone_pincodes (shop_id, pincode) where zone_active;

create table public.orders (
  id public.desii_id primary key,
  shop_id public.desii_id not null references public.shops(id),
  customer_uid public.desii_id not null references public.accounts(uid),
  fulfillment public.desii_fulfillment not null,
  status public.desii_order_status not null,
  status_version integer not null check (status_version > 0),
  payment_status public.desii_payment_status not null,
  subtotal_paise public.desii_paise not null,
  discount_paise public.desii_paise not null,
  delivery_fee_paise public.desii_paise not null,
  total_paise public.desii_paise not null,
  address_snapshot jsonb,
  estimated_pickup_at timestamptz,
  pickup_status text check (pickup_status in ('awaiting_collection', 'collected', 'cancelled')),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  unique (id, shop_id),
  unique (id, shop_id, customer_uid),
  check (discount_paise <= subtotal_paise and total_paise = subtotal_paise - discount_paise + delivery_fee_paise),
  check (
    (fulfillment = 'pickup' and address_snapshot is null and delivery_fee_paise = 0)
    or (fulfillment = 'delivery' and address_snapshot is not null and jsonb_typeof(address_snapshot) = 'object'
        and estimated_pickup_at is null and pickup_status is null)
  )
);
create index orders_customer_history on public.orders (shop_id, customer_uid, created_at desc, id desc);
create index orders_shop_history on public.orders (shop_id, created_at desc, id desc);
create index orders_shop_queue on public.orders (shop_id, status, created_at desc, id desc);

create table public.order_items (
  order_id public.desii_id,
  shop_id public.desii_id,
  position smallint not null check (position between 1 and 100),
  menu_item_id public.desii_id not null,
  name_snapshot text not null,
  image_asset_key text not null,
  unit_price_paise public.desii_paise not null check (unit_price_paise > 0),
  quantity integer not null check (quantity > 0),
  line_total_paise public.desii_paise not null check (line_total_paise::numeric = unit_price_paise::numeric * quantity),
  menu_revision integer not null check (menu_revision > 0),
  primary key (order_id, position),
  unique (order_id, menu_item_id),
  foreign key (order_id, shop_id) references public.orders(id, shop_id),
  foreign key (shop_id, menu_item_id) references public.menu_items(shop_id, id)
);

create table public.order_status_history (
  order_id public.desii_id references public.orders(id),
  version integer check (version > 0),
  from_status public.desii_order_status,
  to_status public.desii_order_status not null,
  actor_uid text not null,
  actor_role text not null check (actor_role in ('customer', 'owner', 'delivery', 'system')),
  created_at timestamptz not null,
  primary key (order_id, version)
);

create table public.delivery_assignments (
  order_id public.desii_id primary key,
  shop_id public.desii_id not null,
  partner_uid public.desii_id not null,
  status public.desii_delivery_status not null,
  status_version integer not null check (status_version > 0),
  foreign key (order_id, shop_id) references public.orders(id, shop_id),
  foreign key (shop_id, partner_uid) references public.shop_members(shop_id, uid)
);
create index delivery_assignments_partner on public.delivery_assignments (shop_id, partner_uid, status);

create table desii_private.delivery_history (
  order_id public.desii_id references public.orders(id),
  version integer check (version > 0),
  from_status public.desii_delivery_status,
  to_status public.desii_delivery_status not null,
  actor_uid text not null,
  created_at timestamptz not null,
  primary key (order_id, version)
);
create table desii_private.pickup_history (
  order_id public.desii_id primary key references public.orders(id),
  status text not null check (status in ('collected', 'cancelled')),
  actor_uid text not null,
  created_at timestamptz not null
);

create table desii_private.location_shares (
  order_id public.desii_id,
  shop_id public.desii_id not null,
  kind public.desii_fulfillment,
  owner_uid public.desii_id not null references public.accounts(uid),
  active boolean not null,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  accuracy_m double precision check (accuracy_m between 0 and 5000),
  consent_at timestamptz not null,
  updated_at timestamptz not null,
  expires_at timestamptz not null,
  primary key (order_id, kind),
  foreign key (order_id, shop_id) references public.orders(id, shop_id),
  check ((latitude is null and longitude is null and accuracy_m is null)
    or (active and latitude is not null and longitude is not null and accuracy_m is not null))
);
create index location_share_expiry on desii_private.location_shares (expires_at) where active;

create table desii_private.quotes (
  id public.desii_id primary key,
  shop_id public.desii_id not null references public.shops(id),
  customer_uid public.desii_id not null references public.accounts(uid),
  policy_id text not null,
  request_snapshot jsonb not null check (jsonb_typeof(request_snapshot) = 'object'),
  order_snapshot jsonb not null check (jsonb_typeof(order_snapshot) = 'object'),
  amount_paise public.desii_paise not null,
  consumed_order_id public.desii_id unique,
  created_at timestamptz not null,
  expires_at timestamptz not null check (expires_at >= created_at),
  unique (id, shop_id, customer_uid),
  foreign key (consumed_order_id, shop_id, customer_uid) references public.orders(id, shop_id, customer_uid)
);
create index pending_quote_expiry on desii_private.quotes (expires_at) where consumed_order_id is null;

create table desii_private.order_submissions (
  id public.desii_id primary key,
  customer_uid public.desii_id not null references public.accounts(uid),
  quote_id public.desii_id not null references desii_private.quotes(id),
  order_id public.desii_id not null references public.orders(id),
  created_at timestamptz not null
);

create table desii_private.payment_intents (
  id public.desii_id primary key,
  quote_id public.desii_id not null unique,
  shop_id public.desii_id not null,
  customer_uid public.desii_id not null,
  order_id public.desii_id unique,
  amount_paise public.desii_paise not null check (amount_paise > 0),
  provider_id text not null,
  provider_order_id text,
  provider_payment_id text,
  checkout_data jsonb,
  status text not null check (status in ('creating', 'pending', 'paid', 'failed', 'refunded')),
  refunded_amount_paise public.desii_paise not null default 0,
  reserved_refund_amount_paise public.desii_paise not null default 0,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  verified_at timestamptz,
  consumed_at timestamptz,
  unique (provider_id, provider_order_id),
  foreign key (quote_id, shop_id, customer_uid) references desii_private.quotes(id, shop_id, customer_uid),
  foreign key (order_id, shop_id, customer_uid) references public.orders(id, shop_id, customer_uid),
  check (refunded_amount_paise + reserved_refund_amount_paise <= amount_paise)
);
create index payment_intents_shop_history on desii_private.payment_intents (shop_id, created_at desc, id desc);

create table desii_private.payment_refunds (
  id public.desii_id primary key,
  intent_id public.desii_id not null references desii_private.payment_intents(id),
  provider_refund_id text unique,
  amount_paise public.desii_paise not null check (amount_paise > 0),
  status text not null,
  requested_by text,
  details jsonb not null default '{}',
  created_at timestamptz not null,
  updated_at timestamptz not null
);
create index payment_refunds_by_intent on desii_private.payment_refunds (intent_id, created_at desc);
create table desii_private.payment_webhook_events (
  id public.desii_id primary key,
  intent_id public.desii_id not null references desii_private.payment_intents(id),
  state text,
  received_at timestamptz not null
);
create table desii_private.payment_duplicate_captures (
  id public.desii_id primary key,
  intent_id public.desii_id not null references desii_private.payment_intents(id),
  provider_payment_id text not null,
  detected_at timestamptz not null default now(),
  unique (intent_id, provider_payment_id)
);

create table desii_private.notification_tokens (
  id public.desii_id primary key,
  uid public.desii_id not null references public.accounts(uid),
  token text not null unique,
  platform text not null,
  updated_at timestamptz not null
);
create index notification_tokens_by_user on desii_private.notification_tokens (uid);
create table desii_private.notification_preferences (
  uid public.desii_id primary key references public.accounts(uid),
  settings jsonb not null check (jsonb_typeof(settings) = 'object'),
  updated_at timestamptz not null
);
create table desii_private.notification_outbox (
  id public.desii_id primary key,
  order_id public.desii_id not null references public.orders(id),
  recipient_uid public.desii_id not null references public.accounts(uid),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  created_at timestamptz not null,
  expires_at timestamptz not null
);
create index notification_outbox_expiry on desii_private.notification_outbox (expires_at);
create table desii_private.notification_deliveries (
  event_id public.desii_id references desii_private.notification_outbox(id),
  token_id public.desii_id,
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  expires_at timestamptz not null,
  primary key (event_id, token_id)
);
create table desii_private.operational_records (
  path text primary key,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  expires_at timestamptz not null
);
create index operational_records_expiry on desii_private.operational_records (expires_at);

-- An immutable copy of exported documents makes migration comparison and
-- recovery possible even if a Firestore field has no relational projection.
create table desii_private.firebase_import_records (
  source_path text primary key,
  document jsonb not null check (jsonb_typeof(document) = 'object'),
  imported_at timestamptz not null default now()
);

do $$
declare target record;
begin
  for target in
    select schemaname, tablename from pg_catalog.pg_tables
    where schemaname = 'desii_private' or (schemaname = 'public' and tablename = any(array[
      'shops', 'accounts', 'shop_members', 'menu_categories', 'menu_items', 'customer_profiles',
      'customer_addresses', 'delivery_zones', 'delivery_zone_pincodes', 'orders', 'order_items',
      'order_status_history', 'delivery_assignments'
    ]))
  loop
    execute format('alter table %I.%I enable row level security', target.schemaname, target.tablename);
    execute format('revoke all on table %I.%I from public, anon, authenticated', target.schemaname, target.tablename);
  end loop;
end;
$$;

commit;
