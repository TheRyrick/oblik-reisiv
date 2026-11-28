/*
 * СТО: дані про машину за держномером (відкритий реєстр МВС через API «База ГАІ»).
 * Ключ BAZA_GAI_API_KEY — лише в змінних Netlify, у браузер не потрапляє.
 * Відповідає тільки учасникам СТО (перевіряємо сесію Supabase і таблицю sto_members).
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const env = (k) => (process.env[k] || '').trim();

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

// Кирилиця, схожа на латиницю (так пишуть номери з української розкладки) → латиниця
const LOOKALIKE = { А: 'A', В: 'B', С: 'C', Е: 'E', Н: 'H', І: 'I', К: 'K', М: 'M', О: 'O', Р: 'P', Т: 'T', Х: 'X' };
export function normalizePlate(v) {
  return String(v || '').toUpperCase().replace(/[АВСЕНІКМОРТХ]/g, (c) => LOOKALIKE[c]).replace(/[^A-Z0-9]/g, '');
}

const clip = (v, n) => (v == null || v === '' ? null : String(v).slice(0, n));

/** Відповідь «Бази ГАІ» → поля картки машини. */
export function mapRegistry(d) {
  const ops = Array.isArray(d.operations) ? d.operations : [];
  const op = ops.find((o) => o && o.is_last) || ops[0] || {};
  const make = [d.vendor || op.vendor, d.model || op.model].filter(Boolean).join(' ').trim();
  const year = Number(d.model_year || op.model_year) || null;
  const disp = Number(op.displacement) || 0;
  const fuel = op.fuel && (op.fuel.ua || op.fuel.ru);
  const engine = [disp ? `${String(disp).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} см³` : '', fuel ? String(fuel).toLowerCase() : ''].filter(Boolean).join(', ');
  const color = op.color && (op.color.ua || op.color.ru);
  const kind = op.kind && (op.kind.ua || op.kind.ru);
  return {
    found: true,
    make_model: clip(make, 120),
    year: year && year >= 1950 && year <= 2100 ? year : null,
    color: clip(color ? color.charAt(0).toUpperCase() + color.slice(1).toLowerCase() : null, 40),
    kind: clip(kind ? kind.charAt(0).toUpperCase() + kind.slice(1).toLowerCase() : null, 80),
    engine: clip(engine, 120),
    vin: clip(d.vin, 24),
    reg_info: clip([op.address, op.registered_at].filter(Boolean).join(', '), 300),
  };
}

async function verifyMember(req) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token || token.length > 4096) return 401;
  const base = env('SUPABASE_URL');
  const headers = { apikey: env('SUPABASE_ANON_KEY'), Authorization: 'Bearer ' + token };
  const u = await fetch(`${base}/auth/v1/user`, { headers, signal: AbortSignal.timeout(8000) });
  if (!u.ok) return 401;
  const user = await u.json().catch(() => null);
  if (!user || !UUID.test(user.id || '')) return 401;
  // RLS віддасть рядок лише учаснику СТО
  const m = await fetch(`${base}/rest/v1/sto_members?select=user_id&user_id=eq.${user.id}`, { headers, signal: AbortSignal.timeout(8000) });
  if (!m.ok) return 403;
  const rows = await m.json().catch(() => []);
  return Array.isArray(rows) && rows.length === 1 ? 200 : 403;
}

export default async (req) => {
  if (req.method !== 'GET') return json(405, { error: 'method' });
  if (!env('SUPABASE_URL') || !env('SUPABASE_ANON_KEY')) return json(503, { error: 'not_configured' });
  try {
    const access = await verifyMember(req);
    if (access === 401) return json(401, { error: 'auth' });
    if (access !== 200) return json(403, { error: 'forbidden' });
    const key = env('BAZA_GAI_API_KEY');
    if (!key) return json(503, { error: 'not_configured' });
    const plate = normalizePlate(new URL(req.url).searchParams.get('plate'));
    if (!/^[A-Z0-9]{4,10}$/.test(plate)) return json(400, { error: 'plate' });
    const r = await fetch(`https://baza-gai.com.ua/nomer/${plate}`, {
      headers: { Accept: 'application/json', 'X-Api-Key': key },
      signal: AbortSignal.timeout(8000),
    });
    if (r.status === 404) return json(200, { found: false });
    if (!r.ok) {
      console.warn('plate-lookup upstream', r.status);
      return json(502, { error: r.status === 429 ? 'limit' : 'failed' });
    }
    const data = await r.json().catch(() => null);
    if (!data || typeof data !== 'object') return json(502, { error: 'failed' });
    return json(200, mapRegistry(data));
  } catch (err) {
    console.error('plate-lookup', err && err.message);
    return json(502, { error: 'failed' });
  }
};
