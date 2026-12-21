// إشعارات التنبيهات الحرجة (واتساب). stub — يُفعّل عند ضبط مزوّد الواتساب.
// TODO: اربط مزوّد واتساب (نفس اللي بحضوري) وضع WHATSAPP_* في المتغيّرات.
const HIGH = new Set([
  "out_of_range",
  "tag_left_behind",
  "suspicious_motion",
  "device_tamper",
  "after_hours_motion",
  "empty_branch",
  "exit_without_tag",
]);

export async function notifyAlert(kind: string, text: string) {
  if (!HIGH.has(kind)) return;
  const url = process.env.WHATSAPP_API_URL;
  const token = process.env.WHATSAPP_API_TOKEN;
  const to = process.env.OWNER_WHATSAPP;
  if (!url || !token || !to) return; // غير مفعّل بعد → لا شيء
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ to, text: `مراقب: ${text}` }),
    });
  } catch {
    /* تجاهل فشل الإشعار */
  }
}
