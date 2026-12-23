-- =====================================================================
-- TESTERA 003 — يُشغَّل بعد 002. لا يحذف أي بيانات. آمن للتشغيل أكثر من مرة.
-- =====================================================================

-- ---------------------------------------------------------------- الموديلات
insert into public.iphone_models(product_type, marketing_name, release_year) values
 ('iPhone11,2','iPhone XS',2018),('iPhone11,6','iPhone XS Max',2018),('iPhone11,8','iPhone XR',2018),
 ('iPhone12,1','iPhone 11',2019),('iPhone12,3','iPhone 11 Pro',2019),('iPhone12,5','iPhone 11 Pro Max',2019),('iPhone12,8','iPhone SE (الجيل 2)',2020),
 ('iPhone13,1','iPhone 12 mini',2020),('iPhone13,2','iPhone 12',2020),('iPhone13,3','iPhone 12 Pro',2020),('iPhone13,4','iPhone 12 Pro Max',2020),
 ('iPhone14,4','iPhone 13 mini',2021),('iPhone14,5','iPhone 13',2021),('iPhone14,2','iPhone 13 Pro',2021),('iPhone14,3','iPhone 13 Pro Max',2021),
 ('iPhone14,6','iPhone SE (الجيل 3)',2022),('iPhone14,7','iPhone 14',2022),('iPhone14,8','iPhone 14 Plus',2022),
 ('iPhone15,2','iPhone 14 Pro',2022),('iPhone15,3','iPhone 14 Pro Max',2022),('iPhone15,4','iPhone 15',2023),('iPhone15,5','iPhone 15 Plus',2023),
 ('iPhone16,1','iPhone 15 Pro',2023),('iPhone16,2','iPhone 15 Pro Max',2023),('iPhone17,3','iPhone 16',2024),('iPhone17,4','iPhone 16 Plus',2024),
 ('iPhone17,1','iPhone 16 Pro',2024),('iPhone17,2','iPhone 16 Pro Max',2024),('iPhone17,5','iPhone 16e',2025),
 ('iPhone18,3','iPhone 17',2025),('iPhone18,4','iPhone Air',2025),('iPhone18,1','iPhone 17 Pro',2025),('iPhone18,2','iPhone 17 Pro Max',2025),
 ('iPhone18,5','iPhone 17e',2026),('iPhone19,2','iPhone 18 Pro',2026),('iPhone19,3','iPhone 18 Pro Max',2026), ('iPhone19,4','iPhone Duo',2026)
on conflict (product_type) do nothing;

-- ---------------------------------------------------------------- أي اختبار ينطبق على أي موديل
alter table public.test_catalog add column if not exists max_product   text;
alter table public.test_catalog add column if not exists skip_products text[] not null default '{}';
alter table public.test_catalog add column if not exists quick         boolean not null default false;
update public.test_catalog set max_product = 'iPhone15' where code = 'btn_mute';      -- زر الإجراءات حل محله من 15 Pro
update public.test_catalog set skip_products = '{iPhone12\,8,iPhone14\,6,iPhone11\,8}' where code = 'cam_extra';  -- عدسة وحدة
update public.test_catalog set name_ar = 'Face ID / Touch ID', desc_ar = 'عمل بصمة الوجه أو الإصبع' where code = 'sen_faceid';
update public.test_catalog set quick = code in ('dev_activation','dev_findmy','bat_health','scr_touch','scr_colors','cam_rear','cam_front',
  'aud_speaker','aud_mic','sen_faceid','con_cell','port_charge','btn_power');

create or replace function public.tx_applies(c public.test_catalog, p_flow text, p_product text) returns boolean
language sql immutable as $$
  select (p_flow <> 'quick' or c.quick)
     and (coalesce(p_product,'') = '' or p_product <> all (c.skip_products))
     and (c.min_product is null or coalesce(p_product,'') = '' or
          substring(p_product from 'iPhone(\d+)')::int >= substring(c.min_product from 'iPhone(\d+)')::int)
     and (c.max_product is null or coalesce(p_product,'') = '' or
          substring(p_product from 'iPhone(\d+)')::int <= substring(c.max_product from 'iPhone(\d+)')::int) $$;

-- ---------------------------------------------------------------- التقييم: الاختبارات المنطبقة فقط
do $do$ declare src text; a text; begin
  src := pg_get_functiondef('public.tx_grade(uuid)'::regprocedure);
  if position('tx_applies' in src) = 0 then
    a := 'left join public.test_results r on r.test_code = c.code and r.order_id = p_order';
    if position(a in src) = 0 then raise exception 'tx_grade changed: anchor not found'; end if;
    src := replace(src, a, a || E'\n     where public.tx_applies(c, o.flow, (select product_type from public.devices where id = o.device_id))');
    a := 'if parts_state = ''unknown_part_msg'' then';
    if position(a in src) = 0 then raise exception 'tx_grade changed: anchor 2 not found'; end if;
    src := replace(src, a, 'if o.flow = ''quick'' and parts_state = ''not_checked'' then sections := sections - ''parts''; end if;' || E'\n  ' || a);
    execute src;
  end if;
end $do$;

-- ---------------------------------------------------------------- كمبيوتر الفحص: حالة الاتصال، وعدم خلط الأجهزة
alter table public.shops  add column if not exists agent_seen_at timestamptz;
alter table public.orders add column if not exists agent_error text;

drop function if exists public.tx_agent_next(text);
create function public.tx_agent_next(p_key text) returns jsonb
language plpgsql security definer set search_path=public as $$
declare sid uuid; r jsonb;
begin
  select id into sid from public.shops where agent_key = p_key;
  if sid is null then raise exception 'مفتاح برنامج الفحص غير صحيح'; end if;
  update public.shops set agent_seen_at = now() where id = sid and (agent_seen_at is null or agent_seen_at < now() - interval '20 seconds');
  -- طلب قديم منسي ما يأخذ قراءة جوال ثاني: آخر ساعتين فقط
  select jsonb_build_object('id', id, 'order_no', order_no) into r from public.orders
   where shop_id = sid and agent_pending and updated_at > now() - interval '2 hours'
   order by updated_at desc limit 1;
  return r;
end $$;

do $do$ declare src text; a text; begin
  src := pg_get_functiondef('public.tx_agent_submit(text,uuid,jsonb)'::regprocedure);
  if position('agent_error' in src) = 0 then
    a := '  st := (select public.tx_default_settings()';
    if position(a in src) = 0 then raise exception 'tx_agent_submit changed: anchor not found'; end if;
    src := replace(src, a, $x$  -- نفس الموديل برقمين مختلفين حسب المنطقة: نوحّدهم عشان السعر والقطع
  if d->>'product_type' in ('iPhone11,4','iPhone19,7') then
    d := jsonb_set(d, '{product_type}', to_jsonb(case d->>'product_type' when 'iPhone11,4' then 'iPhone11,6' else 'iPhone19,3' end)); end if;
  if exists (select 1 from public.devices v where v.id = o.device_id and
       ((coalesce(v.imei,'') <> '' and d->>'imei' is not null and v.imei <> d->>'imei') or
        (coalesce(v.serial,'') <> '' and d->>'serial' is not null and v.serial <> d->>'serial'))) then
    update public.orders set agent_pending = false,
      agent_error = 'الجوال الموصّل يختلف عن الجهاز المسجل في الطلب (IMEI أو الرقم التسلسلي). تأكد من الجوال أو صحّح بيانات الجهاز.' where id = o.id;
    return jsonb_build_object('ok', false, 'error', 'device_mismatch');
  end if;
  update public.orders set agent_error = null where id = o.id;
$x$ || a);
    execute src;
  end if;
end $do$;

-- ---------------------------------------------------------------- ممنوع اعتماد شراء جهاز مقفول على iCloud
create or replace function public.tx_block_locked_purchase() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.status = 'purchased' and old.status <> 'purchased' and exists (select 1 from public.test_results
       where order_id = new.id and test_code in ('dev_activation','dev_findmy') and status = 'fail') then
    raise exception 'ممنوع اعتماد الشراء: الجهاز مقفول على حساب iCloud أو غير مفعّل. خل البائع يسجل خروج ثم أعد الفحص.'; end if;
  return new;
end $$;
drop trigger if exists trg_block_locked on public.orders;
create trigger trg_block_locked before update on public.orders for each row execute function public.tx_block_locked_purchase();

-- ---------------------------------------------------------------- تفعيل المحلات (رمز لمرة واحدة) — تستخدمه دالة testera-accounts فقط
create table if not exists public.setup_codes (
  code_hash text primary key, note text, expires_at timestamptz not null default now() + interval '30 days',
  used_at timestamptz, shop_id uuid references public.shops(id) on delete set null, created_at timestamptz not null default now());
alter table public.setup_codes enable row level security;

create or replace function public.tx_setup_shop(p_code text, p_user uuid, p_shop text, p_name text) returns uuid
language plpgsql security definer set search_path=public as $$
declare sid uuid; h text := encode(sha256(convert_to(upper(trim(p_code)),'utf8')),'hex');
begin
  perform 1 from public.setup_codes where code_hash = h and used_at is null and expires_at > now() for update;
  if not found then raise exception 'رمز التفعيل غير صحيح أو مستخدم'; end if;
  insert into public.shops(name, settings) values (trim(p_shop), public.tx_default_settings()) returning id into sid;
  insert into public.profiles(id, shop_id, full_name, role) values (p_user, sid, trim(p_name), 'manager');
  update public.setup_codes set used_at = now(), shop_id = sid where code_hash = h;
  return sid;
end $$;

-- ---------------------------------------------------------------- الصلاحيات
do $$ declare t text; begin
  foreach t in array array['shops','profiles','customers','devices','orders','status_log','test_catalog','test_results','part_history','photos',
    'photo_overrides','defects','suppliers','parts_catalog','part_price_history','repair_lines','market_listings','audit_log','iphone_models','setup_codes'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['customers','devices','test_results','part_history','photos','defects','suppliers','parts_catalog','repair_lines','market_listings'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
grant select, insert, update on public.orders to authenticated;
grant select, insert on public.photo_overrides, public.status_log to authenticated;
grant select on public.profiles, public.test_catalog, public.iphone_models, public.part_price_history, public.audit_log to authenticated;
grant update (full_name, role, active) on public.profiles to authenticated;
-- مفتاح الكمبيوتر ما يقراه إلا المدير عن طريق my_shop
grant select (id, name) on public.shops to authenticated;
grant update (name, phone, address, cr_number, vat_number, settings) on public.shops to authenticated;

drop view if exists public.my_shop;
create view public.my_shop with (security_barrier = true) as
  select id, name, phone, location, address, cr_number, vat_number, settings, agent_seen_at,
         case when public.tx_role() = 'manager' then agent_key end as agent_key
    from public.shops where id = public.tx_shop();
revoke all on public.my_shop from anon, authenticated;
grant select on public.my_shop to authenticated;

-- المدير ما يقفل على نفسه: لازم يبقى مدير نشط واحد
create or replace function public.tx_keep_manager() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.role = 'manager' and old.active and (new.role <> 'manager' or not new.active)
     and not exists (select 1 from public.profiles where shop_id = old.shop_id and id <> old.id and role = 'manager' and active) then
    raise exception 'لازم يبقى مدير نشط واحد على الأقل'; end if;
  return new;
end $$;
drop trigger if exists trg_keep_manager on public.profiles;
create trigger trg_keep_manager before update on public.profiles for each row execute function public.tx_keep_manager();

do $$ declare f record; begin
  for f in select p.oid::regprocedure s, p.proname n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'tx\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    execute format('grant execute on function %s to service_role', f.s);
    if f.n in ('tx_shop','tx_role','tx_order_in_shop','tx_grade','tx_market','tx_dashboard','tx_issue_report','tx_applies','tx_battery_class','tx_default_settings') then
      execute format('grant execute on function %s to authenticated', f.s); end if;
    if f.n in ('tx_check_info','tx_check_submit','tx_agent_next','tx_agent_submit','tx_verify') then
      execute format('grant execute on function %s to anon, authenticated', f.s); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
