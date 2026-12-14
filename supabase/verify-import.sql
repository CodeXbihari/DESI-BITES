-- Run as a migration operator immediately after loading the generated export
-- and before allowing writes on the destination. Output contains counts only.
-- Keep the raw snapshot mismatch count. The one owner-approved post-import
-- change is reported separately, never written back into the import archive.
with documents as (
  select source_path, document->'fields' as fields from desii_private.firebase_import_records
), items as (
  select m.id
  from public.menu_items m
  full join (select * from documents where source_path ~ '^shops/[^/]+/menuItems/[^/]+$') s
    on s.source_path = 'shops/' || m.shop_id || '/menuItems/' || m.id
  where m.id is null or s.source_path is null
    or row(m.name, m.category_id::text, m.price_paise::text, m.description, m.image_asset_key, m.availability_note,
      m.is_veg, m.available, m.published, m.sort_order::text, m.revision::text, m.created_at, m.updated_at)
    is distinct from row(
      s.fields #>> '{name,stringValue}', s.fields #>> '{categoryId,stringValue}', s.fields #>> '{pricePaise,integerValue}',
      s.fields #>> '{description,stringValue}', s.fields #>> '{imageAssetKey,stringValue}', s.fields #>> '{availabilityNote,stringValue}',
      (s.fields #>> '{isVeg,booleanValue}')::boolean, (s.fields #>> '{available,booleanValue}')::boolean,
      (s.fields #>> '{published,booleanValue}')::boolean, s.fields #>> '{sortOrder,integerValue}', s.fields #>> '{revision,integerValue}',
      (s.fields #>> '{createdAt,timestampValue}')::timestamptz, (s.fields #>> '{updatedAt,timestampValue}')::timestamptz)
), categories as (
  select c.id
  from public.menu_categories c
  full join (select * from documents where source_path ~ '^shops/[^/]+/menuCategories/[^/]+$') s
    on s.source_path = 'shops/' || c.shop_id || '/menuCategories/' || c.id
  where c.id is null or s.source_path is null
    or row(c.name, c.sort_order::text, c.is_active, c.image_asset_key, c.created_at, c.updated_at)
    is distinct from row(s.fields #>> '{name,stringValue}', s.fields #>> '{sortOrder,integerValue}',
      (s.fields #>> '{isActive,booleanValue}')::boolean, s.fields #>> '{imageAssetKey,stringValue}',
      (s.fields #>> '{createdAt,timestampValue}')::timestamptz, (s.fields #>> '{updatedAt,timestampValue}')::timestamptz)
), members as (
  select m.uid
  from public.shop_members m
  full join (select * from documents where source_path ~ '^shops/[^/]+/members/[^/]+$') s
    on s.source_path = 'shops/' || m.shop_id || '/members/' || m.uid
  where m.uid is null or s.source_path is null
    or row(m.role::text, m.active, m.granted_by, m.granted_at)
    is distinct from row(s.fields #>> '{role,stringValue}', (s.fields #>> '{active,booleanValue}')::boolean,
      s.fields #>> '{grantedBy,stringValue}', (s.fields #>> '{grantedAt,timestampValue}')::timestamptz)
), shop_comparison as (
  select p.id,
    p.id is null or s.source_path is null
      or row(p.name, p.currency, p.timezone, p.accepts_orders, p.delivery_enabled, p.menu_version::text)
      is distinct from row(s.fields #>> '{name,stringValue}', s.fields #>> '{currency,stringValue}',
        s.fields #>> '{timezone,stringValue}', (s.fields #>> '{acceptsOrders,booleanValue}')::boolean,
        (s.fields #>> '{deliveryEnabled,booleanValue}')::boolean, s.fields #>> '{menuVersion,integerValue}') as differs,
    coalesce(p.id = 'desi-bites-cafe' and s.source_path = 'shops/desi-bites-cafe'
      and p.delivery_enabled = true and (s.fields #>> '{deliveryEnabled,booleanValue}')::boolean = false
      and row(p.name, p.currency, p.timezone, p.accepts_orders, p.menu_version::text)
      is not distinct from row(s.fields #>> '{name,stringValue}', s.fields #>> '{currency,stringValue}',
        s.fields #>> '{timezone,stringValue}', (s.fields #>> '{acceptsOrders,booleanValue}')::boolean,
        s.fields #>> '{menuVersion,integerValue}'), false) as approved_delivery_change
  from public.shops p
  full join (select * from documents where source_path ~ '^shops/[^/]+$') s
    on s.source_path = 'shops/' || p.id
)
select (select count(*) from documents) as source_documents,
  (select count(*) from public.accounts) as firebase_account_ids,
  (select count(*) from public.shops) as shop_count,
  (select count(*) from public.shop_members) as shop_membership_count,
  (select count(*) from public.menu_categories) as menu_category_count,
  (select count(*) from public.menu_items) as menu_item_count,
  (select count(*) from shop_comparison where differs) as shop_mismatches,
  (select count(*) from shop_comparison where differs and approved_delivery_change) as approved_shop_changes,
  (select count(*) from shop_comparison where differs and not approved_delivery_change) as unexpected_shop_mismatches,
  (select count(*) from members) as membership_mismatches,
  (select count(*) from categories) as category_mismatches,
  (select count(*) from items) as item_mismatches;
