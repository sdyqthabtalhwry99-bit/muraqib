// TESTERA — حسابات المحلات والموظفين. بدون مكتبات خارجية.
// setup: رمز تفعيل لمرة واحدة ← ينشئ المحل ومديره. staff_*: للمدير النشط فقط وداخل محله.
const URL_ = Deno.env.get("SUPABASE_URL")!, SVC = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
class Bad extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status; } }
const H = { apikey: SVC, Authorization: `Bearer ${SVC}`, "Content-Type": "application/json" };

async function api(path: string, init: RequestInit = {}) {
  const r = await fetch(URL_ + path, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const t = await r.text(); let j: any = null; try { j = t ? JSON.parse(t) : null; } catch { /* not json */ }
  return { ok: r.ok, status: r.status, j };
}
async function createUser(email: string, password: string) {
  const r = await api("/auth/v1/admin/users", { method: "POST", body: JSON.stringify({ email, password, email_confirm: true }) });
  if (!r.ok) throw new Bad(r.status === 422 && /exist|registered/i.test(JSON.stringify(r.j)) ? "هذا الاسم أو البريد مسجل من قبل" : "تعذر إنشاء الحساب. جرّب كلمة مرور أقوى.");
  return r.j.id as string;
}
const dropUser = (id: string) => api(`/auth/v1/admin/users/${id}`, { method: "DELETE" });
const pass = (p: unknown) => { const s = String(p ?? ""); if (s.length < 8 || s.length > 72) throw new Bad("كلمة المرور من 8 أحرف أو أكثر"); return s; };
const text = (v: unknown, name: string, max = 80) => { const s = String(v ?? "").trim(); if (!s || s.length > max) throw new Bad(`اكتب ${name}`); return s; };

async function manager(req: Request) {
  const tok = (req.headers.get("authorization") || "").replace(/^Bearer /i, "");
  const u = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: SVC, Authorization: `Bearer ${tok}` } });
  if (!tok || !u.ok) throw new Bad("سجّل الدخول أولاً", 401);
  const id = (await u.json()).id;
  const p = (await api(`/rest/v1/profiles?id=eq.${id}&select=shop_id,role,active`)).j?.[0];
  if (!p?.active || p.role !== "manager") throw new Bad("هذا الإجراء للمدير فقط", 403);
  return { id, shop: p.shop_id as string };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    const b = await req.json().catch(() => ({}));
    if (b.action === "setup") {
      const code = text(b.code, "رمز التفعيل", 40).toUpperCase(), shop = text(b.shop, "اسم المحل"), name = text(b.name, "اسمك");
      const email = text(b.email, "البريد", 200).toLowerCase(), password = pass(b.password);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Bad("البريد غير صحيح");
      // نتأكد من الرمز قبل إنشاء أي حساب
      const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code)))].map((x) => x.toString(16).padStart(2, "0")).join("");
      const c = (await api(`/rest/v1/setup_codes?code_hash=eq.${h}&used_at=is.null&expires_at=gt.${new Date().toISOString()}&select=code_hash`)).j;
      if (!c?.length) throw new Bad("رمز التفعيل غير صحيح أو مستخدم", 403);
      const id = await createUser(email, password);
      const r = await api("/rest/v1/rpc/tx_setup_shop", { method: "POST", body: JSON.stringify({ p_code: code, p_user: id, p_shop: shop, p_name: name }) });
      if (!r.ok) { await dropUser(id); throw new Bad(r.j?.message || "تعذر التفعيل"); }
      return out({ ok: true });
    }
    if (b.action === "staff_create") {
      const m = await manager(req), name = text(b.name, "اسم الموظف"), u = text(b.username, "اسم المستخدم", 30).toLowerCase(), password = pass(b.password);
      if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(u)) throw new Bad("اسم المستخدم: 3 أحرف إنجليزية أو أرقام على الأقل، بدون مسافات");
      if (!["employee", "technician", "manager"].includes(b.role)) throw new Bad("اختر الصلاحية");
      const id = await createUser(`${u}@testera.hudoori.app`, password);
      const r = await api("/rest/v1/profiles", { method: "POST", body: JSON.stringify({ id, shop_id: m.shop, full_name: name, role: b.role }) });
      if (!r.ok) { await dropUser(id); throw new Bad("تعذر إضافة الموظف"); }
      return out({ ok: true });
    }
    if (b.action === "staff_password") {
      const m = await manager(req), password = pass(b.password), uid = String(b.user_id || "");
      if (!/^[0-9a-f-]{36}$/i.test(uid)) throw new Bad("موظف غير صحيح");
      const p = (await api(`/rest/v1/profiles?id=eq.${uid}&shop_id=eq.${m.shop}&select=id`)).j;
      if (!p?.length) throw new Bad("الموظف غير موجود في محلك", 404);
      const r = await api(`/auth/v1/admin/users/${uid}`, { method: "PUT", body: JSON.stringify({ password }) });
      if (!r.ok) throw new Bad("تعذر تغيير كلمة المرور");
      return out({ ok: true });
    }
    throw new Bad("طلب غير معروف");
  } catch (e) {
    if (e instanceof Bad) return out({ error: e.message }, e.status);
    console.error(e); return out({ error: "صار خطأ غير متوقع" }, 500);
  }
});
