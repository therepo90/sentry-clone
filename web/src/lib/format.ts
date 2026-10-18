/** Small display helpers shared by the pages. */

export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return 'never';
  const sec = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (sec < 45) return 'just now';
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} min ago`;
  if (sec < 86_400) return `${Math.round(sec / 3600)} h ago`;
  return `${Math.round(sec / 86_400)} d ago`;
}

export function when(iso: string): string {
  return `${iso.replace('T', ' ').slice(0, 19)} UTC`;
}

export function num(n: number): string {
  return n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : String(n);
}

export function plural(n: number, one: string, many: string): string {
  return `${num(n)} ${n === 1 ? one : many}`;
}

/** UTC day number -> "10-18". */
export function dayLabel(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(5, 10);
}

/** "TypeError: x is undefined" -> ["TypeError", "x is undefined"]; a plain message stays whole. */
export function splitTitle(title: string): [string, string] {
  const m = title.match(/^([A-Za-z_$][\w$.]{0,80}): (.+)$/s);
  return m ? [m[1]!, m[2]!] : [title, ''];
}

/** Stable hue per project for its letter mark. */
export function hue(slug: string): number {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export const mailLabel: Record<string, string> = {
  sent: 'alerted',
  pending: 'alert pending',
  failed: 'alert failed',
  skipped: 'no alert',
};
