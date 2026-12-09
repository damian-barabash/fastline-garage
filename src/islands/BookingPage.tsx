import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from './Icon';
import WulkFlow, { stepAnim } from './WulkFlow';
import MechForm from './MechForm';
import { Choice, isKind, KIND_TITLE, type Kind, type Images } from './BookingModal';
import './booking.css';

export default function BookingPage({ images }: { images: Images }) {
  const [kind, setKind] = useState<Kind>(null);
  useEffect(() => {
    const t = new URLSearchParams(location.search).get('typ');
    if (isKind(t)) setKind(t);
    (window as any).__fgBookingReady = false;
  }, []);
  const pick = (k: Kind) => {
    setKind(k);
    const u = new URL(location.href);
    if (k) u.searchParams.set('typ', k); else u.searchParams.delete('typ');
    history.replaceState(null, '', u);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  return (
    <div className="bk-panel" style={{ width: '100%', maxHeight: 'none' }}>
      <div className="bk-top">
        {kind && <button className="bk-icon-btn" onClick={() => pick(null)} aria-label="Wróć"><Icon name="arrowL" /></button>}
        <span className="title">{kind === 'wulkanizacja' ? 'Wulkanizacja — rezerwacja online' : kind === 'mechanika' ? 'Mechanika — zapytanie o termin' : kind ? `${KIND_TITLE[kind]} — rezerwacja online` : 'Wybierz usługę'}</span>
      </div>
      <div className="bk-body" style={{ overflow: 'visible' }}>
        <AnimatePresence mode="wait">
          {!kind && <Choice key="c" onPick={pick} images={images} />}
          {kind === 'wulkanizacja' && <motion.div key="w" {...stepAnim}><WulkFlow /></motion.div>}
          {kind === 'przeglad' && <motion.div key="p" {...stepAnim}><WulkFlow kind="przeglad" /></motion.div>}
          {kind === 'mechanika' && <motion.div key="m" {...stepAnim}><MechForm /></motion.div>}
        </AnimatePresence>
      </div>
    </div>
  );
}
