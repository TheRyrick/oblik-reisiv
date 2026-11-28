import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { BadgeCheck, ClipboardCheck, History, SearchX } from 'lucide-react';
import { api } from '../api';
import type { KnownVehicle, RegistryInfo } from '../api/types';
import { Cover, Avatar } from '../components/ui';
import { useMe } from '../components/member';
import { normalizePlate, prettyPlate, validPlate } from '../lib/plate';
import { parseNum } from '../lib/money';
import { fmtDate, plural } from '../lib/status';
import { useMembers, useSave } from '../lib/queries';

const optNum = (min: number, max: number, msg: string) => z.string().trim().refine((v) => {
  if (!v) return true;
  const n = parseNum(v);
  return n != null && Number.isInteger(n) && n >= min && n <= max;
}, msg);

const schema = z.object({
  plate: z.string().refine((v) => validPlate(normalizePlate(v)), 'Номер: 3–12 літер і цифр'),
  make_model: z.string().trim().max(120, 'Задовго'),
  year: optNum(1950, 2100, 'Рік від 1950 до 2100'),
  color: z.string().trim().max(40, 'Задовго'),
  kind: z.string().trim().max(80, 'Задовго'),
  engine: z.string().trim().max(120, 'Задовго'),
  vin: z.string().trim().max(24, 'VIN задовгий'),
  reg_info: z.string().max(300),
  client_name: z.string().trim().min(1, 'Вкажіть клієнта').max(200, 'Задовго'),
  client_phone: z.string().trim().max(40, 'Задовго').refine((v) => !v || /^[+\d][\d\s()-]{6,}$/.test(v), 'Перевірте телефон'),
  mileage: optNum(0, 9_999_999, 'Пробіг — ціле число км'),
  master_id: z.string(),
  complaint: z.string().trim().max(2000, 'Задовго'),
});
type Form = z.infer<typeof schema>;

type Look =
  | { s: 'idle' }
  | { s: 'busy' }
  | { s: 'known'; k: KnownVehicle }
  | { s: 'registry'; r: RegistryInfo }
  | { s: 'notfound' }
  | { s: 'off'; why: string };

export function Intake() {
  const me = useMe();
  const nav = useNavigate();
  const members = useMembers();
  const [look, setLook] = useState<Look>({ s: 'idle' });
  const [clientId, setClientId] = useState<string | null>(null);
  const [formErr, setFormErr] = useState('');
  const reqId = useRef(0);
  // клієнт, якого ми самі підставили зі знайомої машини (а не вписав користувач)
  const autoClient = useRef(false);
  const { register, handleSubmit, setValue, watch, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { plate: '', make_model: '', year: '', color: '', kind: '', engine: '', vin: '', reg_info: '', client_name: '', client_phone: '', mileage: '', master_id: me.user_id, complaint: '' },
  });
  const create = useSave((input: Parameters<typeof api.createIntake>[0]) => api.createIntake(input));

  const plate = watch('plate');
  // шукаємо за «чистим» номером: пробіли й кирилиця не запускають пошук заново
  const plateKey = normalizePlate(plate);
  const makeModel = watch('make_model');
  const masterId = watch('master_id');

  // Номер набрали — шукаємо: спершу у ваших машинах, потім у реєстрі МВС
  useEffect(() => {
    const p = plateKey;
    if (p.length < 6 || !validPlate(p)) { setLook({ s: 'idle' }); return; }
    const my = ++reqId.current;
    setLook({ s: 'busy' });
    const h = setTimeout(async () => {
      try {
        const known = await api.findVehicle(p);
        if (my !== reqId.current) return;
        const fill = (v: Partial<Record<keyof Form, string>>) => { for (const [k, val] of Object.entries(v)) setValue(k as keyof Form, val ?? '', { shouldValidate: false }); };
        const fillCar = (v: { make_model?: string | null; year?: number | null; color?: string | null; kind?: string | null; engine?: string | null; vin?: string | null; reg_info?: string | null }) => {
          fill({ make_model: v.make_model ?? '', year: v.year ? String(v.year) : '', color: v.color ?? '', kind: v.kind ?? '', engine: v.engine ?? '', vin: v.vin ?? '', reg_info: v.reg_info ?? '' });
        };
        if (known) {
          fillCar(known.vehicle);
          setClientId(known.client?.id ?? null);
          fill({ client_name: known.client?.name ?? '', client_phone: known.client?.phone ?? '' });
          autoClient.current = true;
          setLook({ s: 'known', k: known });
          return;
        }
        // Інша машина: дані попередньої (машину й підставленого клієнта) прибираємо
        setClientId(null);
        fillCar({});
        if (autoClient.current) { fill({ client_name: '', client_phone: '' }); autoClient.current = false; }
        const r = await api.registryLookup(p);
        if (my !== reqId.current) return;
        if (r.found) {
          fillCar(r);
          setLook({ s: 'registry', r });
        } else if (r.error === 'not_configured') setLook({ s: 'off', why: 'Пошук у реєстрі МВС ще не підключено. Заповніть дані про машину вручну.' });
        else if (r.error === 'limit') setLook({ s: 'off', why: 'Ліміт запитів до реєстру на цей місяць вичерпано. Заповніть вручну.' });
        else if (r.error) setLook({ s: 'off', why: 'Реєстр зараз не відповідає. Заповніть дані вручну.' });
        else setLook({ s: 'notfound' });
      } catch {
        if (my === reqId.current) setLook({ s: 'off', why: 'Не вдалося перевірити номер. Заповніть дані вручну.' });
      }
    }, 450);
    return () => clearTimeout(h);
  }, [plateKey, setValue]);

  const onSubmit = async (f: Form) => {
    setFormErr('');
    try {
      const id = await create.mutateAsync({
        plate: f.plate,
        make_model: f.make_model, year: f.year ? parseNum(f.year) : null, color: f.color, kind: f.kind, engine: f.engine, vin: f.vin, reg_info: f.reg_info,
        client_id: clientId, client_name: f.client_name, client_phone: f.client_phone,
        mileage: f.mileage ? parseNum(f.mileage) : null,
        master_id: f.master_id || null,
        complaint: f.complaint,
      });
      nav(`/order/${id}`, { replace: true });
    } catch {
      setFormErr('Не вдалося відкрити наряд. Перевірте інтернет і спробуйте ще раз.');
    }
  };

  const p = normalizePlate(plate);
  const showForm = validPlate(p) && look.s !== 'busy';
  const status = (() => {
    switch (look.s) {
      case 'busy': return <div className="status"><span className="spin" />Шукаю номер…</div>;
      case 'known': return <div className="status ok"><BadgeCheck size={18} />Ця машина вже була у вас</div>;
      case 'registry': return <div className="status ok"><BadgeCheck size={18} />Знайшли в реєстрі МВС. Перевірте дані</div>;
      case 'notfound': return <div className="status warn"><SearchX size={18} />У реєстрі не знайшли. Заповніть вручну</div>;
      case 'off': return <div className="status warn">{look.why}</div>;
      default: return <div className="status">Номер шукаємо у ваших машинах і в реєстрі МВС</div>;
    }
  })();
  const err = (k: keyof Form) => errors[k] ? <span className="err">{errors[k]?.message as string}</span> : null;

  return (
    <div className="intake">
      <div className="in-hero">
        <h1 className="h1">Прийняти машину</h1>
        <p>Введіть номер, решту про машину підтягнемо самі</p>
        <label className="plate-input">
          <span className="plate-ua">UA</span><span className="sr">Державний номер</span>
          <input {...register('plate')} autoFocus maxLength={14} autoComplete="off" spellCheck={false} placeholder="AA 0000 AA"
            onBlur={(e) => { const n = normalizePlate(e.target.value); if (n) setValue('plate', prettyPlate(n)); }} />
        </label>
        {errors.plate && plate ? <div className="status warn">{errors.plate.message}</div> : status}
      </div>

      {showForm && (
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="car-found">
            <Cover model={makeModel} plate={p} />
            <div>
              <div className="grid3">
                <label className={'field span-all' + (errors.make_model ? ' bad' : '')}><span>Марка й модель</span><input {...register('make_model')} placeholder="Наприклад, MAN TGX 18.440" />{err('make_model')}</label>
                <label className={'field' + (errors.year ? ' bad' : '')}><span>Рік</span><input {...register('year')} inputMode="numeric" />{err('year')}</label>
                <label className="field"><span>Колір</span><input {...register('color')} /></label>
                <label className="field"><span>Тип</span><input {...register('kind')} /></label>
                <label className="field"><span>Двигун</span><input {...register('engine')} /></label>
                <label className={'field' + (errors.vin ? ' bad' : '')}><span>VIN{look.s === 'registry' && watch('vin').includes('•') ? ' (частково)' : ''}</span><input {...register('vin')} spellCheck={false} />{err('vin')}</label>
                <label className="field"><span>Реєстрація</span><input {...register('reg_info')} readOnly={look.s === 'registry'} /></label>
              </div>
              {look.s === 'known' && (
                <div className="been"><History size={18} /><span>Вже був у вас <b>{look.k.visits} {plural(look.k.visits, 'раз', 'рази', 'разів')}</b>{look.k.last ? <>, останній: №{look.k.last.number} від {fmtDate(look.k.last.created_at)}, «{look.k.last.title}»</> : null}. Клієнта підставили.</span></div>
              )}
            </div>
          </div>

          <div className="grid2 in-section">
            <label className={'field' + (errors.client_name ? ' bad' : '')}><span>Клієнт</span><input {...register('client_name', { onChange: () => { setClientId(null); autoClient.current = false; } })} placeholder="Ім'я або назва фірми" />{err('client_name')}</label>
            <label className={'field' + (errors.client_phone ? ' bad' : '')}><span>Телефон</span><input {...register('client_phone', { onChange: () => { setClientId(null); autoClient.current = false; } })} inputMode="tel" placeholder="+380" />{err('client_phone')}</label>
            <label className={'field' + (errors.mileage ? ' bad' : '')}><span>Пробіг, км</span><input {...register('mileage')} inputMode="numeric" placeholder="Наприклад, 612480" />{err('mileage')}</label>
            <div className="field"><span>Хто веде наряд</span>
              <div className="seg" role="group" aria-label="Хто веде наряд" style={{ width: 'max-content', maxWidth: '100%' }}>
                {(members.data || []).map((m) => (
                  <button type="button" key={m.user_id} aria-pressed={masterId === m.user_id} onClick={() => setValue('master_id', m.user_id)}>
                    <Avatar initial={m.initial} partner={m.role === 'partner'} />{m.user_id === me.user_id ? 'Я' : m.name}
                  </button>
                ))}
              </div>
            </div>
            <label className={'field span-all' + (errors.complaint ? ' bad' : '')}><span>Що каже клієнт</span><textarea {...register('complaint')} placeholder="Наприклад: стукає спереду на ямах, гріється на підйомах" />{err('complaint')}</label>
          </div>
          {formErr && <div className="form-err" role="alert">{formErr}</div>}
          <div className="in-actions">
            <button type="button" className="btn btn-ghost" onClick={() => nav('/')}>Скасувати</button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}><ClipboardCheck size={18} />{isSubmitting ? 'Відкриваю…' : 'Відкрити наряд'}</button>
          </div>
        </form>
      )}
      <p className="where">Дані про машину беруться з відкритого реєстру МВС. Власника там немає, тому клієнта вписуєте самі (або він підтягнеться, якщо машина вже була у вас).</p>
    </div>
  );
}
