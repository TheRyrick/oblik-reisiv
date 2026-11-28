/**
 * Перевірка схеми СТО (supabase/sto.sql) на справжньому Postgres (PGlite у пам'яті):
 * хто що бачить і що може змінити. Імітуємо Supabase: ролі anon/authenticated і auth.uid().
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const SQL = readFileSync(fileURLToPath(new URL('../../supabase/sto.sql', import.meta.url)), 'utf8');
const OWNER = '11111111-1111-4111-8111-111111111111';
const PARTNER = '22222222-2222-4222-8222-222222222222';
const STRANGER = '33333333-3333-4333-8333-333333333333';

let db: PGlite;

async function as<T = Record<string, unknown>>(who: string | 'anon', sql: string, params: unknown[] = []) {
  await db.exec('reset role');
  if (who === 'anon') {
    await db.exec(`select set_config('request.jwt.claim.sub', '', false); set role anon;`);
  } else {
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [who]);
    await db.exec('set role authenticated');
  }
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec('reset role');
  }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    insert into auth.users values
      ('${OWNER}', 'owner@test'), ('${PARTNER}', 'partner@test'), ('${STRANGER}', 'stranger@test');
  `);
  await db.exec(SQL);
  await db.exec(SQL); // повторний запуск не ламає
  await db.exec(`
    insert into public.sto_members (user_id, name, initial, role) values
      ('${OWNER}', 'Власник', 'В', 'owner'), ('${PARTNER}', 'Компаньйон', 'К', 'partner');
  `);
});

describe('схема СТО і доступ (RLS)', () => {
  let orderId = '';

  it('власник створює клієнта, машину, наряд, роботу, запчастину й оплату', async () => {
    const [c] = await as<{ id: string }>(OWNER, `insert into public.sto_clients (name, phone) values ('ТОВ Тест', '+380670000000') returning id`);
    const [v] = await as<{ id: string }>(OWNER, `insert into public.sto_vehicles (client_id, plate, make_model, year) values ($1, 'AA1234BB', 'MAN TGX', 2017) returning id`, [c.id]);
    const [o] = await as<{ id: string; number: string; status: string; created_by: string }>(OWNER,
      `insert into public.sto_orders (vehicle_id, client_id, master_id, complaint) values ($1, $2, $3, 'Зчеплення') returning id, number, status, created_by`, [v.id, c.id, OWNER]);
    expect(Number(o.number)).toBe(100);
    expect(o.status).toBe('new');
    expect(o.created_by).toBe(OWNER);
    orderId = o.id;
    await as(OWNER, `insert into public.sto_order_works (order_id, name, hours, rate) values ($1, 'Заміна зчеплення', 6, 800)`, [orderId]);
    await as(OWNER, `insert into public.sto_order_parts (order_id, name, qty, price, cost, source) values ($1, 'Комплект зчеплення', 1, 28450, 24740, 'bm')`, [orderId]);
    await as(OWNER, `insert into public.sto_payments (order_id, amount) values ($1, 20000)`, [orderId]);
  });

  it('компаньйон бачить і змінює той самий наряд', async () => {
    const rows = await as<{ status: string }>(PARTNER, `select status from public.sto_orders where id = $1`, [orderId]);
    expect(rows).toHaveLength(1);
    await as(PARTNER, `update public.sto_orders set status = 'work' where id = $1`, [orderId]);
    const works = await as(PARTNER, `select * from public.sto_order_works where order_id = $1`, [orderId]);
    expect(works).toHaveLength(1);
  });

  it('чужий акаунт не бачить нічого і нічого не може записати', async () => {
    for (const t of ['sto_members', 'sto_settings', 'sto_clients', 'sto_vehicles', 'sto_orders', 'sto_order_works', 'sto_order_parts', 'sto_payments']) {
      expect(await as(STRANGER, `select * from public.${t}`), t).toHaveLength(0);
    }
    await expect(as(STRANGER, `insert into public.sto_clients (name) values ('Хакер')`)).rejects.toThrow(/row-level security/);
    const upd = await as(STRANGER, `update public.sto_orders set status = 'done' where id = $1 returning id`, [orderId]);
    expect(upd).toHaveLength(0);
    const del = await as(STRANGER, `delete from public.sto_payments returning id`);
    expect(del).toHaveLength(0);
  });

  it('без входу (anon) доступу немає взагалі', async () => {
    await expect(as('anon', `select * from public.sto_orders`)).rejects.toThrow(/permission denied/);
    await expect(as('anon', `select * from public.sto_clients`)).rejects.toThrow(/permission denied/);
  });

  it('учасники не можуть самі себе додати чи підвищити роль', async () => {
    await expect(as(STRANGER, `insert into public.sto_members (user_id, name, initial) values ($1, 'Я', 'Я')`, [STRANGER])).rejects.toThrow(/permission denied/);
    await expect(as(PARTNER, `update public.sto_members set role = 'owner' where user_id = $1`, [PARTNER])).rejects.toThrow(/permission denied/);
  });

  it('база відкидає криві дані', async () => {
    await expect(as(OWNER, `insert into public.sto_vehicles (plate) values ('aa 12')`)).rejects.toThrow(/check/);
    await expect(as(OWNER, `update public.sto_orders set status = 'хз' where id = $1`, [orderId])).rejects.toThrow(/check/);
    await expect(as(OWNER, `insert into public.sto_order_works (order_id, name, hours, rate) values ($1, 'x', -1, 800)`, [orderId])).rejects.toThrow(/check/);
    await expect(as(OWNER, `insert into public.sto_payments (order_id, amount) values ($1, 0)`, [orderId])).rejects.toThrow(/check/);
    await expect(as(OWNER, `insert into public.sto_vehicles (plate) values ('AA1234BB')`)).rejects.toThrow(/unique|duplicate/);
  });

  it('налаштування: є рядок за замовчуванням, новий створити не можна', async () => {
    const [s] = await as<{ rate: string; markup: string }>(OWNER, `select rate, markup from public.sto_settings`);
    expect(Number(s.rate)).toBe(800);
    expect(Number(s.markup)).toBe(15);
    await expect(as(OWNER, `insert into public.sto_settings (id) values (2)`)).rejects.toThrow(/permission denied/);
  });

  it('видалення наряду забирає його роботи, запчастини й оплати', async () => {
    await as(OWNER, `delete from public.sto_orders where id = $1`, [orderId]);
    for (const t of ['sto_order_works', 'sto_order_parts', 'sto_payments']) {
      expect(await as(OWNER, `select * from public.${t} where order_id = $1`, [orderId]), t).toHaveLength(0);
    }
  });
});
