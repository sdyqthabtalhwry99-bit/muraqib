-- ============================================================
--  مراقب (Muraqib) — قاعدة البيانات
--  نظام متابعة تواجد الموظفين، مستقل عن حضوري.
--  الكشف: تاق بلوتوث + حسّاس حركة + قوة الإشارة، عبر جهاز المحل.
--  الكاميرا: حَكَم إثبات عند الشك. المراقبة: من الحضور إلى الانصراف فقط.
--  الصق هذا الملف في Supabase ← SQL Editor ← Run.
-- ============================================================

create schema if not exists muraqib;

-- أسرار التطبيق (لا يقرأها إلا السيرفر) --------------------------------
create table if not exists muraqib.app_secrets (
  k text primary key,
  v text not null
);
alter table muraqib.app_secrets enable row level security;
revoke all on muraqib.app_secrets from anon, authenticated;
grant all on muraqib.app_secrets to service_role;

-- مُلّاك النظام (منصة مراقب) -------------------------------------------
create table if not exists muraqib.platform_admins (
  user_id uuid primary key
);

-- المنشآت -------------------------------------------------------------
create table if not exists muraqib.orgs (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  owner_user_id uuid,                       -- حساب صاحب المنشأة (Supabase auth)
  hudoori_org   text,                        -- معرّف المنشأة في حضوري (يُملأ عند ربط الـ API لاحقاً)
  enabled       boolean not null default true,
  created_at    timestamptz not null default now()
);

-- الفروع --------------------------------------------------------------
create table if not exists muraqib.branches (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references muraqib.orgs(id) on delete cascade,
  name       text not null,
  -- النطاق لم يعد بالأمتار: الكشف داخل/خارج مدى جهاز المحل.
  exit_threshold_sec int not null default 600,   -- لا يُحتسب الخروج إلا بعد هذه المدة خارج المدى (افتراضي 10 د)
  exclude_prayer boolean not null default true,  -- استثناء أوقات الصلاة
  created_at timestamptz not null default now()
);

-- أجهزة المحل (المستشعر) ----------------------------------------------
-- كل فرع له جهاز كمبيوتر شغّال ٢٤ ساعة، يصادق بمفتاح جهاز مرمّز.
create table if not exists muraqib.shop_devices (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references muraqib.orgs(id) on delete cascade,
  branch_id   uuid not null references muraqib.branches(id) on delete cascade,
  name        text not null default 'جهاز المحل',
  device_key  text not null unique,          -- مفتاح مصادقة الجهاز (يُولّد مرة، يُخزّن مرمّزاً)
  last_seen   timestamptz,                    -- آخر نبضة؛ غيابها وقت الدوام = تنبيه عبث/انقطاع
  created_at  timestamptz not null default now()
);

-- الموظفون ------------------------------------------------------------
create table if not exists muraqib.employees (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references muraqib.orgs(id) on delete cascade,
  branch_id        uuid references muraqib.branches(id) on delete set null,
  name             text not null,
  active           boolean not null default true,
  consent_signed_at timestamptz,             -- لا تبدأ أي مراقبة قبل توقيع الإقرار
  created_at       timestamptz not null default now()
);

-- التواقات (بلوتوث) ---------------------------------------------------
create table if not exists muraqib.tags (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references muraqib.orgs(id) on delete cascade,
  employee_id   uuid references muraqib.employees(id) on delete set null,
  ble_id        text not null,               -- معرّف التاق في البلوتوث
  has_motion    boolean not null default true, -- فيه حسّاس حركة (لكشف المتروك)
  created_at    timestamptz not null default now(),
  unique (org_id, ble_id)
);

-- إقرارات الموافقة (توقيع الموظف قبل المراقبة) ------------------------
create table if not exists muraqib.consents (
  id            uuid primary key default gen_random_uuid(),
  employee_id   uuid not null references muraqib.employees(id) on delete cascade,
  signed_at     timestamptz not null default now(),
  terms_version text not null default 'v1',
  signature_ref text                          -- مرجع البصمة/التوقيع (لا تُخزَّن بصمة حيوية خام)
);

-- الدوام (يُغذّى من حضوري عند ربط الـ API؛ مؤقتاً يدوي/تجريبي) ----------
-- المراقبة فعّالة فقط بين الحضور والانصراف.
create table if not exists muraqib.shifts (
  id           uuid primary key default gen_random_uuid(),
  employee_id  uuid not null references muraqib.employees(id) on delete cascade,
  branch_id    uuid references muraqib.branches(id) on delete set null,
  checked_in_at  timestamptz not null,
  checked_out_at timestamptz,
  source       text not null default 'manual' -- manual | hudoori
);

-- أحداث المستشعر (خام من جهاز المحل) ----------------------------------
create table if not exists muraqib.presence_events (
  id          bigint generated always as identity primary key,
  device_id   uuid not null references muraqib.shop_devices(id) on delete cascade,
  employee_id uuid references muraqib.employees(id) on delete set null,
  tag_id      uuid references muraqib.tags(id) on delete set null,
  kind        text not null,   -- in_range | out_of_range | tag_still | signal_lost
                               -- door_exit | suspicious_motion | after_hours_motion | device_tamper
  rssi        int,             -- قوة الإشارة (منطقة تقريبية: قريب/متوسط/بعيد)
  ts          timestamptz not null default now(),
  meta        jsonb not null default '{}'::jsonb
);
create index if not exists idx_presence_events_emp_ts on muraqib.presence_events(employee_id, ts desc);
create index if not exists idx_presence_events_dev_ts on muraqib.presence_events(device_id, ts desc);

-- الخروجات المحتسبة (مشتقّة من الأحداث أثناء الدوام) ------------------
create table if not exists muraqib.exits (
  id             uuid primary key default gen_random_uuid(),
  employee_id    uuid not null references muraqib.employees(id) on delete cascade,
  branch_id      uuid references muraqib.branches(id) on delete set null,
  left_at        timestamptz not null,
  returned_at    timestamptz,
  duration_sec   int,
  counted        boolean not null default true,  -- يُستثنى إذا < الحد أو وقت صلاة
  prayer_excluded boolean not null default false,
  video_clip_url text,                            -- يملأه الحَكَم (الكاميرا) عند الشك
  created_at     timestamptz not null default now()
);
create index if not exists idx_exits_emp on muraqib.exits(employee_id, left_at desc);

-- التنبيهات -----------------------------------------------------------
create table if not exists muraqib.alerts (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references muraqib.orgs(id) on delete cascade,
  branch_id    uuid references muraqib.branches(id) on delete set null,
  employee_id  uuid references muraqib.employees(id) on delete set null,
  kind         text not null,  -- out_of_range | returned | tag_left_behind | suspicious_motion
                              -- signal_lost | device_tamper | empty_branch | after_hours_motion
  ts           timestamptz not null default now(),
  resolved     boolean not null default false,
  video_clip_url text,
  meta         jsonb not null default '{}'::jsonb
);
create index if not exists idx_alerts_org_ts on muraqib.alerts(org_id, ts desc);

-- RLS: لا يصل أحد لبيانات غير منشأته؛ الجهاز يكتب عبر service_role فقط --
alter table muraqib.orgs            enable row level security;
alter table muraqib.branches        enable row level security;
alter table muraqib.shop_devices    enable row level security;
alter table muraqib.employees       enable row level security;
alter table muraqib.tags            enable row level security;
alter table muraqib.consents        enable row level security;
alter table muraqib.shifts          enable row level security;
alter table muraqib.presence_events enable row level security;
alter table muraqib.exits           enable row level security;
alter table muraqib.alerts          enable row level security;

-- السيرفر (service_role) يكتب كل شي؛ سياسات القراءة لصاحب المنشأة تُضاف مع لوحة التحكم.
grant usage on schema muraqib to service_role;
grant all on all tables in schema muraqib to service_role;
alter default privileges in schema muraqib grant all on tables to service_role;
