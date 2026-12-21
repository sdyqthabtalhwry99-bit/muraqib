// لوحة الزبون (صاحب المنشأة). تقرأ البيانات الحقيقية من Supabase.
import Tabs from "@/components/Tabs";
import {
  getActiveOrg,
  getEmployeesWithStatus,
  getTodayExits,
  getAlerts,
  getBranch,
} from "@/lib/queries";

export const dynamic = "force-dynamic";

const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Riyadh" });
const fmtDur = (s: number | null) => {
  if (s == null) return "—";
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}س ${m % 60}د` : `${m} د`;
};

const ALERT: Record<string, { label: string; sev: "c" | "w" | "g"; icon: string }> = {
  out_of_range: { label: "خروج من المدى", sev: "c", icon: "↗" },
  returned: { label: "عودة للفرع", sev: "g", icon: "↘" },
  tag_left_behind: { label: "احتمال تاق متروك", sev: "w", icon: "⚠" },
  signal_lost: { label: "انقطاع الموقع", sev: "w", icon: "⚠" },
  device_tamper: { label: "عبث بالجهاز", sev: "c", icon: "!" },
  suspicious_motion: { label: "حركة مشبوهة", sev: "c", icon: "!" },
  after_hours_motion: { label: "حركة بعد الإغلاق", sev: "c", icon: "!" },
  empty_branch: { label: "الفرع فاضي", sev: "c", icon: "!" },
};

export default async function Dashboard() {
  const org = await getActiveOrg();
  if (!org) {
    return (
      <div className="main">
        <h2 className="t">مراقب</h2>
        <p className="sub">لا توجد منشأة مفعّلة بعد. فعّل منشأة من لوحة المالك ثم ارجع هنا.</p>
      </div>
    );
  }
  const [emps, exits, alerts, branch] = await Promise.all([
    getEmployeesWithStatus(org.id),
    getTodayExits(org.id),
    getAlerts(org.id),
    getBranch(org.id),
  ]);

  const inCount = emps.filter((e) => !e.out).length;
  const outCount = emps.filter((e) => e.out).length;
  const totalOutSec = exits.reduce((s, x) => s + (x.duration_sec ?? 0), 0);

  const Today = (
    <section>
      <h2 className="t">نظرة اليوم</h2>
      <p className="sub">حالة الموظفين الآن — من الحضور إلى الانصراف فقط.</p>
      <div className="stats">
        <div className="stat"><div className="n g">{inCount}</div><div className="l">داخل الفرع</div></div>
        <div className="stat"><div className="n c">{outCount}</div><div className="l">خارج المدى</div></div>
        <div className="stat"><div className="n w">{exits.length}</div><div className="l">مرات خروج اليوم</div></div>
        <div className="stat"><div className="n">{fmtDur(totalOutSec)}</div><div className="l">إجمالي الخروج</div></div>
      </div>
      <div className="card">
        <h3>الموظفون</h3>
        {emps.length === 0 && <div className="empty">لا يوجد موظفون بعد.</div>}
        {emps.map((e) => (
          <div className="emp" key={e.id}>
            <div className="who">
              <div className="avatar">{e.name.slice(0, 2)}</div>
              <div>
                <div className="nm">{e.name}</div>
                <div className="meta">{e.out ? `خارج منذ ${fmtTime(e.leftAt!)}` : "داخل الفرع"}</div>
              </div>
            </div>
            <span className={"pill " + (e.out ? "out" : "in")}>{e.out ? "خارج" : "داخل الفرع"}</span>
          </div>
        ))}
      </div>
    </section>
  );

  const Exits = (
    <section>
      <h2 className="t">خروج اليوم</h2>
      <p className="sub">مع المدة والاحتساب (الصلاة مستثناة).</p>
      <div className="card">
        {exits.length === 0 && <div className="empty">لا خروج مسجّل اليوم.</div>}
        {exits.length > 0 && (
          <table>
            <tbody>
              <tr><th>الموظف</th><th>خرج</th><th>رجع</th><th>المدة</th><th>محتسب</th></tr>
              {exits.map((x) => (
                <tr key={x.id}>
                  <td>{x.name}</td>
                  <td>{fmtTime(x.left_at)}</td>
                  <td>{x.returned_at ? fmtTime(x.returned_at) : "خارج الآن"}</td>
                  <td>{fmtDur(x.duration_sec)}</td>
                  <td>{x.prayer_excluded ? "صلاة" : x.counted ? "نعم" : "لا"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );

  const Alerts = (
    <section>
      <h2 className="t">التنبيهات</h2>
      <p className="sub">تصل لحظياً — وقريباً على الواتساب.</p>
      <div className="card">
        {alerts.length === 0 && <div className="empty">لا تنبيهات.</div>}
        {alerts.map((a) => {
          const m = ALERT[a.kind] ?? { label: a.kind, sev: "w" as const, icon: "•" };
          return (
            <div className="alert" key={a.id}>
              <div className={"ai " + m.sev}>{m.icon}</div>
              <div><div className="at">{m.label}</div><div className="ad">{(a.meta as any)?.note ?? ""}</div></div>
              <div className="atime">{fmtTime(a.ts)}</div>
            </div>
          );
        })}
      </div>
    </section>
  );

  const Settings = (
    <section>
      <h2 className="t">الإعدادات</h2>
      <p className="sub">إعدادات الفرع: {branch?.name ?? "—"}</p>
      <div className="card">
        <div className="emp"><div className="nm">مدة احتساب الخروج</div><span className="meta">{Math.round((branch?.exit_threshold_sec ?? 600) / 60)} دقيقة</span></div>
        <div className="emp"><div className="nm">استثناء أوقات الصلاة</div><span className="meta">{branch?.exclude_prayer ? "مفعّل" : "موقوف"}</span></div>
        <div className="emp"><div className="nm">ربط الكاميرات (حَكَم إثبات)</div><span className="meta">قريباً</span></div>
        <div className="emp"><div className="nm">تنبيهات الواتساب</div><span className="meta">قريباً</span></div>
      </div>
    </section>
  );

  return (
    <>
      <div className="topbar" style={{ padding: "16px 26px 0" }}>
        <div className="org">
          <div className="avatar">{org.name.slice(0, 2)}</div>
          <div><b>{org.name}</b><br /><span>لوحة الزبون</span></div>
        </div>
      </div>
      <Tabs
        tabs={[
          { label: "اليوم", icon: "▣" },
          { label: "خروج اليوم", icon: "▤" },
          { label: "التنبيهات", icon: "◈" },
          { label: "الإعدادات", icon: "⚙" },
        ]}
        panels={[Today, Exits, Alerts, Settings]}
      />
    </>
  );
}
