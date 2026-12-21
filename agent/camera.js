// وحدة الكاميرا (الحَكَم) لجهاز المحل.
// عند حدث خطر، تقص مقطعاً من كاميرا الفرع (RTSP) وترفعه لسيرفر مراقب.
// يتطلب ffmpeg مثبّتاً على كمبيوتر المحل، و cameraRtsp في config.json.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// يقص مقطعاً مدته seconds من RTSP إلى ملف مؤقت، ثم يرجّع مساره.
export function clip(rtspUrl, seconds = 20) {
  return new Promise((resolve, reject) => {
    const out = path.join(os.tmpdir(), `muraqib-${Date.now()}.mp4`);
    const ff = spawn("ffmpeg", [
      "-y", "-rtsp_transport", "tcp", "-i", rtspUrl,
      "-t", String(seconds), "-c", "copy", out,
    ]);
    ff.on("error", reject);
    ff.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error("ffmpeg " + code))));
  });
}

// يقص ويرفع المقطع مربوطاً بالموظف ونوع الحدث.
export async function clipAndUpload(cfg, { employeeId, kind }) {
  if (!cfg.cameraRtsp) return;
  try {
    const file = await clip(cfg.cameraRtsp, cfg.clipSeconds || 20);
    const bytes = fs.readFileSync(file);
    await fetch(cfg.serverUrl + "/api/clip", {
      method: "POST",
      headers: {
        "content-type": "video/mp4",
        "x-device-key": cfg.deviceKey,
        "x-employee-id": employeeId || "",
        "x-kind": kind || "suspicious_motion",
      },
      body: bytes,
    });
    fs.unlinkSync(file);
  } catch (e) {
    console.warn("[muraqib-agent] فشل قص/رفع المقطع:", e.message);
  }
}
