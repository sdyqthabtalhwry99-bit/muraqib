// عميل Supabase للسيرفر فقط (service_role). لا يُستورد في كود المتصفح.
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  // لا نُسقط البناء؛ الأخطاء تظهر وقت التشغيل إن لم تُضبط المتغيّرات.
  console.warn("[muraqib] SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY غير مضبوطة");
}

export const db = createClient(url ?? "", serviceKey ?? "", {
  db: { schema: "muraqib" },
  auth: { persistSession: false },
});
