// Interakcje strony: preloader 3D, header, menu, rezerwacja, pojawianie się bloków, parallax (scroll + mysz).
import { track } from './pixel';
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = window.matchMedia('(pointer: fine)').matches;

// header + mobile CTA
const header = document.getElementById('siteHeader');
const cta = document.getElementById('mobileCta');
const onScroll = () => {
  const y = window.scrollY;
  header?.classList.toggle('scrolled', y > 20);
  cta?.classList.toggle('show', y > window.innerHeight * 0.55);
};
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

// menu
const menuBtn = document.getElementById('menuBtn');
menuBtn?.addEventListener('click', () => {
  const open = document.body.classList.toggle('menu-open');
  menuBtn.setAttribute('aria-expanded', String(open));
});
document.querySelectorAll('#mobileMenu a').forEach((a) => a.addEventListener('click', () => {
  document.body.classList.remove('menu-open');
  menuBtn?.setAttribute('aria-expanded', 'false');
}));

// booking triggers → modal (React island nasłuchuje 'fg:book')
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-book]');
  if (el) track('InitiateCheckout');
  if (!el || e.metaKey || e.ctrlKey || location.pathname.startsWith('/rezerwacja')) return;
  if (!(window as any).__fgBookingReady) return; // fallback: zwykły link do /rezerwacja/
  e.preventDefault();
  document.body.classList.remove('menu-open');
  window.dispatchEvent(new CustomEvent('fg:book', { detail: { type: el.dataset.book || null } }));
});

// ── preloader 3D (tylko pierwsza wizyta w sesji) ──
const root = document.documentElement;
const pl = document.getElementById('preloader');
const ready = () => root.classList.add('is-ready');
if (pl && !root.classList.contains('no-pl')) {
  const bar = document.getElementById('plBar');
  const num = document.getElementById('plNum');
  const t0 = performance.now();
  const MIN = 1500, MAX = 4000;
  let loaded = document.readyState === 'complete';
  window.addEventListener('load', () => { loaded = true; });
  let shown = 0;
  const step = (t: number) => {
    const el = t - t0;
    // do 85% rośnie z czasem, resztę dobija dopiero po załadowaniu strony
    const target = loaded && el > MIN ? 1 : Math.min(0.85, el / MIN * 0.85);
    shown += (target - shown) * 0.12;
    if (target === 1 && 1 - shown < 0.004) shown = 1;
    bar?.style.setProperty('--p', shown.toFixed(3));
    if (num) num.textContent = `${Math.round(shown * 100)}%`;
    if (shown < 1 && el < MAX) return requestAnimationFrame(step);
    if (num) num.textContent = '100%';
    pl.classList.add('out');
    setTimeout(ready, 250);
    setTimeout(() => pl.remove(), 1300);
    try { sessionStorage.setItem('fg_pl', '1'); } catch {}
  };
  requestAnimationFrame(step);
} else {
  pl?.remove();
  ready();
}

// ── pojawianie się bloków ──
const AUTO = [
  '.block h2', '.block .lead', '.svc-body > *', '.x-card', '.fleet-content > *', '.steps-list li',
  '.faq details', '.cards-3 .card', '.contact-info > *', '.map', '.cta-inner > *', '.site-footer .cols > *',
];
document.querySelectorAll<HTMLElement>(AUTO.join(',')).forEach((el) => {
  if (el.closest('.hero') || el.classList.contains('px')) return;
  el.classList.add('rv');
  const sib = el.parentElement ? [...el.parentElement.children].filter((c) => c.classList.contains('rv')).indexOf(el) : 0;
  el.style.setProperty('--d', `${Math.min(sib, 6) * 0.08}s`);
});
const io = new IntersectionObserver((entries) => entries.forEach((en) => {
  if (!en.isIntersecting) return;
  en.target.classList.add('in');
  io.unobserve(en.target);
}), { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('.rv, .px').forEach((el) => io.observe(el));

// ── scroll + mysz: jedna pętla rAF z wygładzaniem ──
const hero = document.querySelector<HTMLElement>('[data-hero]');
const heroText = document.querySelector<HTMLElement>('[data-hero-text]');
const heroSec = hero?.closest<HTMLElement>('.hero') ?? null;
const pxs = [...document.querySelectorAll<HTMLElement>('[data-px]')];
const band = document.querySelector<HTMLElement>('[data-band]');
const bandImg = band?.querySelector<HTMLElement>('.band-photo img') ?? null;
const bandLines = band ? [...band.querySelectorAll<HTMLElement>('[data-band-line]')] : [];
const scrollBar = document.getElementById('scrollBar');

let sy = window.scrollY, ty = window.scrollY;
let mx = 0, my = 0, tmx = 0, tmy = 0, lx = 50, ly = 50, tlx = 50, tly = 50, lr = 0, tlr = 0;
if (fine && heroSec) {
  heroSec.addEventListener('pointermove', (e) => {
    const r = heroSec.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width, ny = (e.clientY - r.top) / r.height;
    tmx = nx * 2 - 1; tmy = ny * 2 - 1;
    tlx = nx * 100; tly = ny * 100; tlr = Math.max(r.width, r.height) * 0.2;
  });
  heroSec.addEventListener('pointerleave', () => { tmx = 0; tmy = 0; tlr = 0; });
}
window.addEventListener('scroll', () => { ty = window.scrollY; }, { passive: true });

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const vh = () => window.innerHeight;

const frame = () => {
  sy = lerp(sy, ty, 0.14);
  mx = lerp(mx, tmx, 0.06); my = lerp(my, tmy, 0.06);
  lx = lerp(lx, tlx, 0.12); ly = lerp(ly, tly, 0.12); lr = lerp(lr, tlr, 0.08);

  const max = document.documentElement.scrollHeight - vh();
  scrollBar?.style.setProperty('transform', `scaleX(${max > 0 ? (ty / max).toFixed(4) : 0})`);

  if (!reduce) {
    if (hero && heroSec) {
      const h = heroSec.offsetHeight;
      const p = Math.min(sy / h, 1.2);
      hero.style.setProperty('--hx', `${(-mx * 22).toFixed(2)}px`);
      hero.style.setProperty('--hy', `${(-my * 16 + p * h * 0.35).toFixed(2)}px`);
      hero.style.setProperty('--hs', (1.08 + p * 0.22).toFixed(4));
      hero.style.setProperty('--ry', `${(mx * 3).toFixed(3)}deg`);
      hero.style.setProperty('--rx', `${(-my * 2.2).toFixed(3)}deg`);
      hero.style.setProperty('--lx', `${lx.toFixed(2)}%`);
      hero.style.setProperty('--ly', `${ly.toFixed(2)}%`);
      hero.style.setProperty('--lr', `${lr.toFixed(1)}px`);
      if (heroText) {
        heroText.style.transform = `translate3d(${(mx * 8).toFixed(2)}px, ${(-p * h * 0.25 + my * 6).toFixed(2)}px, 0)`;
        heroText.style.opacity = String(Math.max(0, 1 - p * 1.6));
      }
    }
    const H = vh();
    for (const el of pxs) {
      const r = el.getBoundingClientRect();
      if (r.bottom < -100 || r.top > H + 100) continue;
      const prog = (H - r.top) / (H + r.height) - 0.5; // -0.5..0.5
      const amt = Number(el.dataset.px || 12);
      const img = el.querySelector<HTMLElement>('img');
      img?.style.setProperty('--py', `${(-prog * amt * 2).toFixed(2)}%`);
      img?.style.setProperty('--ps', (1.04 + Math.abs(prog) * 0.08).toFixed(4));
    }
    if (band && bandImg) {
      const r = band.getBoundingClientRect();
      if (r.bottom > 0 && r.top < H) {
        const prog = (H - r.top) / (H + r.height); // 0..1
        bandImg.style.setProperty('--by', `${((prog - 0.5) * -22).toFixed(2)}%`);
        bandImg.style.setProperty('--bs', (1.35 - prog * 0.25).toFixed(4));
        for (const l of bandLines) {
          const d = Number(l.dataset.bandLine);
          l.style.setProperty('--bx', `${((prog - 0.5) * d * 600).toFixed(1)}px`);
        }
      }
    }
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
