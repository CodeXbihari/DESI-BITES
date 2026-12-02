begin;

create table desii_private.delivery_pin_credentials (
  shop_id public.desii_id not null,
  uid public.desii_id not null,
  phone_number text not null check (phone_number ~ '^\+91[6-9][0-9]{9}$'),
  pin_salt text not null check (length(pin_salt) between 20 and 64),
  pin_hash text not null check (length(pin_hash) between 40 and 128),
  pin_fingerprint text not null check (length(pin_fingerprint)=64),
  failed_attempts integer not null default 0 check (failed_attempts between 0 and 20),
  window_started timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (shop_id, uid),
  unique (shop_id, phone_number),
  unique (shop_id, pin_fingerprint),
  foreign key (shop_id, uid) references public.shop_members(shop_id, uid)
);
alter table desii_private.delivery_pin_credentials enable row level security;
revoke all on desii_private.delivery_pin_credentials from public, anon, authenticated;

commit;
