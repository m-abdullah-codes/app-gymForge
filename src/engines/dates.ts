/** Local-time date helpers. Weeks run local Mon 00:00 → Sun 24:00. */

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function todayISO(): string {
  return toISODate(new Date());
}

export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d); // local midnight
}

export function addDays(iso: string, n: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Monday (local) of the week containing `iso`. */
export function weekStart(iso: string): string {
  const d = parseISO(iso);
  const dow = (d.getDay() + 6) % 7; // Mon=0 … Sun=6
  d.setDate(d.getDate() - dow);
  return toISODate(d);
}

/** Days remaining in the week including `iso` (Mon=7 … Sun=1). */
export function remainingDaysInWeek(iso: string): number {
  const dow = (parseISO(iso).getDay() + 6) % 7;
  return 7 - dow;
}

export function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((parseISO(toISO).getTime() - parseISO(fromISO).getTime()) / 86400000);
}

export function isSameOrBefore(aISO: string, bISO: string): boolean {
  return aISO <= bISO;
}

/** 1-based week number since a plan started (local Mon-week boundaries). */
export function programWeekFromStart(startedISO: string, nowISO: string): number {
  return Math.max(1, Math.floor(daysBetween(weekStart(startedISO), weekStart(nowISO)) / 7) + 1);
}

export function formatShort(iso: string): string {
  const d = parseISO(iso);
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/** MM/DD/YY — e.g. membership card expiry line. */
export function formatSlashed(iso: string): string {
  const d = parseISO(iso);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const y = String(d.getFullYear()).slice(-2);
  return `${m}/${day}/${y}`;
}

export function formatRange(startISO: string, endISO: string): string {
  return `${formatShort(startISO)} – ${formatShort(endISO)}`;
}

export function dayLetter(iso: string): string {
  return ["M", "T", "W", "T", "F", "S", "S"][(parseISO(iso).getDay() + 6) % 7];
}
