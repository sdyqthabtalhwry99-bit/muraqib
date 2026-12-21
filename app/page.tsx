export default function Home() {
  return (
    <main className="main" style={{ maxWidth: 520, margin: "60px auto", textAlign: "center" }}>
      <h2 className="t">مراقب</h2>
      <p className="sub">نظام متابعة تواجد الموظفين</p>
      <div className="card">
        <p><a href="/admin" style={{ color: "var(--brand2)" }}>لوحة المالك (المنصة)</a></p>
        <p style={{ marginTop: 10 }}><a href="/dashboard" style={{ color: "var(--brand2)" }}>لوحة الزبون (المنشأة)</a></p>
      </div>
    </main>
  );
}
