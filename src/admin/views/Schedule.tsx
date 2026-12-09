import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from '../../islands/Icon';
import { isoDay, parseDay, longDay, pad, errorText } from '../../lib/api';
import { api, useLoad, Loader, Btn, Confirm, useToast, ease } from '../ui';
import type { BookingDraft } from './BookingDrawer';

const DOW = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
const mondayOf = (iso: string) => { const d = parseDay(iso); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return isoDay(d); };
const addDays = (iso: string, n: number) => { const d = parseDay(iso); d.setDate(d.getDate() + n); return isoDay(d); };

export default function Schedule({ tick, query, onBooking, onChanged }: { tick: number; query: string; onBooking: (b: BookingDraft) => void; onChanged: () => void }) {
  const toast = useToast();
  const today = isoDay(new Date());
  const initial = new URLSearchParams(query).get('d') || today;
  const [day, setDay] = useState(initial);
  const [week, setWeek] = useState(mondayOf(initial));
  const [dir, setDir] = useState(1);
  const [confirm, setConfirm] = useState<null | { kind: 'close' | 'open' | 'reset' | 'block' | 'unblock'; hour?: number; id?: string }>(null);

  useEffect(() => { const d = new URLSearchParams(query).get('d'); if (d) { setDay(d); setWeek(mondayOf(d)); } }, [query]);
  const { data, loading, reload } = useLoad(() => api('admin_schedule', { p_from: week, p_to: addDays(week, 6) }), [week, tick]);

  useEffect(() => { api('admin_mark_seen', { p_entity: 'booking' }).catch(() => {}); }, [tick]);

  const days = data?.days ?? [];
  const cur = days.find((d: any) => d.day === day);
  const st = data?.settings;
  const hours: number[] = st ? Array.from({ length: st.close_hour - st.open_hour }, (_, i) => st.open_hour + i) : [];
  const byDay = useMemo(() => {
    const m: Record<string, any[]> = {};
    (data?.bookings ?? []).forEach((b: any) => (m[b.day] ||= []).push(b));
    return m;
  }, [data]);
  const dayBookings = byDay[day] ?? [];
  const nowHour = new Date().getHours();

  const shiftWeek = (n: number) => { setDir(n); const w = addDays(week, 7 * n); setWeek(w); setDay(n > 0 ? w : addDays(w, 0)); };
  const act = async (fn: string, args: any, msg: string) => {
    try { await api(fn, args); toast({ kind: 'ok', title: msg }); reload(); onChanged(); }
    catch (e) { toast({ kind: 'err', title: 'Nie udało się', text: errorText(e) }); }
    setConfirm(null);
  };
  const blockFor = (h: number) => cur?.blocks?.find((b: any) => b.hour === h || b.hour === null);
  const fullDayBlock = cur?.blocks?.find((b: any) => b.hour === null);

  if (!data && loading) return <Loader />;

  return (
    <div>
      <div className="week-strip">
        <Btn iconOnly icon="arrowL" onClick={() => shiftWeek(-1)} aria-label="Poprzedni tydzień" />
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          {days.map((d: any, i: number) => {
            const n = (byDay[d.day] ?? []).length;
            const capTotal = Object.values(d.capacity ?? {}).reduce((a: number, b: any) => a + Number(b), 0) as number;
            const dt = parseDay(d.day);
            return (
              <motion.button key={d.day} className={`ws-day ${d.day === day ? 'sel' : ''} ${d.day === today ? 'today' : ''} ${!d.open ? 'closed' : ''}`}
                onClick={() => setDay(d.day)}
                initial={{ opacity: 0, x: dir * 30 }} animate={{ opacity: d.open ? 1 : 0.5, x: 0, transition: { delay: i * 0.03 } }} exit={{ opacity: 0, x: -dir * 30 }}
                whileTap={{ scale: 0.95 }}>
                {d.day === day && <motion.span layoutId="ws-sel" className="sel-bg" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
                <small>{DOW[dt.getDay()]}</small>
                <b>{dt.getDate()}</b>
                {d.open && <span className="cnt">{n}/{capTotal}</span>}
                <div className="occ"><motion.i initial={{ width: 0 }} animate={{ width: capTotal ? `${(n / capTotal) * 100}%` : 0 }} transition={{ duration: 0.8, ease }} /></div>
              </motion.button>
            );
          })}
        </AnimatePresence>
        <Btn iconOnly icon="arrow" onClick={() => shiftWeek(1)} aria-label="Następny tydzień" />
      </div>

      <div className="day-head">
        <h2>{longDay(day)}</h2>
        {cur?.override && <span className="pill src">wyjątek{cur.override.note ? `: ${cur.override.note}` : ''}</span>}
        <div className="acts">
          {day !== today && <Btn sm onClick={() => { setDay(today); setWeek(mondayOf(today)); }}>Dziś</Btn>}
          {cur?.open && (
            <div className="stepper" title="Liczba stanowisk w tym dniu">
              <button onClick={() => cur.stations > 1 && act('admin_day_override', { p_day: day, p_is_open: true, p_stations: cur.stations - 1, p_note: cur.override?.note ?? null }, `Stanowiska: ${cur.stations - 1}`)} aria-label="Mniej stanowisk">−</button>
              <span>{cur.stations}<small style={{ fontSize: '.6rem', color: 'var(--dim)', display: 'block', marginTop: -4 }}>stan.</small></span>
              <button onClick={() => act('admin_day_override', { p_day: day, p_is_open: true, p_stations: cur.stations + 1, p_note: cur.override?.note ?? null }, `Stanowiska: ${cur.stations + 1}`)} aria-label="Więcej stanowisk">+</button>
            </div>
          )}
          {cur?.open
            ? <Btn sm icon="lock" onClick={() => setConfirm({ kind: 'close' })}>Zamknij dzień</Btn>
            : <Btn sm variant="ok" icon="check" onClick={() => setConfirm({ kind: 'open' })}>Otwórz dzień</Btn>}
          {cur?.override && <Btn sm variant="ghost" icon="refresh" onClick={() => act('admin_day_override', { p_day: day, p_is_open: null, p_stations: null, p_note: null }, 'Przywrócono ustawienia domyślne')}>Domyślnie</Btn>}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={day + (cur?.open ? 'o' : 'c')} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.3, ease }}>
          {!cur?.open ? (
            <div className="sched closed-day">
              <Icon name="lock" size={34} />
              <p style={{ margin: '12px 0 4px', fontWeight: 700, color: 'var(--text)' }}>Warsztat zamknięty w tym dniu</p>
              <p style={{ margin: 0 }}>Rezerwacje online są wyłączone. {dayBookings.length ? `Uwaga: ${dayBookings.length} wizyt(y) w grafiku.` : ''}</p>
            </div>
          ) : (
            <div className="sched" style={{ ['--st' as any]: cur.stations }}>
              <div className="sched-row head"><div>Godz.</div>{Array.from({ length: cur.stations }, (_, s) => <div key={s}>Stanowisko {s + 1}</div>)}</div>
              {fullDayBlock && <div style={{ padding: 12 }}><div className="slot-blocked" style={{ minHeight: 50 }}>Cały dzień zablokowany{fullDayBlock.reason ? ` — ${fullDayBlock.reason}` : ''} · <button className="a-btn sm" style={{ marginLeft: 8 }} onClick={() => act('admin_block_delete', { p_id: fullDayBlock.id }, 'Odblokowano')}>Odblokuj</button></div></div>}
              {hours.map((h, ri) => {
                const cap = cur.capacity?.[String(h)] ?? 0;
                const block = blockFor(h);
                return (
                  <motion.div key={h} className={`sched-row ${day === today && h === nowHour ? 'now' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: ri * 0.025 } }}>
                    <div className="hour-cell">
                      <b>{pad(h)}:00</b>
                      {block && block.hour !== null
                        ? <button onClick={() => setConfirm({ kind: 'unblock', id: block.id, hour: h })}>odblokuj</button>
                        : !fullDayBlock && <button onClick={() => setConfirm({ kind: 'block', hour: h })}>zablokuj</button>}
                    </div>
                    {Array.from({ length: cur.stations }, (_, si) => {
                      const s = si + 1;
                      const inCell = dayBookings.filter((x: any) => x.hour === h && x.station === s);
                      const b = inCell.find((x: any) => (x.duration ?? 60) === 60);
                      const halves = !b && inCell.length > 0;
                      return (
                        <div key={s} className="slot-cell">
                          {halves ? (
                            <div className="half-pair">
                              {[0, 30].map((m) => {
                                const hb = inCell.find((x: any) => (x.minute ?? 0) === m);
                                return hb ? (
                                  <motion.button key={m} layoutId={`bk-${hb.id}`} className={`bk-card half ${hb.source} ${hb.status}`} onClick={() => onBooking(hb)} whileTap={{ scale: 0.97 }}>
                                    {!hb.seen && hb.source === 'online' && <span className="unseen" />}
                                    <b><span className="t">{pad(h)}:{pad(m)}</span> {hb.name}</b>
                                    <small>{hb.kind === 'przeglad' ? 'Przegląd' : hb.service} · {hb.car || hb.phone}</small>
                                  </motion.button>
                                ) : s > cap ? (
                                  <div key={m} className="slot-blocked half">{block?.reason || 'zablokowane'}</div>
                                ) : (
                                  <button key={m} className="slot-empty half" onClick={() => onBooking({ day, hour: h, minute: m, station: s, kind: 'przeglad', service: 'Przegląd przed Świętami' })} aria-label={`Dodaj przegląd ${pad(h)}:${pad(m)}, stanowisko ${s}`}><Icon name="plus" /><span>{pad(h)}:{pad(m)}</span></button>
                                );
                              })}
                            </div>
                          ) : b ? (
                            <motion.button layoutId={`bk-${b.id}`} className={`bk-card ${b.source} ${b.status}`} onClick={() => onBooking(b)} whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}>
                              {!b.seen && b.source === 'online' && <span className="unseen" />}
                              <b>{b.name}</b>
                              <small>{b.service}</small>
                              <small>{b.car || b.phone}</small>
                            </motion.button>
                          ) : s > cap ? (
                            <div className="slot-blocked">{block?.reason || 'zablokowane'}</div>
                          ) : (
                            <button className="slot-empty" onClick={() => onBooking({ day, hour: h, station: s })} aria-label={`Dodaj wizytę ${pad(h)}:00, stanowisko ${s}`}><Icon name="plus" /></button>
                          )}
                        </div>
                      );
                    })}
                  </motion.div>
                );
              })}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      <div className="legend">
        <span><i style={{ background: 'var(--red)' }} />online</span>
        <span><i style={{ background: '#60a5fa' }} />telefon / panel</span>
        <span><i style={{ background: '#4ade80' }} />zakończona</span>
        <span><i style={{ background: 'repeating-linear-gradient(-45deg,#333 0 3px,transparent 3px 6px)', border: '1px solid #333' }} />zablokowane</span>
      </div>

      <Confirm open={confirm?.kind === 'close'} danger title={`Zamknąć ${longDay(day)}?`} text="Klienci nie będą mogli rezerwować tego dnia online. Istniejące wizyty zostaną w grafiku." confirm="Zamknij dzień"
        onYes={() => act('admin_day_override', { p_day: day, p_is_open: false, p_stations: null, p_note: null }, 'Dzień zamknięty')} onNo={() => setConfirm(null)} />
      <Confirm open={confirm?.kind === 'open'} title={`Otworzyć ${longDay(day)}?`} text={`Dzień będzie dostępny do rezerwacji z ${st?.stations ?? 2} stanowiskami.`} confirm="Otwórz dzień"
        onYes={() => act('admin_day_override', { p_day: day, p_is_open: true, p_stations: null, p_note: null }, 'Dzień otwarty')} onNo={() => setConfirm(null)} />
      <Confirm open={confirm?.kind === 'block'} title={`Zablokować ${pad(confirm?.hour ?? 0)}:00?`} text="Wszystkie stanowiska o tej godzinie przestaną być dostępne online." confirm="Zablokuj"
        onYes={() => act('admin_block_save', { p_day: day, p_hour: confirm?.hour, p_stations: null, p_reason: null }, 'Godzina zablokowana')} onNo={() => setConfirm(null)} />
      <Confirm open={confirm?.kind === 'unblock'} title={`Odblokować ${pad(confirm?.hour ?? 0)}:00?`} confirm="Odblokuj"
        onYes={() => act('admin_block_delete', { p_id: confirm?.id }, 'Godzina odblokowana')} onNo={() => setConfirm(null)} />
    </div>
  );
}
