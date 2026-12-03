import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from './Icon';
import './booking.css';
import { rpc, errorText } from '../lib/api';
import { SITE } from '../lib/config';

export default function FleetForm() {
  const [f, setF] = useState({ company: '', name: '', phone: '', email: '', size: '', message: '', hp: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      await rpc('public_inquiry', {
        p_kind: 'flota', p_name: f.name, p_phone: f.phone, p_email: f.email || null, p_company: f.company,
        p_fleet_size: f.size, p_description: f.message, p_hp: f.hp,
      });
      setSent(true);
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <AnimatePresence mode="wait">
      {!sent ? (
        <motion.form key="f" onSubmit={submit} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, y: -12 }}>
          <div className="form-grid">
            <div className="field"><label htmlFor="f-company">Firma</label><input id="f-company" className="input" required value={f.company} onChange={set('company')} autoComplete="organization" /></div>
            <div className="field"><label htmlFor="f-name">Osoba kontaktowa</label><input id="f-name" className="input" required minLength={2} value={f.name} onChange={set('name')} autoComplete="name" /></div>
            <div className="field"><label htmlFor="f-phone">Telefon</label><input id="f-phone" className="input" required type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" /></div>
            <div className="field"><label htmlFor="f-email">E-mail <span className="opt">(opcjonalnie)</span></label><input id="f-email" className="input" type="email" value={f.email} onChange={set('email')} autoComplete="email" /></div>
            <div className="field full">
              <span className="label">Liczba aut we flocie</span>
              <div className="chips">
                {['1–5', '6–15', '16–50', '50+'].map((s) => (
                  <motion.button type="button" key={s} className="chip" aria-pressed={f.size === s} whileTap={{ scale: 0.93 }} onClick={() => setF({ ...f, size: s })}>{s}</motion.button>
                ))}
              </div>
            </div>
            <div className="field full"><label htmlFor="f-msg">Czego potrzebujecie? <span className="opt">(opcjonalnie)</span></label><textarea id="f-msg" className="textarea" rows={3} value={f.message} onChange={set('message')} placeholder="np. sezonowa wymiana opon dla 12 aut, stała obsługa serwisowa…" /></div>
            <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.hp} onChange={set('hp')} name="website" />
          </div>
          {err && <p className="form-error" role="alert" style={{ marginTop: 16 }}>{err}</p>}
          <div className="bk-actions">
            <button className="btn btn-lg" type="submit" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="arrow" />}Wyślij zapytanie flotowe</button>
          </div>
        </motion.form>
      ) : (
        <motion.div key="ok" className="done" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}>
          <div className="done-mark"><Icon name="check" /></div>
          <h3 className="h3">Dziękujemy!</h3>
          <p className="bk-sub">Odezwiemy się, żeby omówić obsługę Waszej floty. Pilne? Zadzwoń: <a href={SITE.phoneHref}>{SITE.phone}</a></p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
