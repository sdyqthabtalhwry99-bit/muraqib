// استقبال مقطع الكاميرا (الحَكَم) ورفعه وربطه بآخر تنبيه مطابق.
// الـ agent يرسل بايتات المقطع الخام عند حدث خطر.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const key = req.headers.get("x-device-key");
  const employeeId = req.headers.get("x-employee-id") || null;
  const kind = req.headers.get("x-kind") || "suspicious_motion";
  if (!key) return NextResponse.json({ error: "no_device_key" }, { status: 401 });

  const { data: dev } = await db
    .from("shop_devices")
    .select("id, org_id, branch_id")
    .eq("device_key", key)
    .maybeSingle();
  if (!dev) return NextResponse.json({ error: "bad_device_key" }, { status: 403 });

  const buf = Buffer.from(await req.arrayBuffer());
  if (!buf.length) return NextResponse.json({ error: "empty" }, { status: 400 });

  const path = `${dev.org_id}/${Date.now()}.mp4`;
  const up = await db.storage.from("clips").upload(path, buf, { contentType: "video/mp4" });
  if (up.error) return NextResponse.json({ error: "upload_failed" }, { status: 500 });
  const { data: pub } = db.storage.from("clips").getPublicUrl(path);
  const url = pub.publicUrl;

  // اربط المقطع بآخر تنبيه مطابق (آخر دقيقتين) + آخر خروج مفتوح للموظف.
  const since = new Date(Date.now() - 120000).toISOString();
  let q = db
    .from("alerts")
    .select("id")
    .eq("branch_id", dev.branch_id)
    .eq("kind", kind)
    .gte("ts", since)
    .order("ts", { ascending: false })
    .limit(1);
  if (employeeId) q = q.eq("employee_id", employeeId);
  const { data: al } = await q;
  if (al?.[0]) await db.from("alerts").update({ video_clip_url: url }).eq("id", al[0].id);

  if (employeeId) {
    const { data: ex } = await db
      .from("exits")
      .select("id")
      .eq("employee_id", employeeId)
      .is("returned_at", null)
      .order("left_at", { ascending: false })
      .limit(1);
    if (ex?.[0]) await db.from("exits").update({ video_clip_url: url }).eq("id", ex[0].id);
  }

  return NextResponse.json({ ok: true, url });
}
