import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from '../islands/Icon';
import { rpc, errorText, longDay, isoDay } from '../lib/api';
import { ToastProvider, useToast, session, api, Btn, beep, type User, ease } from './ui';
import Dashboard from './views/Dashboard';
import Schedule from './views/Schedule';
import Inquiries from './views/Inquiries';
import Clients from './views/Clients';
import Settings from './views/Settings';
import BookingDrawer, { type BookingDraft } from './views/BookingDrawer';
import '../islands/booking.css';
import './admin.css';

type Route = 'pulpit' | 'grafik' | 'zapytania' | 'klienci' | 'ustawienia';
const NAV: { r: Route; l: string; i: string }[] = [
  { r: 'pulpit', l: 'Pulpit', i: 'gauge' },
  { r: 'grafik', l: 'Grafik', i: 'calendar' },
  { r: 'zapytania', l: 'Zapytania', i: 'mail' },
  { r: 'klienci', l: 'Klienci', i: 'car' },
  { r: 'ustawienia', l: 'Ustawienia', i: 'cog' },
];
const readRoute = (): { r: Route; q: string } => {
  const [r, q = ''] = location.hash.replace(/^#\/?/, '').split('?');
  return { r: (NAV.some((n) => n.r === r) ? r : 'pulpit') as Route, q };
};

function Login({ onIn }: { onIn: (s: { token: string; user: User }) => void }) {
  const [login, setLogin] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const r = await rpc('admin_login', { p_login: login, p_password: pass });
      session.set(r); onIn(r);
    } catch (e) { setErr(errorText(e)); setShake((n) => n + 1); }
    finally { setBusy(false); }
  };
  return (
    <div className="login">
      <motion.img className="bgw" src="/favicon.svg" alt="" initial={{ rotate: -20, opacity: 0 }} animate={{ rotate: 0, opacity: 0.28 }} transition={{ duration: 1.6, ease }} />
      <motion.form key={shake} className={`login-card ${shake ? 'shake' : ''}`} onSubmit={submit}
        initial={shake ? false : { opacity: 0, y: 30, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.6, ease }}>
        <img src="/brand/logo-horizontal.svg" alt="Fastline Garage" />
        <h1>Panel warsztatu</h1>
        <p>Grafik, rezerwacje, zapytania i klienci.</p>
        <div style={{ display: 'grid', gap: 14 }}>
          <div className="field"><label htmlFor="l">Login</label><input id="l" className="input" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required autoFocus /></div>
          <div className="field"><label htmlFor="p">Hasło</label><input id="p" type="password" className="input" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} required /></div>
          <AnimatePresence>{err && <motion.p className="form-error" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ margin: 0 }}>{err}</motion.p>}</AnimatePresence>
          <button className="btn btn-block" disabled={busy} type="submit">{busy ? <span className="spinner" /> : <Icon name="arrow" />}Zaloguj</button>
        </div>
      </motion.form>
    </div>
  );
}

function Shell({ user, onOut }: { user: User; onOut: () => void }) {
  const toast = useToast();
  const [{ r: route, q }, setRoute] = useState(readRoute);
  const [unseen, setUnseen] = useState({ bookings: 0, inquiries: 0 });
  const [tick, setTick] = useState(0); // odświeżanie widoków po nowych danych
  const [draft, setDraft] = useState<BookingDraft | null>(null);
  const since = useRef(new Date().toISOString());

  useEffect(() => {
    const f = () => setRoute(readRoute());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  const go = (r: Route, query = '') => { location.hash = `/${r}${query ? `?${query}` : ''}`; };

  const poll = useCallback(async () => {
    try {
      const res = await api('admin_poll', { p_since: since.current });
      since.current = res.now;
      setUnseen(res.unseen);
      const nb = res.bookings as any[]; const ni = res.inquiries as any[];
      if (nb.length || ni.length) {
        beep();
        setTick((t) => t + 1);
        nb.forEach((b) => toast({ kind: 'new', title: `Nowa rezerwacja: ${b.name}`, text: `${longDay(b.day)}, ${String(b.hour).padStart(2, '0')}:${String(b.minute ?? 0).padStart(2, '0')} · ${b.service}`, onClick: () => go('grafik', `d=${b.day}`) }));
        ni.forEach((i) => toast({ kind: 'new', title: i.kind === 'flota' ? `Zapytanie flotowe: ${i.company || i.name}` : `Zapytanie — mechanika: ${i.name}`, text: [i.make, i.model].filter(Boolean).join(' ') || i.description?.slice(0, 60), onClick: () => go('zapytania', `id=${i.id}`) }));
        if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
          const n = nb.length + ni.length;
          new Notification('Fastline Garage', { body: `${n} ${n === 1 ? 'nowe zgłoszenie' : 'nowe zgłoszenia'}`, icon: '/apple-touch-icon.png' });
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    poll();
    const t = setInterval(poll, 20000);
    const v = () => !document.hidden && poll();
    document.addEventListener('visibilitychange', v);
    if ('Notification' in window && Notification.permission === 'default') {
      const ask = () => { Notification.requestPermission(); window.removeEventListener('click', ask); };
      window.addEventListener('click', ask);
    }
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', v); };
  }, [poll]);

  useEffect(() => {
    const n = unseen.bookings + unseen.inquiries;
    document.title = `${n ? `(${n}) ` : ''}Panel · Fastline Garage`;
  }, [unseen]);

  const logout = async () => { try { await api('admin_logout'); } catch {} session.set(null); onOut(); };
  const title = NAV.find((n) => n.r === route)!.l;
  const badge = (r: Route) => (r === 'grafik' ? unseen.bookings : r === 'zapytania' ? unseen.inquiries : 0);
  const refresh = () => { setTick((t) => t + 1); poll(); };
  const newBooking = () => setDraft({ day: isoDay(new Date()), hour: null, station: null });

  return (
    <div className="adm">
      <nav className="adm-side" aria-label="Panel">
        <div className="brand"><img src="/brand/logo-horizontal.svg" alt="Fastline Garage" /><small>Panel warsztatu</small></div>
        {NAV.map((n) => (
          <button key={n.r} className={`nav-item ${route === n.r ? 'on' : ''}`} onClick={() => go(n.r)} aria-current={route === n.r ? 'page' : undefined}>
            {route === n.r && <motion.span layoutId="navpill" className="nav-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <Icon name={n.i} /><span>{n.l}</span>
            <AnimatePresence>{badge(n.r) > 0 && <motion.span className="nav-badge" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 20 }}>{badge(n.r)}</motion.span>}</AnimatePresence>
          </button>
        ))}
        <div className="me">
          <span className="avatar">{(user.name || user.login).slice(0, 1).toUpperCase()}</span>
          <div style={{ minWidth: 0 }}><b>{user.name || user.login}</b><small>{user.role === 'admin' ? 'Administrator' : 'Pracownik'}</small></div>
          <Btn sm iconOnly icon="logout" onClick={logout} title="Wyloguj" aria-label="Wyloguj" />
        </div>
      </nav>
      <div className="adm-main">
        <header className="adm-top">
          <AnimatePresence mode="wait">
            <motion.h1 key={title} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>{title}</motion.h1>
          </AnimatePresence>
          <span className="date">{longDay(isoDay(new Date()))}</span>
          <div className="acts">
            <Btn variant="primary" icon="plus" onClick={newBooking}><span className="lbl-hide">Nowa wizyta</span></Btn>
            <Btn iconOnly icon="logout" className="only-m" onClick={logout} title="Wyloguj" aria-label="Wyloguj" />
          </div>
        </header>
        <main className="adm-content">
          <AnimatePresence mode="wait">
            <motion.div key={route} initial={{ opacity: 0, y: 18, filter: 'blur(4px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -10, filter: 'blur(4px)' }} transition={{ duration: 0.35, ease }}>
              {route === 'pulpit' && <Dashboard tick={tick} go={go} onBooking={(b) => setDraft(b)} />}
              {route === 'grafik' && <Schedule tick={tick} query={q} onBooking={(b) => setDraft(b)} onChanged={refresh} />}
              {route === 'zapytania' && <Inquiries tick={tick} query={q} onChanged={refresh} onBooking={(b) => setDraft(b)} />}
              {route === 'klienci' && <Clients tick={tick} query={q} onBooking={(b) => setDraft(b)} />}
              {route === 'ustawienia' && <Settings user={user} onChanged={refresh} />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <BookingDrawer draft={draft} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); refresh(); }} />
    </div>
  );
}

export default function App() {
  const [s, setS] = useState<{ token: string; user: User } | null>(() => session.get());
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const out = () => { session.set(null); setS(null); };
    window.addEventListener('fg:logout', out);
    if (s) api('admin_me').then((u) => { const n = { token: s.token, user: u }; session.set(n); setS(n); }).catch(() => {}).finally(() => setChecked(true));
    else setChecked(true);
    return () => window.removeEventListener('fg:logout', out);
  }, []);
  return (
    <ToastProvider>
      <AnimatePresence mode="wait">
        {!checked ? null : s ? (
          <motion.div key="app" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Shell user={s.user} onOut={() => setS(null)} /></motion.div>
        ) : (
          <motion.div key="login" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.98 }}><Login onIn={setS} /></motion.div>
        )}
      </AnimatePresence>
    </ToastProvider>
  );
}
