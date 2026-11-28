/**
 * Демо-режим (npm run dev:mock): ті самі функції, але дані в пам'яті вкладки.
 * Потрібен для автотестів і показу без справжньої бази. У робочу збірку не потрапляє.
 */
import { normalizePlate } from '../lib/plate';
import { orderTitle, totals } from '../lib/money';
import { buildTemplates } from './supabaseApi';
import type {
  Client, ClientRow, IntakeInput, Member, Order, OrderPatch, Part, Payment, RegistryInfo, StoApi, Vehicle, Work,
} from './types';

const OWNER = '00000000-0000-4000-8000-000000000001';
const PARTNER = '00000000-0000-4000-8000-000000000002';
let seq = 1;
const id = () => `00000000-0000-4000-9000-${String(seq++).padStart(12, '0')}`;
const daysAgo = (d: number, h = 9) => { const t = new Date(); t.setDate(t.getDate() - d); t.setHours(h, 0, 0, 0); return t.toISOString(); };

interface DB {
  members: Member[];
  clients: Client[];
  vehicles: Vehicle[];
  orders: Omit<Order, 'vehicle' | 'client' | 'works' | 'parts' | 'payments'>[];
  works: Work[];
  parts: Part[];
  payments: Payment[];
}

const REGISTRY: Record<string, RegistryInfo> = {
  KA9050MC: { found: true, make_model: 'VOLVO FH 500', year: 2019, color: 'Синій', kind: 'Вантажний сідловий тягач', engine: '12 777 см³, дизельне паливо', vin: 'YV2RT40A4KB••••01', reg_info: 'Київська обл., 02.08.2022' },
  AX7001CE: { found: true, make_model: 'MERCEDES-BENZ ACTROS 1845', year: 2018, color: 'Білий', kind: 'Вантажний сідловий тягач', engine: '12 809 см³, дизельне паливо', vin: 'WDB96340310••••12', reg_info: 'Харківська обл., 11.05.2023' },
};

function seed(): DB {
  const db: DB = { members: [
    { user_id: OWNER, name: 'Власник', initial: 'В', role: 'owner' },
    { user_id: PARTNER, name: 'Компаньйон', initial: 'К', role: 'partner' },
  ], clients: [], vehicles: [], orders: [], works: [], parts: [], payments: [] };
  const client = (name: string, phone: string) => { const c: Client = { id: id(), name, phone, note: null, created_at: daysAgo(60) }; db.clients.push(c); return c; };
  const car = (c: Client, plate: string, make_model: string, year: number, color: string) => {
    const v: Vehicle = { id: id(), client_id: c.id, plate, make_model, year, color, kind: null, engine: null, vin: null, reg_info: null, created_at: daysAgo(60) };
    db.vehicles.push(v); return v;
  };
  let num = 100;
  const order = (v: Vehicle, c: Client, o: Partial<DB['orders'][number]>, works: [string, number, boolean?][], parts: [string, string, number, number, number | null, Part['source']][], pays: number[] = []) => {
    const oid = id();
    db.orders.push({ id: oid, number: num++, vehicle_id: v.id, client_id: c.id, status: 'new', master_id: OWNER, complaint: null, mileage: null, parts_discount: 0, approved_at: null, closed_at: null, created_at: daysAgo(2), updated_at: daysAgo(1), ...o });
    works.forEach(([name, hours, done], i) => db.works.push({ id: id(), order_id: oid, name, hours, rate: 800, worker_id: o.master_id ?? OWNER, done: !!done, position: i }));
    parts.forEach(([name, article, qty, price, cost, source], i) => db.parts.push({ id: id(), order_id: oid, name, article, qty, price, cost, source, position: i }));
    pays.forEach((amount) => db.payments.push({ id: id(), order_id: oid, amount, method: 'bank', paid_at: daysAgo(1) }));
  };
  const demo = client('ТОВ «Демо-Логістик»', '+380 67 000 45 12');
  const trans = client('Транс-Колія', '+380 50 000 21 07');
  const ivan = client('Іван Петренко', '+380 93 000 88 40');
  const koval = client('ФОП Коваль С.', '+380 66 000 19 03');
  const oleg = client('Олег Савчук', '+380 97 000 30 55');
  const man = car(demo, 'AA1234BB', 'MAN TGX 18.440', 2017, 'Білий');
  const daf = car(trans, 'AI9087OP', 'DAF XF 460', 2016, 'Синій');
  const tgs = car(trans, 'AA5512CT', 'MAN TGS 26.400', 2015, 'Червоний');
  const spr = car(ivan, 'KA3311HI', 'Mercedes-Benz Sprinter 316', 2018, 'Сірий');
  const mas = car(ivan, 'BC7777AK', 'Renault Master', 2019, 'Білий');
  const ren = car(koval, 'BC2040EH', 'Renault Master', 2014, 'Білий');
  const iv = car(oleg, 'KA7720MP', 'Iveco Daily', 2017, 'Зелений');
  order(man, demo, { number: 112, status: 'done', created_at: daysAgo(75), closed_at: daysAgo(74) }, [['ТО тягача', 4, true]], [['Фільтри MANN, комплект', 'MANN', 1, 6700, 5826, 'stock']], [9900]);
  num = 119;
  order(ren, koval, { status: 'parts', complaint: 'Генератор не заряджає, горить лампа акумулятора', created_at: daysAgo(8) }, [['Ремонт генератора', 2.5]], [['Регулятор напруги', 'BOSCH F 00M 145 225', 1, 1850, 1610, 'bm']]);
  order(tgs, trans, { status: 'ready', master_id: PARTNER, complaint: 'Гріється на підйомах', created_at: daysAgo(4) }, [['Заміна радіатора охолодження', 4, true]], [['Радіатор охолодження', 'NISSENS 67229', 1, 14900, 12960, 'bm'], ['Антифриз G12, 20 л', 'Fosser', 1, 2600, 2260, 'stock']], [11800]);
  order(daf, trans, { status: 'parts', master_id: PARTNER, complaint: 'Розгойдує на ямах', created_at: daysAgo(5) }, [['Заміна задніх амортизаторів', 2], ['Заміна сайлентблоків ресор', 3]], [['Амортизатор задній', 'MONROE T5193', 2, 4300, 3740, 'bm']]);
  order(iv, oleg, { status: 'ready', complaint: 'Тягне вбік при гальмуванні', created_at: daysAgo(3) }, [['Ремонт заднього супорта', 2, true], ['Прокачка гальм', 0.5, true]], [['Ремкомплект супорта', 'ERT 400412', 1, 1350, 1170, 'stock']]);
  order(man, demo, { status: 'work', complaint: 'Зчеплення «веде», пробуксовує під навантаженням', mileage: 612480, parts_discount: 5, approved_at: daysAgo(2, 10), created_at: daysAgo(2) },
    [['Діагностика зчеплення і КПП', 1, true], ['Заміна зчеплення з вижимним підшипником', 6], ['Заміна оливи двигуна і фільтра', 1.5]],
    [['Комплект зчеплення 430 мм', 'SACHS 3400 700 386', 1, 28450, 24740, 'bm'], ['Підшипник вижимний', 'SACHS 3151 000 395', 1, 3980, 3460, 'bm'], ['Олива 10W-40, 20 л', 'Shell Rimula R6 LM', 2, 4150, 3610, 'bm'], ['Фільтр оливний', 'MANN W 950/26', 2, 285, 248, 'stock']], [20000]);
  order(spr, ivan, { status: 'work', master_id: PARTNER, complaint: 'Скрипить при гальмуванні', created_at: daysAgo(1) }, [['Заміна колодок і дисків, перед', 2.5]], [['Диск гальмівний передній', 'ATE 24.0124', 2, 2450, 2130, 'stock'], ['Колодки передні', 'ATE 13.0460', 1, 1890, 1640, 'stock']]);
  order(mas, ivan, { status: 'new', complaint: 'Планове ТО-60 000', created_at: daysAgo(0, 8) }, [], []);
  // видано сьогодні
  order(mas, ivan, { status: 'done', created_at: daysAgo(2), closed_at: daysAgo(0, 11) }, [['Шиномонтаж і балансування', 2, true]], [['Вантажі балансувальні', '', 1, 2500, 2100, 'stock']], [4100]);
  return db;
}

export function createMemoryApi(): StoApi {
  const db = seed();
  const listeners = new Set<() => void>();
  const changed = () => { for (const l of listeners) setTimeout(l, 0); };
  const wait = () => new Promise((r) => setTimeout(r, 60));
  const full = (o: DB['orders'][number]): Order => ({
    ...o,
    vehicle: db.vehicles.find((v) => v.id === o.vehicle_id)!,
    client: db.clients.find((c) => c.id === o.client_id) ?? null,
    works: db.works.filter((w) => w.order_id === o.id).sort((a, b) => a.position - b.position),
    parts: db.parts.filter((p) => p.order_id === o.id).sort((a, b) => a.position - b.position),
    payments: db.payments.filter((p) => p.order_id === o.id),
  });
  const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); };

  return {
    async me() { await wait(); return db.members[0]; },
    async members() { return clone(db.members); },
    async settings() { return { rate: 800, markup: 15 }; },
    async boardOrders() {
      await wait();
      const t = today();
      return clone(db.orders.filter((o) => o.status !== 'cancelled' && (o.status !== 'done' || (o.closed_at || '') >= t)).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(full));
    },
    async doneSince(iso) { return clone(db.orders.filter((o) => o.status === 'done' && (o.closed_at || '') >= iso).map(full)); },
    async order(oid) { await wait(); const o = db.orders.find((x) => x.id === oid); return o ? clone(full(o)) : null; },
    async findVehicle(plate) {
      await wait();
      const v = db.vehicles.find((x) => x.plate === normalizePlate(plate));
      if (!v) return null;
      const os = db.orders.filter((o) => o.vehicle_id === v.id && o.status !== 'cancelled').sort((a, b) => b.created_at.localeCompare(a.created_at));
      const l = os[0];
      return clone({ vehicle: v, client: db.clients.find((c) => c.id === v.client_id) ?? null, visits: os.length,
        last: l ? { number: l.number, created_at: l.created_at, title: orderTitle({ complaint: l.complaint, works: db.works.filter((w) => w.order_id === l.id) }) } : null });
    },
    async registryLookup(plate) {
      await new Promise((r) => setTimeout(r, 500));
      return REGISTRY[normalizePlate(plate)] ?? { found: false };
    },
    async createIntake(i: IntakeInput) {
      const plate = normalizePlate(i.plate);
      let clientId = i.client_id;
      if (!clientId && i.client_phone.trim()) clientId = db.clients.find((c) => c.phone === i.client_phone.trim())?.id ?? null;
      if (!clientId && i.client_name.trim()) {
        const c: Client = { id: id(), name: i.client_name.trim(), phone: i.client_phone.trim() || null, note: null, created_at: new Date().toISOString() };
        db.clients.push(c); clientId = c.id;
      }
      const fields = { client_id: clientId, make_model: i.make_model.trim() || null, year: i.year, color: i.color.trim() || null, kind: i.kind.trim() || null, engine: i.engine.trim() || null, vin: i.vin.trim() || null, reg_info: i.reg_info.trim() || null };
      let v = db.vehicles.find((x) => x.plate === plate);
      if (v) Object.assign(v, fields);
      else { v = { id: id(), plate, created_at: new Date().toISOString(), ...fields }; db.vehicles.push(v); }
      const oid = id();
      const number = Math.max(99, ...db.orders.map((o) => o.number)) + 1;
      const now = new Date().toISOString();
      db.orders.push({ id: oid, number, vehicle_id: v.id, client_id: clientId, status: 'new', master_id: i.master_id, complaint: i.complaint.trim() || null, mileage: i.mileage, parts_discount: 0, approved_at: null, closed_at: null, created_at: now, updated_at: now });
      changed();
      return oid;
    },
    async updateOrder(oid, patch: OrderPatch) { Object.assign(db.orders.find((o) => o.id === oid)!, patch, { updated_at: new Date().toISOString() }); changed(); },
    async addWork(oid, w, rate) { db.works.push({ id: id(), order_id: oid, name: w.name.trim(), hours: w.hours, rate, worker_id: w.worker_id ?? null, done: !!w.done, position: seq }); changed(); },
    async updateWork(wid, patch) { Object.assign(db.works.find((w) => w.id === wid)!, patch); changed(); },
    async deleteWork(wid) { db.works = db.works.filter((w) => w.id !== wid); changed(); },
    async addPart(oid, p) { db.parts.push({ id: id(), order_id: oid, name: p.name.trim(), article: p.article?.trim() || null, qty: p.qty, price: p.price, cost: p.cost ?? null, source: p.source ?? 'other', position: seq }); changed(); },
    async updatePart(pid, patch) { Object.assign(db.parts.find((p) => p.id === pid)!, patch); changed(); },
    async deletePart(pid) { db.parts = db.parts.filter((p) => p.id !== pid); changed(); },
    async addPayment(oid, amount, method) { db.payments.push({ id: id(), order_id: oid, amount, method, paid_at: new Date().toISOString() }); changed(); },
    async deletePayment(pid) { db.payments = db.payments.filter((p) => p.id !== pid); changed(); },
    async clients(): Promise<ClientRow[]> {
      await wait();
      return clone(db.clients.map((c) => {
        const os = db.orders.filter((o) => o.client_id === c.id && o.status !== 'cancelled').map(full);
        return {
          ...c,
          vehicles: db.vehicles.filter((v) => v.client_id === c.id).map(({ id: vid, plate, make_model }) => ({ id: vid, plate, make_model })),
          visits: os.length,
          owe: os.filter((o) => o.status === 'done').reduce((a, o) => a + totals(o).owe, 0),
          last_visit: os.map((o) => o.created_at).sort().pop() ?? null,
          in_service: os.some((o) => o.status !== 'done'),
        };
      }).sort((a, b) => a.name.localeCompare(b.name, 'uk')));
    },
    async workTemplates() { return buildTemplates(db.works.map((w) => ({ name: w.name, hours: w.hours }))); },
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    async signOut() { /* демо */ },
  };
}
