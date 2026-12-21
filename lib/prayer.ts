// استثناء أوقات الصلاة من احتساب الخروج.
// نافذة حول كل أذان (افتراضي 30 دقيقة) لا يُحتسب فيها الخروج.
// TODO: تُربط بمصدر مواقيت حقيقي (مثل Aladhan API) حسب موقع كل فرع.
// مؤقتاً: نقبل مواقيت مُمرَّرة من إعدادات الفرع، وإلا نُرجع false (لا استثناء).

export type PrayerConfig = {
  enabled: boolean;
  windowMin: number;        // دقائق النافذة حول وقت الصلاة
  times: string[];          // "HH:MM" بتوقيت الفرع المحلي
};

export function isDuringPrayer(at: Date, cfg: PrayerConfig): boolean {
  if (!cfg.enabled || !cfg.times?.length) return false;
  const mins = at.getHours() * 60 + at.getMinutes();
  const half = cfg.windowMin || 30;
  return cfg.times.some((t) => {
    const [h, m] = t.split(":").map(Number);
    const p = h * 60 + m;
    return Math.abs(mins - p) <= half;
  });
}
