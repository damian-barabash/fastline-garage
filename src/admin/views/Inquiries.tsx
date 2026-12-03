import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import Icon from '../../islands/Icon';
import { errorText, isoDay } from '../../lib/api';
import { api, useLoad, Loader, Btn, Drawer, D, Confirm, Segmented, useToast, INQ_STATUS, EXTRAS, ago, fmtDT } from '../ui';
import type { BookingDraft } from './BookingDrawer';

const COLS = ['new', 'contacted', 'scheduled', 'closed'] as const;

export default function Inquiries({ tick, query, onChanged, onBooking }: { tick: number; query: string; onChanged: () => void; onBooking: (b: BookingDraft) => void }) {
  const toast = useToast();
  const [kind, setKind] = useState<'all' | 'mechanika' | 'flota'>('all');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(new URLSearchParams(query).get('id'));
  const [note, setNote] = useState('');
  const [sched, setSched] = useState('');
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const { data, setData, loading, reload } = useLoad(() => api('admin_inquiries', { p_kind: null, p_status: null, p_q: null }), [tick]);

  useEffect(() => { const id = new URLSearchParams(query).get('id'); if (id) setOpenId(id); }, [query]);
  const all: any[] = data ?? [];
  const list = useMemo(() => all.filter((i) => (kind === 'all' || i.kind === kind) &&
    (!q || [i.name, i.phone, i.email, i.make, i.model, i.company, i.description, i.ref].join(' ').toLowerCase().includes(q.toLowerCase()))), [all, kind, q]);
  const cur = all.find((i) => i.id === openId);

  useEffect(() => {
    if (!cur) return;
    setNote(cur.internal_note ?? '');
    setSched(cur.scheduled_at ? new Date(cur.scheduled_at).toISOString().slice(0, 16) : '');
    if (!cur.seen) api('admin_mark_seen', { p_entity: 'inquiry', p_id: cur.id }).then(() => { setData(all.map((x) => x.id === cur.id ? { ...x, seen: true } : x)); onChanged(); }).catch(() => {});
  }, [openId, cur?.id]);

  const update = async (id: string, p: any, msg?: string) => {
    setBusy(true);
    try {
      const r = await api('admin_inquiry_update', { p_id: id, p });
      setData(all.map((x) => (x.id === id ? r : x)));
      if (msg) toast({ kind: 'ok', title: msg });
      onChanged();
    } catch (e) { toast({ kind: 'err', title: 'Błąd', text: errorText(e) }); }
    finally { setBusy(false); }
  };
  const move = (i: any, dir: 1 | -1) => {
    const idx = COLS.indexOf(i.status) + dir;
    if (idx < 0 || idx >= COLS.length) return;
    update(i.id, { status: COLS[idx] }, `→ ${INQ_STATUS[COLS[idx]]}`);
  };

  if (loading && !data) return <Loader />;
  const counts = { all: all.length, mechanika: all.filter((i) => i.kind === 'mechanika').length, flota: all.filter((i) => i.kind === 'flota').length };

  return (
    <div>
      <div className="toolbar">
        <Segmented id="inq" value={kind} onChange={setKind} options={[{ v: 'all', l: 'Wszystkie', n: counts.all }, { v: 'mechanika', l: 'Mechanika', n: counts.mechanika }, { v: 'flota', l: 'Floty', n: counts.flota }]} />
        <div className="search"><Icon name="search" /><input className="input" placeholder="Szukaj: imię, telefon, auto…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Btn icon="refresh" sm onClick={reload}>Odśwież</Btn>
      </div>
      <LayoutGroup>
        <div className="kanban">
          {COLS.map((c) => {
            const items = list.filter((i) => i.status === c);
            return (
              <div key={c} className="kcol">
                <header><span className={`pill ${c}`}>{INQ_STATUS[c]}</span><span className="n">{items.length}</span></header>
                <AnimatePresence mode="popLayout">
                  {items.map((i) => (
                    <motion.div key={i.id} layout layoutId={`inq-${i.id}`} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}>
                      <button className="kcard" onClick={() => setOpenId(i.id)}>
                        {!i.seen && <span className="new-dot" />}
                        <b>{i.kind === 'flota' ? (i.company || i.name) : i.name}</b>
                        <small>{[i.make, i.model, i.year].filter(Boolean).join(' ') || i.phone || i.email}</small>
                        {i.description && <p>{i.description}</p>}
                        <div className="meta">
                          <span className={`tag ${i.kind}`}>{i.kind}</span>
                          {i.extras?.map((e: string) => <span key={e} className="tag">{EXTRAS[e]}</span>)}
                          <time>{ago(i.created_at)}</time>
                        </div>
                      </button>
                      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                        {c !== 'new' && <Btn sm iconOnly icon="arrowL" onClick={() => move(i, -1)} aria-label="Wstecz" />}
                        {c !== 'closed' && <Btn sm icon="arrow" style={{ flex: 1 }} onClick={() => move(i, 1)}>{INQ_STATUS[COLS[COLS.indexOf(c) + 1]]}</Btn>}
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>
                {!items.length && <div className="empty" style={{ padding: 16, fontSize: '.85rem' }}>Pusto</div>}
              </div>
            );
          })}
        </div>
      </LayoutGroup>

      <Drawer open={!!cur} onClose={() => { setOpenId(null); history.replaceState(null, '', '#/zapytania'); }}
        title={cur ? <>{cur.kind === 'flota' ? 'Zapytanie flotowe' : 'Mechanika'} <span style={{ color: 'var(--dim)' }}>{cur.ref}</span></> : ''}
        footer={cur && <>
          <Btn variant="danger" iconOnly icon="trash" onClick={() => setDel(true)} aria-label="Usuń" />
          <span className="grow" />
          <Btn icon="calendar" onClick={() => onBooking({ day: isoDay(new Date()), hour: null, station: null, name: cur.name, phone: cur.phone ?? '', car: [cur.make, cur.model].filter(Boolean).join(' '), notes: cur.description, service: cur.kind === 'flota' ? 'Flota' : 'Mechanika', client_id: cur.client_id })}>Do grafiku</Btn>
          <Btn variant="primary" icon="check" busy={busy} onClick={() => update(cur.id, { internal_note: note, scheduled_at: sched ? new Date(sched).toISOString() : '' }, 'Zapisano')}>Zapisz</Btn>
        </>}>
        {cur && <>
          <D><Segmented id="inq-st" value={cur.status} onChange={(s) => update(cur.id, { status: s }, `Status: ${INQ_STATUS[s]}`)} options={COLS.map((c) => ({ v: c, l: INQ_STATUS[c] }))} /></D>
          <D className="info-grid">
            {cur.company && <div className="info full"><small>Firma</small><b>{cur.company}</b></div>}
            <div className="info"><small>Klient</small><b>{cur.name}</b></div>
            <div className="info"><small>Wpłynęło</small><b>{fmtDT(cur.created_at)}</b></div>
            {cur.phone && <div className="info"><small>Telefon</small><a href={`tel:${cur.phone}`}>{cur.phone}</a></div>}
            {cur.email && <div className="info"><small>E-mail</small><a href={`mailto:${cur.email}`}>{cur.email}</a></div>}
            {(cur.make || cur.model) && <div className="info"><small>Auto</small><b>{[cur.make, cur.model, cur.year].filter(Boolean).join(' ')}</b></div>}
            {cur.fleet_size && <div className="info"><small>Wielkość floty</small><b>{cur.fleet_size}</b></div>}
            {cur.preferred_date && <div className="info"><small>Preferowany termin</small><b>{cur.preferred_date}</b></div>}
            {cur.extras?.length > 0 && <div className="info"><small>Dodatkowo</small><b>{cur.extras.map((e: string) => EXTRAS[e]).join(', ')}</b></div>}
            {cur.description && <div className="info full"><small>Opis</small><b style={{ fontWeight: 500, whiteSpace: 'pre-wrap' }}>{cur.description}</b></div>}
          </D>
          <D className="status-row">
            {cur.phone && <a className="a-btn" href={`tel:${cur.phone}`}><Icon name="phone" />Zadzwoń</a>}
            {cur.email && <a className="a-btn" href={`mailto:${cur.email}?subject=${encodeURIComponent('Fastline Garage — termin wizyty')}`}><Icon name="mail" />Odpisz</a>}
          </D>
          <D className="field"><label>Umówiony termin</label><input type="datetime-local" className="input" value={sched} onChange={(e) => setSched(e.target.value)} /></D>
          <D className="field"><label>Notatka wewnętrzna</label><textarea className="textarea" value={note} onChange={(e) => setNote(e.target.value)} placeholder="np. wycena 650 zł, części na czwartek" /></D>
        </>}
      </Drawer>
      <Confirm open={del} danger title="Usunąć zapytanie?" text="Tej operacji nie można cofnąć." confirm="Usuń"
        onYes={async () => { await api('admin_inquiry_delete', { p_id: cur.id }); setDel(false); setOpenId(null); reload(); onChanged(); toast({ kind: 'ok', title: 'Usunięto' }); }} onNo={() => setDel(false)} />
    </div>
  );
}
