import { describe, expect, it } from 'vitest';
import { hrs, orderTitle, parseNum, priceWithMarkup, totals, uah } from './money';
import { isUaPlate, normalizePlate, prettyPlate, validPlate } from './plate';
import type { Part, Payment, Work } from '../api/types';

const w = (hours: number, rate = 800, done = false): Work => ({ id: 'w' + hours, order_id: 'o', name: 'Робота', hours, rate, worker_id: null, done, position: 0 });
const p = (qty: number, price: number, cost: number | null = null): Part => ({ id: 'p' + price, order_id: 'o', name: 'Деталь', article: null, qty, price, cost, source: 'bm', position: 0 });
const pay = (amount: number): Payment => ({ id: 'pay' + amount, order_id: 'o', amount, method: 'cash', paid_at: '' });

describe('гроші наряду', () => {
  it('наряд №124 з макета: 6 800 + 41 300 − 5% = 46 035, борг 26 035', () => {
    const t = totals({
      works: [w(1, 800, true), w(6), w(1.5)],
      parts: [p(1, 28450, 24740), p(1, 3980, 3460), p(2, 4150, 3610), p(2, 285, 248)],
      payments: [pay(20000)],
      parts_discount: 5,
    });
    expect(t.work).toBe(6800);
    expect(t.parts).toBe(41300);
    expect(t.discount).toBe(2065);
    expect(t.total).toBe(46035);
    expect(t.paid).toBe(20000);
    expect(t.owe).toBe(26035);
    expect(t.over).toBe(0);
    expect(t.hours).toBe(8.5);
    expect(t.doneHours).toBe(1);
    // заробіток = роботи + (ціна − закупівля) − знижка
    expect(t.earn).toBe(6800 + (3710 + 520 + 1080 + 74) - 2065);
  });

  it('порожній наряд — усе нулі', () => {
    expect(totals({ works: [], parts: [], payments: [], parts_discount: 0 })).toMatchObject({ total: 0, owe: 0, earn: 0, hours: 0 });
  });

  it('переплата і повернення', () => {
    const t = totals({ works: [w(1)], parts: [], payments: [pay(1000), pay(-100)], parts_discount: 0 });
    expect(t.paid).toBe(900);
    expect(t.owe).toBe(0);
    expect(t.over).toBe(100);
  });

  it('копійки не накопичують похибку', () => {
    const t = totals({ works: [], parts: [p(3, 33.33)], payments: [], parts_discount: 0 });
    expect(t.parts).toBe(99.99);
  });

  it('кривий відсоток знижки не ламає суму', () => {
    expect(totals({ works: [], parts: [p(1, 100)], payments: [], parts_discount: 150 }).total).toBe(0);
    expect(totals({ works: [], parts: [p(1, 100)], payments: [], parts_discount: -5 }).total).toBe(100);
  });

  it('націнка і формат', () => {
    expect(priceWithMarkup(24740, 15)).toBe(28451);
    expect(uah(46035).replace(/\s/g, ' ')).toBe('46 035 ₴');
    expect(uah(99.5).replace(/\s/g, ' ')).toBe('99,5 ₴');
    expect(hrs(6.5)).toBe('6,5');
    expect(parseNum('6,5')).toBe(6.5);
    expect(parseNum(' 12 000 ')).toBe(12000);
    expect(parseNum('abc')).toBeNull();
    expect(parseNum('')).toBeNull();
  });

  it('назва наряду: перша робота, інакше скарга', () => {
    expect(orderTitle({ complaint: 'Стук\nще щось', works: [] })).toBe('Стук');
    expect(orderTitle({ complaint: 'Стук', works: [w(1)] })).toBe('Робота');
    expect(orderTitle({ complaint: null, works: [{ ...w(1), name: 'Діагностика' }, { ...w(6), name: 'Заміна зчеплення' }] })).toBe('Заміна зчеплення');
    expect(orderTitle({ complaint: null, works: [] })).toBe('Без опису');
  });
});

describe('номерні знаки', () => {
  it('кирилиця й пробіли → латиниця', () => {
    expect(normalizePlate('аа 1234 вв')).toBe('AA1234BB');
    expect(normalizePlate('КА-9050-МС')).toBe('KA9050MC');
    expect(normalizePlate('ві0001хх')).toBe('BI0001XX');
  });
  it('формат і перевірка', () => {
    expect(isUaPlate('AA1234BB')).toBe(true);
    expect(prettyPlate('aa1234bb')).toBe('AA 1234 BB');
    expect(prettyPlate('T12345')).toBe('T12345');
    expect(validPlate('AA1234BB')).toBe(true);
    expect(validPlate('A1')).toBe(false);
    expect(validPlate('AA 1234')).toBe(false);
  });
});
