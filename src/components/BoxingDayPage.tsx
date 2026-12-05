import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import QueryString from 'qs';
import { Deal } from '../types';
import Item from './Deals/Item';
import {
  BOXING_DAY_CATEGORY,
  BOXING_DAY_DESCRIPTION,
  BOXING_DAY_END,
  BOXING_DAY_H1,
  BOXING_DAY_PATH,
  BOXING_DAY_START,
  BOXING_DAY_TITLE,
  DISCOUNT_SANITY,
  RANKED_FETCH_SIZE,
  isPlausibleDeal,
  boxingDayFaqs,
  faqPageJsonLd,
  storeLabel,
} from '../utils/boxingDay';

const API_BASE = import.meta.env.VITE_API_URL || '';
const SITE_URL = 'https://www.ozvfy.com';
const MAX_STORE_SECTIONS = 10;

interface StoreSummary {
  name: string;
  deal_count: number;
}

type Phase = 'before' | 'live' | 'over';

function phaseAt(now: number): Phase {
  if (now < BOXING_DAY_START) return 'before';
  if (now < BOXING_DAY_END) return 'live';
  return 'over';
}

function DealGrid({ deals, onFilter }: { deals: Deal[]; onFilter: (q: Record<string, unknown>) => void }) {
  return (
    <div className="space-y-3">
      {deals.map(deal => (
        <Item key={deal.id} deal={deal} fetchData={onFilter} />
      ))}
    </div>
  );
}

function SkeletonList({ count }: { count: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="h-36 rounded-2xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
      ))}
    </div>
  );
}

const dealsUrl = (q: Record<string, unknown>) =>
  `${API_BASE}/api/v1/deals?${QueryString.stringify(q, { arrayFormat: 'brackets' })}`;

export default function BoxingDayPage() {
  const navigate = useNavigate();
  const phase = phaseAt(Date.now());
  const [tagged, setTagged] = useState<Deal[]>([]);
  const [taggedTotal, setTaggedTotal] = useState(0);
  const [taggedLoading, setTaggedLoading] = useState(true);
  const [topDeals, setTopDeals] = useState<Deal[]>([]);
  const [topLoading, setTopLoading] = useState(true);
  const [liveStores, setLiveStores] = useState<StoreSummary[]>([]);
  const [storeDeals, setStoreDeals] = useState<{ store: string; count: number; deals: Deal[] }[]>([]);

  const onFilter = (q: Record<string, unknown>) => navigate(`/?${QueryString.stringify(q)}`);

  // Products the stores themselves list under "Boxing Day deals".
  useEffect(() => {
    fetch(dealsUrl({ categories: [BOXING_DAY_CATEGORY], order: { discount: 'desc' }, min_price: DISCOUNT_SANITY.minPrice, per_page: RANKED_FETCH_SIZE }))
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(d => {
        setTagged(((d.products || []) as Deal[]).filter(isPlausibleDeal).slice(0, 12));
        setTaggedTotal((d.metadata && d.metadata.total_count) || 0);
      })
      .catch(() => {})
      .finally(() => setTaggedLoading(false));
  }, []);

  useEffect(() => {
    fetch(dealsUrl({ order: { discount: 'desc' }, min_price: DISCOUNT_SANITY.minPrice, per_page: RANKED_FETCH_SIZE }))
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(d => setTopDeals(((d.products || []) as Deal[]).filter(isPlausibleDeal).slice(0, 12)))
      .catch(() => {})
      .finally(() => setTopLoading(false));
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/api/v1/stores`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(async d => {
        const stores: StoreSummary[] = (d.stores || [])
          .filter((s: StoreSummary) => s.deal_count > 0)
          .sort((a: StoreSummary, b: StoreSummary) => b.deal_count - a.deal_count);
        if (!cancelled) setLiveStores(stores);
        const sections = await Promise.all(
          stores.slice(0, MAX_STORE_SECTIONS).map(s =>
            fetch(dealsUrl({ stores: [s.name], order: { discount: 'desc' }, min_price: DISCOUNT_SANITY.minPrice, per_page: RANKED_FETCH_SIZE }))
              .then(r => (r.ok ? r.json() : { products: [] }))
              .then(res => ({ store: s.name, count: s.deal_count, deals: ((res.products || []) as Deal[]).filter(isPlausibleDeal).slice(0, 4) }))
              .catch(() => ({ store: s.name, count: s.deal_count, deals: [] as Deal[] })),
          ),
        );
        if (!cancelled) setStoreDeals(sections.filter(s => s.deals.length > 0));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Count tagged deals per store from the API's own per-store totals, not from the 12 shown.
  const [taggedByStore, setTaggedByStore] = useState<{ store: string; count: number }[]>([]);
  useEffect(() => {
    if (!liveStores.length) return;
    let cancelled = false;
    Promise.all(
      liveStores.map(s =>
        fetch(dealsUrl({ categories: [BOXING_DAY_CATEGORY], stores: [s.name], per_page: 1 }))
          .then(r => (r.ok ? r.json() : Promise.reject()))
          .then(d => ({ store: s.name, count: (d.metadata && d.metadata.total_count) || 0 }))
          .catch(() => ({ store: s.name, count: 0 })),
      ),
    ).then(rows => { if (!cancelled) setTaggedByStore(rows.filter(r => r.count > 0)); });
    return () => { cancelled = true; };
  }, [liveStores]);

  const faqs = boxingDayFaqs({ liveStores: liveStores.map(s => s.name), taggedByStore });
  const canonicalUrl = `${SITE_URL}${BOXING_DAY_PATH}`;

  return (
    <>
      <Helmet>
        <title>{BOXING_DAY_TITLE}</title>
        <meta name="description" content={BOXING_DAY_DESCRIPTION} />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:title" content={BOXING_DAY_TITLE} />
        <meta property="og:description" content={BOXING_DAY_DESCRIPTION} />
        <meta property="og:url" content={canonicalUrl} />
        <meta property="og:type" content="website" />
        <meta name="robots" content="index,follow" />
        <script type="application/ld+json">{JSON.stringify(faqPageJsonLd(faqs))}</script>
      </Helmet>

      <div className="max-w-4xl mx-auto py-8 px-4">
        <nav className="flex items-center gap-1.5 text-xs text-gray-400 mb-4">
          <Link to="/" className="hover:text-orange-500 transition-colors">Home</Link>
          <span>›</span>
          <Link to="/sales-calendar" className="hover:text-orange-500 transition-colors">Sales Calendar</Link>
          <span>›</span>
          <span className="text-gray-800 dark:text-white">Boxing Day</span>
        </nav>

        {/* Hero */}
        <section className="rounded-2xl bg-gray-900 text-white p-6 sm:p-8 mb-8 shadow-lg">
          <p className="text-xs font-semibold uppercase tracking-widest text-orange-400 mb-2">
            Boxing Day is Saturday 26 December 2026
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold mb-3">{BOXING_DAY_H1}</h1>
          {phase === 'before' && (
            <p className="text-lg text-gray-200">
              Boxing Day sales have not started yet. These are the biggest discounts we are tracking right now, and
              this page fills up as stores launch their sales.
            </p>
          )}
          {phase === 'live' && (
            <p className="text-lg text-gray-200">
              Boxing Day sales are on. Prices are checked several times a day, so come back for new markdowns.
            </p>
          )}
          {phase === 'over' && (
            <p className="text-lg text-gray-200">
              Boxing Day 2026 is over. These are the biggest discounts we are tracking right now:{' '}
              <Link to="/sales-calendar" className="text-orange-400 underline">see the sales calendar</Link> for the next sale.
            </p>
          )}
          <div className="flex flex-wrap gap-2 mt-5">
            <Link to="/notifications/preferences" className="px-4 py-2 bg-orange-500 hover:bg-orange-600 rounded-lg text-sm font-semibold">
              Get deal alerts
            </Link>
            <Link to="/deals/price-watch" className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg text-sm font-semibold">
              Price watch
            </Link>
            <Link to="/gift-guide" className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg text-sm font-semibold">
              Christmas gift guide
            </Link>
          </div>
        </section>

        {/* Deals the stores label as Boxing Day deals */}
        {(taggedLoading || tagged.length > 0) && (
          <section className="mb-10">
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">Listed as Boxing Day deals by the store</h2>
              {taggedTotal > tagged.length && (
                <Link
                  to={`/categories/${encodeURIComponent(BOXING_DAY_CATEGORY)}`}
                  className="text-sm font-semibold text-orange-500 hover:text-orange-600"
                >
                  All {taggedTotal.toLocaleString()} →
                </Link>
              )}
            </div>
            {taggedLoading ? <SkeletonList count={3} /> : <DealGrid deals={tagged} onFilter={onFilter} />}
          </section>
        )}

        {/* Biggest discounts */}
        <section className="mb-10">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-3">Biggest discounts right now</h2>
          {topLoading ? <SkeletonList count={4} /> : <DealGrid deals={topDeals} onFilter={onFilter} />}
        </section>

        {/* By store */}
        {storeDeals.map(s => (
          <section key={s.store} className="mb-10">
            <div className="flex items-baseline justify-between mb-3">
              <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                {storeLabel(s.store)} deals
              </h2>
              <Link
                to={`/stores/${encodeURIComponent(s.store)}`}
                className="text-sm font-semibold text-orange-500 hover:text-orange-600"
              >
                All {s.count.toLocaleString()} {storeLabel(s.store)} deals →
              </Link>
            </div>
            <DealGrid deals={s.deals} onFilter={onFilter} />
          </section>
        ))}

        {/* Budget links */}
        <section className="mb-10">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-3">Deals by budget</h2>
          <div className="flex flex-wrap gap-2">
            {[50, 100, 200, 500].map(p => (
              <Link
                key={p}
                to={`/deals-under-${p}`}
                className="px-4 py-2 rounded-full border border-gray-200 dark:border-gray-700 text-sm text-gray-700 dark:text-gray-200 hover:border-orange-400 hover:text-orange-500"
              >
                Under ${p}
              </Link>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section className="mb-6">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-3">Boxing Day 2026 FAQ</h2>
          <div className="space-y-4">
            {faqs.map(f => (
              <div key={f.q}>
                <h3 className="font-semibold text-gray-900 dark:text-white">{f.q}</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{f.a}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
