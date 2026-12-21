"use server";
import { db } from "@/lib/supabase";
import { revalidatePath } from "next/cache";

export async function signConsent(formData: FormData) {
  const empId = String(formData.get("employee_id") || "");
  if (!empId) return;
  const now = new Date().toISOString();
  await db.from("employees").update({ consent_signed_at: now }).eq("id", empId);
  await db.from("consents").insert({ employee_id: empId, signed_at: now, terms_version: "v1" });
  revalidatePath(`/p/${empId}`);
}
