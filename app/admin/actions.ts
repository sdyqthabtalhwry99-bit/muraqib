"use server";
// إجراءات لوحة المالك (المنصة). TODO: تُحصر على platform_admins بعد ربط المصادقة.
import { db } from "@/lib/supabase";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";

export async function genDeviceKey(formData: FormData) {
  const branchId = String(formData.get("branch_id") || "");
  if (!branchId) return;
  const { data: br } = await db.from("branches").select("org_id").eq("id", branchId).maybeSingle();
  if (!br) return;
  const key = randomBytes(32).toString("hex"); // مفتاح جهاز محصّن، غير قابل للتخمين
  await db.from("shop_devices").insert({ org_id: br.org_id, branch_id: branchId, device_key: key });
  revalidatePath("/admin");
}

export async function toggleOrg(formData: FormData) {
  const id = String(formData.get("org_id") || "");
  const enabled = String(formData.get("enabled") || "") === "true";
  if (!id) return;
  await db.from("orgs").update({ enabled: !enabled }).eq("id", id);
  revalidatePath("/admin");
}
