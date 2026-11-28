import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Banknote, Check, Phone, Plus, Send, Trash2, Undo2, XCircle } from 'lucide-react';
import { api } from '../api';
import type { Member, Order, Part, PartSource, PayMethod, Status, Work } from '../api/types';
import { Avatar, Confirm, Cover, Dialog, NumberCell, Plate, Spinner, TextCell } from '../components/ui';
import { useMe } from '../components/member';
import { hrs, parseNum, priceWithMarkup, totals, uah } from '../lib/money';
import { prettyPlate } from '../lib/plate';
import { daysSince, daysText, fmtDate, fmtDateTime, STAGES, statusPatch } from '../lib/status';
import { useMembers, useOrder, useSave, useSettings, useTemplates } from '../lib/queries';

const SOURCES: Record<PartSource, string> = { bm: 'BM Parts', stock: 'Склад', other: 'Інше' };
const METHODS: Record<PayMethod, string> = { cash: 'Готівка', card: 'Картка', bank: 'На рахунок' };
const DEFAULT_TEMPLATES = ['Діагностика', 'ТО', 'Заміна колодок', 'Розвал-сходження', 'Заміна оливи і фільтрів'];

/** Текст кошторису для Viber (клієнт бачить, за що платить). */
function estimateText(o: Order) {
  const t = totals(o);
  const lines = [
    `Кошторис, наряд №${o.number}`,
    `${o.vehicle.make_model || ''} ${prettyPlate(o.vehicle.plate)}`.trim(),
    '',
    ...o.works.map((w) => `• ${w.name}: ${hrs(w.hours)} год, ${uah(w.hours * w.rate)}`),
    ...o.parts.map((p) => `• ${p.name}${p.qty !== 1 ? ` × ${hrs(p.qty)}` : ''}: ${uah(p.qty * p.price)}`),
    '',
    t.discount ? `Знижка на запчастини: −${uah(t.discount)}` : '',
    `Разом: ${uah(t.total)}`,
    t.paid ? `Оплачено: ${uah(t.paid)}, до сплати: ${uah(t.owe)}` : '',
  ];
  return lines.filter((l, i, a) => l || (a[i - 1] && i < a.length - 1)).join('\n');
}

export function OrderPage() {
  const { id = '' } = useParams();
  const q = useOrder(id);
  if (q.isLoading) return <Spinner />;
  if (q.isError) return <div className="err-box">Не вдалося завантажити наряд. Перевірте інтернет і оновіть сторінку.</div>;
  if (!q.data) return <div className="err-box">Такого наряду немає. <Link to="/" className="back">До нарядів</Link></div>;
  return <OrderView o={q.data} />;
}

function OrderView({ o }: { o: Order }) {
  const me = useMe();
  const members = useMembers().data || [];
  const settings = useSettings().data || { rate: 800, markup: 15 };
  const t = totals(o);
  const save = useSave((patch: Parameters<typeof api.updateOrder>[1]) => api.updateOrder(o.id, patch), o.id);
  const [ask, setAsk] = useState<null | { to: Status }>(null);
  const [cancelAsk, setCancelAsk] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [partOpen, setPartOpen] = useState(false);

  const setStatus = (to: Status) => {
    if (to === o.status) return;
    if (to === 'done' && t.owe > 0) { setAsk({ to }); return; }
    save.mutate(statusPatch(to, o.status));
  };
  const si = STAGES.findIndex((s) => s.k === o.status);
  const cancelled = o.status === 'cancelled';
  const phone = o.client?.phone?.replace(/[^\d+]/g, '');
  const viber = `viber://forward?text=${encodeURIComponent(estimateText(o))}`;

  return (
    <>
      <div className="o-top">
        <Link className="back" to="/"><ArrowLeft size={17} />Наряди</Link>
        <span className="o-no">Наряд №{o.number}</span>
        <div className="steps" role="group" aria-label="Етап ремонту">
          {STAGES.map((s, i) => (
            <button key={s.k} className={'step' + (i < si ? ' done' : '') + (i === si ? ' now' : '')} aria-current={i === si ? 'step' : undefined}
              disabled={cancelled || save.isPending} onClick={() => setStatus(s.k)}><i />{s.short}</button>
          ))}
        </div>
      </div>
      {cancelled && <p className="cancelled-note">Наряд скасовано. <button className="back" style={{ display: 'inline-flex' }} onClick={() => save.mutate({ status: 'new' })}><Undo2 size={15} />Відновити</button></p>}

      <section className="o-hero">
        <div className="o-cover"><Cover model={o.vehicle.make_model} /></div>
        <div className="o-info">
          <Plate value={o.vehicle.plate} lg />
          <h1>{o.vehicle.make_model || 'Марку не вказано'}</h1>
          <div className="o-client">{o.client?.name || 'Клієнта не вказано'}{o.client?.phone ? <>, <a href={`tel:${phone}`}>{o.client.phone}</a></> : null}</div>
          <div className="o-meta">
            {o.vehicle.year ? <span>Рік <b>{o.vehicle.year}</b></span> : null}
            {o.vehicle.color ? <span>Колір <b>{o.vehicle.color}</b></span> : null}
            {o.mileage != null ? <span>Пробіг <b>{o.mileage.toLocaleString('uk-UA')} км</b></span> : null}
            {o.vehicle.vin ? <span>VIN <b>{o.vehicle.vin}</b></span> : null}
            <span>Прийнято <b>{fmtDate(o.created_at)}</b>{o.status !== 'done' && !cancelled ? ` (${daysText(daysSince(o.created_at))})` : ''}</span>
          </div>
          {o.complaint && <p className="o-quote">{o.complaint}</p>}
          {o.approved_at ? (
            <div className="approved"><BadgeCheck size={18} />Клієнт погодив кошторис {fmtDateTime(o.approved_at)}<button onClick={() => save.mutate({ approved_at: null })}>скасувати</button></div>
          ) : (
            <button className="btn btn-ghost" style={{ justifySelf: 'start', width: 'max-content' }} onClick={() => save.mutate({ approved_at: new Date().toISOString() })}><BadgeCheck size={17} />Клієнт погодив кошторис</button>
          )}
          <div className="o-actions">
            {phone && <a className="btn btn-ghost" href={`tel:${phone}`}><Phone size={17} />Подзвонити</a>}
            <a className="btn btn-ghost" href={viber}><Send size={17} />Кошторис у Viber</a>
          </div>
        </div>
      </section>

      <div className="o-grid">
        <div>
          <Works o={o} members={members} rate={settings.rate} meId={me.user_id} />
          <Parts o={o} onAdd={() => setPartOpen(true)} />
        </div>

        <aside className="block pay" aria-label="Оплата">
          <div className="pay-k">До сплати</div>
          <div className="pay-big num">{uah(t.total)}</div>
          <div className="pay-rows num">
            <div><span>Роботи, {hrs(t.hours)} год</span><span>{uah(t.work)}</span></div>
            <div><span>Запчастини</span><span>{uah(t.parts)}</span></div>
            <div className={t.discount ? 'disc' : ''}>
              <span className="disc-in" title="Знижка на запчастини">Знижка
                <NumberCell value={o.parts_discount} max={100} label="Знижка на запчастини, %" onCommit={(v) => save.mutate({ parts_discount: v })} />%</span>
              <span>{t.discount ? '−' + uah(t.discount) : '—'}</span>
            </div>
          </div>
          <div className="paybar"><i style={{ width: `${t.total ? Math.min(100, (t.paid / t.total) * 100) : 0}%` }} /></div>
          <div className="pay-split num">
            <span>Оплачено {uah(t.paid)}</span>
            {t.owe > 0 ? <span className="owe">Винні {uah(t.owe)}</span> : t.over > 0 ? <span className="ok">Переплата {uah(t.over)}</span> : <span className="ok">{t.total ? 'Усе сплачено' : ''}</span>}
          </div>
          {o.payments.length > 0 && <Payments o={o} />}
          <div className="earn"><span>Ваш заробіток: роботи і націнка</span><b className="num">{uah(t.earn)}</b></div>
          {o.status !== 'done' && !cancelled && <button className="btn btn-primary" onClick={() => setStatus('done')}><Check size={17} />Видати машину</button>}
          <button className="btn btn-ghost" onClick={() => setPayOpen(true)} disabled={cancelled}><Banknote size={17} />Прийняти оплату</button>
          {!cancelled && o.status !== 'done' && <button className="btn btn-ghost" style={{ color: 'var(--muted)' }} onClick={() => setCancelAsk(true)}><XCircle size={17} />Скасувати наряд</button>}
        </aside>
      </div>

      <Confirm open={!!ask} onOpenChange={(v) => !v && setAsk(null)} title={`Клієнт винен ${uah(t.owe)}`}
        desc="Машину видаємо в борг? Борг залишиться в картці клієнта." yes="Видати в борг"
        onYes={() => ask && save.mutate(statusPatch(ask.to, o.status))} />
      <Confirm open={cancelAsk} onOpenChange={setCancelAsk} title={`Скасувати наряд №${o.number}?`}
        desc="Наряд зникне з дошки. Його можна буде відновити." yes="Скасувати наряд" danger
        onYes={() => save.mutate({ status: 'cancelled' })} />
      <PayDialog open={payOpen} onOpenChange={setPayOpen} o={o} suggested={t.owe} />
      <PartDialog open={partOpen} onOpenChange={setPartOpen} o={o} markup={settings.markup} />
    </>
  );
}

// ---------- Роботи ----------
function Works({ o, members, rate, meId }: { o: Order; members: Member[]; rate: number; meId: string }) {
  const tpl = useTemplates().data || [];
  const add = useSave((w: { name: string; hours: number }) => api.addWork(o.id, { ...w, worker_id: o.master_id ?? meId }, rate), o.id);
  const upd = useSave(({ id, patch }: { id: string; patch: Parameters<typeof api.updateWork>[1] }) => api.updateWork(id, patch), o.id);
  const del = useSave((id: string) => api.deleteWork(id), o.id);
  const [name, setName] = useState('');
  const [hours, setHours] = useState('');
  const t = totals(o);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    const h = hours.trim() ? parseNum(hours) : 0;
    if (!n || h == null || h < 0 || h > 500) return;
    add.mutate({ name: n, hours: h }, { onSuccess: () => { setName(''); setHours(''); } });
  };
  const nextWorker = (w: Work) => {
    if (!members.length) return;
    const i = members.findIndex((m) => m.user_id === w.worker_id);
    upd.mutate({ id: w.id, patch: { worker_id: members[(i + 1) % members.length].user_id } });
  };
  // Типові — найчастіші роботи з ваших нарядів (крім тих, що вже є в цьому наряді)
  const have = new Set(o.works.map((w) => w.name.trim().toLowerCase()));
  const chips = (tpl.length ? tpl : DEFAULT_TEMPLATES.map((n) => ({ name: n, hours: 0, uses: 0 })))
    .filter((c) => !have.has(c.name.trim().toLowerCase())).slice(0, 6);

  return (
    <section className="block">
      <div className="block-h"><h2>Роботи</h2><span>{uah(rate)} за нормогодину</span></div>
      {!o.works.length && <div className="empty-line">Робіт ще немає. Додайте нижче або виберіть типову.</div>}
      {o.works.map((w) => {
        const m = members.find((x) => x.user_id === w.worker_id);
        return (
          <div className="line" key={w.id}>
            <div className="l-main">
              <div className="l-name">
                <button className="worker" onClick={() => nextWorker(w)} title={`Виконує: ${m?.name || 'не призначено'} (натисніть, щоб змінити)`}><Avatar initial={m?.initial} partner={m?.role === 'partner'} /></button>
                <TextCell value={w.name} label="Назва роботи" onCommit={(v) => upd.mutate({ id: w.id, patch: { name: v } })} />
              </div>
              <div className="l-tags">
                <button className={'pill ' + (w.done ? 'ok' : 'todo')} onClick={() => upd.mutate({ id: w.id, patch: { done: !w.done } })}>
                  {w.done ? <><Check size={13} />Зроблено</> : 'Позначити зробленою'}
                </button>
              </div>
            </div>
            <span className="unit"><NumberCell value={w.hours} max={500} label={`Нормогодини: ${w.name}`} onCommit={(v) => upd.mutate({ id: w.id, patch: { hours: v } })} />год</span>
            <div className="l-sum num">{uah(w.hours * w.rate)}</div>
            <button className="icon-btn danger" aria-label={`Видалити роботу ${w.name}`} onClick={() => del.mutate(w.id)}><Trash2 size={16} /></button>
          </div>
        );
      })}
      {o.works.length > 0 && <div className="total-line"><span>Разом {hrs(t.hours)} год</span><b className="num">{uah(t.work)}</b></div>}
      <form className="add-work" onSubmit={submit}>
        <label className="field"><span className="sr">Нова робота</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Нова робота, наприклад «Заміна зчеплення»" maxLength={300} /></label>
        <label className="field"><span className="sr">Нормогодини</span><input value={hours} onChange={(e) => setHours(e.target.value)} placeholder="год" inputMode="decimal" /></label>
        <button className="btn btn-ghost" disabled={!name.trim() || add.isPending}><Plus size={17} />Додати</button>
      </form>
      {chips.length > 0 && (
        <div className="templates">
          <span>Типові роботи:</span>
          {chips.map((c) => (
            <button key={c.name} className="tpl" disabled={add.isPending} onClick={() => add.mutate({ name: c.name, hours: c.hours })}
              title={c.uses ? `Робили ${c.uses} раз(и), в середньому ${hrs(c.hours)} год` : 'Додати'}>
              {c.name}{c.hours ? <small> · {hrs(c.hours)} год</small> : null}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

// ---------- Запчастини ----------
function Parts({ o, onAdd }: { o: Order; onAdd: () => void }) {
  const upd = useSave(({ id, patch }: { id: string; patch: Parameters<typeof api.updatePart>[1] }) => api.updatePart(id, patch), o.id);
  const del = useSave((id: string) => api.deletePart(id), o.id);
  const t = totals(o);
  const order: PartSource[] = ['bm', 'stock', 'other'];
  return (
    <section className="block">
      <div className="block-h"><h2>Запчастини</h2><span>ціни для клієнта</span></div>
      {!o.parts.length && <div className="empty-line">Запчастин ще немає.</div>}
      {o.parts.map((p: Part) => (
        <div className="line" key={p.id}>
          <div className="l-main">
            <div className="l-name">
              <button className={'pill ' + p.source} title="Звідки (натисніть, щоб змінити)" onClick={() => upd.mutate({ id: p.id, patch: { source: order[(order.indexOf(p.source) + 1) % order.length] } })}>{SOURCES[p.source]}</button>
              <TextCell value={p.name} label="Назва запчастини" onCommit={(v) => upd.mutate({ id: p.id, patch: { name: v } })} />
            </div>
            <div className="l-sub">{[p.article, p.cost != null ? `закупівля ${uah(p.cost)}` : ''].filter(Boolean).join(', ')}</div>
          </div>
          <span className="unit"><NumberCell value={p.qty} min={0.01} max={100000} label={`Кількість: ${p.name}`} onCommit={(v) => upd.mutate({ id: p.id, patch: { qty: v } })} />×</span>
          <span className="unit"><NumberCell className="cell n price" value={p.price} max={1e8} label={`Ціна: ${p.name}`} onCommit={(v) => upd.mutate({ id: p.id, patch: { price: v } })} /></span>
          <button className="icon-btn danger" aria-label={`Видалити запчастину ${p.name}`} onClick={() => del.mutate(p.id)}><Trash2 size={16} /></button>
        </div>
      ))}
      {o.parts.length > 0 && <div className="total-line"><span>Разом запчастини</span><b className="num">{uah(t.parts)}</b></div>}
      <div className="add-row">
        <button className="btn btn-ghost" onClick={onAdd}><Plus size={17} />Додати запчастину</button>
      </div>
    </section>
  );
}

function PartDialog({ open, onOpenChange, o, markup }: { open: boolean; onOpenChange: (v: boolean) => void; o: Order; markup: number }) {
  const add = useSave((p: Parameters<typeof api.addPart>[1]) => api.addPart(o.id, p), o.id);
  const [f, setF] = useState({ name: '', article: '', qty: '1', cost: '', price: '', source: 'bm' as PartSource });
  const [priceTouched, setPriceTouched] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f, v: string) => setF((x) => {
    const n = { ...x, [k]: v };
    if (k === 'cost' && !priceTouched) { const c = parseNum(v); n.price = c != null && c >= 0 ? String(priceWithMarkup(c, markup)) : ''; }
    return n;
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const qty = parseNum(f.qty), price = parseNum(f.price), cost = f.cost.trim() ? parseNum(f.cost) : null;
    if (!f.name.trim()) return setErr('Вкажіть назву');
    if (qty == null || qty <= 0) return setErr('Кількість має бути більше нуля');
    if (price == null || price < 0) return setErr('Вкажіть ціну для клієнта');
    if (f.cost.trim() && (cost == null || cost < 0)) return setErr('Перевірте закупівельну ціну');
    add.mutate({ name: f.name, article: f.article, qty, price, cost, source: f.source }, {
      onSuccess: () => { onOpenChange(false); setF({ name: '', article: '', qty: '1', cost: '', price: '', source: 'bm' }); setPriceTouched(false); setErr(''); },
    });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Додати запчастину" desc={`Ціна для клієнта рахується з закупівлі + ${hrs(markup)}% націнки. Можна змінити вручну.`}>
      <form onSubmit={submit}>
        <label className="field"><span>Назва</span><input value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={300} autoFocus /></label>
        <div className="grid2">
          <label className="field"><span>Артикул</span><input value={f.article} onChange={(e) => set('article', e.target.value)} maxLength={80} /></label>
          <label className="field"><span>Кількість</span><input value={f.qty} onChange={(e) => set('qty', e.target.value)} inputMode="decimal" /></label>
          <label className="field"><span>Закупівля за 1 шт, ₴</span><input value={f.cost} onChange={(e) => set('cost', e.target.value)} inputMode="decimal" /></label>
          <label className="field"><span>Клієнту за 1 шт, ₴</span><input value={f.price} onChange={(e) => { setPriceTouched(true); set('price', e.target.value); }} inputMode="decimal" /></label>
        </div>
        <div className="field"><span>Звідки</span>
          <div className="seg" role="group" aria-label="Звідки запчастина" style={{ width: 'max-content' }}>
            {(Object.keys(SOURCES) as PartSource[]).map((s) => <button type="button" key={s} aria-pressed={f.source === s} onClick={() => set('source', s)}>{SOURCES[s]}</button>)}
          </div>
        </div>
        {err && <div className="form-err" role="alert">{err}</div>}
        <div className="dlg-actions">
          <button type="button" className="btn btn-ghost" onClick={() => onOpenChange(false)}>Скасувати</button>
          <button className="btn btn-primary" disabled={add.isPending}><Plus size={17} />Додати</button>
        </div>
      </form>
    </Dialog>
  );
}

// ---------- Оплати ----------
function Payments({ o }: { o: Order }) {
  const del = useSave((id: string) => api.deletePayment(id), o.id);
  const [ask, setAsk] = useState<string | null>(null);
  return (
    <div className="payments">
      {o.payments.map((p) => (
        <div key={p.id}><span>{fmtDate(p.paid_at)}, {METHODS[p.method].toLowerCase()}</span><b className="num">{uah(p.amount)}</b>
          <button className="icon-btn danger" style={{ width: 28, height: 28 }} aria-label="Видалити оплату" onClick={() => setAsk(p.id)}><Trash2 size={14} /></button></div>
      ))}
      <Confirm open={!!ask} onOpenChange={(v) => !v && setAsk(null)} title="Видалити оплату?" desc="Якщо внесли помилково. Сума боргу перерахується." yes="Видалити" danger onYes={() => ask && del.mutate(ask)} />
    </div>
  );
}

function PayDialog({ open, onOpenChange, o, suggested }: { open: boolean; onOpenChange: (v: boolean) => void; o: Order; suggested: number }) {
  const add = useSave(({ amount, method }: { amount: number; method: PayMethod }) => api.addPayment(o.id, amount, method), o.id);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [err, setErr] = useState('');
  useEffect(() => { if (open) { setAmount(suggested > 0 ? String(suggested) : ''); setErr(''); } }, [open, suggested]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const a = parseNum(amount);
    if (a == null || a === 0 || Math.abs(a) > 1e8) return setErr('Вкажіть суму (повернення — з мінусом)');
    add.mutate({ amount: Math.round(a * 100) / 100, method }, { onSuccess: () => { onOpenChange(false); setAmount(''); setErr(''); } });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Прийняти оплату"
      desc={suggested > 0 ? `Клієнт винен ${uah(suggested)}. Можна внести частину (аванс).` : 'Наряд уже оплачено. Можна внести аванс або повернення (з мінусом).'}>
      <form onSubmit={submit}>
        <label className="field"><span>Сума, ₴</span><input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" autoFocus /></label>
        <div className="field"><span>Як платить</span>
          <div className="seg" role="group" aria-label="Спосіб оплати" style={{ width: 'max-content', maxWidth: '100%' }}>
            {(Object.keys(METHODS) as PayMethod[]).map((m) => <button type="button" key={m} aria-pressed={method === m} onClick={() => setMethod(m)}>{METHODS[m]}</button>)}
          </div>
        </div>
        {err && <div className="form-err" role="alert">{err}</div>}
        <div className="dlg-actions">
          <button type="button" className="btn btn-ghost" onClick={() => onOpenChange(false)}>Скасувати</button>
          <button className="btn btn-primary" disabled={add.isPending}><Banknote size={17} />Зберегти оплату</button>
        </div>
      </form>
    </Dialog>
  );
}

