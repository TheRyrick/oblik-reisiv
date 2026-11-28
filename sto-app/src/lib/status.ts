import type { Status } from '../api/types';

export const STAGES: { k: Exclude<Status, 'cancelled'>; t: string; short: string; c: string }[] = [
  { k: 'new', t: 'Прийнято', short: 'Прийнято', c: 'var(--st-new)' },
  { k: 'work', t: 'В роботі', short: 'В роботі', c: 'var(--st-work)' },
  { k: 'parts', t: 'Чекаємо запчастини', short: 'Чекаємо запчастини', c: 'var(--st-parts)' },
  { k: 'ready', t: 'Готово до видачі', short: 'Готово', c: 'var(--st-ready)' },
  { k: 'done', t: 'Видано сьогодні', short: 'Видано', c: 'var(--st-done)' },
];

/** Що змінити в наряді при переході в інший етап (час видачі ставимо/знімаємо). */
export function statusPatch(to: Status, from: Status) {
  if (to === 'done') return { status: to, closed_at: new Date().toISOString() };
  if (from === 'done') return { status: to, closed_at: null };
  return { status: to };
}

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};
export { plural };

export function daysSince(iso: string): number {
  const a = new Date(iso); a.setHours(0, 0, 0, 0);
  const b = new Date(); b.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000));
}
export const daysText = (n: number) => (n === 0 ? 'сьогодні' : `${n} ${plural(n, 'день', 'дні', 'днів')}`);
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' });
export const fmtDateTime = (iso: string) => new Date(iso).toLocaleString('uk-UA', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
