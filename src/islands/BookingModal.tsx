import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from './Icon';
import WulkFlow, { stepAnim } from './WulkFlow';
import MechForm from './MechForm';
import { PROMO, promoActive } from '../lib/config';
import './booking.css';

export type Kind = 'wulkanizacja' | 'mechanika' | 'przeglad' | null;
export type Images = { wulk: string; mech: string; promo: string };
export const isKind = (t: unknown): t is Exclude<Kind, null> => t === 'wulkanizacja' || t === 'mechanika' || (t === 'przeglad' && promoActive());
export const KIND_TITLE: Record<string, string> = { wulkanizacja: 'Wulkanizacja', mechanika: 'Mechanika', przeglad: PROMO.name };

export function Choice({ onPick, images }: { onPick: (k: Kind) => void; images: Images }) {
  const promo = promoActive();
  return (
    <motion.div key="choice" {...stepAnim}>
      <h2 className="bk-h">Zarezerwuj wizytę</h2>
      <p className="bk-sub">Wybierz, czego potrzebujesz.</p>
      <div className="bk-choice">
        {([
          ['wulkanizacja', 'Wulkanizacja', 'Wybierz dzień i godzinę online — od razu potwierdzimy termin.', 'wheel', images.wulk, 'Wybierz termin'],
          ['mechanika', 'Mechanika', 'Zadzwoń lub opisz problem — ustalimy zakres prac i termin.', 'wrench', images.mech, 'Umów wizytę w warsztacie'],
          ...(promo ? [['przeglad', PROMO.name, `Sprawdzimy auto przed wyjazdem. Wizyta 30 minut, terminy do ${PROMO.untilLabel}.`, 'shield', images.promo, 'Wybierz termin']] as const : []),
        ] as const).map(([k, t, d, ic, img, go], i) => (
          <motion.button
            key={k}
            className={`bk-opt ${k === 'przeglad' ? 'bk-promo' : ''}`}
            onClick={() => onPick(k)}
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0, transition: { delay: 0.08 + i * 0.08, duration: 0.5, ease: [0.22, 1, 0.36, 1] } }}
            whileHover={{ y: -4 }}
            whileTap={{ scale: 0.97 }}
          >
            <img src={img} alt="" loading="lazy" />
            <span className="ico"><Icon name={ic} /></span>
            {k === 'przeglad' && <span className="price">{PROMO.price} zł<small>brutto</small></span>}
            <strong>{t}</strong>
            <span>{d}</span>
            <span className="go">{go}<Icon name="arrow" /></span>
          </motion.button>
        ))}
      </div>
    </motion.div>
  );
}

export default function BookingModal({ images }: { images: Images }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>(null);
  const [step, setStep] = useState(0);
  const [nonce, setNonce] = useState(0);
  const lastFocus = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (window as any).__fgBookingReady = true;
    const onBook = (e: Event) => {
      const t = (e as CustomEvent).detail?.type as Kind;
      lastFocus.current = document.activeElement as HTMLElement;
      setKind(isKind(t) ? t : null);
      setStep(0);
      setNonce((n) => n + 1);
      setOpen(true);
    };
    window.addEventListener('fg:book', onBook);
    return () => window.removeEventListener('fg:book', onBook);
  }, []);

  useEffect(() => {
    if (!open) return;
    const sb = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.paddingRight = `${sb}px`;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    setTimeout(() => panel.current?.focus(), 50);
    return () => {
      document.documentElement.style.overflow = '';
      document.body.style.paddingRight = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => { setOpen(false); lastFocus.current?.focus?.(); };
  const back = () => setKind(null);
  const flow = kind === 'wulkanizacja' || kind === 'przeglad';
  const total = flow ? 4 : kind === 'mechanika' ? 2 : 1;
  const cur = flow ? step + 1 : kind ? 1 : 0;

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="bk-overlay" role="dialog" aria-modal="true" aria-label="Rezerwacja wizyty" initial={{ opacity: 1 }} exit={{ opacity: 1 }}>
          <motion.div className="bk-backdrop" onClick={close} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }} />
          <motion.div
            ref={panel}
            tabIndex={-1}
            className="bk-panel"
            initial={{ opacity: 0, y: 60, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 260, damping: 28 } }}
            exit={{ opacity: 0, y: 40, scale: 0.97, transition: { duration: 0.25 } }}
          >
            <div className="bk-top">
              <AnimatePresence initial={false}>
                {kind && (
                  <motion.button className="bk-icon-btn" onClick={back} aria-label="Wróć" initial={{ opacity: 0, width: 0 }} animate={{ opacity: 1, width: 42 }} exit={{ opacity: 0, width: 0 }}>
                    <Icon name="arrowL" />
                  </motion.button>
                )}
              </AnimatePresence>
              <span className="title">{kind === 'przeglad' ? 'Przegląd' : kind ? KIND_TITLE[kind] : 'Fastline Garage'}</span>
              <span className="steps" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={i < cur ? 'on' : ''} />)}</span>
              <button className="bk-icon-btn bk-close" onClick={close} aria-label="Zamknij"><Icon name="x" /></button>
            </div>
            <div className="bk-body">
              <AnimatePresence mode="wait">
                {!kind && <Choice key="c" onPick={setKind} images={images} />}
                {kind === 'wulkanizacja' && <motion.div key={`w${nonce}`} {...stepAnim}><WulkFlow onStep={setStep} onClose={close} /></motion.div>}
                {kind === 'przeglad' && <motion.div key={`p${nonce}`} {...stepAnim}><WulkFlow kind="przeglad" onStep={setStep} onClose={close} /></motion.div>}
                {kind === 'mechanika' && <motion.div key={`m${nonce}`} {...stepAnim}><MechForm onClose={close} /></motion.div>}
              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
