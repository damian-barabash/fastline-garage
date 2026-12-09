import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from '../../islands/Icon';
import { errorText, isoDay, shortDay, slotLabel } from '../../lib/api';
import { api, useLoad, Loader, Btn, Drawer, D, Confirm, Toggle, useToast, BOOKING_STATUS, INQ_STATUS, fmtDT, ease } from '../ui';
import type { BookingDraft } from './BookingDrawer';

type Vehicle = { id?: string; client_id?: string; make?: string; model?: string; year?: string | number; plate?: string; wheel_size?: string; notes?: string };

export default function Clients({ tick, query, onBooking }: { tick: number; query: string; onBooking: (b: BookingDraft) => void }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [openId, setOpenId] = useState<string | null>(new URLSearchParams(query).get('id'));
  const [form, setForm] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [veh, setVeh] = useState<Vehicle | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);

  useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);
  const { data, loading, reload } = useLoad(() => api('admin_clients', { p_q: dq || null }), [dq, tick]);

  const open = async (id: string | null) => {
    setOpenId(id); setVeh(null);
    if (!id) { setForm({ name: '', phone: '', email: '', company: '', is_fleet: false, notes: '', tags: [] }); setDetail({ vehicles: [], bookings: [], inquiries: [] }); return; }
    setDetail(null);
    try { const c = await api('admin_client', { p_id: id }); setDetail(c); setForm({ ...c }); } catch (e) { toast({ kind: 'err', title: 'Błąd', text: errorText(e) }); }
  };
  useEffect(() => { if (openId) open(openId); }, []);
  const close = () => { setForm(null); setDetail(null); setOpenId(null); };

  const save = async () => {
    setBusy(true);
    try {
      const c = await api('admin_client_save', { p: form });
      toast({ kind: 'ok', title: form.id ? 'Zapisano klienta' : 'Dodano klienta' });
      reload();
      if (!form.id) { setOpenId(c.id); setForm({ ...form, id: c.id }); setDetail({ ...c, vehicles: [], bookings: [], inquiries: [] }); }
    } catch (e) { toast({ kind: 'err', title: 'Błąd', text: errorText(e) }); }
    finally { setBusy(false); }
  };
  const saveVeh = async () => {
    try {
      await api('admin_vehicle_save', { p: { ...veh, client_id: form.id } });
      setVeh(null); const c = await api('admin_client', { p_id: form.id }); setDetail(c); reload();
      toast({ kind: 'ok', title: 'Zapisano pojazd' });
    } catch (e) { toast({ kind: 'err', title: 'Błąd', text: errorText(e) }); }
  };
  const delVeh = async (id: string) => { await api('admin_vehicle_delete', { p_id: id }); const c = await api('admin_client', { p_id: form.id }); setDetail(c); reload(); };

  const history = detail ? [
    ...(detail.bookings ?? []).map((b: any) => ({ k: 'b', at: `${b.day}T${String(b.hour).padStart(2, '0')}:${String(b.minute ?? 0).padStart(2, '0')}`, b })),
    ...(detail.inquiries ?? []).map((i: any) => ({ k: 'i', at: i.created_at, i })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1)) : [];

  return (
    <div>
      <div className="toolbar">
        <div className="search"><Icon name="search" /><input className="input" placeholder="Szukaj: imię, telefon, firma, rejestracja…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Btn variant="primary" icon="plus" onClick={() => open(null)}>Nowy klient</Btn>
      </div>
      {loading && !data ? <Loader /> : (
        <table className="ctable">
          <thead><tr><th>Klient</th><th className="hide-m">Kontakt</th><th className="hide-m">Pojazdy</th><th>Wizyty</th></tr></thead>
          <tbody>
            <AnimatePresence initial={false}>
              {(data ?? []).map((c: any, i: number) => (
                <motion.tr key={c.id} layout onClick={() => open(c.id)} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 12) * 0.03, ease } }} exit={{ opacity: 0 }}>
                  <td><div className="c-name"><span className="avatar" style={{ background: c.is_fleet ? 'linear-gradient(135deg,#7c3aed,#4c1d95)' : undefined }}>{(c.name || '?').slice(0, 1).toUpperCase()}</span>
                    <div><b>{c.name || '—'}</b><small>{c.company || (c.is_fleet ? 'Flota' : c.phone)}</small></div></div></td>
                  <td className="hide-m"><b style={{ fontWeight: 600 }}>{c.phone || '—'}</b><small>{c.email}</small></td>
                  <td className="hide-m">{c.vehicles?.length ? c.vehicles.map((v: any) => [v.make, v.model].filter(Boolean).join(' ') + (v.plate ? ` (${v.plate})` : '')).join(', ') : <span style={{ color: 'var(--dim)' }}>—</span>}</td>
                  <td><b>{c.visits}</b>{c.inquiries_count > 0 && <small>{c.inquiries_count} zapyt.</small>}</td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      )}
      {data && !data.length && <div className="empty">{dq ? 'Brak wyników.' : 'Klienci pojawią się tu automatycznie po pierwszej rezerwacji lub zapytaniu.'}</div>}

      <Drawer open={!!form} onClose={close} title={form?.id ? form.name || 'Klient' : 'Nowy klient'}
        footer={form && <>
          {form.id && <Btn variant="danger" iconOnly icon="trash" onClick={() => setDel(true)} aria-label="Usuń klienta" />}
          <span className="grow" />
          {form.id && <Btn icon="calendar" onClick={() => onBooking({ day: isoDay(new Date()), hour: null, station: null, name: form.name, phone: form.phone, client_id: form.id, car: detail?.vehicles?.[0] ? [detail.vehicles[0].make, detail.vehicles[0].model].filter(Boolean).join(' ') : '', wheel_size: detail?.vehicles?.[0]?.wheel_size ?? '' })}>Umów wizytę</Btn>}
          <Btn variant="primary" icon="check" busy={busy} onClick={save} disabled={!form.name}>Zapisz</Btn>
        </>}>
        {form && <>
          <D className="form-grid">
            <div className="field"><label>Imię i nazwisko</label><input className="input" value={form.name ?? ''} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="field"><label>Telefon</label><input className="input" type="tel" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="field"><label>E-mail</label><input className="input" type="email" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="field"><label>Firma</label><input className="input" value={form.company ?? ''} onChange={(e) => setForm({ ...form, company: e.target.value })} /></div>
          </D>
          <D className="toggle-row"><div><b>Klient flotowy</b><small>Oznacz firmy z umową flotową</small></div><Toggle on={!!form.is_fleet} onChange={(v) => setForm({ ...form, is_fleet: v })} label="Klient flotowy" /></D>
          <D className="field"><label>Notatki</label><textarea className="textarea" value={form.notes ?? ''} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="np. opony zimowe na przechowaniu, regał B3" /></D>

          {form.id && <>
            <D className="d-section" style={{ display: 'flex', alignItems: 'center' }}>Pojazdy <span style={{ flex: 1 }} /><Btn sm icon="plus" onClick={() => setVeh({})}>Dodaj</Btn></D>
            <AnimatePresence>
              {veh && (
                <motion.div className="a-card" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
                  <div className="form-grid">
                    <div className="field"><label>Marka</label><input className="input" value={veh.make ?? ''} onChange={(e) => setVeh({ ...veh, make: e.target.value })} /></div>
                    <div className="field"><label>Model</label><input className="input" value={veh.model ?? ''} onChange={(e) => setVeh({ ...veh, model: e.target.value })} /></div>
                    <div className="field"><label>Rok</label><input className="input" inputMode="numeric" value={veh.year ?? ''} onChange={(e) => setVeh({ ...veh, year: e.target.value })} /></div>
                    <div className="field"><label>Rejestracja</label><input className="input" value={veh.plate ?? ''} onChange={(e) => setVeh({ ...veh, plate: e.target.value })} /></div>
                    <div className="field full"><label>Rozmiar kół</label><input className="input" value={veh.wheel_size ?? ''} onChange={(e) => setVeh({ ...veh, wheel_size: e.target.value })} /></div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' }}><Btn sm variant="ghost" onClick={() => setVeh(null)}>Anuluj</Btn><Btn sm variant="primary" onClick={saveVeh}>Zapisz pojazd</Btn></div>
                </motion.div>
              )}
            </AnimatePresence>
            {detail?.vehicles?.length ? <D className="list">{detail.vehicles.map((v: any) => (
              <div key={v.id} className="row" style={{ cursor: 'default' }}>
                <Icon name="car" size={22} />
                <div className="main"><b>{[v.make, v.model, v.year].filter(Boolean).join(' ') || 'Pojazd'}</b><small>{[v.plate, v.wheel_size].filter(Boolean).join(' · ') || '—'}</small></div>
                <Btn sm iconOnly icon="edit" onClick={() => setVeh(v)} aria-label="Edytuj" />
                <Btn sm iconOnly icon="trash" onClick={() => delVeh(v.id)} aria-label="Usuń" />
              </div>
            ))}</D> : !veh && <D className="empty" style={{ padding: 14 }}>Brak pojazdów</D>}

            <D className="d-section">Historia</D>
            {history.length ? <D className="list">{history.map((h: any) => h.k === 'b' ? (
              <button key={h.b.id} className="row" onClick={() => onBooking(h.b)}>
                <Icon name="wheel" size={20} />
                <div className="main"><b>{h.b.service}</b><small>{shortDay(h.b.day)} · {slotLabel(h.b.hour, h.b.minute ?? 0, h.b.duration ?? 60)} · {h.b.ref}</small></div>
                <span className={`pill ${h.b.status}`}>{BOOKING_STATUS[h.b.status]}</span>
              </button>
            ) : (
              <a key={h.i.id} className="row" href={`#/zapytania?id=${h.i.id}`}>
                <Icon name="mail" size={20} />
                <div className="main"><b>Zapytanie — {h.i.kind}</b><small>{fmtDT(h.i.created_at)} · {h.i.description?.slice(0, 60)}</small></div>
                <span className={`pill ${h.i.status}`}>{INQ_STATUS[h.i.status]}</span>
              </a>
            ))}</D> : <D className="empty" style={{ padding: 14 }}>Brak historii</D>}
          </>}
        </>}
      </Drawer>
      <Confirm open={del} danger title="Usunąć klienta?" text="Wizyty i zapytania zostaną, ale bez powiązania z klientem." confirm="Usuń"
        onYes={async () => { await api('admin_client_delete', { p_id: form.id }); setDel(false); close(); reload(); toast({ kind: 'ok', title: 'Usunięto klienta' }); }} onNo={() => setDel(false)} />
    </div>
  );
}
