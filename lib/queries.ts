// استعلامات السيرفر للوحة الزبون. (المصادقة تُربط لاحقاً — مؤقتاً أول منشأة مفعّلة.)
import { db } from "./supabase";

export function startOfTodayRiyadhISO(): string {
  const now = new Date();
  // توقيت الرياض UTC+3
  const r = new Date(now.getTime() + 3 * 3600 * 1000);
  r.setUTCHours(0, 0, 0, 0);
  return new Date(r.getTime() - 3 * 3600 * 1000).toISOString();
}

export async function getActiveOrg() {
  const { data } = await db
    .from("orgs")
    .select("id, name, enabled")
    .eq("enabled", true)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data; // قد تكون null إذا ما فيه منشآت بعد
}

export async function getEmployeesWithStatus(orgId: string) {
  const { data: emps } = await db
    .from("employees")
    .select("id, name, branch_id, active")
    .eq("org_id", orgId)
    .eq("active", true)
    .order("name");
  const list = emps ?? [];
  if (!list.length) return [];
  const ids = list.map((e) => e.id);
  const { data: openExits } = await db
    .from("exits")
    .select("employee_id, left_at")
    .in("employee_id", ids)
    .is("returned_at", null);
  const out = new Map((openExits ?? []).map((x) => [x.employee_id, x.left_at]));
  return list.map((e) => ({
    ...e,
    out: out.has(e.id),
    leftAt: out.get(e.id) ?? null,
  }));
}

export async function getTodayExits(orgId: string) {
  const since = startOfTodayRiyadhISO();
  const { data: emps } = await db.from("employees").select("id, name").eq("org_id", orgId);
  const names = new Map((emps ?? []).map((e) => [e.id, e.name]));
  const ids = (emps ?? []).map((e) => e.id);
  if (!ids.length) return [];
  const { data } = await db
    .from("exits")
    .select("id, employee_id, left_at, returned_at, duration_sec, counted, prayer_excluded")
    .in("employee_id", ids)
    .gte("left_at", since)
    .order("left_at", { ascending: false });
  return (data ?? []).map((x) => ({ ...x, name: names.get(x.employee_id) ?? "—" }));
}

export async function getAlerts(orgId: string, limit = 30) {
  const { data } = await db
    .from("alerts")
    .select("id, kind, ts, employee_id, resolved, meta")
    .eq("org_id", orgId)
    .order("ts", { ascending: false })
    .limit(limit);
  return data ?? [];
}

export async function getBranch(orgId: string) {
  const { data } = await db
    .from("branches")
    .select("id, name, exit_threshold_sec, exclude_prayer")
    .eq("org_id", orgId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data;
}
