// Shared Boxing Day 2026 copy, used by the page (BoxingDayPage.tsx) and the bot
// HTML in middleware.ts so the visible FAQ and the FAQPage JSON-LD always match.
// Keep every claim true: store names come from live API data, never a fixed list.

export const BOXING_DAY_PATH = '/boxing-day';
export const BOXING_DAY_TITLE = 'Boxing Day Deals Australia 2026: Biggest Price Drops | OzVFY';
export const BOXING_DAY_DESCRIPTION =
  'Boxing Day 2026 deals from JB Hi-Fi, Myer, Big W and Officeworks, with price history so you can see if a discount is real. Updated daily.';
export const BOXING_DAY_H1 = 'Boxing Day deals 2026: the biggest price drops';

// Likely data errors (e.g. a $1 item "97% off"): leave these out of every list ranked by discount.
export const DISCOUNT_SANITY = { maxDiscount: 90, minPrice: 5 };
// Fetch extra rows so there are enough left after the sanity filter.
export const RANKED_FETCH_SIZE = 40;

export function isPlausibleDeal(d: { discount?: unknown; price?: unknown }): boolean {
  return Number(d.discount || 0) <= DISCOUNT_SANITY.maxDiscount && Number(d.price) >= DISCOUNT_SANITY.minPrice;
}

// The category name Officeworks (and in past weeks JB Hi-Fi) uses for its Boxing Day range.
export const BOXING_DAY_CATEGORY = 'boxing day deals';

// Boxing Day 2026 is Saturday 26 December. Midnight Melbourne/Sydney time (AEDT, UTC+11).
export const BOXING_DAY_START = Date.parse('2026-12-26T00:00:00+11:00');
// Most Boxing Day sales wind down in the first week of January.
export const BOXING_DAY_END = Date.parse('2027-01-08T00:00:00+11:00');

// The API spells some store names differently from the store's own brand.
const STORE_DISPLAY: Record<string, string> = { 'Office Works': 'Officeworks' };
export const storeLabel = (name: string): string => STORE_DISPLAY[name] || name;

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export interface BoxingDayFaqInput {
  /** Stores with live deals right now (API names), biggest first. */
  liveStores: string[];
  /** Live deals per store that the store itself lists as Boxing Day deals. */
  taggedByStore: { store: string; count: number }[];
}

export function boxingDayFaqs({ liveStores, taggedByStore }: BoxingDayFaqInput): { q: string; a: string }[] {
  const storeList = joinNames(liveStores.map(storeLabel));
  const tagged = taggedByStore.filter(t => t.count > 0);
  const taggedText = tagged.length
    ? ` ${joinNames(tagged.map(t => `${storeLabel(t.store)} lists ${t.count.toLocaleString('en-AU')}`))} of ${tagged.length === 1 ? 'its' : 'their'} products as Boxing Day deals already, shown at the top of this page.`
    : '';
  const storesAnswer = storeList
    ? `This page shows live deals from every store OzVFY tracks that has deals right now: ${storeList}.${taggedText} The list updates automatically as stores add new markdowns.`
    : 'This page shows live deals from every store OzVFY tracks that has deals right now. The list updates automatically as stores add new markdowns.';

  return [
    {
      q: 'When do Boxing Day sales start in Australia?',
      a: 'Boxing Day 2026 is Saturday 26 December. Some stores start their Boxing Day sales online before the day, and many keep them running into early January. OzVFY checks prices several times a day, so new markdowns show up here as stores launch their sales.',
    },
    {
      q: 'Which stores are included?',
      a: storesAnswer,
    },
    {
      q: 'How does OzVFY check a discount against price history?',
      a: 'OzVFY records the price of every product it tracks when it first sees it and again every time the price changes. Open any deal to see its price history. If the price went up just before the sale, the "was" price is not a good guide to how much you save. Set a price alert on items you want and we will tell you when the price drops.',
    },
  ];
}

export function faqPageJsonLd(faqs: { q: string; a: string }[]): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(f => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}
