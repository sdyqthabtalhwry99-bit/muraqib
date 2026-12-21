// استقبال أحداث جهاز المحل (الـ agent). مصادقة بمفتاح الجهاز.
// يقبل دفعة أحداث (لدعم العمل دون نت والمزامنة لاحقاً).
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/supabase";
import { processEvents, RawEvent } from "@/lib/engine";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const key = req.headers.get("x-device-key");
  if (!key) return NextResponse.json({ error: "no_device_key" }, { status: 401 });

  const { data: dev } = await db
    .from("shop_devices")
    .select("id, org_id, branch_id")
    .eq("device_key", key)
    .limit(1)
    .maybeSingle();
  if (!dev) return NextResponse.json({ error: "bad_device_key" }, { status: 403 });

  // نبضة: آخر ظهور للجهاز (غيابها وقت الدوام = تنبيه عبث/انقطاع)
  await db.from("shop_devices").update({ last_seen: new Date().toISOString() }).eq("id", dev.id);

  let body: { events?: RawEvent[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const events = Array.isArray(body.events) ? body.events : [];
  if (!events.length) return NextResponse.json({ ok: true, processed: 0 });

  const { data: br } = await db
    .from("branches")
    .select("id, org_id, exit_threshold_sec, exclude_prayer")
    .eq("id", dev.branch_id)
    .maybeSingle();
  if (!br) return NextResponse.json({ error: "no_branch" }, { status: 400 });

  await processEvents({ ...br, device_id: dev.id } as any, events);
  return NextResponse.json({ ok: true, processed: events.length });
}
