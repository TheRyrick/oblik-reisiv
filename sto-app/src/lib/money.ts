import type { Order, Part, Payment, Work } from '../api/types';

const r2 = (n: number) => Math.round(n * 100) / 100;

export interface Totals {
  work: number;
  parts: number;
  discount: number;
  total: number;
  paid: number;
  owe: number;
  /** Переплата (клієнт заплатив більше, ніж треба) */
  over: number;
  hours: number;
  doneHours: number;
  /** Заробіток: роботи + націнка на запчастини (там, де відома закупівля) мінус знижка */
  earn: number;
}

/** Усі гроші наряду. Знижка — лише на запчастини (так домовились). */
export function totals(o: { works: Work[]; parts: Part[]; payments: Payment[]; parts_discount: number }): Totals {
  const work = r2(o.works.reduce((a, w) => a + w.hours * w.rate, 0));
  const parts = r2(o.parts.reduce((a, p) => a + p.qty * p.price, 0));
  const pct = Math.min(100, Math.max(0, o.parts_discount || 0));
  const discount = r2(parts * pct / 100);
  const total = r2(work + parts - discount);
  const paid = r2(o.payments.reduce((a, p) => a + p.amount, 0));
  const margin = o.parts.reduce((a, p) => a + (p.cost == null ? 0 : p.qty * (p.price - p.cost)), 0);
  return {
    work,
    parts,
    discount,
    total,
    paid,
    owe: r2(Math.max(0, total - paid)),
    over: r2(Math.max(0, paid - total)),
    hours: r2(o.works.reduce((a, w) => a + w.hours, 0)),
    doneHours: r2(o.works.reduce((a, w) => a + (w.done ? w.hours : 0), 0)),
    earn: r2(work + margin - discount),
  };
}

/** Ціна для клієнта з закупівлі й націнки, округлена до гривні. */
export const priceWithMarkup = (cost: number, markupPct: number) => Math.round(cost * (1 + markupPct / 100));

const fmt0 = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 2 });
/** 46035 → «46 035 ₴»; копійки показуємо лише якщо вони є. */
export const uah = (n: number) => (Number.isInteger(r2(n)) ? fmt0 : fmt2).format(r2(n)) + ' ₴';
export const hrs = (n: number) => fmt2.format(r2(n));

/** «6,5» або «6.5» → 6.5; порожньо чи сміття → null */
export function parseNum(v: string): number | null {
  const s = String(v).replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Назва наряду: головна (найдовша) робота, інакше перший рядок скарги клієнта. */
export const orderTitle = (o: Pick<Order, 'complaint' | 'works'>) => {
  if (o.works.length) return o.works.reduce((a, w) => (w.hours > a.hours ? w : a), o.works[0]).name;
  return (o.complaint || '').split(/\r?\n/)[0].trim() || 'Без опису';
};
