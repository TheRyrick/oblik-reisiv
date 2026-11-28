import { useEffect } from 'react';
import { NavLink, Outlet, Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { LayoutDashboard, List, LogOut, Plus, Receipt, Scale, Trophy, Wrench } from 'lucide-react';
import { api } from '../api';
import { useMe } from './member';
import { Avatar } from './ui';

// Вкладки основного сайту — звичайні посилання (він живе поруч, на «/»)
const SITE = [
  { href: '/', t: 'Панель', I: LayoutDashboard },
  { href: '/#trips', t: 'Рейси', I: List },
  { href: '/#settle', t: 'Розрахунки', I: Scale },
  { href: '/#expenses', t: 'Витрати', I: Receipt },
  { href: '/#analytics', t: 'Аналітика', I: Trophy },
];

export function Layout() {
  const me = useMe();
  const qc = useQueryClient();

  // Компаньйон щось змінив — оновлюємо екрани (з невеликою паузою, щоб не смикати на кожну дрібницю)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = api.subscribe(() => {
      clearTimeout(t);
      t = setTimeout(() => { void qc.invalidateQueries(); }, 400);
    });
    return () => { clearTimeout(t); off(); };
  }, [qc]);

  return (
    <>
      <header className="app-header">
        <div className="wrap hdr">
          <a className="brand-mark" href="/" aria-label="Облік рейсів">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4.5 21 9.5 3" /><path d="M19.5 21 14.5 3" /><path d="M12 21V3" strokeDasharray="3.2 3.2" /></svg>
          </a>
          <nav className="tabs" aria-label="Розділи">
            {SITE.map(({ href, t, I }) => <a key={href} className="tab" href={href}><I size={16} /><span className="lbl">{t}</span></a>)}
            <Link className="tab active" to="/" aria-current="page"><Wrench size={16} /><span className="lbl">СТО</span></Link>
          </nav>
          <div className="hdr-r">
            <span className="btn btn-ghost user-btn" title={me.role === 'owner' ? 'Власник' : 'Компаньйон'}>
              <Avatar initial={me.initial} partner={me.role !== 'owner'} /><span className="who">{me.name}</span>
            </span>
            <button className="btn btn-ghost" aria-label="Вийти" title="Вийти" onClick={() => api.signOut().then(() => location.reload())}><LogOut size={17} /></button>
          </div>
        </div>
      </header>
      <main className="wrap page">
        <div className="subbar">
          <nav className="subnav" aria-label="Розділи СТО">
            <NavLink to="/" end className={({ isActive }) => (isActive || location.pathname.includes('/order/') ? 'active' : '')}>Наряди</NavLink>
            <NavLink to="/clients">Клієнти</NavLink>
            <NavLink to="/stock">Склад</NavLink>
            <NavLink to="/parts">Запчастини</NavLink>
          </nav>
          <Link className="btn btn-primary" to="/intake"><Plus size={17} />Прийняти машину</Link>
        </div>
        <Outlet />
      </main>
    </>
  );
}
