import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { normalizePlate } from '../lib/plate';
import { orderTitle, totals } from '../lib/money';
import type {
  Client, ClientRow, IntakeInput, KnownVehicle, Member, Order, OrderPatch, Part, PartInput, PartPatch, Payment,
  PayMethod, RegistryInfo, Settings, StoApi, Vehicle, Work, WorkInput, WorkPatch, WorkTemplate,
} from './types';

declare global {
  interface Window { ENV?: { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string } }
}

// Той самий ключ сесії, що й на основному сайті (js/auth.js) — вхід спільний
const STORAGE_KEY = 'truck-ledger.supabase.auth';

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (client) return client;
  const env = window.ENV || {};
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) throw new Error('NO_ENV');
  client = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: STORAGE_KEY },
  });
  return client;
}

// Postgres numeric приходить рядком — перетворюємо на числа тут, щоб далі не було сюрпризів
const num = (v: unknown) => (v == null ? 0 : Number(v));
const numOrNull = (v: unknown) => (v == null ? null : Number(v));

type Row = Record<string, unknown>;
const toWork = (r: Row): Work => ({ ...(r as unknown as Work), hours: num(r.hours), rate: num(r.rate), position: num(r.position) });
const toPart = (r: Row): Part => ({ ...(r as unknown as Part), qty: num(r.qty), price: num(r.price), cost: numOrNull(r.cost), position: num(r.position) });
const toPayment = (r: Row): Payment => ({ ...(r as unknown as Payment), amount: num(r.amount) });
const byPos = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

function toOrder(r: Row): Order {
  return {
    ...(r as unknown as Order),
    number: num(r.number),
    parts_discount: num(r.parts_discount),
    mileage: numOrNull(r.mileage),
    vehicle: r.vehicle as Vehicle,
    client: (r.client as Client | null) ?? null,
    works: ((r.works as Row[]) || []).map(toWork).sort(byPos),
    parts: ((r.parts as Row[]) || []).map(toPart).sort(byPos),
    payments: ((r.payments as Row[]) || []).map(toPayment).sort((a, b) => a.paid_at.localeCompare(b.paid_at)),
  };
}

const ORDER_SELECT = '*, vehicle:sto_vehicles(*), client:sto_clients(*), works:sto_order_works(*), parts:sto_order_parts(*), payments:sto_payments(*)';

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };
const clean = (s: string) => s.trim() || null;

export function createSupabaseApi(): StoApi {
  const db = () => supabase();

  const api: StoApi = {
    async me() {
      const { data } = await db().auth.getUser();
      if (!data.user) return null;
      const rows = check(await db().from('sto_members').select('user_id, name, initial, role').eq('user_id', data.user.id));
      return (rows as Member[])[0] ?? null;
    },
    async members() {
      return check(await db().from('sto_members').select('user_id, name, initial, role').order('created_at')) as Member[];
    },
    async settings(): Promise<Settings> {
      const rows = check(await db().from('sto_settings').select('rate, markup').limit(1)) as Row[];
      return rows[0] ? { rate: num(rows[0].rate), markup: num(rows[0].markup) } : { rate: 800, markup: 15 };
    },
    async boardOrders() {
      const rows = check(await db().from('sto_orders').select(ORDER_SELECT)
        .neq('status', 'cancelled')
        .or(`status.neq.done,closed_at.gte.${startOfToday()}`)
        .order('created_at', { ascending: true })) as Row[];
      return rows.map(toOrder);
    },
    async doneSince(iso) {
      const rows = check(await db().from('sto_orders').select(ORDER_SELECT).eq('status', 'done').gte('closed_at', iso)) as Row[];
      return rows.map(toOrder);
    },
    async order(id) {
      const rows = check(await db().from('sto_orders').select(ORDER_SELECT).eq('id', id).limit(1)) as Row[];
      return rows[0] ? toOrder(rows[0]) : null;
    },
    async findVehicle(plate): Promise<KnownVehicle | null> {
      const p = normalizePlate(plate);
      const rows = check(await db().from('sto_vehicles').select('*, client:sto_clients(*)').eq('plate', p).limit(1)) as Row[];
      if (!rows[0]) return null;
      const v = rows[0];
      const orders = check(await db().from('sto_orders').select('number, created_at, complaint, works:sto_order_works(name, position)')
        .eq('vehicle_id', v.id as string).neq('status', 'cancelled').order('created_at', { ascending: false })) as Row[];
      const lastRow = orders[0];
      return {
        vehicle: { ...(v as unknown as Vehicle) },
        client: (v.client as Client | null) ?? null,
        visits: orders.length,
        last: lastRow ? {
          number: num(lastRow.number),
          created_at: lastRow.created_at as string,
          title: orderTitle({ complaint: lastRow.complaint as string | null, works: ((lastRow.works as Row[]) || []).map((w) => ({ ...w, hours: 0, rate: 0 }) as unknown as Work).sort(byPos) }),
        } : null,
      };
    },
    async registryLookup(plate): Promise<RegistryInfo> {
      const { data } = await db().auth.getSession();
      const token = data.session?.access_token;
      if (!token) return { found: false, error: 'auth' };
      try {
        const r = await fetch(`/.netlify/functions/plate-lookup?plate=${encodeURIComponent(normalizePlate(plate))}`, {
          headers: { Authorization: 'Bearer ' + token },
        });
        const body = await r.json().catch(() => ({}));
        if (r.ok) return body as RegistryInfo;
        return { found: false, error: (body && body.error) || 'failed' };
      } catch {
        return { found: false, error: 'failed' };
      }
    },
    async createIntake(i: IntakeInput) {
      const plate = normalizePlate(i.plate);
      // 1) клієнт: вибраний → за телефоном → новий
      let clientId = i.client_id;
      const name = i.client_name.trim();
      const phone = i.client_phone.trim();
      if (!clientId && phone) {
        const found = check(await db().from('sto_clients').select('id').eq('phone', phone).limit(1)) as Row[];
        if (found[0]) clientId = found[0].id as string;
      }
      if (!clientId && name) {
        const [c] = check(await db().from('sto_clients').insert({ name, phone: phone || null }).select('id')) as Row[];
        clientId = c.id as string;
      } else if (clientId && (name || phone)) {
        await db().from('sto_clients').update({ ...(name ? { name } : {}), ...(phone ? { phone } : {}) }).eq('id', clientId);
      }
      // 2) машина: оновлюємо, якщо вже є, інакше створюємо
      const vehicle = {
        plate,
        client_id: clientId,
        make_model: clean(i.make_model),
        year: i.year,
        color: clean(i.color),
        kind: clean(i.kind),
        engine: clean(i.engine),
        vin: clean(i.vin),
        reg_info: clean(i.reg_info),
      };
      const [v] = check(await db().from('sto_vehicles').upsert(vehicle, { onConflict: 'plate' }).select('id')) as Row[];
      // 3) наряд
      const [o] = check(await db().from('sto_orders').insert({
        vehicle_id: v.id,
        client_id: clientId,
        master_id: i.master_id,
        complaint: clean(i.complaint),
        mileage: i.mileage,
      }).select('id')) as Row[];
      return o.id as string;
    },
    async updateOrder(id, patch: OrderPatch) {
      check(await db().from('sto_orders').update(patch).eq('id', id));
    },
    async addWork(orderId, w: WorkInput, rate) {
      check(await db().from('sto_order_works').insert({ order_id: orderId, name: w.name.trim(), hours: w.hours, rate, worker_id: w.worker_id ?? null, done: !!w.done, position: Date.now() % 2000000000 }));
    },
    async updateWork(id, patch: WorkPatch) {
      check(await db().from('sto_order_works').update(patch).eq('id', id));
    },
    async deleteWork(id) {
      check(await db().from('sto_order_works').delete().eq('id', id));
    },
    async addPart(orderId, p: PartInput) {
      check(await db().from('sto_order_parts').insert({ order_id: orderId, name: p.name.trim(), article: p.article?.trim() || null, qty: p.qty, price: p.price, cost: p.cost ?? null, source: p.source ?? 'other', position: Date.now() % 2000000000 }));
    },
    async updatePart(id, patch: PartPatch) {
      check(await db().from('sto_order_parts').update(patch).eq('id', id));
    },
    async deletePart(id) {
      check(await db().from('sto_order_parts').delete().eq('id', id));
    },
    async addPayment(orderId, amount, method: PayMethod) {
      check(await db().from('sto_payments').insert({ order_id: orderId, amount, method }));
    },
    async deletePayment(id) {
      check(await db().from('sto_payments').delete().eq('id', id));
    },
    async clients(): Promise<ClientRow[]> {
      const cs = check(await db().from('sto_clients').select('*, vehicles:sto_vehicles(id, plate, make_model)').order('name')) as Row[];
      const os = check(await db().from('sto_orders').select('client_id, status, created_at, parts_discount, works:sto_order_works(hours, rate, done), parts:sto_order_parts(qty, price, cost), payments:sto_payments(amount)')
        .neq('status', 'cancelled')) as Row[];
      return cs.map((c) => {
        const mine = os.filter((o) => o.client_id === c.id);
        let owe = 0;
        let last: string | null = null;
        for (const o of mine) {
          const t = totals({
            works: ((o.works as Row[]) || []).map((w) => ({ hours: num(w.hours), rate: num(w.rate), done: !!w.done }) as Work),
            parts: ((o.parts as Row[]) || []).map((p) => ({ qty: num(p.qty), price: num(p.price), cost: numOrNull(p.cost) }) as Part),
            payments: ((o.payments as Row[]) || []).map((p) => ({ amount: num(p.amount) }) as Payment),
            parts_discount: num(o.parts_discount),
          });
          if (o.status === 'done') owe += t.owe;
          if (!last || (o.created_at as string) > last) last = o.created_at as string;
        }
        return {
          ...(c as unknown as Client),
          vehicles: (c.vehicles as ClientRow['vehicles']) || [],
          visits: mine.length,
          owe: Math.round(owe * 100) / 100,
          last_visit: last,
          in_service: mine.some((o) => o.status !== 'done'),
        };
      });
    },
    async workTemplates(): Promise<WorkTemplate[]> {
      // Типові роботи — з ваших же нарядів: що робите найчастіше і скільки годин це зазвичай бере
      const rows = check(await db().from('sto_order_works').select('name, hours').order('created_at', { ascending: false }).limit(500)) as Row[];
      return buildTemplates(rows.map((r) => ({ name: String(r.name), hours: num(r.hours) })));
    },
    subscribe(onChange) {
      const ch = db().channel('sto-changes');
      for (const table of ['sto_orders', 'sto_order_works', 'sto_order_parts', 'sto_payments', 'sto_clients', 'sto_vehicles']) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange());
      }
      ch.subscribe();
      return () => { void db().removeChannel(ch); };
    },
    async signOut() {
      await db().auth.signOut();
    },
  };
  return api;
}

/** Найчастіші роботи з середньою кількістю годин (нульові години не рахуємо). */
export function buildTemplates(rows: { name: string; hours: number }[], limit = 8): WorkTemplate[] {
  const map = new Map<string, { name: string; sum: number; n: number; uses: number }>();
  for (const r of rows) {
    const key = r.name.trim().toLowerCase();
    if (!key) continue;
    const e = map.get(key) || { name: r.name.trim(), sum: 0, n: 0, uses: 0 };
    e.uses++;
    if (r.hours > 0) { e.sum += r.hours; e.n++; }
    map.set(key, e);
  }
  return [...map.values()]
    .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name, 'uk'))
    .slice(0, limit)
    .map((e) => ({ name: e.name, hours: e.n ? Math.round((e.sum / e.n) * 10) / 10 : 0, uses: e.uses }));
}
