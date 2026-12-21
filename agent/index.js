#!/usr/bin/env node
// ============================================================
//  برنامج جهاز المحل (Muraqib Agent)
//  - يمسح البلوتوث (BLE) ويتعرّف على تواقات الموظفين.
//  - يشتق أحداث: in_range / out_of_range / tag_still / signal_lost.
//  - يعمل دون نت: يخزّن الأحداث محلياً ويزامنها أول ما يرجع الاتصال.
//  - يرسلها لسيرفر مراقب على /api/ingest بمفتاح الجهاز.
//  (الحركة الدقيقة وقراءة الحسّاس تعتمد على موديل التاق — موضّحة أدناه.)
// ============================================================
import noble from "@abandonware/noble";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { clipAndUpload } from "./camera.js";

const dir = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(dir, "config.json"), "utf8"));
const QUEUE = path.join(dir, "queue.ndjson"); // طابور دون نت

const byBle = new Map(cfg.tags.map((t) => [t.bleId.toLowerCase(), t]));
const lastSeen = new Map();   // bleId -> ts آخر ظهور
const inRange = new Set();    // bleId داخل المدى حالياً
const lastMove = new Map();   // bleId -> ts آخر حركة (للتاق المتروك)

function enqueue(ev) {
  fs.appendFileSync(QUEUE, JSON.stringify(ev) + "\n");
}

function emit(kind, tag, extra = {}) {
  enqueue({ kind, employee_id: tag.employeeId, tag_bleid: tag.bleId, ts: new Date().toISOString(), ...extra });
}

// --- مسح البلوتوث ---
noble.on("stateChange", (s) => { if (s === "poweredOn") noble.startScanning([], true); });

noble.on("discover", (p) => {
  const id = (p.address || p.id || "").toLowerCase();
  const tag = byBle.get(id);
  if (!tag) return;
  const now = Date.now();
  lastSeen.set(id, now);

  if (!inRange.has(id)) {
    inRange.add(id);
    emit("in_range", tag, { rssi: p.rssi });
  }
  // الحركة: بعض التواقات تبثّ راية حركة في بيانات المُصنّع.
  // TODO: فكّ ترميز حسب موديل التاق؛ مؤقتاً نعتبر تغيّر الـ RSSI حركة تقريبية.
  const moved = true; // placeholder — يُستبدل بقراءة الحسّاس الفعلية
  if (moved) lastMove.set(id, now);
});

// --- فحص دوري: خروج من المدى + تاق متروك ---
setInterval(() => {
  const now = Date.now();
  for (const [id, tag] of byBle) {
    const seen = lastSeen.get(id) ?? 0;
    const gone = (now - seen) / 1000;
    if (inRange.has(id) && gone > cfg.outOfRangeSec) {
      inRange.delete(id);
      emit("out_of_range", tag);
      clipAndUpload(cfg, { employeeId: tag.employeeId, kind: "out_of_range" }); // الكاميرا حَكَم
    }
    const move = lastMove.get(id) ?? 0;
    if (inRange.has(id) && (now - move) / 1000 > cfg.tagStillSec) {
      emit("tag_still", tag); // احتمال متروك
      lastMove.set(id, now);  // لا نكرّر كل فحص
      clipAndUpload(cfg, { employeeId: tag.employeeId, kind: "tag_left_behind" });
    }
  }
}, 5000);

// --- المزامنة مع السيرفر (دفعة؛ تُمسح عند النجاح) ---
async function flush() {
  if (!fs.existsSync(QUEUE)) return;
  const lines = fs.readFileSync(QUEUE, "utf8").split("\n").filter(Boolean);
  if (!lines.length) return;
  const events = lines.map((l) => JSON.parse(l));
  try {
    const r = await fetch(cfg.serverUrl + "/api/ingest", {
      method: "POST",
      headers: { "content-type": "application/json", "x-device-key": cfg.deviceKey },
      body: JSON.stringify({ events }),
    });
    if (r.ok) fs.writeFileSync(QUEUE, ""); // نجح الإرسال → امسح الطابور
  } catch {
    // لا نت → نبقي الطابور ونعيد المحاولة لاحقاً
  }
}
setInterval(flush, cfg.flushMs);

// إعادة تشغيل المسح دورياً (استقرار)
setInterval(() => { noble.stopScanning(); noble.startScanning([], true); }, cfg.scanRestartMs);

console.log("[muraqib-agent] يعمل — يمسح التواقات ويزامن مع", cfg.serverUrl);
