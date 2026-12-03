import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from './Icon';
import { rpc, errorText } from '../lib/api';
import { SITE } from '../lib/config';
import { stepAnim } from './WulkFlow';

export default function MechForm({ onClose, compactIntro = false }: { onClose?: () => void; compactIntro?: boolean }) {
  const [f, setF] = useState({ name: '', contact: '', make: '', model: '', year: '', description: '', preferred: '', hp: '' });
  const [extras, setExtras] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const toggle = (x: string) => setExtras((p) => (p.includes(x) ? p.filter((y) => y !== x) : [...p, x]));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const isMail = f.contact.includes('@');
    try {
      await rpc('public_inquiry', {
        p_kind: 'mechanika', p_name: f.name,
        p_phone: isMail ? null : f.contact, p_email: isMail ? f.contact.trim() : null,
        p_make: f.make, p_model: f.model, p_year: f.year, p_description: f.description,
        p_preferred_date: f.preferred, p_extras: extras, p_hp: f.hp,
      });
      setSent(true);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence mode="wait">
      {!sent ? (
        <motion.div key="m-form" {...stepAnim}>
          <h2 className="bk-h">Mechanika</h2>
          <p className="bk-sub" style={{ fontSize: compactIntro ? undefined : '1.08rem' }}>Opowiedz nam, czego potrzebuje Twoje auto. Ustalimy zakres prac i dobierzemy termin.</p>
          <div className="mech-call">
            <motion.a whileTap={{ scale: 0.96 }} className="btn btn-lg" href={SITE.phoneHref}><Icon name="phone" />Zadzwoń: {SITE.phone}</motion.a>
            <a className="mail-box" href={`mailto:${SITE.email}`}><Icon name="mail" />{SITE.email}</a>
          </div>
          <div className="or">lub napisz</div>
          <form onSubmit={submit}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="m-name">Imię</label>
                <input id="m-name" className="input" required minLength={2} autoComplete="given-name" value={f.name} onChange={set('name')} />
              </div>
              <div className="field">
                <label htmlFor="m-contact">Telefon lub e-mail do odpowiedzi</label>
                <input id="m-contact" className="input" required autoComplete="tel" value={f.contact} onChange={set('contact')} placeholder="600 100 200 lub jan@firma.pl" />
              </div>
              <div className="field">
                <label htmlFor="m-make">Marka</label>
                <input id="m-make" className="input" required value={f.make} onChange={set('make')} placeholder="np. Volkswagen" />
              </div>
              <div className="field" style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 12 }}>
                <div className="field">
                  <label htmlFor="m-model">Model</label>
                  <input id="m-model" className="input" required value={f.model} onChange={set('model')} placeholder="np. Passat" />
                </div>
                <div className="field">
                  <label htmlFor="m-year">Rok</label>
                  <input id="m-year" className="input" required inputMode="numeric" pattern="(19|20)[0-9]{2}" maxLength={4} value={f.year} onChange={set('year')} placeholder="2016" />
                </div>
              </div>
              <div className="field full">
                <label htmlFor="m-desc">Opis problemu lub usługi</label>
                <textarea id="m-desc" className="textarea" required rows={4} value={f.description} onChange={set('description')} placeholder="np. stuki z przodu na nierównościach, przegląd przed zimą…" />
              </div>
              <div className="field full">
                <label htmlFor="m-pref">Preferowany termin <span className="opt">(opcjonalnie)</span></label>
                <input id="m-pref" className="input" value={f.preferred} onChange={set('preferred')} placeholder="np. przyszły wtorek rano" />
              </div>
              <div className="field full">
                <span className="label">Dodatkowo <span className="opt">(opcjonalnie)</span></span>
                <div className="extras">
                  <label className="check"><input type="checkbox" checked={extras.includes('door-to-door')} onChange={() => toggle('door-to-door')} /><div><strong>Door-to-door</strong><span>Odbierzemy i odwieziemy auto</span></div></label>
                  <label className="check"><input type="checkbox" checked={extras.includes('auto-zastepcze')} onChange={() => toggle('auto-zastepcze')} /><div><strong>Samochód zastępczy</strong><span>Na czas serwisu</span></div></label>
                </div>
              </div>
              <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={f.hp} onChange={set('hp')} name="website" />
            </div>
            <AnimatePresence>{err && <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="form-error" role="alert" style={{ marginTop: 16 }}>{err}</motion.p>}</AnimatePresence>
            <div className="bk-actions">
              <button className="btn btn-lg" type="submit" disabled={busy}>{busy ? <span className="spinner" /> : <Icon name="mail" />}Wyślij zapytanie o termin</button>
            </div>
            <p className="form-note" style={{ marginTop: 14 }}>Wiadomość trafi na {SITE.email}. <a href="/polityka-prywatnosci/" target="_blank">Polityka prywatności</a></p>
          </form>
        </motion.div>
      ) : (
        <motion.div key="m-done" {...stepAnim} className="done">
          <motion.div className="done-mark" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <motion.path d="m5 12.5 4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.25, duration: 0.5 }} />
            </svg>
          </motion.div>
          <h2 className="bk-h">Wiadomość wysłana</h2>
          <p className="bk-sub">Dziękujemy za wiadomość. Skontaktujemy się z Tobą, żeby ustalić termin wizyty.</p>
          <div className="bk-actions" style={{ justifyContent: 'center' }}>
            <a className="btn btn-ghost" href={SITE.phoneHref}><Icon name="phone" />{SITE.phone}</a>
            {onClose && <button className="btn" onClick={onClose}>Gotowe</button>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
