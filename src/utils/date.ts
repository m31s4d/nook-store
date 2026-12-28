/** Kalendertag in Ortszeit als "YYYY-MM-DD". Bestimmt, zu welchem Tagesabschluss ein Beleg gehört. */
export type DateKey = string;

const pad = (value: number) => String(value).padStart(2, '0');

export function toDateKey(date: Date): DateKey {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Mittags statt Mitternacht, damit die Zeitumstellung den Tag nicht verschiebt. */
export function fromDateKey(key: DateKey): Date {
  const [year = 1970, month = 1, day = 1] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 12);
}

export function addDays(key: DateKey, days: number): DateKey {
  const date = fromDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

/** "2026-12-26" -> "26.12.2026" */
export function formatDateKey(key: DateKey): string {
  return key.split('-').reverse().join('.');
}

/** ISO-Zeitstempel (UTC) -> "14:05:09" in Ortszeit */
export function formatTime(iso: string): string {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** ISO-Zeitstempel (UTC) -> "14:05" in Ortszeit */
export function formatHourMinute(iso: string): string {
  return formatTime(iso).slice(0, 5);
}
