// Серверна функція пошуку за номером: перетворення відповіді «Бази ГАІ» і захист
import { describe, expect, it } from 'vitest';
import handler, { mapRegistry, normalizePlate } from '../../netlify/functions/plate-lookup.mjs';

// приклад відповіді з документації baza-gai.com.ua/api (скорочено)
const SAMPLE = {
  digits: 'KA0007XB', vin: 'WBA7########57838', vendor: 'BMW', model: 'M760LI', model_year: 2021,
  operations: [
    { is_last: false, registered_at: '01.01.2020', color: { ua: 'Чорний' } },
    { is_last: true, registered_at: '03.04.2021', color: { slug: 'gray', ua: 'Сірий' }, address: 'м.Київ, Деснянський', displacement: 6592, kind: { ua: 'Легковий' } },
  ],
};

describe('plate-lookup', () => {
  it('відповідь реєстру → поля картки', () => {
    expect(mapRegistry(SAMPLE)).toEqual({
      found: true, make_model: 'BMW M760LI', year: 2021, color: 'Сірий', kind: 'Легковий',
      engine: '6 592 см³', vin: 'WBA7########57838', reg_info: 'м.Київ, Деснянський, 03.04.2021',
    });
  });
  it('порожня відповідь не ламається', () => {
    expect(mapRegistry({})).toMatchObject({ found: true, make_model: null, year: null, engine: null });
  });
  it('номер з кирилицею', () => {
    expect(normalizePlate('аа 1234 вв')).toBe('AA1234BB');
  });
  it('без ключів сервера — «не підключено», без входу — відмова', async () => {
    delete process.env.SUPABASE_URL;
    let r = await handler(new Request('https://x/.netlify/functions/plate-lookup?plate=AA1234BB'));
    expect(r.status).toBe(503);
    process.env.SUPABASE_URL = 'https://example.invalid';
    process.env.SUPABASE_ANON_KEY = 'anon';
    r = await handler(new Request('https://x/.netlify/functions/plate-lookup?plate=AA1234BB'));
    expect(r.status).toBe(401);
    r = await handler(new Request('https://x/.netlify/functions/plate-lookup', { method: 'POST' }));
    expect(r.status).toBe(405);
  });
});
