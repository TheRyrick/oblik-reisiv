import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { Plate, Spinner } from '../components/ui';
import { normalizePlate } from '../lib/plate';
import { uah } from '../lib/money';
import { daysSince, daysText, plural } from '../lib/status';
import { useClients } from '../lib/queries';

const initials = (name: string) => name.replace(/^(ТОВ|ФОП|ПП|ПрАТ)\s*/i, '').replace(/[«»"']/g, '').split(/[\s-]+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase() || '?';

export function Clients() {
  const q = useClients();
  const [s, setS] = useState('');
  const list = useMemo(() => {
    const needle = s.trim().toLowerCase();
    const plate = normalizePlate(s);
    const digits = s.replace(/\D/g, '');
    return (q.data || []).filter((c) => !needle
      || c.name.toLowerCase().includes(needle)
      || (digits.length >= 3 && (c.phone || '').replace(/\D/g, '').includes(digits))
      || (plate.length >= 2 && c.vehicles.some((v) => v.plate.includes(plate))));
  }, [q.data, s]);

  if (q.isLoading) return <Spinner />;
  if (q.isError) return <div className="err-box">Не вдалося завантажити клієнтів. Оновіть сторінку.</div>;
  const all = q.data || [];
  const debtors = all.filter((c) => c.owe > 0);
  const debt = debtors.reduce((a, c) => a + c.owe, 0);

  return (
    <>
      <div className="board-head">
        <div>
          <h1 className="h1">Клієнти</h1>
          <p className="lead-p">
            <b>{all.length} {plural(all.length, 'клієнт', 'клієнти', 'клієнтів')}</b>
            {debtors.length ? <>, {debtors.length} {plural(debtors.length, 'винен', 'винні', 'винні')} разом <b>{uah(debt)}</b></> : ', боргів немає'}.
          </p>
        </div>
      </div>
      <label className="search"><Search size={18} /><span className="sr">Пошук клієнта</span><input value={s} onChange={(e) => setS(e.target.value)} placeholder="Ім'я, телефон або номер авто" /></label>
      {!all.length && <div className="empty-line">Клієнти з’являться, коли приймете першу машину.</div>}
      <div className="clients">
        {list.map((c) => (
          <div className="client" key={c.id}>
            <div className="client-top"><div className="initials">{initials(c.name)}</div>
              <div style={{ minWidth: 0 }}><h3>{c.name}</h3>{c.phone && <p className="num"><a href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}>{c.phone}</a></p>}</div></div>
            {c.vehicles.length > 0 && <div className="client-cars">{c.vehicles.map((v) => <span key={v.id} title={v.make_model || ''}><Plate value={v.plate} /></span>)}</div>}
            <div className="client-foot">
              <span>{c.in_service ? 'Зараз у вас' : c.last_visit ? `Був ${daysText(daysSince(c.last_visit))}${daysSince(c.last_visit) ? ' тому' : ''}` : 'Ще не приїжджав'}{c.visits ? `, ${c.visits} ${plural(c.visits, 'наряд', 'наряди', 'нарядів')}` : ''}</span>
              {c.owe > 0 ? <b className="owe num">Винні {uah(c.owe)}</b> : <b>Без боргів</b>}
            </div>
          </div>
        ))}
      </div>
      {all.length > 0 && !list.length && <div className="empty-line">Нікого не знайшли.</div>}
    </>
  );
}
