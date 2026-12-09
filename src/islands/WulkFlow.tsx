import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from './Icon';
import { rpc, errorText, isoDay, parseDay, longDay, slotLabel, pad, MONTHS } from '../lib/api';
import { SITE, WULK_SERVICES, PROMO } from '../lib/config';
import { track } from '../lib/pixel';

type Slot = { hour: number; minute?: number; free: number };
type Day = { day: string; open: boolean; available: boolean; slots: Slot[] };
type Done = { ref: string; day: string; hour: number; minute?: number; duration?: number; service: string; name: string; email?: string };
export type FlowKind = 'wulkanizacja' | 'przeglad';

const ease = [0.22, 1, 0.36, 1] as const;
export const stepAnim = {
  initial: { opacity: 0, x: 40, filter: 'blur(6px)' },
  animate: { opacity: 1, x: 0, filter: 'blur(0px)', transition: { duration: 0.5, ease } },
  exit: { opacity: 0, x: -40, filter: 'blur(6px)', transition: { duration: 0.28, ease } },
};

function icsFile(d: Done) {
  const ymd = d.day.replace(/-/g, '');
  const start = d.hour * 60 + (d.minute ?? 0);
  const end = start + (d.duration ?? 60);
  const hm = (t: number) => `${pad(Math.floor(t / 60))}${pad(t % 60)}00`;
  const body = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Fastline Garage//PL', 'BEGIN:VEVENT',
    `UID:${d.ref}@fastline-garage.pl`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART;TZID=Europe/Warsaw:${ymd}T${hm(start)}`,
    `DTEND;TZID=Europe/Warsaw:${ymd}T${hm(end)}`,
    `SUMMARY:Fastline Garage — ${d.service}`,
    `LOCATION:Fastline Garage\\, ${SITE.street}\\, ${SITE.postal} ${SITE.city}`,
    `DESCRIPTION:Rezerwacja ${d.ref}. Tel. ${SITE.phone}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  return URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
}

export default function WulkFlow({ onStep, onClose, kind = 'wulkanizacja' }: { onStep?: (n: number) => void; onClose?: () => void; kind?: FlowKind }) {
  const promo = kind === 'przeglad';
  const dur = promo ? 30 : 60;
  const [step, setStep] = useState(0);
  const [services, setServices] = useState<string[]>(WULK_SERVICES);
  const [today, setToday] = useState<string>(isoDay(new Date()));
  const [horizon, setHorizon] = useState(60);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [days, setDays] = useState<Record<string, Day>>({});
  const [loading, setLoading] = useState(true);
  const [day, setDay] = useState<string | null>(null);
  const [hour, setHour] = useState<number | null>(null);
  const [minute, setMinute] = useState(0);
  const [form, setForm] = useState({ name: '', phone: '', email: '', car: '', wheel: '', notes: '' });
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (sv: string) => { setPicked((p) => (p.includes(sv) ? p.filter((x) => x !== sv) : [...p, sv])); setErr(''); };
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  useEffect(() => { onStep?.(step); }, [step]);

  useEffect(() => {
    rpc('public_config').then((c) => {
      if (Array.isArray(c?.services) && c.services.length) setServices(c.services);
      if (c?.today) { setToday(c.today); const t = parseDay(c.today); setMonth(new Date(t.getFullYear(), t.getMonth(), 1)); }
      if (c?.horizon_days) setHorizon(c.horizon_days);
    }).catch(() => {});
  }, []);

  const load = async (m: Date, autoselect = false) => {
    setLoading(true);
    const from = isoDay(m);
    const to = isoDay(new Date(m.getFullYear(), m.getMonth() + 1, 0));
    try {
      const res: Day[] = await rpc('public_availability', promo ? { p_from: from, p_to: to, p_kind: 'przeglad' } : { p_from: from, p_to: to });
      const map: Record<string, Day> = {};
      res.forEach((d) => (map[d.day] = d));
      setDays((prev) => ({ ...prev, ...map }));
      if (autoselect && !day) {
        const first = res.find((d) => d.available);
        if (first) setDay(first.day);
        else if (res.length && m.getMonth() === parseDay(today).getMonth()) {
          const next = new Date(m.getFullYear(), m.getMonth() + 1, 1);
          setMonth(next);
        }
      }
      setErr('');
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(month, true); }, [month]);

  const grid = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    return [...Array(offset).fill(null), ...Array.from({ length: count }, (_, i) => isoDay(new Date(month.getFullYear(), month.getMonth(), i + 1)))];
  }, [month]);

  const t0 = parseDay(today);
  const canPrev = month > new Date(t0.getFullYear(), t0.getMonth(), 1);
  const maxDate = promo ? parseDay(PROMO.until) : new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + horizon);
  const canNext = new Date(month.getFullYear(), month.getMonth() + 1, 1) <= maxDate;
  const sel = day ? days[day] : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promo && !picked.length) return setErr('Wybierz co najmniej jedną usługę.');
    if (form.car.trim().length < 2) return setErr('Podaj model auta.');
    setBusy(true); setErr('');
    try {
      const r: Done = await rpc('public_book', {
        p_day: day, p_hour: hour, p_name: form.name, p_phone: form.phone, p_email: form.email,
        p_services: promo ? [] : services.filter((x) => picked.includes(x)),
        p_car: form.car, p_wheel_size: promo ? '' : form.wheel, p_notes: form.notes,
        ...(promo ? { p_kind: 'przeglad', p_minute: minute } : {}),
      });
      setDone(r);
      setStep(2);
      track('Schedule', { content_name: r.service || (promo ? PROMO.name : 'Wulkanizacja') });
    } catch (e: any) {
      setErr(errorText(e));
      if (e?.code === 'slot_taken' || e?.code === 'slot_unavailable') {
        setHour(null);
        await load(month);
        setTimeout(() => setStep(0), 1600);
      }
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <AnimatePresence mode="wait">
      {step === 0 && (
        <motion.div key="cal" {...stepAnim}>
          <h2 className="bk-h">Wybierz termin</h2>
          <p className="bk-sub">{promo
            ? <>Przegląd trwa 30 minut, cena {PROMO.price} zł. Terminy do {PROMO.untilLabel}.</>
            : <>Wizyta trwa 60 minut. Wybierz dzień i godzinę.</>}</p>
          <div className="cal-wrap">
            <div className="cal">
              <div className="cal-head">
                <button className="bk-icon-btn" disabled={!canPrev} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} aria-label="Poprzedni miesiąc"><Icon name="arrowL" /></button>
                <AnimatePresence mode="wait">
                  <motion.strong key={month.toISOString()} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.25 }}>
                    {MONTHS[month.getMonth()]} {month.getFullYear()}
                  </motion.strong>
                </AnimatePresence>
                <button className="bk-icon-btn" disabled={!canNext} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} aria-label="Następny miesiąc"><Icon name="arrow" /></button>
              </div>
              <div className="cal-dow">{['PN', 'WT', 'ŚR', 'CZ', 'PT', 'SO', 'ND'].map((d) => <span key={d}>{d}</span>)}</div>
              <motion.div className="cal-grid" key={month.toISOString()} initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.008 } } }}>
                {grid.map((iso, i) => {
                  if (!iso) return <span key={`e${i}`} />;
                  const d = days[iso];
                  const past = iso < today;
                  const cls = past ? 'past' : d?.available ? 'avail' : d?.open ? 'full' : 'off';
                  return (
                    <motion.button
                      key={iso}
                      variants={{ h: { opacity: 0, scale: 0.85 }, s: { opacity: 1, scale: 1 } }}
                      whileTap={d?.available ? { scale: 0.88 } : undefined}
                      className={`cal-day ${loading && !d ? 'off' : cls} ${iso === today ? 'today' : ''} ${iso === day ? 'sel' : ''}`}
                      disabled={!d?.available}
                      onClick={() => { setDay(iso); setHour(null); }}
                      aria-label={longDay(iso)}
                      aria-pressed={iso === day}
                    >
                      {parseDay(iso).getDate()}
                    </motion.button>
                  );
                })}
              </motion.div>
              <div className="cal-legend"><span><i />wolne terminy</span><span><i className="x" />brak / zamknięte</span></div>
            </div>

            <div>
              <AnimatePresence mode="wait">
                <motion.div key={day ?? 'none'} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35, ease }}>
                  {loading && !sel ? (
                    <div className={`slots ${promo ? 'half' : ''}`}>{Array.from({ length: promo ? 12 : 8 }, (_, i) => <div key={i} className="skeleton" style={{ height: 62 }} />)}</div>
                  ) : sel ? (
                    <>
                      <p className="slots-title">Dostępne godziny · <b>{longDay(sel.day)}</b></p>
                      <div className={`slots ${promo ? 'half' : ''}`}>
                        {sel.slots.map((s, i) => (
                          <motion.button
                            key={`${s.hour}-${s.minute ?? 0}`}
                            className={`slot ${hour === s.hour && minute === (s.minute ?? 0) ? 'sel' : ''}`}
                            disabled={s.free <= 0}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i * 0.025, 0.4) } }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => { setHour(s.hour); setMinute(s.minute ?? 0); setErr(''); setTimeout(() => setStep(1), 160); }}
                          >
                            <strong>{promo ? `${pad(s.hour)}:${pad(s.minute ?? 0)}` : slotLabel(s.hour)}</strong>
                            <small className={s.free === 1 ? 'last' : ''}>{s.free <= 0 ? 'zajęte' : s.free === 1 ? (promo ? 'ostatnie' : 'ostatnie stanowisko') : 'wolne'}</small>
                          </motion.button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="bk-sub">Wybierz dzień w kalendarzu, żeby zobaczyć godziny.</p>
                  )}
                </motion.div>
              </AnimatePresence>
              {err && <p className="form-error" role="alert" style={{ marginTop: 14 }}>{err}</p>}
            </div>
          </div>
        </motion.div>
      )}

      {step === 1 && day && hour !== null && (
        <motion.form key="form" {...stepAnim} onSubmit={submit} noValidate={false}>
          <h2 className="bk-h">Twoje dane</h2>
          <p className="bk-sub">{promo ? 'Imię, telefon, e-mail i model auta.' : 'Imię, telefon, e-mail, model auta i usługi — możesz zaznaczyć kilka.'}</p>
          <div className="picked">
            <Icon name="calendar" />
            <span><b>{longDay(day)}</b> · {slotLabel(hour, minute, dur)}{promo && <> · {PROMO.name}, {PROMO.price} zł</>}</span>
            <button type="button" onClick={() => setStep(0)}>Zmień termin</button>
          </div>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="w-name">Imię</label>
              <input id="w-name" className="input" required minLength={2} autoComplete="given-name" value={form.name} onChange={set('name')} placeholder="np. Anna" />
            </div>
            <div className="field">
              <label htmlFor="w-phone">Telefon</label>
              <input id="w-phone" className="input" required type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} placeholder="np. 600 100 200" />
            </div>
            <div className="field full">
              <label htmlFor="w-email">E-mail</label>
              <input id="w-email" className="input" required type="email" inputMode="email" autoComplete="email" value={form.email} onChange={set('email')} placeholder="np. anna@gmail.com" />
            </div>
            {!promo && <div className="field full">
              <span className="label">Usługi <span className="opt">(możesz wybrać kilka)</span></span>
              <div className="chips" role="group" aria-label="Usługi">
                {services.map((s) => {
                  const on = picked.includes(s);
                  return (
                    <motion.button type="button" key={s} className="chip chip-check" aria-pressed={on} whileTap={{ scale: 0.93 }} onClick={() => toggle(s)}>
                      <span className="tick" aria-hidden="true">{on && <motion.svg viewBox="0 0 24 24" initial={{ scale: 0 }} animate={{ scale: 1 }}><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></motion.svg>}</span>
                      {s}
                    </motion.button>
                  );
                })}
              </div>
            </div>}
            <div className={`field ${promo ? 'full' : ''}`}>
              <label htmlFor="w-car">Model auta</label>
              <input id="w-car" className="input" required minLength={2} autoComplete="off" value={form.car} onChange={set('car')} placeholder="np. Skoda Octavia" />
            </div>
            {!promo && <div className="field">
              <label htmlFor="w-wheel">Rozmiar kół <span className="opt">(opcjonalnie)</span></label>
              <input id="w-wheel" className="input" value={form.wheel} onChange={set('wheel')} placeholder="np. 205/55 R16" />
            </div>}
            <div className="field full">
              <label htmlFor="w-notes">Uwagi <span className="opt">(opcjonalnie)</span></label>
              <textarea id="w-notes" className="textarea" rows={3} value={form.notes} onChange={set('notes')} placeholder={promo ? 'np. stuka coś z przodu przy hamowaniu' : 'np. opony na przechowaniu u Was'} />
            </div>
          </div>
          <AnimatePresence>{err && <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="form-error" role="alert" style={{ marginTop: 16 }}>{err}</motion.p>}</AnimatePresence>
          <div className="bk-actions">
            <button className="btn btn-lg" type="submit" disabled={busy}>
              {busy ? <span className="spinner" /> : <Icon name="check" />}
              Potwierdź rezerwację
            </button>
          </div>
          <p className="form-note" style={{ marginTop: 14 }}>Wysyłając formularz, zgadzasz się na kontakt w sprawie wizyty. <a href="/polityka-prywatnosci/" target="_blank">Polityka prywatności</a></p>
        </motion.form>
      )}

      {step === 2 && done && (
        <motion.div key="done" {...stepAnim} className="done">
          <motion.div className="done-mark" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 16 }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <motion.path d="m5 12.5 4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.25, duration: 0.5 }} />
            </svg>
          </motion.div>
          <h2 className="bk-h">Rezerwacja potwierdzona</h2>
          <p className="bk-sub" style={{ marginBottom: 0 }}>Do zobaczenia w Fastline Garage, {done.name}! Numer rezerwacji: <b style={{ color: 'var(--text)' }}>{done.ref}</b></p>
          <dl className="summary">
            {[
              ['Data', longDay(done.day)],
              ['Godzina', slotLabel(done.hour, done.minute ?? 0, done.duration ?? dur)],
              [done.service.includes(',') ? 'Usługi' : 'Usługa', done.service],
              ...(promo ? [['Cena', `${PROMO.price} zł`]] : []),
              ...(done.email ? [['E-mail', done.email]] : []),
              ['Adres', `Fastline Garage, ${SITE.street}, ${SITE.postal} ${SITE.city}`],
            ].map(([k, v], i) => (
              <motion.div key={k} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.35 + i * 0.07 }}>
                <dt>{k}</dt><dd>{v}</dd>
              </motion.div>
            ))}
          </dl>
          <div className="bk-actions">
            <a className="btn btn-ghost" href={icsFile(done)} download={`fastline-garage-${done.ref}.ics`}><Icon name="calendar" />Dodaj do kalendarza</a>
            <a className="btn btn-ghost" href={SITE.mapsUrl} target="_blank" rel="noopener"><Icon name="pin" />Jak dojechać</a>
            {onClose && <button className="btn" onClick={onClose}>Gotowe</button>}
          </div>
          <p className="form-note" style={{ marginTop: 16 }}>Chcesz zmienić termin? Zadzwoń: <a href={SITE.phoneHref}>{SITE.phone}</a></p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
