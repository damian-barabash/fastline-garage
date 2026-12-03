import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import Icon from './Icon';
import WulkFlow, { stepAnim } from './WulkFlow';
import MechForm from './MechForm';
import { Choice } from './BookingModal';
import './booking.css';

type Kind = 'wulkanizacja' | 'mechanika' | null;

export default function BookingPage({ images }: { images: { wulk: string; mech: string } }) {
  const [kind, setKind] = useState<Kind>(null);
  useEffect(() => {
    const t = new URLSearchParams(location.search).get('typ');
    if (t === 'wulkanizacja' || t === 'mechanika') setKind(t);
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
        <span className="title">{kind === 'wulkanizacja' ? 'Wulkanizacja — rezerwacja online' : kind === 'mechanika' ? 'Mechanika — zapytanie o termin' : 'Wybierz usługę'}</span>
      </div>
      <div className="bk-body" style={{ overflow: 'visible' }}>
        <AnimatePresence mode="wait">
          {!kind && <Choice key="c" onPick={pick} images={images} />}
          {kind === 'wulkanizacja' && <motion.div key="w" {...stepAnim}><WulkFlow /></motion.div>}
          {kind === 'mechanika' && <motion.div key="m" {...stepAnim}><MechForm /></motion.div>}
        </AnimatePresence>
      </div>
    </div>
  );
}
