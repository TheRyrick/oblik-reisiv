import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, ShieldOff } from 'lucide-react';
import { api, isMock } from '../api';
import { supabase } from '../api/supabaseApi';
import { qk } from '../lib/queries';
import { Spinner } from './ui';
import { MemberCtx } from './member';

function translate(m: string) {
  if (/invalid login credentials/i.test(m)) return 'Невірна пошта або пароль.';
  if (/email not confirmed/i.test(m)) return 'Пошту не підтверджено. Перевірте лист від Supabase.';
  if (/rate limit|too many/i.test(m)) return 'Забагато спроб. Спробуйте трохи пізніше.';
  if (/failed to fetch|network/i.test(m)) return 'Немає зʼєднання з сервером. Перевірте інтернет.';
  return 'Не вдалося увійти. Спробуйте ще раз.';
}

const Mark = () => (
  <span className="brand-mark" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4.5 21 9.5 3" /><path d="M19.5 21 14.5 3" /><path d="M12 21V3" strokeDasharray="3.2 3.2" /></svg>
  </span>
);

function Login() {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password: pass });
    setBusy(false);
    if (error) setErr(translate(error.message));
  };
  return (
    <div className="center-screen">
      <div className="auth-card">
        <Mark />
        <h1>Вхід у СТО</h1>
        <p>Та сама пошта й пароль, що й на сайті обліку рейсів.</p>
        <form onSubmit={submit}>
          <label className="field"><span>Пошта</span><input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <label className="field"><span>Пароль</span><input type="password" autoComplete="current-password" required value={pass} onChange={(e) => setPass(e.target.value)} /></label>
          {err && <div className="form-err" role="alert">{err}</div>}
          <button className="btn btn-primary" disabled={busy}><Lock size={17} />{busy ? 'Входимо…' : 'Увійти'}</button>
        </form>
      </div>
    </div>
  );
}

function NoAccess() {
  return (
    <div className="center-screen">
      <div className="auth-card">
        <ShieldOff size={28} color="var(--muted)" />
        <h1>Немає доступу до СТО</h1>
        <p>Цей акаунт не додано в список учасників СТО. Попросіть власника додати вашу пошту (інструкція в кінці файлу supabase/sto.sql).</p>
        <button className="btn btn-ghost" onClick={() => api.signOut().then(() => location.reload())}>Вийти й увійти іншим акаунтом</button>
      </div>
    </div>
  );
}

/** Пускає далі лише учасників СТО. Сесія — спільна з основним сайтом. */
export function AuthGate({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [session, setSession] = useState<'loading' | 'none' | 'yes' | 'noenv'>(isMock ? 'yes' : 'loading');

  useEffect(() => {
    if (isMock) return;
    let sb;
    try { sb = supabase(); } catch { setSession('noenv'); return; }
    sb.auth.getSession().then(({ data }) => setSession(data.session ? 'yes' : 'none'));
    const { data } = sb.auth.onAuthStateChange((_e, s) => {
      setSession(s ? 'yes' : 'none');
      void qc.invalidateQueries({ queryKey: qk.me });
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);

  const me = useQuery({ queryKey: qk.me, queryFn: api.me, enabled: session === 'yes', retry: 1 });

  if (session === 'noenv') return <div className="center-screen"><div className="auth-card"><h1>Сайт ще не налаштовано</h1><p>Немає адреси бази даних (js/env.js).</p></div></div>;
  if (session === 'loading') return <Spinner />;
  if (session === 'none') return <Login />;
  if (me.isLoading) return <Spinner />;
  if (me.isError) return <div className="center-screen"><div className="auth-card"><h1>Не вдалося завантажити</h1><p>Перевірте інтернет і оновіть сторінку. Якщо таблиць СТО ще немає — виконайте supabase/sto.sql.</p><button className="btn btn-ghost" onClick={() => me.refetch()}>Спробувати ще раз</button></div></div>;
  if (!me.data) return <NoAccess />;
  return <MemberCtx.Provider value={me.data}>{children}</MemberCtx.Provider>;
}
