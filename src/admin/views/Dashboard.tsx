import { motion } from 'motion/react';
import Icon from '../../islands/Icon';
import { shortDay, slotLabel, pad, parseDay } from '../../lib/api';
import { api, useLoad, Loader, CountUp, ago, ease, INQ_STATUS, EXTRAS } from '../ui';
import type { BookingDraft } from './BookingDrawer';

const stagger = { s: { transition: { staggerChildren: 0.06 } } };
const up = { h: { opacity: 0, y: 20 }, s: { opacity: 1, y: 0, transition: { duration: 0.5, ease } } };

export default function Dashboard({ tick, go, onBooking }: { tick: number; go: (r: any, q?: string) => void; onBooking: (b: BookingDraft) => void }) {
  const { data, loading, error } = useLoad(() => api('admin_dashboard'), [tick]);
  if (loading && !data) return <Loader />;
  if (error && !data) return <p className="form-error">{error}</p>;
  const d = data!;
  const k = d.kpi;
  const max = Math.max(1, ...d.chart.map((c: any) => c.count));
  const occ = k.capacity_today ? Math.round((k.today / k.capacity_today) * 100) : 0;
  const kpis = [
    { l: 'Wizyty dziś', v: k.today, i: 'calendar', bar: occ, sub: `${occ}% obłożenia` },
    { l: 'Wizyty w 7 dni', v: k.week, i: 'wheel' },
    { l: 'Nowe zapytania', v: k.new_inquiries, i: 'mail', click: () => go('zapytania') },
    { l: 'Klienci w bazie', v: k.clients, i: 'user', click: () => go('klienci') },
  ];
  return (
    <motion.div initial="h" animate="s" variants={stagger}>
      <div className="grid-kpi">
        {kpis.map((x) => (
          <motion.div key={x.l} variants={up} className="a-card kpi" onClick={x.click} style={{ cursor: x.click ? 'pointer' : undefined }} whileHover={{ y: -3 }}>
            <span className="ic"><Icon name={x.i} /></span>
            <div className="v"><CountUp value={x.v} /></div>
            <div className="l">{x.l}{x.sub && <> · <span style={{ color: 'var(--dim)' }}>{x.sub}</span></>}</div>
            {x.bar !== undefined && <div className="bar"><motion.i initial={{ width: 0 }} animate={{ width: `${x.bar}%` }} transition={{ duration: 1.1, ease, delay: 0.3 }} /></div>}
          </motion.div>
        ))}
      </div>
      <div className="dash-grid">
        <div className="col">
          <motion.div variants={up} className="a-card">
            <h3>Dzisiaj w grafiku <button className="more" onClick={() => go('grafik')}>Otwórz grafik →</button></h3>
            {d.today_bookings.length ? (
              <div className="list">
                {d.today_bookings.map((b: any, i: number) => (
                  <motion.button key={b.id} className="row" onClick={() => onBooking(b)} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.04 }}
                    style={b.hour === d.now_hour ? { borderColor: 'rgba(237,27,40,.5)' } : undefined}>
                    <span className="time">{pad(b.hour)}:{pad(b.minute ?? 0)}</span>
                    <div className="main"><b>{b.name}</b><small>{b.service}{b.car ? ` · ${b.car}` : ''} · stan. {b.station}</small></div>
                    <span className={`pill ${b.status}`}>{b.status === 'done' ? 'Zakończona' : b.hour === d.now_hour ? 'Teraz' : b.hour < d.now_hour ? 'Po czasie' : 'Czeka'}</span>
                  </motion.button>
                ))}
              </div>
            ) : <div className="empty">Brak wizyt na dziś.</div>}
          </motion.div>
          <motion.div variants={up} className="a-card">
            <h3>Rezerwacje · 14 dni</h3>
            <div className="chart">
              {d.chart.map((c: any, i: number) => (
                <div key={c.day} className={`c ${c.day < d.today ? 'past' : ''} ${c.day === d.today ? 'today' : ''}`} title={`${shortDay(c.day)}: ${c.count}`}>
                  <b>{c.count || ''}</b>
                  <motion.i initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 0.3 + i * 0.03, duration: 0.6, ease }} style={{ height: `${(c.count / max) * 100}%` }} />
                  <small>{parseDay(c.day).getDate()}</small>
                </div>
              ))}
            </div>
          </motion.div>
          <motion.div variants={up} className="a-card">
            <h3>Najbliższe wizyty</h3>
            {d.upcoming.length ? <div className="list">{d.upcoming.map((b: any) => (
              <button key={b.id} className="row" onClick={() => onBooking(b)}>
                <span className="time" style={{ minWidth: 92, fontSize: '.85rem' }}>{shortDay(b.day)}<br /><span style={{ color: 'var(--muted)' }}>{slotLabel(b.hour, b.minute ?? 0, b.duration ?? 60)}</span></span>
                <div className="main"><b>{b.name}</b><small>{b.service} · {b.phone}</small></div>
                {!b.seen && b.source === 'online' && <span className="new-dot" />}
              </button>
            ))}</div> : <div className="empty">Brak zaplanowanych wizyt.</div>}
          </motion.div>
        </div>
        <div className="col">
          <motion.div variants={up} className="a-card">
            <h3>Zapytania do obsługi <button className="more" onClick={() => go('zapytania')}>Wszystkie →</button></h3>
            {d.inquiries.length ? <div className="list">{d.inquiries.map((q: any) => (
              <button key={q.id} className="row" onClick={() => go('zapytania', `id=${q.id}`)}>
                <div className="main">
                  <b>{q.kind === 'flota' ? (q.company || q.name) : q.name}</b>
                  <small>{[q.make, q.model, q.year].filter(Boolean).join(' ') || q.description || '—'}{q.extras?.length ? ` · ${q.extras.map((e: string) => EXTRAS[e]).join(', ')}` : ''}</small>
                </div>
                <span className={`tag ${q.kind}`}>{q.kind}</span>
                <span className={`pill ${q.status}`}>{INQ_STATUS[q.status]}</span>
              </button>
            ))}</div> : <div className="empty">Wszystko obsłużone 👌</div>}
          </motion.div>
          <motion.div variants={up} className="a-card">
            <h3>Ostatnia aktywność</h3>
            {d.activity.length ? d.activity.map((a: any) => (
              <div key={a.id} className="act-item"><i className={a.kind} /><div>{a.message}<small>{ago(a.at)}</small></div></div>
            )) : <div className="empty">Jeszcze nic się nie wydarzyło.</div>}
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}
