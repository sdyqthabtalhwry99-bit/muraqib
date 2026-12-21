// لوحة المالك (المنصة) — أنت. عرض المنشآت وفروعها وأجهزتها، توليد مفاتيح الأجهزة، تفعيل/إيقاف.
// TODO: تُحصر على platform_admins بعد ربط مصادقة Supabase.
import { db } from "@/lib/supabase";
import { genDeviceKey, toggleOrg } from "./actions";

export const dynamic = "force-dynamic";

export default async function Admin() {
  const { data: orgs } = await db
    .from("orgs")
    .select("id, name, enabled, created_at")
    .order("created_at", { ascending: false });

  const ids = (orgs ?? []).map((o) => o.id);
  const { data: branches } = ids.length
    ? await db.from("branches").select("id, org_id, name").in("org_id", ids)
    : { data: [] as any[] };
  const { data: devices } = ids.length
    ? await db.from("shop_devices").select("id, org_id, branch_id, name, device_key, last_seen").in("org_id", ids)
    : { data: [] as any[] };

  const brByOrg = (oid: string) => (branches ?? []).filter((b) => b.org_id === oid);
  const devByBranch = (bid: string) => (devices ?? []).filter((d) => d.branch_id === bid);

  return (
    <main className="main" style={{ maxWidth: 900, margin: "0 auto" }}>
      <h2 className="t">لوحة المالك — مراقب</h2>
      <p className="sub">المنشآت المشتركة، فروعها، وأجهزة المحل ومفاتيحها.</p>

      {(orgs ?? []).length === 0 && <div className="empty">لا توجد منشآت بعد.</div>}

      {(orgs ?? []).map((o) => (
        <div className="card" key={o.id}>
          <div className="emp">
            <div className="who">
              <div className="avatar">{o.name.slice(0, 2)}</div>
              <div><div className="nm">{o.name}</div><div className="meta">{o.enabled ? "مفعّلة" : "موقوفة"}</div></div>
            </div>
            <form action={toggleOrg}>
              <input type="hidden" name="org_id" value={o.id} />
              <input type="hidden" name="enabled" value={String(o.enabled)} />
              <button className="pill in" type="submit">{o.enabled ? "إيقاف" : "تفعيل"}</button>
            </form>
          </div>

          {brByOrg(o.id).map((b) => (
            <div key={b.id} style={{ marginRight: 46, marginTop: 8 }}>
              <div className="meta" style={{ fontWeight: 600 }}>فرع: {b.name}</div>
              {devByBranch(b.id).map((d) => (
                <div key={d.id} className="meta" style={{ direction: "ltr", textAlign: "left", fontFamily: "monospace", fontSize: 11, background: "var(--panel2)", padding: "6px 8px", borderRadius: 6, margin: "4px 0" }}>
                  {d.device_key}
                </div>
              ))}
              <form action={genDeviceKey}>
                <input type="hidden" name="branch_id" value={b.id} />
                <button className="pill out" type="submit" style={{ marginTop: 4 }}>+ توليد مفتاح جهاز</button>
              </form>
            </div>
          ))}
        </div>
      ))}
    </main>
  );
}
