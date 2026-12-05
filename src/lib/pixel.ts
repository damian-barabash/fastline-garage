// Meta Pixel — zdarzenia. Kod bazowy i zgoda: src/layouts/Base.astro + src/components/CookieBanner.astro.
// Bez zgody marketingowej fbq kolejkuje zdarzenia, ale nic nie wysyła (fbq('consent','revoke')).
export function track(event: string, params?: Record<string, unknown>) {
  try {
    const fbq = (window as any).fbq;
    if (typeof fbq === 'function') params ? fbq('track', event, params) : fbq('track', event);
  } catch {}
}
