import { SITE } from './config';
export const faqSchema = (items: [string, string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
});
export const crumbsSchema = (name: string, path: string) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Start', item: `${SITE.url}/` },
    { '@type': 'ListItem', position: 2, name, item: `${SITE.url}${path}` },
  ],
});
export const serviceSchema = (name: string, path: string, items: string[]) => ({
  '@context': 'https://schema.org',
  '@type': 'Service',
  name,
  serviceType: name,
  url: `${SITE.url}${path}`,
  provider: { '@id': `${SITE.url}/#business` },
  areaServed: { '@type': 'City', name: 'Zgierz' },
  hasOfferCatalog: { '@type': 'OfferCatalog', name, itemListElement: items.map((n) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: n } })) },
});
