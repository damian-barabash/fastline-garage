import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from '../../islands/Icon';
import { errorText, longDay, slotLabel } from '../../lib/api';
import { api, Btn, Drawer, D, Confirm, useToast, BOOKING_STATUS, SOURCE, fmtDT } from '../ui';

// kilka usług w jednym polu „A, B” — kolejność jak w ustawieniach, nieznane wpisy zostają na końcu
const svcList = (v?: string) => (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
const toggleSvc = (v: string | undefined, sv: string, all: string[]) => {
  const cur = svcList(v); const next = cur.includes(sv) ? cur.filter((x) => x !== sv) : [...cur, sv];
  return [...all.filter((x) => next.includes(x)), ...next.filter((x) => !all.includes(x))].join(', ');
};

export type BookingDraft = {
  id?: string; day: string; hour: number | null; minute?: number; station: number | null; kind?: 'wulkanizacja' | 'przeglad'; duration?: number;
  service?: string; name?: string; phone?: string; email?: string; car?: string; wheel_size?: string; notes?: string; internal_note?: string;
  status?: string; source?: string; ref?: string; created_at?: string; client_id?: string | null;
};

export default function BookingDrawer({ draft, onClose, onSaved }: { draft: BookingDraft | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<BookingDraft | null>(draft);
  const [sched, setSched] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState<null | 'cancelled'>(null);
  const editing = !!f?.id;

  useEffect(() => { if (draft) { setF(draft); setErr(''); } }, [draft]);
  useEffect(() => {
    if (!f?.day) return;
    api('admin_schedule', { p_from: f.day, p_to: f.day }).then(setSched).catch(() => setSched(null));
  }, [f?.day]);

  const set = (k: keyof BookingDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((p) => ({ ...p!, [k]: e.target.value }));

  const day = sched?.days?.[0];
  const st = sched?.settings;
  const hours: number[] = st ? Array.from({ length: st.close_hour - st.open_hour }, (_, i) => st.open_hour + i) : [];
  const promo = f?.kind === 'przeglad';
  const dur = promo ? 30 : 60;
  // wizyty na tym samym stanowisku, które nachodzą na wybrany przedział (godzina lub pół godziny)
  const taken = (h: number, m = 0) => (sched?.bookings ?? []).filter((b: any) => b.hour === h && b.id !== f?.id
    && ((b.duration ?? 60) === 60 || dur === 60 || (b.minute ?? 0) === m));
  const freeAt = (h: number, m = 0) => cap(h) - new Set(taken(h, m).map((b: any) => b.station)).size;
  const times: [number, number][] = hours.flatMap((h) => (promo ? [[h, 0], [h, 30]] : [[h, 0]]) as [number, number][]);
  const setKind = (k: 'wulkanizacja' | 'przeglad') => setF((p) => ({
    ...p!, kind: k, minute: k === 'przeglad' ? (p!.minute ?? 0) : 0, station: null,
    service: k === 'przeglad' ? (p!.service || 'Przegląd przed Świętami') : (p!.service === 'Przegląd przed Świętami' ? '' : p!.service),
  }));
  const cap = (h: number) => day?.capacity?.[String(h)] ?? 0;
  const stationsMax = day?.stations ?? st?.stations ?? 2;

  const save = async (status?: string) => {
    if (!f) return;
    setBusy(true); setErr('');
    try {
      await api('admin_booking_save', { p: { ...f, hour: f.hour, minute: promo ? (f.minute ?? 0) : 0, kind: f.kind ?? 'wulkanizacja', station: f.station ?? '', status: status ?? f.status ?? 'confirmed', source: f.source ?? 'phone' } });
      toast({ kind: 'ok', title: editing ? (status ? `Status: ${BOOKING_STATUS[status]}` : 'Zapisano zmiany') : 'Wizyta dodana do grafiku', text: `${longDay(f.day)} · ${slotLabel(Number(f.hour), promo ? (f.minute ?? 0) : 0, dur)}` });
      onSaved();
    } catch (e) { setErr(errorText(e)); }
    finally { setBusy(false); setConfirm(null); }
  };

  return (
    <>
      <Drawer
        open={!!draft}
        onClose={onClose}
        title={editing ? <>Wizyta <span style={{ color: 'var(--dim)' }}>{f?.ref}</span></> : 'Nowa wizyta'}
        footer={<>
          {editing && f?.status !== 'cancelled' && <Btn variant="danger" icon="ban" onClick={() => setConfirm('cancelled')}>Anuluj wizytę</Btn>}
          <span className="grow" />
          <Btn variant="primary" icon="check" busy={busy} onClick={() => save()} disabled={!f?.name || !f?.phone || f?.hour === null || !f?.service}>{editing ? 'Zapisz' : 'Dodaj do grafiku'}</Btn>
        </>}
      >
        {f && <>
          {editing && (
            <D className="status-row">
              <span className={`pill ${f.status}`}>{BOOKING_STATUS[f.status!]}</span>
              <span className="pill src">{SOURCE[f.source!]}</span>
              {f.created_at && <span style={{ color: 'var(--dim)', fontSize: '.8rem', alignSelf: 'center' }}>dodano {fmtDT(f.created_at)}</span>}
            </D>
          )}
          {editing && (
            <D className="status-row">
              <Btn sm variant="ok" icon="check" onClick={() => save('done')} disabled={f.status === 'done'}>Zakończona</Btn>
              <Btn sm icon="ban" onClick={() => save('no_show')} disabled={f.status === 'no_show'}>Nieobecność</Btn>
              {f.status !== 'confirmed' && <Btn sm icon="refresh" onClick={() => save('confirmed')}>Przywróć</Btn>}
              <a className="a-btn sm" href={`tel:${f.phone}`}><Icon name="phone" />Zadzwoń</a>
            </D>
          )}
          <D className="d-section">Termin</D>
          <D className="form-grid">
            <div className="field full"><label>Rodzaj wizyty</label>
              <div className="chips">
                <button type="button" className="chip" aria-pressed={!promo} onClick={() => setKind('wulkanizacja')}>Wulkanizacja · 60 min</button>
                <button type="button" className="chip" aria-pressed={promo} onClick={() => setKind('przeglad')}>Przegląd przed Świętami · 30 min</button>
              </div>
            </div>
            <div className="field"><label>Dzień</label><input type="date" className="input" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value, hour: null, station: null })} /></div>
            <div className="field"><label>Godzina</label>
              <select className="input select" value={f.hour === null ? '' : f.hour * 60 + (promo ? (f.minute ?? 0) : 0)}
                onChange={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); setF({ ...f, hour: v === null ? null : Math.floor(v / 60), minute: v === null ? 0 : v % 60, station: null }); }}>
                <option value="">— wybierz —</option>
                {times.map(([h, m]) => {
                  const free = freeAt(h, m);
                  const mine = f.hour === h && (f.minute ?? 0) === m;
                  return <option key={h * 60 + m} value={h * 60 + m} disabled={free <= 0 && !mine}>{slotLabel(h, m, dur)} · {cap(h) === 0 ? 'zamknięte' : `wolne ${Math.max(free, 0)}/${cap(h)}`}</option>;
                })}
              </select>
            </div>
            <div className="field full"><label>Stanowisko</label>
              <div className="chips">
                <button type="button" className="chip" aria-pressed={!f.station} onClick={() => setF({ ...f, station: null })}>Automatycznie</button>
                {Array.from({ length: stationsMax }, (_, i) => i + 1).map((s) => {
                  const busyS = f.hour !== null && taken(f.hour, promo ? (f.minute ?? 0) : 0).some((b: any) => b.station === s);
                  return <button type="button" key={s} className="chip" aria-pressed={f.station === s} disabled={busyS} style={busyS ? { opacity: 0.35 } : undefined} onClick={() => setF({ ...f, station: s })}>Stanowisko {s}</button>;
                })}
              </div>
            </div>
          </D>
          <D className="d-section">Klient i usługa</D>
          <D className="form-grid">
            <div className="field"><label>Imię i nazwisko</label><input className="input" value={f.name ?? ''} onChange={set('name')} /></div>
            <div className="field"><label>Telefon</label><input className="input" type="tel" value={f.phone ?? ''} onChange={set('phone')} /></div>
            <div className="field full"><label>E-mail</label><input className="input" type="email" value={f.email ?? ''} onChange={set('email')} placeholder="np. anna@gmail.com" /></div>
            <div className="field full"><label>Usługi</label>
              <input className="input" list="svc-list" value={f.service ?? ''} onChange={set('service')} placeholder="np. Wymiana opon" />
              <datalist id="svc-list">{(st?.services ?? []).map((s: string) => <option key={s} value={s} />)}</datalist>
              {!promo && <div className="chips" style={{ marginTop: 4 }}>
                {(st?.services ?? []).map((s: string) => <button type="button" key={s} className="chip" style={{ padding: '7px 12px', fontSize: '.8rem' }} aria-pressed={svcList(f.service).includes(s)} onClick={() => setF({ ...f, service: toggleSvc(f.service, s, st?.services ?? []) })}>{s}</button>)}
              </div>}
            </div>
            <div className="field"><label>Auto</label><input className="input" value={f.car ?? ''} onChange={set('car')} placeholder="np. Audi A4" /></div>
            <div className="field"><label>Rozmiar kół</label><input className="input" value={f.wheel_size ?? ''} onChange={set('wheel_size')} placeholder="np. 225/45 R17" /></div>
            <div className="field full"><label>Uwagi klienta</label><textarea className="textarea" value={f.notes ?? ''} onChange={set('notes')} /></div>
            <div className="field full"><label>Notatka wewnętrzna</label><textarea className="textarea" value={f.internal_note ?? ''} onChange={set('internal_note')} placeholder="Widoczna tylko w panelu" /></div>
          </D>
          <AnimatePresence>{err && <motion.p className="form-error" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>{err}</motion.p>}</AnimatePresence>
        </>}
      </Drawer>
      <Confirm open={confirm === 'cancelled'} danger title="Anulować wizytę?" text="Termin zwolni się w grafiku i będzie dostępny do rezerwacji online." confirm="Anuluj wizytę" onYes={() => save('cancelled')} onNo={() => setConfirm(null)} />
    </>
  );
}
