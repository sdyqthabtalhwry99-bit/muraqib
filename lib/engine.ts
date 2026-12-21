// محرّك مراقب: يحوّل أحداث جهاز المحل الخام إلى خروجات محتسبة وتنبيهات.
// المراقبة فعّالة فقط أثناء وجود وردية مفتوحة للموظف (من الحضور إلى الانصراف).
import { db } from "./supabase";
import { isDuringPrayer, PrayerConfig } from "./prayer";
import { notifyAlert } from "./notify";

export type RawEvent = {
  employee_id?: string | null;
  tag_id?: string | null;
  kind:
    | "in_range"
    | "out_of_range"
    | "tag_still"
    | "signal_lost"
    | "door_exit"
    | "suspicious_motion"
    | "after_hours_motion"
    | "device_tamper";
  rssi?: number | null;
  ts: string; // ISO
  meta?: Record<string, unknown>;
};

type Branch = {
  id: string;
  org_id: string;
  exit_threshold_sec: number;
  exclude_prayer: boolean;
  prayer?: PrayerConfig | null;
};

// هل للموظف وردية مفتوحة في هذا الوقت؟ (لا مراقبة خارج الدوام)
async function hasOpenShift(employeeId: string, at: string): Promise<boolean> {
  const { data } = await db
    .from("shifts")
    .select("id")
    .eq("employee_id", employeeId)
    .lte("checked_in_at", at)
    .is("checked_out_at", null)
    .limit(1);
  return !!data?.length;
}

async function raiseAlert(
  branch: Branch,
  kind: string,
  employeeId: string | null,
  ts: string,
  meta: Record<string, unknown> = {}
) {
  await db.from("alerts").insert({
    org_id: branch.org_id,
    branch_id: branch.id,
    employee_id: employeeId,
    kind,
    ts,
    meta,
  });
  await notifyAlert(kind, (meta?.note as string) ?? kind);
}

// طلع شخص من الباب: إن لم يكن أي موظف خارج المدى الآن → أحد طلع بدون تاقه.
async function handleDoorExit(branch: Branch, ts: string) {
  const { data: emps } = await db
    .from("employees")
    .select("id")
    .eq("branch_id", branch.id)
    .eq("active", true);
  const ids = (emps ?? []).map((e) => e.id);
  if (!ids.length) return;
  const { data: open } = await db
    .from("exits")
    .select("id")
    .in("employee_id", ids)
    .is("returned_at", null)
    .limit(1);
  if (!open?.length) {
    await raiseAlert(branch, "exit_without_tag", null, ts, {
      note: "طلع شخص من الباب وكل التواقات داخل",
    });
  }
}

async function openExit(branch: Branch, employeeId: string, leftAt: string) {
  const { data: open } = await db
    .from("exits")
    .select("id")
    .eq("employee_id", employeeId)
    .is("returned_at", null)
    .limit(1);
  if (open?.length) return; // خروج مفتوح أصلاً
  await db.from("exits").insert({
    employee_id: employeeId,
    branch_id: branch.id,
    left_at: leftAt,
  });
}

async function closeExit(branch: Branch, employeeId: string, returnedAt: string) {
  const { data: open } = await db
    .from("exits")
    .select("id, left_at")
    .eq("employee_id", employeeId)
    .is("returned_at", null)
    .order("left_at", { ascending: false })
    .limit(1);
  const ex = open?.[0];
  if (!ex) return;
  const left = new Date(ex.left_at).getTime();
  const back = new Date(returnedAt).getTime();
  const duration = Math.max(0, Math.round((back - left) / 1000));
  const prayerCfg = branch.prayer ?? { enabled: branch.exclude_prayer, windowMin: 30, times: [] };
  const prayer = branch.exclude_prayer && isDuringPrayer(new Date(ex.left_at), prayerCfg);
  const counted = duration >= branch.exit_threshold_sec && !prayer;
  await db
    .from("exits")
    .update({
      returned_at: returnedAt,
      duration_sec: duration,
      counted,
      prayer_excluded: prayer,
    })
    .eq("id", ex.id);
}

// الفرع فاضي: كل موظفي الفرع النشطين عندهم خروج مفتوح الآن.
async function checkEmptyBranch(branch: Branch, ts: string) {
  const { data: emps } = await db
    .from("employees")
    .select("id")
    .eq("branch_id", branch.id)
    .eq("active", true);
  if (!emps?.length) return;
  const ids = emps.map((e) => e.id);
  const { data: openExits } = await db
    .from("exits")
    .select("employee_id")
    .in("employee_id", ids)
    .is("returned_at", null);
  const out = new Set((openExits ?? []).map((x) => x.employee_id));
  if (ids.every((id) => out.has(id))) {
    await raiseAlert(branch, "empty_branch", null, ts, { count: ids.length });
  }
}

export async function processEvents(branch: Branch, events: RawEvent[]) {
  // 1) خزّن الخام
  const rows = events.map((e) => ({
    device_id: (branch as any).device_id,
    employee_id: e.employee_id ?? null,
    tag_id: e.tag_id ?? null,
    kind: e.kind,
    rssi: e.rssi ?? null,
    ts: e.ts,
    meta: e.meta ?? {},
  }));
  if (rows.length) await db.from("presence_events").insert(rows);

  // 2) اشتقّ الخروجات والتنبيهات (بالترتيب الزمني)
  const sorted = [...events].sort((a, b) => a.ts.localeCompare(b.ts));
  for (const e of sorted) {
    const emp = e.employee_id ?? null;
    switch (e.kind) {
      case "out_of_range":
        if (emp && (await hasOpenShift(emp, e.ts))) {
          await openExit(branch, emp, e.ts);
          await raiseAlert(branch, "out_of_range", emp, e.ts);
          await checkEmptyBranch(branch, e.ts);
        }
        break;
      case "in_range":
        if (emp) {
          await closeExit(branch, emp, e.ts);
          await raiseAlert(branch, "returned", emp, e.ts);
        }
        break;
      case "tag_still":
        if (emp) await raiseAlert(branch, "tag_left_behind", emp, e.ts, e.meta);
        break;
      case "signal_lost":
        await raiseAlert(branch, "signal_lost", emp, e.ts, e.meta);
        break;
      case "device_tamper":
        await raiseAlert(branch, "device_tamper", null, e.ts, e.meta);
        break;
      case "suspicious_motion":
        // الكاميرا حَكَم: المقطع يُرفق لاحقاً عبر video_clip_url
        await raiseAlert(branch, "suspicious_motion", emp, e.ts, e.meta);
        break;
      case "after_hours_motion":
        await raiseAlert(branch, "after_hours_motion", null, e.ts, e.meta);
        break;
      case "door_exit":
        await handleDoorExit(branch, e.ts);
        break;
    }
  }
}
