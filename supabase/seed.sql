-- بيانات تجريبية لمؤسسة مدى التقني — شغّلها بعد schema.sql لترى اللوحة مليانة.
do $$
declare
  v_org uuid; v_branch uuid; v_dev uuid;
  e_ahmad uuid; e_khaled uuid; e_saeed uuid; e_fahad uuid;
  today timestamptz := date_trunc('day', now());
begin
  insert into muraqib.orgs (name) values ('مؤسسة مدى التقني') returning id into v_org;
  insert into muraqib.branches (org_id, name, exit_threshold_sec, exclude_prayer)
    values (v_org, 'الفرع الرئيسي', 600, true) returning id into v_branch;
  insert into muraqib.shop_devices (org_id, branch_id, name, device_key, last_seen)
    values (v_org, v_branch, 'جهاز الفرع الرئيسي', 'demo-device-key-change-me', now()) returning id into v_dev;

  insert into muraqib.employees (org_id, branch_id, name, consent_signed_at) values
    (v_org, v_branch, 'أحمد الفيفي', now()) returning id into e_ahmad;
  insert into muraqib.employees (org_id, branch_id, name, consent_signed_at) values
    (v_org, v_branch, 'خالد عسيري', now()) returning id into e_khaled;
  insert into muraqib.employees (org_id, branch_id, name, consent_signed_at) values
    (v_org, v_branch, 'سعيد الزهراني', now()) returning id into e_saeed;
  insert into muraqib.employees (org_id, branch_id, name, consent_signed_at) values
    (v_org, v_branch, 'فهد القحطاني', now()) returning id into e_fahad;

  -- ورديات مفتوحة اليوم (المراقبة فعّالة)
  insert into muraqib.shifts (employee_id, branch_id, checked_in_at) values
    (e_ahmad, v_branch, today + interval '8 hour'),
    (e_khaled, v_branch, today + interval '8 hour'),
    (e_saeed, v_branch, today + interval '8 hour'),
    (e_fahad, v_branch, today + interval '8 hour');

  -- خروجات اليوم
  insert into muraqib.exits (employee_id, branch_id, left_at, returned_at, duration_sec, counted) values
    (e_saeed, v_branch, today + interval '9 hour 20 min', today + interval '9 hour 38 min', 1080, true),
    (e_ahmad, v_branch, today + interval '9 hour 10 min', today + interval '9 hour 25 min', 900, true);
  -- سعيد خارج الآن (خروج مفتوح)
  insert into muraqib.exits (employee_id, branch_id, left_at) values
    (e_saeed, v_branch, now() - interval '12 min');

  -- تنبيهات
  insert into muraqib.alerts (org_id, branch_id, employee_id, kind, ts, meta) values
    (v_org, v_branch, e_saeed, 'out_of_range', now() - interval '12 min', '{"note":"خارج حدود الفرع"}'),
    (v_org, v_branch, null, 'suspicious_motion', now() - interval '3 min', '{"note":"حركة مشبوهة قرب العرض"}'),
    (v_org, v_branch, e_khaled, 'signal_lost', now() - interval '40 min', '{"note":"توقف تحديث الموقع"}');
end $$;
