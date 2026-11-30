import type { AppData, Booking, Client, ClientPhase, Package } from './types';

const TZ = 'Europe/London';
const DAY = 86400000;

/** Today's date in London as YYYY-MM-DD */
export function todayISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
}

export function addDays(iso: string, days: number): string {
  const d = new Date(iso + 'T12:00:00Z');
  return new Date(d.getTime() + days * DAY).toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + 'T12:00:00Z').getTime() - new Date(a + 'T12:00:00Z').getTime()) / DAY);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '–';
  const d = iso.length === 10 ? new Date(iso + 'T12:00:00Z') : new Date(iso);
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

export function fmtDay(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));
}

export function fmtDayTime(iso: string): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(d);
  return `${day}, ${time}`;
}

export function londonDate(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
}

export function initials(name: string): string {
  return name.replace(/[^A-Za-z ]/g, ' ').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

export function kg(n: number | null | undefined): string {
  if (n === null || n === undefined) return '–';
  return (Math.round(Number(n) * 100) / 100).toString();
}

export function bookingsFor(data: AppData, clientId: string): Booking[] {
  const ids = new Set(data.bookingClients.filter((bc) => bc.client_id === clientId).map((bc) => bc.setmore_id));
  return data.bookings.filter((b) => ids.has(b.setmore_id)).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
}

export function isJoint(data: AppData, setmoreId: string): boolean {
  return data.bookingClients.filter((bc) => bc.setmore_id === setmoreId).length > 1;
}

export function latestPackage(data: AppData, clientId: string): Package | null {
  const ps = data.packages.filter((p) => p.client_id === clientId)
    .sort((a, b) => b.start_date.localeCompare(a.start_date) || b.created_at.localeCompare(a.created_at));
  return ps[0] ?? null;
}

export interface PackageInfo {
  pkg: Package | null;
  completed: Booking[];
  ahead: Booking[];
  left: number | null;
  endsOn: string | null; // starts_at of the booked session that uses the last one
  unpaid: number;
  last: Booking | null;
  next: Booking | null;
}

export function packageInfo(data: AppData, clientId: string): PackageInfo {
  const now = new Date().toISOString();
  const all = bookingsFor(data, clientId);
  const pkg = latestPackage(data, clientId);
  const pastAll = all.filter((b) => b.starts_at <= now);
  const aheadAll = all.filter((b) => b.starts_at > now);
  const last = pastAll[pastAll.length - 1] ?? null;
  const next = aheadAll[0] ?? null;
  if (!pkg) return { pkg, completed: [], ahead: aheadAll, left: null, endsOn: null, unpaid: 0, last, next };
  const completed = pastAll.filter((b) => londonDate(b.starts_at) >= pkg.start_date);
  const left = pkg.sessions - completed.length;
  const endsOn = left > 0 && aheadAll.length >= left ? aheadAll[left - 1].starts_at : null;
  const unpaid = Math.max(0, aheadAll.length - Math.max(left, 0));
  return { pkg, completed, ahead: aheadAll, left, endsOn, unpaid, last, next };
}

export function phaseEnd(p: { start_date: string; weeks: number }): string {
  return addDays(p.start_date, p.weeks * 7 - 1);
}

export function currentPhase(data: AppData, clientId: string): ClientPhase | null {
  const t = todayISO();
  return data.clientPhases.find((p) => p.client_id === clientId && p.start_date <= t && phaseEnd(p) >= t) ?? null;
}

export function phaseWeek(p: ClientPhase): number {
  return Math.min(p.weeks, Math.floor(daysBetween(p.start_date, todayISO()) / 7) + 1);
}

export function phaseLabel(data: AppData, c: Client): string {
  const p = currentPhase(data, c.id);
  if (!p) {
    const upcoming = data.clientPhases.filter((x) => x.client_id === c.id && x.start_date > todayISO())
      .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
    return upcoming ? `${upcoming.phase_name} from ${fmtDate(upcoming.start_date)}` : 'No programme';
  }
  return `${p.phase_name} · week ${phaseWeek(p)} of ${p.weeks}`;
}

export function exName(data: AppData, id: string): string {
  return data.exercises.find((e) => e.id === id)?.name ?? '?';
}

export function roundTo(n: number, step = 1.25): number {
  return Math.round(n / step) * step;
}

/** Keys "day|letter" for order letters used by 2+ exercises on the same day (A1 + A2 = superset). */
export function supersetKeys(items: { day: number; order_label: string }[]): Set<string> {
  const count = new Map<string, number>();
  for (const i of items) {
    const k = `${i.day}|${i.order_label.trim().charAt(0).toUpperCase()}`;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  return new Set([...count].filter(([, n]) => n > 1).map(([k]) => k));
}
export function isSuperset(keys: Set<string>, i: { day: number; order_label: string }): boolean {
  return keys.has(`${i.day}|${i.order_label.trim().charAt(0).toUpperCase()}`);
}
