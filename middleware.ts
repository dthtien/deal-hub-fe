import { next } from '@vercel/edge';
import {
  BOXING_DAY_CATEGORY,
  BOXING_DAY_DESCRIPTION,
  BOXING_DAY_H1,
  BOXING_DAY_TITLE,
  DISCOUNT_SANITY,
  RANKED_FETCH_SIZE,
  isPlausibleDeal,
  boxingDayFaqs,
  faqPageJsonLd,
  storeLabel,
} from './src/utils/boxingDay';

export const config = {
  matcher: [
    '/',
    '/deals/:id*',
    '/stores/:name*',
    '/brands/:name*',
    '/categories/:name*',
    '/collections/:slug*',
    '/coupons/:store*',
    '/black-friday',
    '/boxing-day',
  ],
};

const BOT_AGENTS =
  /googlebot|google-inspectiontool|bingbot|slurp|duckduckbot|baiduspider|yandexbot|facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|applebot|discordbot/i;

const API_BASE = 'https://api.ozvfy.com';
const SITE_URL = 'https://www.ozvfy.com';
const LIST_SIZE = 24;

type Deal = {
  id: number | string;
  name: string;
  price: number | string;
  old_price?: number | string | null;
  discount?: number | string | null;
  store: string;
  brand?: string | null;
  description?: string | null;
  image_url?: string | null;
  categories?: string[];
  expired?: boolean;
  in_stock?: boolean | null;
  store_url?: string | null;
  updated_at?: string;
};

type Crumb = { name: string; url: string };

type Page = {
  title: string;
  description: string;
  url: string;
  image?: string;
  body: string;
  jsonLd: object[];
  noindex?: boolean;
  status?: number;
};

function isBot(req: Request): boolean {
  return BOT_AGENTS.test(req.headers.get('user-agent') || '');
}

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function jsonLdTag(data: object): string {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

function money(v: unknown): string {
  const n = Number(v);
  return Number.isFinite(n) ? `$${n % 1 === 0 ? n.toFixed(0) : n.toFixed(2)}` : '';
}

function pathFor(kind: 'stores' | 'brands' | 'categories', name: string): string {
  return `/${kind}/${encodeURIComponent(name)}`;
}

function cleanDescription(d: Deal): string {
  return (d.description || '').replace(/#[\w-]+,?/g, '').replace(/\s+/g, ' ').trim();
}

function breadcrumbHtml(crumbs: Crumb[]): string {
  return `<nav aria-label="Breadcrumb"><ol>${crumbs
    .map((c, i) =>
      i === crumbs.length - 1
        ? `<li aria-current="page">${esc(c.name)}</li>`
        : `<li><a href="${esc(c.url.replace(SITE_URL, '') || '/')}">${esc(c.name)}</a></li>`,
    )
    .join('')}</ol></nav>`;
}

function breadcrumbLd(crumbs: Crumb[]): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.url })),
  };
}

function dealCard(d: Deal): string {
  const was = Number(d.old_price) > Number(d.price) ? ` <s>${money(d.old_price)}</s>` : '';
  return `<li><a href="/deals/${esc(d.id)}">${
    d.image_url ? `<img src="${esc(d.image_url)}" alt="${esc(d.name)}" width="160" height="160" loading="lazy" />` : ''
  }<span>${esc(d.name)}</span></a> <b>${money(d.price)}</b>${was} at <a href="${pathFor('stores', d.store)}">${esc(d.store)}</a></li>`;
}

function itemListLd(name: string, deals: Deal[]): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    itemListElement: deals.map((d, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE_URL}/deals/${d.id}`, name: d.name })),
  };
}

async function getJson(path: string): Promise<{ ok: boolean; status: number; data: any }> {
  const res = await fetch(`${API_BASE}${path}`, { headers: { accept: 'application/json' } });
  return { ok: res.ok, status: res.status, data: res.ok ? await res.json() : null };
}

// ---------- page builders ----------

async function dealPage(id: string, url: string): Promise<Page> {
  const { ok, status, data: deal } = await getJson(`/api/v1/deals/${id}`);
  if (!ok) {
    return notFoundPage(url, status === 404 ? 404 : 503);
  }
  const d = deal as Deal;
  const similar = await getJson(`/api/v1/deals/${id}/similar`).catch(() => ({ ok: false, status: 0, data: null }));
  const related: Deal[] = ((similar.data && similar.data.products) || []).slice(0, 8);

  const discount = Number(d.discount) > 0 ? Math.round(Number(d.discount)) : 0;
  const was = Number(d.old_price) > Number(d.price) ? ` (was ${money(d.old_price)})` : '';
  const category = (d.categories || []).find((c) => !['sale', 'clearance', 'deals'].includes(c.toLowerCase()));
  const desc = cleanDescription(d);
  const crumbs: Crumb[] = [
    { name: 'Deals', url: `${SITE_URL}/` },
    { name: d.store, url: `${SITE_URL}${pathFor('stores', d.store)}` },
    ...(category ? [{ name: category, url: `${SITE_URL}${pathFor('categories', category)}` }] : []),
    { name: d.name, url },
  ];
  const availability = d.expired
    ? 'https://schema.org/Discontinued'
    : d.in_stock === false
      ? 'https://schema.org/OutOfStock'
      : 'https://schema.org/InStock';

  const body = `
<main>
  ${breadcrumbHtml(crumbs)}
  <article>
    <h1>${esc(d.name)}</h1>
    ${d.expired ? '<p><strong>This deal has expired.</strong> See the current deals from this store below.</p>' : ''}
    ${d.image_url ? `<img src="${esc(d.image_url)}" alt="${esc(d.name)}" width="400" height="400" fetchpriority="high" />` : ''}
    <p><b>${money(d.price)}</b>${was}${discount ? `, ${discount}% off` : ''} at <a href="${pathFor('stores', d.store)}">${esc(d.store)}</a>${
      d.brand ? `, brand <a href="${pathFor('brands', d.brand)}">${esc(d.brand)}</a>` : ''
    }.</p>
    ${desc && desc !== d.name ? `<p>${esc(desc)}</p>` : ''}
    ${d.store_url && !d.expired ? `<p><a href="${esc(d.store_url)}" rel="nofollow sponsored noopener">Get this deal at ${esc(d.store)}</a></p>` : ''}
    ${(d.categories || []).length ? `<p>Categories: ${(d.categories || []).map((c) => `<a href="${pathFor('categories', c)}">${esc(c)}</a>`).join(', ')}</p>` : ''}
    ${d.updated_at ? `<p>Price last checked ${esc(d.updated_at)}.</p>` : ''}
  </article>
  ${related.length ? `<section><h2>Similar deals</h2><ul>${related.map(dealCard).join('')}</ul></section>` : ''}
  <p><a href="${pathFor('stores', d.store)}">More ${esc(d.store)} deals</a>${
    category ? ` | <a href="${pathFor('categories', category)}">More ${esc(category)} deals</a>` : ''
  }</p>
</main>`;

  const product: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: d.name,
    image: d.image_url ? [d.image_url] : undefined,
    description: desc || d.name,
    sku: String(d.id),
    brand: d.brand ? { '@type': 'Brand', name: d.brand } : undefined,
    category: category || undefined,
    offers: {
      '@type': 'Offer',
      url,
      price: String(d.price),
      priceCurrency: 'AUD',
      availability,
      seller: { '@type': 'Organization', name: d.store },
    },
  };

  return {
    title: `${discount ? `${discount}% Off ` : ''}${d.name}: ${money(d.price)}${was} at ${d.store} | OzVFY`,
    description: `${d.name} at ${d.store} for ${money(d.price)}${was}. Compare prices and price history on OzVFY.`,
    url,
    image: d.image_url || undefined,
    body,
    jsonLd: [product, breadcrumbLd(crumbs)],
    // Expired deals stay reachable for users but drop out of the index.
    noindex: !!d.expired,
  };
}

async function listPage(opts: {
  kind: 'stores' | 'brands' | 'categories' | 'collections';
  name: string;
  url: string;
  apiPath: string;
  heading: string;
  intro: string;
  title: string;
  description: string;
}): Promise<Page> {
  const { ok, status, data } = await getJson(opts.apiPath);
  if (!ok && status === 404) return notFoundPage(opts.url, 404);
  const deals: Deal[] = ((data && data.products) || []).slice(0, LIST_SIZE);
  const total: number = (data && data.metadata && data.metadata.total_count) || deals.length;
  const parentName = { stores: 'Stores', brands: 'Brands', categories: 'Categories', collections: 'Collections' }[opts.kind];
  const crumbs: Crumb[] = [
    { name: 'Deals', url: `${SITE_URL}/` },
    { name: parentName, url: `${SITE_URL}/${opts.kind === 'categories' ? 'sitemap' : opts.kind}` },
    { name: opts.name, url: opts.url },
  ];
  const stores = Array.from(new Set(deals.map((d) => d.store)));
  const cats = Array.from(new Set(deals.flatMap((d) => d.categories || []))).slice(0, 12);

  const body = `
<main>
  ${breadcrumbHtml(crumbs)}
  <h1>${esc(opts.heading)}</h1>
  <p>${esc(opts.intro)} ${total ? `${total.toLocaleString('en-AU')} live deals right now.` : 'No live deals right now.'}</p>
  ${deals.length ? `<ul>${deals.map(dealCard).join('')}</ul>` : ''}
  ${opts.kind !== 'stores' && stores.length ? `<p>Stores: ${stores.map((s) => `<a href="${pathFor('stores', s)}">${esc(s)}</a>`).join(', ')}</p>` : ''}
  ${cats.length ? `<p>Related categories: ${cats.map((c) => `<a href="${pathFor('categories', c)}">${esc(c)}</a>`).join(', ')}</p>` : ''}
</main>`;

  return {
    title: opts.title,
    description: opts.description,
    url: opts.url,
    image: deals[0]?.image_url || undefined,
    body,
    jsonLd: [breadcrumbLd(crumbs), ...(deals.length ? [itemListLd(opts.heading, deals)] : [])],
    // Empty listing pages are thin content: keep them out of the index until they have deals.
    noindex: deals.length === 0,
  };
}

// ---------- seasonal pages ----------

function faqHtml(faqs: { q: string; a: string }[]): string {
  return faqs.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join('');
}

function dealsQuery(params: Record<string, string>): string {
  return `/api/v1/deals?${new URLSearchParams(params)}`;
}

// Discount-ranked lists: skip likely data errors (see DISCOUNT_SANITY), so fetch extra rows.
const RANKED = { 'order[discount]': 'desc', min_price: String(DISCOUNT_SANITY.minPrice), per_page: String(RANKED_FETCH_SIZE) };

async function boxingDayPage(url: string): Promise<Page> {
  const [tagged, top, stores] = await Promise.all([
    getJson(dealsQuery({ 'categories[]': BOXING_DAY_CATEGORY, ...RANKED })),
    getJson(dealsQuery(RANKED)),
    getJson('/api/v1/stores'),
  ]);
  const taggedDeals: Deal[] = ((tagged.data && tagged.data.products) || []).filter(isPlausibleDeal).slice(0, 12);
  const taggedTotal: number = (tagged.data && tagged.data.metadata && tagged.data.metadata.total_count) || 0;
  const topDeals: Deal[] = ((top.data && top.data.products) || []).filter(isPlausibleDeal).slice(0, 12);
  const liveStores: string[] = ((stores.data && stores.data.stores) || [])
    .filter((s: { deal_count: number }) => s.deal_count > 0)
    .sort((a: { deal_count: number }, b: { deal_count: number }) => b.deal_count - a.deal_count)
    .map((s: { name: string }) => s.name);
  // Per-store Boxing Day counts from the API totals, only for stores that appear in the tagged list.
  const taggedStores = Array.from(new Set(taggedDeals.map((d) => d.store)));
  const taggedByStore = await Promise.all(
    taggedStores.map(async (store) => {
      const r = await getJson(dealsQuery({ 'categories[]': BOXING_DAY_CATEGORY, 'stores[]': store, per_page: '1' }));
      return { store, count: (r.data && r.data.metadata && r.data.metadata.total_count) || 0 };
    }),
  );
  const faqs = boxingDayFaqs({ liveStores, taggedByStore });
  const crumbs: Crumb[] = [
    { name: 'Deals', url: `${SITE_URL}/` },
    { name: 'Sales Calendar', url: `${SITE_URL}/sales-calendar` },
    { name: 'Boxing Day', url },
  ];

  const body = `
<main>
  ${breadcrumbHtml(crumbs)}
  <h1>${esc(BOXING_DAY_H1)}</h1>
  <p>Boxing Day is Saturday 26 December 2026. These are the biggest discounts OzVFY is tracking at Australian stores right now, checked several times a day.</p>
  ${taggedDeals.length ? `<h2>Listed as Boxing Day deals by the store</h2><ul>${taggedDeals.map(dealCard).join('')}</ul>${taggedTotal > taggedDeals.length ? `<p><a href="${pathFor('categories', BOXING_DAY_CATEGORY)}">All ${taggedTotal.toLocaleString('en-AU')} Boxing Day deals</a></p>` : ''}` : ''}
  ${topDeals.length ? `<h2>Biggest discounts right now</h2><ul>${topDeals.map(dealCard).join('')}</ul>` : ''}
  ${liveStores.length ? `<p>Stores: ${liveStores.map((s) => `<a href="${pathFor('stores', s)}">${esc(storeLabel(s))}</a>`).join(', ')}</p>` : ''}
  <h2>Boxing Day 2026 FAQ</h2>
  ${faqHtml(faqs)}
</main>`;

  const listed = [...taggedDeals, ...topDeals];
  return {
    title: BOXING_DAY_TITLE,
    description: BOXING_DAY_DESCRIPTION,
    url,
    image: listed[0]?.image_url || undefined,
    body,
    jsonLd: [breadcrumbLd(crumbs), faqPageJsonLd(faqs), ...(listed.length ? [itemListLd('Boxing Day deals 2026', listed)] : [])],
  };
}

async function blackFridayPage(url: string): Promise<Page> {
  const top = await getJson(dealsQuery(RANKED));
  const topDeals: Deal[] = ((top.data && top.data.products) || []).filter(isPlausibleDeal).slice(0, 12);
  const crumbs: Crumb[] = [
    { name: 'Deals', url: `${SITE_URL}/` },
    { name: 'Sales Calendar', url: `${SITE_URL}/sales-calendar` },
    { name: 'Black Friday', url },
  ];
  return {
    title: 'Black Friday Deals Australia 2026: Best Sales & Discounts | OzVFY',
    description:
      'Black Friday 2026 in Australia ran from Friday 27 to Monday 30 November. See the discounts still live at JB Hi-Fi, Myer, Big W and Officeworks, and Boxing Day deals next.',
    url,
    body: `
<main>
  ${breadcrumbHtml(crumbs)}
  <p><a href="/boxing-day">Black Friday 2026 is over, see Boxing Day deals</a></p>
  <h1>Black Friday Deals Australia 2026</h1>
  <p>Black Friday 2026 ran from Friday 27 November to Monday 30 November. The next big sale is Boxing Day: <a href="/boxing-day">see Boxing Day deals</a> or the <a href="/sales-calendar">sales calendar</a>.</p>
  ${topDeals.length ? `<h2>Biggest discounts still live</h2><ul>${topDeals.map(dealCard).join('')}</ul>` : ''}
</main>`,
    image: topDeals[0]?.image_url || undefined,
    jsonLd: [breadcrumbLd(crumbs), ...(topDeals.length ? [itemListLd('Biggest discounts still live', topDeals)] : [])],
  };
}

function notFoundPage(url: string, status: number): Page {
  return {
    title: 'Deal not found | OzVFY',
    description: 'This page is no longer available.',
    url,
    body: '<main><h1>This page is no longer available</h1><p><a href="/">See today\'s deals</a></p></main>',
    jsonLd: [],
    noindex: true,
    status,
  };
}

// ---------- HTML assembly ----------

const HEAD_TAGS_TO_DROP =
  /<title>[\s\S]*?<\/title>|<link rel="canonical"[^>]*>|<meta (?:data-rh="true" )?(?:name|property)="(?:description|keywords|og:[^"]+|twitter:[^"]+)"[^>]*>/g;

async function loadShell(req: Request): Promise<string | null> {
  try {
    // index.html is a static file, so this does not re-enter the middleware.
    const res = await fetch(new URL('/index.html', req.url).toString());
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

function render(page: Page, shell: string | null): Response {
  const head = `
    <title>${esc(page.title)}</title>
    <meta name="description" content="${esc(page.description)}" />
    <link rel="canonical" href="${esc(page.url)}" />
    ${page.noindex ? '<meta name="robots" content="noindex, follow" />' : ''}
    <meta property="og:title" content="${esc(page.title)}" />
    <meta property="og:description" content="${esc(page.description)}" />
    <meta property="og:url" content="${esc(page.url)}" />
    <meta property="og:site_name" content="OzVFY" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="en_AU" />
    ${page.image ? `<meta property="og:image" content="${esc(page.image)}" />` : ''}
    <meta name="twitter:card" content="summary_large_image" />
    ${page.jsonLd.map(jsonLdTag).join('\n    ')}
  `;

  let html: string;
  if (shell) {
    // Keep the real app (scripts, AdSense, CSS); React's createRoot replaces #root on load.
    html = shell
      .replace(HEAD_TAGS_TO_DROP, '')
      .replace('</head>', `${head}</head>`)
      .replace('<div id="root"></div>', `<div id="root">${page.body}</div>`);
  } else {
    html = `<!DOCTYPE html><html lang="en-AU"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />${head}</head><body><div id="root">${page.body}</div></body></html>`;
  }

  return new Response(html, {
    status: page.status || 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, s-maxage=1800, stale-while-revalidate=86400',
      vary: 'user-agent',
    },
  });
}

// ---------- entry ----------

export default async function middleware(req: Request): Promise<Response> {
  const url = new URL(req.url);
  let pathname = url.pathname;

  // 1. One URL per page, for everyone: no trailing slash, %20 not "+" in names.
  const fixed = pathname.length > 1 && pathname.endsWith('/') ? pathname.replace(/\/+$/, '') : pathname;
  const fixedPlus = /^\/(stores|brands|categories)\//.test(fixed) ? fixed.replace(/\+/g, '%20') : fixed;
  if (fixedPlus !== pathname) {
    return Response.redirect(`${SITE_URL}${fixedPlus}${url.search}`, 301);
  }

  if (!isBot(req)) return next();

  const canonicalUrl = `${SITE_URL}${pathname}`;
  const segment = (re: RegExp) => {
    const m = pathname.match(re);
    return m ? decodeURIComponent(m[1]) : null;
  };

  try {
    let page: Page | null = null;

    const dealId = segment(/^\/deals\/(\d+)$/);
    const store = segment(/^\/stores\/([^/]+)$/);
    const brand = segment(/^\/brands\/([^/]+)$/);
    const category = segment(/^\/categories\/([^/]+)$/);
    const collection = segment(/^\/collections\/([a-z0-9-]+)$/);

    if (dealId) {
      page = await dealPage(dealId, canonicalUrl);
    } else if (store && store !== 'compare') {
      page = await listPage({
        kind: 'stores', name: store, url: canonicalUrl,
        apiPath: `/api/v1/deals?${new URLSearchParams({ 'stores[0]': store, per_page: String(LIST_SIZE) })}`,
        heading: `${store} deals and sales`,
        intro: `Current ${store} discounts in Australia, checked several times a day.`,
        title: `${store} Deals & Sales This Week | OzVFY`,
        description: `Today's ${store} deals and price drops in Australia, with price history for every product.`,
      });
    } else if (brand) {
      page = await listPage({
        kind: 'brands', name: brand, url: canonicalUrl,
        apiPath: `/api/v1/brands/${encodeURIComponent(brand)}/deals?per_page=${LIST_SIZE}`,
        heading: `${brand} deals in Australia`,
        intro: `${brand} products on sale at Australian stores.`,
        title: `${brand} Deals & Discounts Australia | OzVFY`,
        description: `Current ${brand} deals from Australian stores, compared by price.`,
      });
    } else if (category) {
      page = await listPage({
        kind: 'categories', name: category, url: canonicalUrl,
        apiPath: `/api/v1/deals?${new URLSearchParams({ 'categories[0]': category, per_page: String(LIST_SIZE) })}`,
        heading: `${category} deals`,
        intro: `The best ${category} deals from Australian stores.`,
        title: `${category} Deals & Sales Australia | OzVFY`,
        description: `Compare today's ${category} deals from JB Hi-Fi, Big W, Myer, Officeworks and more.`,
      });
    } else if (pathname === '/boxing-day') {
      page = await boxingDayPage(canonicalUrl);
    } else if (pathname === '/black-friday') {
      page = await blackFridayPage(canonicalUrl);
    } else if (collection) {
      const meta = await getJson(`/api/v1/collections/${collection}`);
      const name = (meta.data && meta.data.collection && meta.data.collection.name) || collection;
      const blurb = (meta.data && meta.data.collection && meta.data.collection.description) || '';
      page = await listPage({
        kind: 'collections', name, url: canonicalUrl,
        apiPath: `/api/v1/collections/${collection}`,
        heading: name,
        intro: blurb,
        title: `${name} | OzVFY`,
        description: blurb || `${name}, hand-picked from current Australian deals.`,
      });
    }

    if (page) return render(page, await loadShell(req));
  } catch {
    // Fall through to the normal SPA on any error.
  }

  // Home and coupons keep the SPA (Googlebot renders it); per-page titles come from
  // react-helmet-async, and the home title and description live in index.html.
  return next();
}
