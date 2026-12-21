// شاشة إقرار الموافقة للموظف. لا تبدأ أي مراقبة قبل التوقيع.
// token = معرّف الموظف (مؤقتاً). TODO: رمز دعوة مؤقّت بدل المعرّف المباشر.
import { db } from "@/lib/supabase";
import { signConsent } from "../actions";

export const dynamic = "force-dynamic";

export default async function Consent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data: emp } = await db
    .from("employees")
    .select("id, name, consent_signed_at")
    .eq("id", token)
    .maybeSingle();

  if (!emp) {
    return <main className="main"><div className="empty">رابط غير صالح.</div></main>;
  }

  const box: React.CSSProperties = { maxWidth: 420, margin: "40px auto", textAlign: "center" };

  if (emp.consent_signed_at) {
    return (
      <main className="main">
        <div className="card" style={box}>
          <div style={{ fontSize: 40, color: "var(--good)" }}>✓</div>
          <h3>تمت الموافقة</h3>
          <p className="sub">شكراً {emp.name}. المتابعة تعمل أثناء الدوام فقط.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="main">
      <div className="card" style={box}>
        <div style={{ width: 64, height: 64, borderRadius: "50%", background: "rgba(46,158,123,.15)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, margin: "0 auto 14px" }}>☍</div>
        <h3>الموافقة على متابعة التواجد</h3>
        <p className="sub">اقرأ الشروط ثم أكّد للمتابعة</p>
        <div style={{ background: "var(--panel2)", borderRadius: 10, padding: 14, textAlign: "right", fontSize: 13, margin: "0 0 16px" }}>
          <div>• تُتابَع موقعك أثناء الدوام فقط (من الحضور إلى الانصراف).</div>
          <div>• الغرض: حساب ساعات تواجدك في الفرع.</div>
          <div>• لا متابعة خارج الدوام إطلاقاً.</div>
          <div>• البيانات يطّلع عليها صاحب العمل فقط.</div>
        </div>
        <form action={signConsent}>
          <input type="hidden" name="employee_id" value={emp.id} />
          <button type="submit" style={{ background: "var(--brand)", color: "#fff", border: "none", padding: 12, borderRadius: 10, width: "100%", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
            أوافق — تأكيد
          </button>
        </form>
      </div>
    </main>
  );
}
