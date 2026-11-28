import * as RD from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { detectBrand } from '../lib/brands';
import { prettyPlate } from '../lib/plate';
import { hrs, parseNum } from '../lib/money';

/** Український номерний знак. */
export function Plate({ value, lg }: { value: string; lg?: boolean }) {
  return (
    <span className={'plate' + (lg ? ' lg' : '')}>
      <span className="plate-ua">UA</span>
      <span className="plate-num">{prettyPlate(value)}</span>
    </span>
  );
}

/** «Обкладинка» машини: колір і логотип марки (потім тут буде фото з прийому). */
export function Cover({ model, plate, flag }: { model: string | null; plate?: string; flag?: { text: string; color: string; icon?: ReactNode } }) {
  const b = detectBrand(model);
  return (
    <div className="cover" style={{ ['--bc' as string]: b ? '#' + b.c : '#5b636d' }}>
      {flag && <span className="flag" style={{ ['--fc' as string]: flag.color }}>{flag.icon}{flag.text}</span>}
      {b?.d ? (
        <span className="logo" aria-hidden="true"><svg viewBox="0 0 24 24"><path fill="currentColor" d={b.d} /></svg></span>
      ) : b ? (
        <span className="logo mono" aria-hidden="true">{b.m || b.t}</span>
      ) : null}
      {plate && <Plate value={plate} />}
    </div>
  );
}

export function Avatar({ initial, partner, title }: { initial?: string | null; partner?: boolean; title?: string }) {
  if (!initial) return <span className="ava none" title={title || 'Не призначено'}>?</span>;
  return <span className={'ava' + (partner ? ' p' : '')} title={title}>{initial}</span>;
}

export function Spinner({ label = 'Завантаження…' }: { label?: string }) {
  return <div className="loading" role="status"><span className="spin" />{label}</div>;
}

/** Модальне вікно (Radix: фокус, Esc, доступність). */
export function Dialog({ open, onOpenChange, title, desc, children }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; desc?: string; children: ReactNode }) {
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className="dlg-overlay" />
        <RD.Content className="dlg" aria-describedby={desc ? undefined : undefined}>
          <RD.Title asChild><h2>{title}</h2></RD.Title>
          {desc ? <RD.Description className="dlg-desc">{desc}</RD.Description> : <RD.Description className="sr">{title}</RD.Description>}
          {children}
          <RD.Close asChild><button className="icon-btn dlg-x" aria-label="Закрити"><X size={18} /></button></RD.Close>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}

/** Підтвердження замість браузерного confirm(). */
export function Confirm({ open, onOpenChange, title, desc, yes, danger, onYes }: { open: boolean; onOpenChange: (v: boolean) => void; title: string; desc?: string; yes: string; danger?: boolean; onYes: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title} desc={desc}>
      <div className="dlg-actions">
        <button className="btn btn-ghost" onClick={() => onOpenChange(false)}>Ні</button>
        <button className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')} onClick={() => { onOpenChange(false); onYes(); }}>{yes}</button>
      </div>
    </Dialog>
  );
}

// ---------- Комірки, що зберігаються, коли вийти з поля або натиснути Enter ----------
export function NumberCell({ value, onCommit, label, min = 0, max = 1e9, className = 'cell n' }: { value: number; onCommit: (v: number) => void; label: string; min?: number; max?: number; className?: string }) {
  const [text, setText] = useState(hrs(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(hrs(value)); }, [value]);
  const commit = () => {
    focused.current = false;
    const n = parseNum(text);
    if (n == null || n < min || n > max) { setText(hrs(value)); return; }
    const rounded = Math.round(n * 100) / 100;
    setText(hrs(rounded));
    if (rounded !== value) onCommit(rounded);
  };
  return (
    <input className={className + ' num'} inputMode="decimal" value={text} aria-label={label}
      onFocus={(e) => { focused.current = true; e.currentTarget.select(); }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setText(hrs(value)); focused.current = false; e.currentTarget.blur(); } }} />
  );
}

export function TextCell({ value, onCommit, label, maxLength = 300 }: { value: string; onCommit: (v: string) => void; label: string; maxLength?: number }) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(value); }, [value]);
  const commit = () => {
    focused.current = false;
    const t = text.trim();
    if (!t) { setText(value); return; }
    if (t !== value) onCommit(t);
  };
  return (
    <input className="cell" value={text} maxLength={maxLength} aria-label={label}
      onFocus={() => { focused.current = true; }}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setText(value); focused.current = false; e.currentTarget.blur(); } }} />
  );
}

// ---------- Коротке сповіщення внизу екрана ----------
const ToastCtx = createContext<(text: string, bad?: boolean) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<{ text: string; bad: boolean; key: number } | null>(null);
  const show = useCallback((text: string, bad = false) => setT({ text, bad, key: Date.now() }), []);
  useEffect(() => { if (!t) return; const h = setTimeout(() => setT(null), t.bad ? 6000 : 2600); return () => clearTimeout(h); }, [t]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {t && <div key={t.key} className={'toast' + (t.bad ? ' bad' : '')} role={t.bad ? 'alert' : 'status'}>{t.text}</div>}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Людська помилка замість технічної. */
export function humanError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/failed to fetch|network|load failed/i.test(m)) return 'Немає зв’язку з сервером. Перевірте інтернет і спробуйте ще раз.';
  if (/row-level security|permission denied|jwt/i.test(m)) return 'Немає доступу. Увійдіть ще раз.';
  if (/duplicate|unique/i.test(m)) return 'Такий запис уже є.';
  if (/check constraint|violates/i.test(m)) return 'Значення не підходить (перевірте числа й довжину тексту).';
  return 'Не вдалося зберегти. Спробуйте ще раз.';
}
