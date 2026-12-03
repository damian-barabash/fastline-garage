import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion, animate, useMotionValue, useTransform } from 'motion/react';
import Icon from '../islands/Icon';
import { rpc, errorText, ApiError } from '../lib/api';

export const ease = [0.22, 1, 0.36, 1] as const;

/* ── session + api ── */
const KEY = 'fg_admin_session';
export type User = { id: string; login: string; name: string; role: 'admin' | 'staff' };
export const session = {
  get(): { token: string; user: User } | null {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
  },
  set(v: { token: string; user: User } | null) {
    try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch {}
  },
};
export async function api<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const s = session.get();
  try {
    return await rpc<T>(fn, { p_token: s?.token ?? '', ...args });
  } catch (e) {
    if (e instanceof ApiError && e.code === 'unauthorized') window.dispatchEvent(new Event('fg:logout'));
    throw e;
  }
}

/* ── toasts ── */
type Toast = { id: number; kind: 'ok' | 'err' | 'new'; title: string; text?: string; onClick?: () => void };
const ToastCtx = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = Date.now() + Math.random();
    setItems((p) => [...p.slice(-3), { ...t, id }]);
    setTimeout(() => setItems((p) => p.filter((x) => x.id !== id)), t.kind === 'new' ? 9000 : 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              className={`toast ${t.kind}`}
              initial={{ opacity: 0, x: 60, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 60, scale: 0.9, transition: { duration: 0.2 } }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              onClick={() => { t.onClick?.(); setItems((p) => p.filter((x) => x.id !== t.id)); }}
            >
              <span className="ti"><Icon name={t.kind === 'err' ? 'x' : t.kind === 'new' ? 'spark' : 'check'} /></span>
              <div><b>{t.title}</b>{t.text && <small>{t.text}</small>}</div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

/* ── buttons ── */
type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'danger' | 'ok' | ''; sm?: boolean; icon?: string; busy?: boolean; iconOnly?: boolean };
export function Btn({ variant = '', sm, icon, busy, iconOnly, children, className = '', ...rest }: BtnProps) {
  return (
    <motion.button
      whileTap={{ scale: 0.94 }}
      whileHover={{ y: -1 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      className={`a-btn ${variant} ${sm ? 'sm' : ''} ${iconOnly ? 'icon' : ''} ${className}`}
      disabled={busy || rest.disabled}
      {...(rest as any)}
    >
      {busy ? <span className="spinner" style={{ width: 16, height: 16 }} /> : icon ? <Icon name={icon} /> : null}
      {children}
    </motion.button>
  );
}

/* ── overlay containers ── */
export function Drawer({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  const mobile = typeof window !== 'undefined' && window.innerWidth <= 640;
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="a-overlay" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.aside
            className="drawer"
            role="dialog"
            aria-modal="true"
            initial={mobile ? { y: '100%' } : { x: '100%' }}
            animate={mobile ? { y: 0 } : { x: 0 }}
            exit={mobile ? { y: '100%' } : { x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            drag={mobile ? 'y' : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, i) => { if (i.offset.y > 140) onClose(); }}
          >
            <header>
              <h2>{title}</h2>
              <Btn iconOnly sm icon="x" className="x" onClick={onClose} aria-label="Zamknij" />
            </header>
            <motion.div className="d-body" initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.04, delayChildren: 0.08 } } }}>
              {children}
            </motion.div>
            {footer && <footer>{footer}</footer>}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
export const item = { h: { opacity: 0, y: 12 }, s: { opacity: 1, y: 0, transition: { duration: 0.35, ease } } };
export const D = ({ children, className, style }: { children: ReactNode; className?: string; style?: React.CSSProperties }) => (
  <motion.div variants={item} className={className} style={style}>{children}</motion.div>
);

export function Confirm({ open, title, text, confirm = 'Potwierdź', danger, onYes, onNo }: { open: boolean; title: string; text?: string; confirm?: string; danger?: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="a-overlay" style={{ zIndex: 90 }} onClick={onNo} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.div className="modal" style={{ zIndex: 91, x: '-50%', y: '-50%' }} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={{ type: 'spring', stiffness: 400, damping: 30 }}>
            <h3>{title}</h3>
            {text && <p>{text}</p>}
            <div className="acts">
              <Btn variant="ghost" onClick={onNo}>Anuluj</Btn>
              <Btn variant={danger ? 'danger' : 'primary'} onClick={onYes}>{confirm}</Btn>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

/* ── small pieces ── */
export function Segmented<T extends string>({ value, onChange, options, id }: { value: T; onChange: (v: T) => void; options: { v: T; l: string; n?: number }[]; id: string }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button key={o.v} className={value === o.v ? 'on' : ''} onClick={() => onChange(o.v)} role="tab" aria-selected={value === o.v}>
          {value === o.v && <motion.span layoutId={`seg-${id}`} className="seg-pill" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
          {o.l}{o.n !== undefined && <span className="cnt">{o.n}</span>}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button type="button" className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)} role="switch" aria-checked={on} aria-label={label}>
      <motion.i layout transition={{ type: 'spring', stiffness: 600, damping: 32 }} style={{ left: on ? 23 : 3 }} />
    </button>
  );
}

export function CountUp({ value }: { value: number }) {
  const mv = useMotionValue(0);
  const rounded = useTransform(mv, (v) => Math.round(v));
  const [txt, setTxt] = useState(0);
  useEffect(() => rounded.on('change', setTxt), [rounded]);
  useEffect(() => { const c = animate(mv, value, { duration: 1.1, ease }); return c.stop; }, [value]);
  return <>{txt}</>;
}

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    setLoading(true);
    try { const d = await fn(); if (n === seq.current) { setData(d); setError(''); } }
    catch (e) { if (n === seq.current) setError(errorText(e)); }
    finally { if (n === seq.current) setLoading(false); }
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, setData, error, loading, reload };
}

export const Loader = () => <div className="loader-full"><div className="spin-red" /></div>;

export const BOOKING_STATUS: Record<string, string> = { confirmed: 'Potwierdzona', done: 'Zakończona', cancelled: 'Anulowana', no_show: 'Nieobecność' };
export const INQ_STATUS: Record<string, string> = { new: 'Nowe', contacted: 'W kontakcie', scheduled: 'Umówione', closed: 'Zamknięte' };
export const SOURCE: Record<string, string> = { online: 'Online', phone: 'Telefon', admin: 'Panel' };
export const EXTRAS: Record<string, string> = { 'door-to-door': 'Door-to-door', 'auto-zastepcze': 'Auto zastępcze' };

export const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'przed chwilą';
  if (s < 3600) return `${Math.floor(s / 60)} min temu`;
  if (s < 86400) return `${Math.floor(s / 3600)} h temu`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'wczoraj' : `${d} dni temu`;
};
export const fmtDT = (iso: string) => new Date(iso).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function beep() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    [0, 0.16].forEach((t, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = i ? 1046 : 784;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.3);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.32);
    });
  } catch {}
}
