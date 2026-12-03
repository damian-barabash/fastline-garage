import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from '../../islands/Icon';
import { errorText, longDay, pad } from '../../lib/api';
import { api, useLoad, Loader, Btn, Toggle, Confirm, useToast, ease, fmtDT, type User } from '../ui';

const DAYS = [[1, 'Pn'], [2, 'Wt'], [3, 'Śr'], [4, 'Cz'], [5, 'Pt'], [6, 'Sb'], [7, 'Nd']] as const;
const card = { h: { opacity: 0, y: 18 }, s: { opacity: 1, y: 0, transition: { duration: 0.45, ease } } };

export default function Settings({ user, onChanged }: { user: User; onChanged: () => void }) {
  const toast = useToast();
  const { data, setData, loading } = useLoad(() => api('admin_settings_get'), []);
  const [s, setS] = useState<any>(null);
  const [newSvc, setNewSvc] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [ov, setOv] = useState({ day: '', is_open: false, stations: '', note: '' });

  useEffect(() => { if (data) setS({ ...data }); }, [data]);
  if (loading && !data) return <Loader />;
  if (!s) return null;

  const save = async (part: string, extra: any = {}) => {
    setBusy(part);
    try {
      const r = await api('admin_settings_save', { p: { ...pick(s), ...extra } });
      setData(r); setKey('');
      toast({ kind: 'ok', title: 'Zapisano ustawienia' });
      onChanged();
    } catch (e) { toast({ kind: 'err', title: 'Nie zapisano', text: errorText(e) }); }
    finally { setBusy(null); }
  };
  const pick = (x: any) => ({
    work_days: x.work_days, open_hour: x.open_hour, close_hour: x.close_hour, stations: x.stations, horizon_days: x.horizon_days,
    min_notice_min: x.min_notice_min, services: x.services, email_enabled: x.email_enabled, notify_email: x.notify_email ?? '', email_from: x.email_from,
  });
  const test = async () => {
    setBusy('test');
    try {
      await api('admin_test_email');
      toast({ kind: 'ok', title: 'Wysłano wiadomość testową', text: `Sprawdź skrzynkę ${s.notify_email}` });
      setTimeout(async () => setData(await api('admin_settings_get')), 3500);
    } catch (e) { toast({ kind: 'err', title: 'Test nieudany', text: errorText(e) }); }
    finally { setBusy(null); }
  };
  const addOverride = async () => {
    if (!ov.day) return;
    try {
      await api('admin_day_override', { p_day: ov.day, p_is_open: ov.is_open, p_stations: ov.is_open && ov.stations ? Number(ov.stations) : null, p_note: ov.note || null });
      setData(await api('admin_settings_get')); setOv({ day: '', is_open: false, stations: '', note: '' });
      toast({ kind: 'ok', title: 'Dodano wyjątek' }); onChanged();
    } catch (e) { toast({ kind: 'err', title: 'Błąd', text: errorText(e) }); }
  };
  const delOverride = async (day: string) => {
    await api('admin_day_override', { p_day: day, p_is_open: null, p_stations: null, p_note: null });
    setData(await api('admin_settings_get')); onChanged();
  };
  const hours = Array.from({ length: 25 }, (_, i) => i);

  return (
    <motion.div className="set-grid" initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.07 } } }}>
      <div style={{ display: 'grid', gap: 14 }}>
        <motion.section variants={card} className="a-card">
          <h3><Icon name="calendar" size={18} />Grafik i rezerwacje online</h3>
          <div style={{ display: 'grid', gap: 18 }}>
            <div className="field"><span className="label">Dni przyjęć</span>
              <div className="days-pick">{DAYS.map(([d, l]) => {
                const on = s.work_days.includes(d);
                return <motion.button key={d} whileTap={{ scale: 0.88 }} className={on ? 'on' : ''} onClick={() => setS({ ...s, work_days: on ? s.work_days.filter((x: number) => x !== d) : [...s.work_days, d].sort() })}>{l}</motion.button>;
              })}</div>
            </div>
            <div className="form-grid">
              <div className="field"><label>Pierwszy termin od</label><select className="input select" value={s.open_hour} onChange={(e) => setS({ ...s, open_hour: Number(e.target.value) })}>{hours.slice(0, 24).map((h) => <option key={h} value={h}>{pad(h)}:00</option>)}</select></div>
              <div className="field"><label>Ostatni termin kończy się o</label><select className="input select" value={s.close_hour} onChange={(e) => setS({ ...s, close_hour: Number(e.target.value) })}>{hours.slice(1).map((h) => <option key={h} value={h}>{pad(h)}:00</option>)}</select></div>
            </div>
            <div className="toggle-row"><div><b>Liczba stanowisk</b><small>Ile aut obsługujecie jednocześnie o tej samej godzinie</small></div>
              <div className="stepper"><button onClick={() => setS({ ...s, stations: Math.max(1, s.stations - 1) })}>−</button>
                <AnimatePresence mode="popLayout"><motion.span key={s.stations} initial={{ y: -12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 12, opacity: 0 }}>{s.stations}</motion.span></AnimatePresence>
                <button onClick={() => setS({ ...s, stations: Math.min(20, s.stations + 1) })}>+</button></div>
            </div>
            <div className="form-grid">
              <div className="field"><label>Rezerwacje z wyprzedzeniem (dni)</label><input className="input" type="number" min={1} max={365} value={s.horizon_days} onChange={(e) => setS({ ...s, horizon_days: Number(e.target.value) })} /></div>
              <div className="field"><label>Minimalnie przed wizytą (min)</label><input className="input" type="number" min={0} step={15} value={s.min_notice_min} onChange={(e) => setS({ ...s, min_notice_min: Number(e.target.value) })} /></div>
            </div>
            <div className="field"><span className="label">Usługi do wyboru przy rezerwacji</span>
              <div className="svc-edit">
                <AnimatePresence>{s.services.map((x: string) => (
                  <motion.span layout key={x} className="chip on" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}>
                    {x}<button onClick={() => setS({ ...s, services: s.services.filter((y: string) => y !== x) })} aria-label={`Usuń ${x}`}><Icon name="x" /></button>
                  </motion.span>
                ))}</AnimatePresence>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <input className="input" placeholder="Nowa usługa…" value={newSvc} onChange={(e) => setNewSvc(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && newSvc.trim()) { setS({ ...s, services: [...s.services, newSvc.trim()] }); setNewSvc(''); } }} />
                <Btn icon="plus" onClick={() => { if (newSvc.trim()) { setS({ ...s, services: [...s.services, newSvc.trim()] }); setNewSvc(''); } }}>Dodaj</Btn>
              </div>
            </div>
            <div><Btn variant="primary" icon="check" busy={busy === 'grafik'} onClick={() => save('grafik')}>Zapisz grafik</Btn></div>
          </div>
        </motion.section>

        <motion.section variants={card} className="a-card">
          <h3><Icon name="lock" size={18} />Wyjątki: święta, urlopy, dodatkowe dni</h3>
          <div className="form-grid">
            <div className="field"><label>Dzień</label><input type="date" className="input" value={ov.day} onChange={(e) => setOv({ ...ov, day: e.target.value })} /></div>
            <div className="field"><span className="label">Tryb</span>
              <div className="chips"><button className="chip" aria-pressed={!ov.is_open} onClick={() => setOv({ ...ov, is_open: false })}>Zamknięte</button><button className="chip" aria-pressed={ov.is_open} onClick={() => setOv({ ...ov, is_open: true })}>Otwarte</button></div></div>
            {ov.is_open && <div className="field"><label>Stanowiska</label><input type="number" className="input" min={1} value={ov.stations} placeholder={String(s.stations)} onChange={(e) => setOv({ ...ov, stations: e.target.value })} /></div>}
            <div className={`field ${ov.is_open ? '' : 'full'}`}><label>Opis (opcjonalnie)</label><input className="input" value={ov.note} placeholder="np. Wigilia" onChange={(e) => setOv({ ...ov, note: e.target.value })} /></div>
          </div>
          <div style={{ marginTop: 12 }}><Btn icon="plus" onClick={addOverride} disabled={!ov.day}>Dodaj wyjątek</Btn></div>
          <div className="list" style={{ marginTop: 16 }}>
            <AnimatePresence>{s.overrides.map((o: any) => (
              <motion.div layout key={o.day} className="row" style={{ cursor: 'default' }} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>
                <Icon name={o.is_open ? 'check' : 'lock'} size={18} />
                <div className="main"><b>{longDay(o.day)}</b><small>{o.is_open ? `otwarte${o.stations ? ` · ${o.stations} stan.` : ''}` : 'zamknięte'}{o.note ? ` · ${o.note}` : ''}</small></div>
                <Btn sm iconOnly icon="trash" onClick={() => delOverride(o.day)} aria-label="Usuń wyjątek" />
              </motion.div>
            ))}</AnimatePresence>
            {!s.overrides.length && <div className="empty" style={{ padding: 14 }}>Brak wyjątków</div>}
          </div>
        </motion.section>
      </div>

      <div style={{ display: 'grid', gap: 14 }}>
        <motion.section variants={card} className="a-card">
          <h3><Icon name="bell" size={18} />Powiadomienia e-mail (Resend)</h3>
          <div className="toggle-row" style={{ paddingTop: 0 }}><div><b>Wysyłaj powiadomienia</b><small>E-mail o każdej rezerwacji online i każdym zapytaniu</small></div>
            <Toggle on={s.email_enabled} onChange={(v) => setS({ ...s, email_enabled: v })} label="Powiadomienia e-mail" /></div>
          <div style={{ display: 'grid', gap: 14, marginTop: 14 }}>
            <div className="field"><label>Adres(y) do powiadomień</label><input className="input" value={s.notify_email ?? ''} placeholder="biuro@fastline-garage.pl" onChange={(e) => setS({ ...s, notify_email: e.target.value })} />
              <span className="form-note">Kilka adresów oddziel przecinkiem.</span></div>
            <div className="field"><label>Nadawca</label><input className="input" value={s.email_from} onChange={(e) => setS({ ...s, email_from: e.target.value })} />
              <span className="form-note">Domena nadawcy musi być zweryfikowana w Resend (resend.com → Domains).</span></div>
            <div className="field"><label>Klucz API Resend</label>
              <input className="input mono" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={s.has_resend_key ? `zapisany: ${s.resend_key_hint} — wpisz nowy, aby zmienić` : 're_…'} />
              {s.has_resend_key && <button className="form-note" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', cursor: 'pointer', textDecoration: 'underline' }} onClick={() => save('mail', { clear_resend_key: true })}>Usuń zapisany klucz</button>}
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Btn variant="primary" icon="check" busy={busy === 'mail'} onClick={() => save('mail', key ? { resend_key: key } : {})}>Zapisz</Btn>
              <Btn icon="mail" busy={busy === 'test'} onClick={test} disabled={!s.has_resend_key}>Wyślij test</Btn>
            </div>
            {s.email_log?.length > 0 && <div>
              <span className="label" style={{ fontSize: '.7rem', letterSpacing: '.14em', color: 'var(--dim)', fontWeight: 800 }}>Ostatnie wysyłki</span>
              {s.email_log.map((l: any) => {
                const ok = l.status_code >= 200 && l.status_code < 300;
                const pend = !l.status_code && !l.error && !l.net_error;
                return <div key={l.id} className="log-row"><span className={`pill ${ok ? 'done' : pend ? 'contacted' : 'new'}`}>{ok ? 'OK' : pend ? 'w toku' : 'błąd'}</span>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={l.response || l.error || l.net_error || ''}>{l.subject}{!ok && !pend && <small style={{ display: 'block', color: '#ff7a82' }}>{(l.response || l.error || l.net_error || '').slice(0, 120)}</small>}</span>
                  <small style={{ color: 'var(--dim)' }}>{fmtDT(l.at)}</small></div>;
              })}
            </div>}
          </div>
        </motion.section>
        <Users me={user} />
      </div>
    </motion.div>
  );
}

function Users({ me }: { me: User }) {
  const toast = useToast();
  const { data, reload } = useLoad(() => api('admin_users'), []);
  const [form, setForm] = useState<any>(null);
  const [del, setDel] = useState<any>(null);
  const save = async () => {
    try { await api('admin_user_save', { p: form }); toast({ kind: 'ok', title: form.id ? 'Zapisano' : 'Dodano użytkownika' }); setForm(null); reload(); }
    catch (e) { toast({ kind: 'err', title: 'Błąd', text: errorText(e) }); }
  };
  return (
    <motion.section variants={card} className="a-card">
      <h3><Icon name="user" size={18} />Użytkownicy panelu
        {me.role === 'admin' && <button className="more" onClick={() => setForm({ login: '', name: '', password: '', role: 'staff' })}>+ Dodaj</button>}</h3>
      <div className="list">
        {(data ?? []).map((u: any) => (
          <div key={u.id} className="row" style={{ cursor: 'default', opacity: u.active ? 1 : 0.5 }}>
            <span className="avatar">{(u.name || u.login).slice(0, 1).toUpperCase()}</span>
            <div className="main"><b>{u.name} {u.id === me.id && <span style={{ color: 'var(--dim)', fontWeight: 600 }}>(Ty)</span>}</b><small>{u.login} · {u.role === 'admin' ? 'administrator' : 'pracownik'}{!u.active ? ' · wyłączony' : ''}</small></div>
            {(me.role === 'admin' || u.id === me.id) && <Btn sm iconOnly icon="edit" onClick={() => setForm({ ...u, password: '' })} aria-label="Edytuj" />}
            {me.role === 'admin' && u.id !== me.id && <Btn sm iconOnly icon="trash" onClick={() => setDel(u)} aria-label="Usuń" />}
          </div>
        ))}
      </div>
      <AnimatePresence>
        {form && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
            <div className="form-grid" style={{ marginTop: 16 }}>
              <div className="field"><label>Login</label><input className="input" value={form.login} disabled={!!form.id} onChange={(e) => setForm({ ...form, login: e.target.value })} /></div>
              <div className="field"><label>Imię</label><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="field"><label>{form.id ? 'Nowe hasło (opcjonalnie)' : 'Hasło'}</label><input className="input" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></div>
              {me.role === 'admin' && form.id !== me.id && <div className="field"><label>Rola</label><select className="input select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="staff">Pracownik</option><option value="admin">Administrator</option></select></div>}
              {me.role === 'admin' && form.id && form.id !== me.id && <div className="toggle-row full" style={{ gridColumn: '1/-1' }}><b>Aktywny</b><Toggle on={form.active} onChange={(v) => setForm({ ...form, active: v })} /></div>}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}><Btn variant="ghost" onClick={() => setForm(null)}>Anuluj</Btn><Btn variant="primary" icon="check" onClick={save}>Zapisz</Btn></div>
          </motion.div>
        )}
      </AnimatePresence>
      <Confirm open={!!del} danger title={`Usunąć ${del?.name}?`} confirm="Usuń" onYes={async () => { await api('admin_user_delete', { p_id: del.id }); setDel(null); reload(); }} onNo={() => setDel(null)} />
    </motion.section>
  );
}
