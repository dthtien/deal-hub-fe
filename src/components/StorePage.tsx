import { nearBottom } from '../utils/scroll';
import { useEffect, useRef, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import CouponDiscoveryWidget from './CouponDiscoveryWidget';
import { BuildingStorefrontIcon, MagnifyingGlassIcon, CheckCircleIcon, BellIcon, XMarkIcon, HeartIcon, EyeIcon, ChevronDownIcon, ChevronUpIcon, StarIcon, PencilIcon, RssIcon } from '@heroicons/react/24/outline';
import DealCardSkeleton from './DealCardSkeleton';
import { StarIcon as StarSolid } from '@heroicons/react/24/solid';
import { HeartIcon as HeartSolid } from '@heroicons/react/24/solid';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Deal, QueryProps, ResponseProps } from '../types';
import Item from './Deals/Item';
import StoreLogo from './StoreLogo';
import QueryString from 'qs';
import { useStoreFollows, getWatchedStores, watchStore, unwatchStore } from './WatchedStoresWidget';
import Breadcrumb from './Breadcrumb';

const API_BASE = import.meta.env.VITE_API_URL || '';

const STORE_DESCRIPTIONS: Record<string, string> = {
  'JB Hi-Fi': 'JB Hi-Fi is Australia\'s largest home entertainment retailer, offering a huge range of consumer electronics, gaming, music, and home appliances at competitive prices.',
  'Kmart': 'Kmart Australia is a budget-friendly department store offering clothing, homewares, toys, and electronics at everyday low prices for Australian families.',
  'Big W': 'Big W is a leading Australian discount retailer, part of the Woolworths Group, selling clothing, toys, home goods, and electronics at great value.',
  'The Good Guys': 'The Good Guys is one of Australia\'s top appliance and electronics retailers, offering a wide range of TVs, fridges, washing machines, and more with price matching.',
  'Myer': 'Myer is Australia\'s largest department store chain, renowned for fashion, beauty, homewares, and gifts from top Australian and international brands.',
  'ASOS': 'ASOS is a global online fashion retailer offering thousands of clothing, accessory, and beauty products, with free delivery to Australia over a minimum spend.',
  'The Iconic': 'The Iconic is Australia and New Zealand\'s leading online fashion and sports retailer, offering next-day delivery and free returns.',
  'Nike': 'Nike is the world\'s leading sports brand, offering athletic footwear, apparel, and equipment for performance and lifestyle across all sports.',
  'JD Sports': 'JD Sports is a leading global sports fashion retailer stocking the biggest brands including Nike, Adidas, The North Face, and many more.',
  'Office Works': 'Officeworks is Australia\'s go-to destination for office supplies, technology, stationery, and education products for home, school, and business.',
};

const STORE_CATEGORIES: Record<string, string[]> = {
  'JB Hi-Fi': ['electronics', 'gaming', 'music'],
  'Kmart': ['home', 'clothing', 'toys'],
  'Big W': ['home', 'clothing', 'toys', 'electronics'],
  'The Good Guys': ['electronics', 'home'],
  'Myer': ['clothing', 'beauty', 'home'],
  'ASOS': ['clothing', 'shoes', 'accessories'],
  'The Iconic': ['clothing', 'shoes', 'sports'],
  'Nike': ['shoes', 'sports', 'clothing'],
  'JD Sports': ['shoes', 'sports', 'clothing'],
  'Office Works': ['electronics', 'office'],
};

function getSimilarStores(current: string): string[] {
  const currentCats = STORE_CATEGORIES[current] || [];
  return Object.entries(STORE_CATEGORIES)
    .filter(([name]) => name !== current)
    .filter(([, cats]) => cats.some(c => currentCats.includes(c)))
    .sort((a, b) => {
      const aOverlap = a[1].filter(c => currentCats.includes(c)).length;
      const bOverlap = b[1].filter(c => currentCats.includes(c)).length;
      return bOverlap - aOverlap;
    })
    .slice(0, 4)
    .map(([name]) => name);
}

interface StoreStats {
  total_deals: number;
  avg_discount: number;
  top_category: string;
  health_status?: string;
}

function StoreHealthBadge({ status }: { status?: string }) {
  if (!status || status === 'unknown') return null;
  const cfg: Record<string, { icon: string; label: string; detail: string; cls: string }> = {
    healthy:   { icon: '💚', label: 'Healthy',   detail: 'Active — new deals daily',       cls: 'text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800' },
    declining: { icon: '🟡', label: 'Declining', detail: 'Fewer deals than last week',     cls: 'text-yellow-700 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/20 border-yellow-200 dark:border-yellow-800' },
    stale:     { icon: '🔴', label: 'Stale',     detail: 'No new deals in 24h',            cls: 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800' },
  };
  const c = cfg[status];
  if (!c) return null;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border ${c.cls}`}
      title={c.detail}
    >
      {c.icon} {c.label}
    </span>
  );
}

interface StoreInventory {
  total_products: number;
  in_stock: number;
  out_of_stock: number;
  stock_rate: number;
}

const DISCOUNT_THRESHOLDS = [10, 20, 30, 50];

interface AlertFormState {
  open: boolean;
  email: string;
  threshold: number;
  submitting: boolean;
  success: boolean;
  error: string;
}

const StoreAlertForm = ({ storeName }: { storeName: string }) => {
  const [state, setState] = useState<AlertFormState>({
    open: false,
    email: '',
    threshold: 20,
    submitting: false,
    success: false,
    error: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState(s => ({ ...s, submitting: true, error: '' }));
    try {
      const res = await fetch(`${API_BASE}/api/v1/subscribers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: state.email,
          preferences: { store_alerts: [{ store: storeName, min_discount: state.threshold }] },
        }),
      });
      if (!res.ok) throw new Error('Failed');
      setState(s => ({ ...s, success: true, submitting: false }));
    } catch {
      setState(s => ({ ...s, error: 'Failed to subscribe. Try again.', submitting: false }));
    }
  };

  if (!state.open) {
    return (
      <button
        onClick={() => setState(s => ({ ...s, open: true }))}
        className="flex items-center gap-1.5 border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-orange-400 hover:text-orange-500 px-3 py-2 rounded-xl transition-colors text-sm"
        title="Alert me for deals"
      >
        <BellIcon className="w-4 h-4" />
        Alert me
      </button>
    );
  }

  return (
    <div className="flex-1 bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-xl px-4 py-3">
      {state.success ? (
        <p className="text-sm text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-2">
          <CheckCircleIcon className="w-4 h-4" /> You'll be alerted for {storeName} deals &gt;{state.threshold}% off!
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
          <input
            type="email"
            required
            placeholder="your@email.com"
            value={state.email}
            onChange={e => setState(s => ({ ...s, email: e.target.value }))}
            className="flex-1 min-w-[180px] border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-orange-400"
          />
          <select
            value={state.threshold}
            onChange={e => setState(s => ({ ...s, threshold: Number(e.target.value) }))}
            className="border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-orange-400"
          >
            {DISCOUNT_THRESHOLDS.map(t => (
              <option key={t} value={t}>Deals &gt;{t}% off</option>
            ))}
          </select>
          <button
            type="submit"
            disabled={state.submitting}
            className="bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
          >
            {state.submitting ? 'Saving…' : 'Alert me'}
          </button>
          <button type="button" onClick={() => setState(s => ({ ...s, open: false }))} className="text-gray-400 hover:text-gray-600">
            <XMarkIcon className="w-4 h-4" />
          </button>
          {state.error && <p className="w-full text-xs text-rose-500">{state.error}</p>}
        </form>
      )}
    </div>
  );
};

interface Review {
  id: number;
  rating: number;
  comment: string | null;
  created_at: string;
}

interface ReviewsData {
  reviews: Review[];
  avg_rating: number;
  review_count: number;
}

const StarRating = ({ value, onChange }: { value: number; onChange?: (v: number) => void }) => (
  <div className="flex items-center gap-1">
    {[1, 2, 3, 4, 5].map(n => (
      <button
        key={n}
        type="button"
        onClick={() => onChange?.(n)}
        className={`transition-colors ${onChange ? 'cursor-pointer hover:scale-110' : 'cursor-default'}`}
        aria-label={`${n} star${n > 1 ? 's' : ''}`}
      >
        {n <= value
          ? <StarSolid className="w-5 h-5 text-amber-400" />
          : <StarIcon className="w-5 h-5 text-gray-300 dark:text-gray-600" />
        }
      </button>
    ))}
  </div>
);

const StoreReviewsSection = ({ storeName }: { storeName: string }) => {
  const [data, setData] = useState<ReviewsData | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(`${API_BASE}/api/v1/stores/${encodeURIComponent(storeName)}/reviews`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(d => setData(d))
      .catch(() => {});
  }, [storeName]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === 0) { setError('Please select a rating'); return; }
    setSubmitting(true);
    setError('');
    const sessionId = localStorage.getItem('ozvfy_session_id') || 'anon-' + Math.random().toString(36).slice(2);
    try {
      const res = await fetch(`${API_BASE}/api/v1/stores/${encodeURIComponent(storeName)}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rating, comment, session_id: sessionId }),
      });
      if (!res.ok) throw new Error('Failed');
      const created = await res.json();
      setData(d => d ? {
        ...d,
        reviews: [created.review, ...d.reviews].slice(0, 3),
        review_count: d.review_count + 1,
        avg_rating: parseFloat(((d.avg_rating * d.review_count + rating) / (d.review_count + 1)).toFixed(1)),
      } : d);
      setSubmitted(true);
      setShowForm(false);
      setRating(0);
      setComment('');
    } catch {
      setError('Failed to submit. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mb-6 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-bold text-gray-700 dark:text-gray-300">Customer Reviews</h2>
          {data && data.review_count > 0 && (
            <div className="flex items-center gap-1.5">
              <StarSolid className="w-4 h-4 text-amber-400" />
              <span className="text-sm font-bold text-gray-900 dark:text-white">{data.avg_rating}</span>
              <span className="text-xs text-gray-400">({data.review_count})</span>
            </div>
          )}
        </div>
        {!submitted && (
          <button
            onClick={() => setShowForm(f => !f)}
            className="flex items-center gap-1.5 text-xs font-semibold text-orange-500 hover:text-orange-600 transition-colors"
          >
            <PencilIcon className="w-3.5 h-3.5" />
            {showForm ? 'Cancel' : 'Leave a review'}
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="px-4 py-4 border-b border-gray-100 dark:border-gray-800 space-y-3">
          <div>
            <p className="text-xs font-semibold text-gray-600 dark:text-gray-400 mb-1.5">Your rating</p>
            <StarRating value={rating} onChange={setRating} />
          </div>
          <textarea
            value={comment}
            onChange={e => setComment(e.target.value)}
            placeholder="Share your experience (optional)..."
            rows={3}
            className="w-full border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none"
          />
          {error && <p className="text-xs text-rose-500">{error}</p>}
          <button
            type="submit"
            disabled={submitting}
            className="bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold px-4 py-2 rounded-xl transition-colors disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit Review'}
          </button>
        </form>
      )}

      {submitted && (
        <div className="px-4 py-3 bg-emerald-50 dark:bg-emerald-900/20 border-b border-gray-100 dark:border-gray-800">
          <p className="text-sm text-emerald-600 dark:text-emerald-400 flex items-center gap-2">
            <CheckCircleIcon className="w-4 h-4" /> Thanks for your review!
          </p>
        </div>
      )}

      {data && data.reviews.length > 0 ? (
        <div className="divide-y divide-gray-50 dark:divide-gray-800">
          {data.reviews.slice(0, 3).map(r => (
            <div key={r.id} className="px-4 py-3">
              <div className="flex items-center justify-between mb-1">
                <StarRating value={r.rating} />
                <span className="text-xs text-gray-400">{new Date(r.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
              </div>
              {r.comment && <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{r.comment}</p>}
            </div>
          ))}
        </div>
      ) : (
        <div className="px-4 py-6 text-center">
          <StarIcon className="w-8 h-8 mx-auto text-gray-300 dark:text-gray-600 mb-2" />
          <p className="text-sm text-gray-400 dark:text-gray-500">No reviews yet. Be the first!</p>
        </div>
      )}
    </div>
  );
};

interface StoreFreshness {
  last_crawled_at: string | null;
  products_added_today: number;
  avg_deal_age_hours: number;
  freshness_grade: 'A' | 'B' | 'C' | 'D';
  hours_since_crawl: number | null;
}

function FreshnessGradeBadge({ freshness }: { freshness: StoreFreshness }) {
  const gradeConfig: Record<string, { label: string; className: string }> = {
    A: { label: 'A', className: 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700' },
    B: { label: 'B', className: 'bg-lime-100 dark:bg-lime-900/30 text-lime-700 dark:text-lime-300 border-lime-200 dark:border-lime-700' },
    C: { label: 'C', className: 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-700' },
    D: { label: 'D', className: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 border-red-200 dark:border-red-700' },
  };
  const cfg = gradeConfig[freshness.freshness_grade] || gradeConfig.D;
  const hoursAgo = freshness.hours_since_crawl;
  const updatedLabel = hoursAgo === null
    ? 'Never crawled'
    : hoursAgo < 1
    ? 'Updated just now'
    : `Updated ${hoursAgo.toFixed(0)}h ago`;

  const hoursColor = hoursAgo === null ? 'text-red-500 dark:text-red-400'
    : hoursAgo < 3 ? 'text-emerald-600 dark:text-emerald-400'
    : hoursAgo < 12 ? 'text-amber-600 dark:text-amber-400'
    : 'text-red-500 dark:text-red-400';

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className={`inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-lg border ${cfg.className}`}>
        Freshness: {cfg.label}
      </span>
      <span className={`text-xs font-medium ${hoursColor}`}>{updatedLabel}</span>
      {freshness.products_added_today > 0 && (
        <span className="text-xs text-gray-400 dark:text-gray-500">
          +{freshness.products_added_today} today
        </span>
      )}
    </div>
  );
}

const StorePage = () => {
  const { name } = useParams<{ name: string }>();
  const [products, setProducts] = useState<Deal[]>([]);
  const [metadata, setMetadata] = useState<ResponseProps['metadata'] | null>(null);
  const [storeStats, setStoreStats] = useState<StoreStats | null>(null);
  const [inventory, setInventory] = useState<StoreInventory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [storeRating, setStoreRating] = useState<{ avg_rating: number; count: number } | null>(null);
  const [storeFreshness, setStoreFreshness] = useState<StoreFreshness | null>(null);
  const [loyaltyScore, setLoyaltyScore] = useState<number | null>(null);
  const { followed, follow, unfollow } = useStoreFollows();

  const storeName = decodeURIComponent(name || '');
  const navigate = useNavigate();
  const [isWatched, setIsWatched] = useState(() => getWatchedStores().includes(decodeURIComponent(name || '')));
  const [aboutOpen, setAboutOpen] = useState(false);
  const [notifyEnabled, setNotifyEnabled] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('ozvfy_store_notifications') || '[]');
      return Array.isArray(saved) && saved.includes(storeName);
    } catch { return false; }
  });
  const [showNotifyTooltip, setShowNotifyTooltip] = useState(false);

  // Flash deal alerts toggle (only for flash/going-fast deals at this store)
  const [flashAlertEnabled, setFlashAlertEnabled] = useState(() => {
    try {
      const saved: string[] = JSON.parse(localStorage.getItem('ozvfy_flash_store_alerts') || '[]');
      return Array.isArray(saved) && saved.includes(storeName);
    } catch { return false; }
  });

  const handleFlashAlertToggle = () => {
    try {
      const saved: string[] = JSON.parse(localStorage.getItem('ozvfy_flash_store_alerts') || '[]');
      const updated = flashAlertEnabled
        ? saved.filter(s => s !== storeName)
        : [...saved.filter(s => s !== storeName), storeName];
      localStorage.setItem('ozvfy_flash_store_alerts', JSON.stringify(updated));
      setFlashAlertEnabled(!flashAlertEnabled);
    } catch { /* noop */ }
  };

  const handleNotifyToggle = () => {
    try {
      const saved: string[] = JSON.parse(localStorage.getItem('ozvfy_store_notifications') || '[]');
      let updated: string[];
      if (notifyEnabled) {
        updated = saved.filter(s => s !== storeName);
      } else {
        updated = [...saved.filter(s => s !== storeName), storeName];
      }
      localStorage.setItem('ozvfy_store_notifications', JSON.stringify(updated));
      setNotifyEnabled(!notifyEnabled);
    } catch { /* noop */ }
  };

  const handleWatchToggle = () => {
    if (isWatched) {
      unwatchStore(storeName);
      setIsWatched(false);
    } else {
      watchStore(storeName);
      setIsWatched(true);
    }
  };

  // Stable refs so scroll handler always sees fresh values
  const loadingRef = useRef(loading);
  const metadataRef = useRef(metadata);
  useEffect(() => { loadingRef.current = loading; }, [loading]);
  useEffect(() => { metadataRef.current = metadata; }, [metadata]);

  const handleFilterClick = (query: QueryProps) => {
    navigate(`/?${QueryString.stringify(query)}`);
  };

  const fetchPage = (p: number, append = false) => {
    setLoading(true);
    if (!append) setError(false);
    fetch(`${API_BASE}/api/v1/stores/${encodeURIComponent(storeName)}/deals?page=${p}`)
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((d: ResponseProps & { store_stats?: StoreStats }) => {
        setProducts(prev => append ? [...prev, ...(d.products || [])] : (d.products || []));
        setMetadata(d.metadata || null);
        if (!append && d.store_stats) setStoreStats(d.store_stats);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  };

  // Reset + load page 1 whenever the store changes
  useEffect(() => {
    if (!storeName) return;
    setProducts([]);
    setMetadata(null);
    setError(false);
    setSelectedCategory('All');
    fetchPage(1, false);
    // Fetch inventory stats
    fetch(`${API_BASE}/api/v1/stores/${encodeURIComponent(storeName)}/inventory`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((d: StoreInventory) => setInventory(d))
      .catch(() => setInventory(null));
    // Fetch store rating
    fetch(`${API_BASE}/api/v1/stores/${encodeURIComponent(storeName)}/rating`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((d: { avg_rating: number; count: number }) => setStoreRating(d))
      .catch(() => {});
    // Fetch store freshness
    fetch(`${API_BASE}/api/v1/stores/${encodeURIComponent(storeName)}/freshness`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((d: StoreFreshness) => setStoreFreshness(d))
      .catch(() => {});
    // Fetch loyalty score from stores index
    fetch(`${API_BASE}/api/v1/stores`)
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((d: { stores: Array<{ name: string; loyalty_score: number }> }) => {
        const match = d.stores.find(s => s.name === storeName);
        if (match) setLoyaltyScore(match.loyalty_score);
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  // Infinite scroll — throttled 100ms, loadingRef guard
  useEffect(() => {
    let throttleTimer: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (throttleTimer) return;
      throttleTimer = setTimeout(() => {
        throttleTimer = null;
        if (loadingRef.current) return;
        const meta = metadataRef.current;
        if (!meta) return;
        const page = meta.page || 1;
        const totalPages = meta.total_pages || 1;
        if (page >= totalPages) return;
        if (nearBottom()) fetchPage(page + 1, true);
      }, 100);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => { window.removeEventListener('scroll', onScroll); if (throttleTimer) clearTimeout(throttleTimer); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeName]);

  const isInitialLoad = loading && products.length === 0;
  const allLoaded = !loading && metadata && (metadata.page || 1) >= (metadata.total_pages || 1) && products.length > 0;

  const storeCategories = ['All', ...Array.from(new Set(products.flatMap(p => p.categories || []))).sort()];
  const filteredProducts = selectedCategory === 'All' ? products : products.filter(p => (p.categories || []).includes(selectedCategory));

  const itemListSchema = products.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `Deals from ${storeName}`,
    itemListElement: products.slice(0, 5).map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: p.name,
      url: `https://www.ozvfy.com/deals/${p.id}`,
    })),
  } : null;

  const storeJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Store',
    name: storeName,
    description: STORE_DESCRIPTIONS[storeName] || `Browse deals from ${storeName} on OzVFY.`,
    url: `https://www.ozvfy.com/stores/${encodeURIComponent(storeName)}`,
  };

  const storeDescription = STORE_DESCRIPTIONS[storeName];
  const similarStores = getSimilarStores(storeName);

  return (
    <div className="max-w-4xl mx-auto py-8 px-4">
      <Helmet>
        <title>{storeName} Deals | OzVFY</title>
        <link rel="canonical" href={`https://www.ozvfy.com/stores/${encodeURIComponent(storeName)}`} />
        <meta name="description" content={
          storeStats
            ? `Find ${storeStats.total_deals.toLocaleString()} ${storeName} deals with avg ${storeStats.avg_discount}% discount on OzVFY. ${storeDescription || ''}`
            : storeDescription || `Find the best deals from ${storeName} on OzVFY.`
        } />
      </Helmet>
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(storeJsonLd)}</script>
      </Helmet>
      {itemListSchema && (
        <Helmet>
          <script type="application/ld+json">{JSON.stringify(itemListSchema)}</script>
        </Helmet>
      )}
      {/* Breadcrumb */}
      <Breadcrumb items={[{ label: 'Stores', to: '/stores' }, { label: storeName }]} />
      {/* Coupon discovery */}
      {storeName && <CouponDiscoveryWidget store={storeName} />}

      {/* Header */}
      <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <StoreLogo store={storeName} size={40} className="rounded-lg" />
          {!storeName && <BuildingStorefrontIcon className="w-10 h-10 text-orange-500" />}
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-extrabold text-gray-900 dark:text-white">{storeName}</h1>
              <a
                href={`${API_BASE}/stores/${encodeURIComponent(storeName)}/feed.xml`}
                target="_blank"
                rel="noopener noreferrer"
                title={`${storeName} RSS feed`}
                className="text-orange-400 hover:text-orange-600 dark:text-orange-500 dark:hover:text-orange-300 transition-colors"
                aria-label={`RSS feed for ${storeName}`}
              >
                <RssIcon className="w-5 h-5" />
              </a>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {metadata?.total_count != null && (
                <p className="text-sm text-gray-400">{metadata.total_count.toLocaleString()} deals</p>
              )}
              {storeRating && storeRating.count > 0 && (
                <div className="flex items-center gap-1">
                  <div className="flex items-center gap-0.5">
                    {[1,2,3,4,5].map(n => (
                      <StarSolid
                        key={n}
                        className={`w-3.5 h-3.5 ${n <= Math.round(storeRating.avg_rating) ? 'text-amber-400' : 'text-gray-200 dark:text-gray-600'}`}
                      />
                    ))}
                  </div>
                  <span className="text-xs font-bold text-gray-700 dark:text-gray-300">{storeRating.avg_rating.toFixed(1)}</span>
                  <span className="text-xs text-gray-400">({storeRating.count})</span>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => followed.includes(storeName) ? unfollow(storeName) : follow(storeName)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold transition-colors ${
              followed.includes(storeName)
                ? 'bg-orange-500 text-white hover:bg-orange-600'
                : 'border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-orange-400 hover:text-orange-500'
            }`}
          >
            {followed.includes(storeName)
              ? <><HeartSolid className="w-4 h-4" /> Following</>
              : <><HeartIcon className="w-4 h-4" /> Follow</>
            }
          </button>
          <button
            onClick={handleWatchToggle}
            aria-label={isWatched ? `Unwatch ${storeName}` : `Watch this store`}
            className={`flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-xl border transition-colors ${
              isWatched
                ? 'bg-orange-500 text-white border-orange-500 hover:bg-orange-600'
                : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-orange-400 hover:text-orange-500'
            }`}
          >
            <EyeIcon className="w-4 h-4" />
            {isWatched ? 'Watching' : 'Watch store'}
          </button>
          {/* Notification bell toggle */}
          <div className="relative">
            <button
              onClick={handleNotifyToggle}
              onMouseEnter={() => setShowNotifyTooltip(true)}
              onMouseLeave={() => setShowNotifyTooltip(false)}
              aria-label={notifyEnabled ? 'Disable deal notifications' : 'Get notified of new deals'}
              className={`flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-xl border transition-colors ${
                notifyEnabled
                  ? 'bg-blue-500 text-white border-blue-500 hover:bg-blue-600'
                  : 'border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-blue-400 hover:text-blue-500 dark:hover:text-blue-400'
              }`}
            >
              <BellIcon className="w-4 h-4" />
              {notifyEnabled ? 'Notifying' : 'Notify me'}
            </button>
            {showNotifyTooltip && !notifyEnabled && (
              <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-3 py-1.5 bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-xs rounded-lg whitespace-nowrap shadow-lg pointer-events-none z-50">
                You'll get push notifications for new deals
                <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-gray-100" />
              </div>
            )}
          </div>
          {/* Flash deal alerts toggle */}
          <button
            onClick={handleFlashAlertToggle}
            aria-label={flashAlertEnabled ? 'Disable flash deal alerts' : 'Enable flash deal alerts'}
            title="Flash deal alerts -- only triggered for going-fast deals"
            className={`flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-xl border transition-colors ${
              flashAlertEnabled
                ? 'bg-yellow-400 text-gray-900 border-yellow-400 hover:bg-yellow-500'
                : 'border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-yellow-400 hover:text-yellow-500 dark:hover:text-yellow-400'
            }`}
          >
            <span>⚡</span>
            {flashAlertEnabled ? 'Flash alerts on' : 'Flash deal alerts'}
          </button>
          <StoreAlertForm storeName={storeName} />
        </div>
      </div>

      {/* Store stats bar */}
      {storeStats && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-orange-50 dark:bg-orange-500/10 border border-orange-100 dark:border-orange-500/20 rounded-xl px-4 py-3 mb-6 text-sm text-gray-700 dark:text-gray-300">
          <span><span className="font-semibold text-orange-600 dark:text-orange-400">{storeStats.total_deals.toLocaleString()}</span> deals</span>
          <span className="text-gray-300 dark:text-gray-600">·</span>
          <span>Avg <span className="font-semibold text-orange-600 dark:text-orange-400">{storeStats.avg_discount}%</span> off</span>
          <span className="text-gray-300 dark:text-gray-600">·</span>
          <span>Top: <span className="font-semibold">{storeStats.top_category}</span></span>
          {storeFreshness && (
            <>
              <span className="text-gray-300 dark:text-gray-600">·</span>
              <FreshnessGradeBadge freshness={storeFreshness} />
            </>
          )}
          {storeStats.health_status && storeStats.health_status !== 'unknown' && (
            <>
              <span className="text-gray-300 dark:text-gray-600">·</span>
              <StoreHealthBadge status={storeStats.health_status} />
            </>
          )}
          {loyaltyScore != null && loyaltyScore > 0.3 && (
            <>
              <span className="text-gray-300 dark:text-gray-600">·</span>
              <span
                title={`${Math.round(loyaltyScore * 100)}% of shoppers return to this store`}
                className="flex items-center gap-1 text-yellow-600 dark:text-yellow-400 font-semibold cursor-help"
              >
                🏆 Loyal Fans
              </span>
            </>
          )}
          {products.filter(p => p.is_bundle).length > 0 && (
            <>
              <span className="text-gray-300 dark:text-gray-600">·</span>
              <span>
                <span className="font-semibold text-violet-600 dark:text-violet-400">
                  {products.filter(p => p.is_bundle).length}
                </span> bundles
              </span>
            </>
          )}
          {inventory && inventory.total_products > 0 && (
            <>
              <span className="text-gray-300 dark:text-gray-600">·</span>
              <span className="flex items-center gap-1.5">
                <span
                  className={`inline-block w-2 h-2 rounded-full flex-shrink-0 ${
                    inventory.stock_rate >= 70
                      ? 'bg-emerald-500'
                      : inventory.stock_rate >= 40
                      ? 'bg-amber-400'
                      : 'bg-rose-500'
                  }`}
                />
                <span className={`font-semibold ${
                  inventory.stock_rate >= 70
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : inventory.stock_rate >= 40
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}>{inventory.stock_rate.toFixed(0)}% in stock</span>
                {inventory.out_of_stock > 0 && (
                  <span className="text-gray-400 dark:text-gray-500 text-xs">({inventory.out_of_stock.toLocaleString()} out of stock)</span>
                )}
              </span>
            </>
          )}
        </div>
      )}

      {/* Store Reviews */}
      <StoreReviewsSection storeName={storeName} />

      {/* About section */}
      {storeDescription && (
        <div className="mb-4 border border-gray-100 dark:border-gray-800 rounded-xl overflow-hidden">
          <button
            onClick={() => setAboutOpen(o => !o)}
            className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 dark:bg-gray-800 text-sm font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <span>About {storeName}</span>
            {aboutOpen ? <ChevronUpIcon className="w-4 h-4" /> : <ChevronDownIcon className="w-4 h-4" />}
          </button>
          {aboutOpen && (
            <div className="px-4 py-3 text-sm text-gray-600 dark:text-gray-400 bg-white dark:bg-gray-900">
              {storeDescription}
            </div>
          )}
        </div>
      )}

      {/* Category filter pills */}
      {storeCategories.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-2 mb-4 scrollbar-hide">
          {storeCategories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`flex-shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full transition-colors capitalize ${
                selectedCategory === cat
                  ? 'bg-orange-500 text-white'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Initial skeleton */}
      {isInitialLoad && (
        <div className="space-y-3">{[1,2,3,4,5,6].map(i => <DealCardSkeleton key={i} />)}</div>
      )}

      {/* Error state */}
      {error && !loading && products.length === 0 && (
        <div className="text-center py-24">
          <MagnifyingGlassIcon className="w-12 h-12 mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500 mb-4">Failed to load deals for {storeName}.</p>
          <button onClick={() => fetchPage(1, false)} className="px-4 py-2 bg-orange-500 text-white rounded-lg text-sm hover:bg-orange-600">Retry</button>
        </div>
      )}

      {/* Empty state */}
      {!loading && !error && products.length === 0 && (
        <div className="text-center py-24">
          <MagnifyingGlassIcon className="w-12 h-12 mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500">No deals found for {storeName}</p>
        </div>
      )}

      {/* Deal list */}
      {filteredProducts.length > 0 && (
        <div className="space-y-3">
          {filteredProducts.map(deal => (
            <Item key={deal.id} deal={deal} fetchData={handleFilterClick} />
          ))}
        </div>
      )}

      {/* Infinite scroll footer */}
      <div className="h-16 flex items-center justify-center mt-2">
        {loading && products.length > 0 && (
          <div className="flex items-center gap-2 text-sm text-gray-400">
            <div className="w-4 h-4 border-2 border-orange-400 border-t-transparent rounded-full animate-spin" />
            Loading more deals...
          </div>
        )}
        {allLoaded && (
          <p className="flex items-center gap-1.5 text-xs text-gray-300 dark:text-gray-600">
            <CheckCircleIcon className="w-4 h-4" />You've seen all the deals
          </p>
        )}
      </div>

      {/* Similar stores */}
      {similarStores.length > 0 && (
        <div className="mt-8">
          <h2 className="text-base font-bold text-gray-800 dark:text-gray-200 mb-3">Similar Stores</h2>
          <div className="flex flex-wrap gap-3">
            {similarStores.map(s => (
              <Link
                key={s}
                to={`/stores/${encodeURIComponent(s)}`}
                className="flex items-center gap-2 px-4 py-2 bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl hover:border-orange-400 hover:shadow-sm transition-all text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                <StoreLogo store={s} size={20} />
                {s}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default StorePage;
