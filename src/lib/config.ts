// Publiczne dane — klucz publishable jest jawny z założenia (dostęp tylko do funkcji RPC).
export const SUPABASE_URL = 'https://qnabcovillphvoxjfqfq.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_ymx4nTMncU-79xaz-TCjgQ_vlbCZR2S';

export const SITE = {
  name: 'Fastline Garage',
  url: 'https://fastline-garage.pl',
  phone: '696 696 948',
  phoneHref: 'tel:+48696696948',
  email: 'biuro@fastline-garage.pl',
  street: 'ul. Marii Pawlikowskiej-Jasnorzewskiej 31',
  postal: '95-100',
  city: 'Zgierz',
  region: 'łódzkie',
  mapsUrl: 'https://maps.google.com/?cid=4684081333298468505',
  mapsEmbed: 'https://maps.google.com/maps?q=Fastline+Garage+-+wulkanizacja+i+mechanika+samochodowa,+Zgierz&ll=51.8692604,19.4081485&z=17&hl=pl&output=embed',
  hours: 'pon.–pt. 8:00–16:00',
};

export const WULK_SERVICES = [
  'Wymiana opon',
  'Wymiana kompletnych kół',
  'Wyważanie kół',
  'Naprawa opony',
  'Przechowywanie opon',
  'Utylizacja opon',
];

// Akcja „Przegląd przed Świętami” — wizyta 30 min na stanowisku wulkanizacji (migracja 0007).
// Data i cena muszą się zgadzać z settings.promo_until / promo_price w bazie.
export const PROMO = {
  name: 'Przegląd przed Świętami',
  price: 79,
  until: '2026-12-23',
  untilLabel: '23 grudnia',
};
export const promoActive = (today = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}` <= PROMO.until;
};
