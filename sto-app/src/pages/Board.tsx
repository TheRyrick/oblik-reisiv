import { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { DndContext, PointerSensor, KeyboardSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { AlertTriangle, BadgeCheck, Plus, Search } from 'lucide-react';
import { api } from '../api';
import type { Member, Order, Status } from '../api/types';
import { Avatar, Cover, Spinner } from '../components/ui';
import { useMe } from '../components/member';
import { orderTitle, totals, uah, hrs } from '../lib/money';
import { normalizePlate } from '../lib/plate';
import { daysSince, daysText, plural, STAGES, statusPatch } from '../lib/status';
import { qk, useBoard, useMembers, useMonthDone, useSave } from '../lib/queries';

// Скільки днів у роботі — вже «прострочено» (поки що одне правило для всіх)
const LATE_DAYS = 7;

function flagFor(o: Order) {
  if (o.status === 'done' || o.status === 'ready') return null;
  const d = daysSince(o.created_at);
  if (d >= LATE_DAYS) return { text: `${daysText(d)} на СТО`, color: '#ffb4aa', icon: <AlertTriangle size={14} /> };
  if (o.status === 'new' && o.approved_at) return { text: 'Кошторис погоджено', color: '#8fe0b7', icon: <BadgeCheck size={14} /> };
  return null;
}

function Card({ o, members, onOpen }: { o: Order; members: Member[]; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: o.id, data: { status: o.status } });
  const t = totals(o);
  const m = members.find((x) => x.user_id === o.master_id);
  const debt = (o.status === 'ready' || o.status === 'done') && t.paid > 0 && t.owe > 0;
  let prog;
  if (o.status === 'done') prog = <small>{t.owe > 0 ? `Борг ${uah(t.owe)}` : 'Оплачено'}</small>;
  else if (!o.works.length) prog = <small>{o.status === 'new' ? 'Чекає діагностики' : 'Робіт ще не внесено'}</small>;
  else prog = (<>
    <small>{hrs(t.doneHours)} з {hrs(t.hours)} год</small>
    <div className="bar" style={{ ['--c' as string]: o.status === 'ready' ? 'var(--st-ready)' : 'var(--st-work)' }}><i style={{ width: `${t.hours ? Math.min(100, (t.doneHours / t.hours) * 100) : 0}%` }} /></div>
  </>);
  return (
    <button ref={setNodeRef} className={'card' + (o.status === 'done' ? ' dim' : '') + (isDragging ? ' dragging' : '')}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      onClick={onOpen} {...listeners} {...attributes} aria-label={`Наряд №${o.number}, ${o.vehicle.plate}`}>
      <Cover model={o.vehicle.make_model} plate={o.vehicle.plate} flag={flagFor(o) ?? undefined} />
      <div className="card-b">
        <h3>{orderTitle(o)}</h3>
        <p className="who">{[o.vehicle.make_model, o.client?.name].filter(Boolean).join(', ') || 'Клієнта не вказано'}</p>
        <div className="card-f">
          <Avatar initial={m?.initial} partner={m?.role === 'partner'} title={m?.name} />
          <div className="prog">{prog}</div>
          {t.total > 0 && <span className={'sum num' + (debt ? ' bad' : '')} title={debt ? 'Борг клієнта' : 'Сума наряду'}>{uah(debt ? t.owe : t.total)}</span>}
        </div>
      </div>
    </button>
  );
}

function Lane({ k, title, color, orders, children }: { k: Status; title: string; color: string; orders: Order[]; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: k });
  const sum = orders.reduce((a, o) => a + totals(o).total, 0);
  return (
    <section ref={setNodeRef} className={'lane' + (isOver ? ' over' : '')} style={{ ['--c' as string]: color }} aria-label={title}>
      <div className="lane-h"><h2>{title}</h2><span className="n">{orders.length}</span><span className="s num">{orders.length ? uah(sum) : ''}</span></div>
      <div className="lane-cards">{children}</div>
    </section>
  );
}

export function Board() {
  const me = useMe();
  const nav = useNavigate();
  const board = useBoard();
  const members = useMembers();
  const month = useMonthDone();
  const [who, setWho] = useState<'all' | 'me' | 'other'>('all');
  const [q, setQ] = useState('');
  const qc = useQueryClient();
  const dragged = useRef(0);
  const move = useSave(({ id, to, from }: { id: string; to: Status; from: Status }) => api.updateOrder(id, statusPatch(to, from)));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const list = useMemo(() => {
    const all = board.data || [];
    const needle = q.trim().toLowerCase();
    const plateNeedle = normalizePlate(q);
    return all.filter((o) => {
      if (who === 'me' && o.master_id !== me.user_id) return false;
      if (who === 'other' && o.master_id === me.user_id) return false;
      if (!needle) return true;
      return (plateNeedle.length >= 2 && o.vehicle.plate.includes(plateNeedle))
        || (o.client?.name || '').toLowerCase().includes(needle)
        || (o.vehicle.make_model || '').toLowerCase().includes(needle)
        || String(o.number) === needle.replace(/^№/, '');
    });
  }, [board.data, who, q, me.user_id]);

  if (board.isLoading) return <Spinner />;
  if (board.isError) return <div className="err-box">Не вдалося завантажити наряди. Перевірте інтернет і оновіть сторінку.</div>;

  const active = (board.data || []).filter((o) => o.status !== 'done');
  const ready = active.filter((o) => o.status === 'ready').length;
  const monthSum = (month.data || []).reduce((a, o) => a + totals(o).total, 0);
  const monthName = new Date().toLocaleDateString('uk-UA', { month: 'long' });
  const others = (members.data || []).filter((m) => m.user_id !== me.user_id);

  const onDragEnd = (e: DragEndEvent) => {
    const to = e.over?.id as Status | undefined;
    const from = e.active.data.current?.status as Status | undefined;
    dragged.current = Date.now();
    if (!to || !from || to === from) return;
    const id = String(e.active.id);
    // одразу переставляємо картку, не чекаючи сервера
    qc.setQueryData<Order[]>(qk.board, (old) => old?.map((o) => (o.id === id ? { ...o, ...statusPatch(to, from) } as Order : o)));
    move.mutate({ id, to, from });
  };

  return (
    <>
      <div className="board-head">
        <div>
          <h1 className="h1">Наряди</h1>
          <p className="lead-p">
            {active.length ? <><b>{active.length} {plural(active.length, 'машина', 'машини', 'машин')}</b> на СТО{ready ? <>, <b>{ready} {plural(ready, 'чекає', 'чекають', 'чекають')} видачі</b></> : null}.</> : 'Зараз на СТО машин немає.'}
            {month.data && month.data.length ? <> За {monthName} видали {month.data.length} {plural(month.data.length, 'машину', 'машини', 'машин')} на <b>{uah(monthSum)}</b>.</> : null}
          </p>
        </div>
        <div className="board-tools">
          {others.length > 0 && (
            <div className="seg" role="group" aria-label="Чиї наряди">
              <button aria-pressed={who === 'all'} onClick={() => setWho('all')}>Усі</button>
              <button aria-pressed={who === 'me'} onClick={() => setWho('me')}><Avatar initial={me.initial} partner={me.role === 'partner'} />Мої</button>
              <button aria-pressed={who === 'other'} onClick={() => setWho('other')}><Avatar initial={others[0].initial} partner={others[0].role === 'partner'} />{others.length === 1 ? (others[0].role === 'partner' ? 'Компаньйона' : others[0].name) : 'Інших'}</button>
            </div>
          )}
          <label className="mini-search"><Search size={16} /><span className="sr">Пошук</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Номер, клієнт, №" /></label>
        </div>
      </div>

      <DndContext sensors={sensors} onDragStart={() => { dragged.current = Date.now(); }} onDragEnd={onDragEnd}>
        <div className="board">
          {STAGES.map((s) => {
            const lane = list.filter((o) => o.status === s.k);
            return (
              <Lane key={s.k} k={s.k} title={s.t} color={s.c} orders={lane}>
                {lane.map((o) => <Card key={o.id} o={o} members={members.data || []} onOpen={() => { if (Date.now() - dragged.current > 250) nav(`/order/${o.id}`); }} />)}
                {!lane.length && s.k !== 'new' && <div className="lane-empty">{q || who !== 'all' ? 'Нічого не знайшли' : 'Порожньо'}</div>}
                {s.k === 'new' && <Link className="lane-add" to="/intake"><Plus size={16} />Прийняти машину</Link>}
              </Lane>
            );
          })}
        </div>
      </DndContext>
    </>
  );
}
