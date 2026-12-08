import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Calculator,
  Cpu,
  Gauge,
  Laptop,
  Layers,
  Package,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { Category, ExchangeType, Listing, NavigationTarget } from '../types';
import { apiFetch } from '../lib/api';
import { EmptyState, ListingCard, SkeletonCard } from '../components/BrandUI';

const SUGGESTIONS = [
  'Arduino kit for two weeks',
  'Calculator under ₹500',
  'Free engineering textbooks',
  'Multimeter for electronics lab',
  'Soldering station for rent',
];

const EXCHANGE_TYPES: Array<{ value: '' | ExchangeType; label: string }> = [
  { value: '', label: 'All Modes' },
  { value: 'SELL', label: 'Sell' },
  { value: 'BUY', label: 'Buy' },
  { value: 'RENT', label: 'Rent' },
  { value: 'BORROW', label: 'Borrow' },
  { value: 'EXCHANGE', label: 'Exchange' },
  { value: 'DONATE', label: 'Donate' },
];

export const ExploreScreen: React.FC<{
  initialFilters?: { q?: string; exchangeType?: string; category?: string; maxPrice?: string };
  onNavigate: (target: NavigationTarget) => void;
  onToggleSave: (listingId: number) => Promise<boolean>;
}> = ({ initialFilters, onNavigate, onToggleSave }) => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [aiParsing, setAiParsing] = useState(false);
  const [aiNote, setAiNote] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [q, setQ] = useState(initialFilters?.q || '');
  const [exchangeType, setExchangeType] = useState(initialFilters?.exchangeType || '');
  const [category, setCategory] = useState(initialFilters?.category || '');
  const [condition, setCondition] = useState('');
  const [availability, setAvailability] = useState('AVAILABLE');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState(initialFilters?.maxPrice || '');
  const [branch, setBranch] = useState('');
  const [sort, setSort] = useState('latest');

  useEffect(() => {
    apiFetch<{ categories: Category[] }>('/api/categories')
      .then((res) => setCategories(res.categories))
      .catch(console.error);
  }, []);

  useEffect(() => {
    if (initialFilters) {
      setQ(initialFilters.q ?? '');
      setExchangeType(initialFilters.exchangeType ?? '');
      setCategory(initialFilters.category ?? '');
      setMaxPrice(initialFilters.maxPrice ?? '');
      setPage(1);
    }
  }, [initialFilters]);

  const fetchListings = async (overrideParams?: Partial<Record<string, string | number>>) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      const qVal = overrideParams?.q !== undefined ? String(overrideParams.q) : q;
      const typeVal = overrideParams?.exchangeType !== undefined ? String(overrideParams.exchangeType) : exchangeType;
      const catVal = overrideParams?.category !== undefined ? String(overrideParams.category) : category;
      const condVal = overrideParams?.condition !== undefined ? String(overrideParams.condition) : condition;
      const availVal = overrideParams?.availability !== undefined ? String(overrideParams.availability) : availability;
      const minVal = overrideParams?.minPrice !== undefined ? String(overrideParams.minPrice) : minPrice;
      const maxVal = overrideParams?.maxPrice !== undefined ? String(overrideParams.maxPrice) : maxPrice;
      const branchVal = overrideParams?.branch !== undefined ? String(overrideParams.branch) : branch;
      const sortVal = overrideParams?.sort !== undefined ? String(overrideParams.sort) : sort;
      const pageVal = overrideParams?.page !== undefined ? Number(overrideParams.page) : page;

      if (qVal.trim()) params.set('q', qVal.trim());
      if (typeVal) params.set('exchangeType', typeVal);
      if (catVal) params.set('category', catVal);
      if (condVal) params.set('condition', condVal);
      if (availVal) params.set('availability', availVal);
      if (minVal) params.set('minPrice', minVal);
      if (maxVal) params.set('maxPrice', maxVal);
      if (branchVal) params.set('branch', branchVal);
      params.set('sort', sortVal);
      params.set('page', String(pageVal));
      params.set('limit', '12');

      const data = await apiFetch<{
        listings: Listing[];
        total: number;
        page: number;
        totalPages: number;
      }>(`/api/listings?${params.toString()}`);

      setListings(data.listings);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchListings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exchangeType, category, condition, availability, sort, page]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAiNote('');
    setPage(1);
    fetchListings({ page: 1 });
  };

  const handleSmartSearch = async (inputText?: string) => {
    const queryText = (inputText ?? q).trim();
    if (!queryText) return;
    setAiParsing(true);
    setAiNote('');
    try {
      const res = await apiFetch<{
        filters: {
          query: string;
          exchangeType: string;
          categorySlug: string;
          maxPrice: number | null;
          condition: string;
          explanation: string;
        };
      }>('/api/ai/parse-search', {
        method: 'POST',
        body: JSON.stringify({ query: queryText }),
      });
      const f = res.filters;
      setQ(f.query);
      setExchangeType(f.exchangeType);
      setCategory(f.categorySlug);
      setMaxPrice(f.maxPrice ? String(f.maxPrice) : '');
      setCondition(f.condition);
      setAiNote(f.explanation);
      setPage(1);
      await fetchListings({
        q: f.query,
        exchangeType: f.exchangeType,
        category: f.categorySlug,
        maxPrice: f.maxPrice ? String(f.maxPrice) : '',
        condition: f.condition,
        page: 1,
      });
    } catch (err) {
      console.error(err);
    } finally {
      setAiParsing(false);
    }
  };

  const clearAllFilters = () => {
    setQ('');
    setExchangeType('');
    setCategory('');
    setCondition('');
    setAvailability('AVAILABLE');
    setMinPrice('');
    setMaxPrice('');
    setBranch('');
    setSort('latest');
    setAiNote('');
    setPage(1);
    fetchListings({
      q: '',
      exchangeType: '',
      category: '',
      condition: '',
      availability: 'AVAILABLE',
      minPrice: '',
      maxPrice: '',
      branch: '',
      sort: 'latest',
      page: 1,
    });
  };

  const handleSaveToggle = async (id: number) => {
    const saved = await onToggleSave(id);
    setListings((prev) => prev.map((l) => (l.id === id ? { ...l, isSaved: saved } : l)));
  };

  return (
    <div className="space-y-6">
      {/* Header + Search Bar */}
      <div className="nb-card bg-[#FFE500] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#151515]">
              Explore Campus Marketplace
            </h1>
            <p className="text-sm font-semibold text-[#151515]/80">
              Search real listings by item, category, branch, or ask in natural language.
            </p>
          </div>
          <span className="font-mono text-xs font-bold bg-white text-[#151515] border-2 border-[#151515] px-3 py-1.5 rounded-xl tabular-nums">
            {total} {total === 1 ? 'listing' : 'listings'}
          </span>
        </div>

        <form onSubmit={handleSearchSubmit} className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#151515] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder='Try "Find electronics equipment for rent" or "Casio calculator"'
              className="nb-input w-full pl-10 pr-4 py-3 text-sm font-semibold min-h-[48px]"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="nb-btn bg-[#151515] text-[#FFE500] px-5 py-3 text-sm min-h-[48px] whitespace-nowrap"
            >
              Search
            </button>
            <button
              type="button"
              disabled={aiParsing || !q.trim()}
              onClick={() => handleSmartSearch()}
              className="nb-btn bg-[#8954F6] text-white px-4 py-3 text-sm inline-flex items-center gap-1.5 min-h-[48px] whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-[#FFE500]" />
              {aiParsing ? 'Parsing...' : 'Smart AI Filter'}
            </button>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="nb-btn bg-white text-[#151515] px-4 py-3 text-sm inline-flex items-center gap-1.5 min-h-[48px] whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4" />
              Filters
            </button>
          </div>
        </form>

        {/* Search suggestions */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-1">
          <span className="text-xs font-extrabold text-[#151515]/75 shrink-0">Try:</span>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setQ(s);
                handleSmartSearch(s);
              }}
              className="text-xs font-bold bg-white/95 text-[#151515] hover:bg-white border-2 border-[#151515] px-3 py-1.5 rounded-xl whitespace-nowrap shrink-0"
            >
              {s}
            </button>
          ))}
        </div>

        {aiNote && (
          <div className="bg-[#8954F6] text-white border-2 border-[#151515] rounded-xl px-4 py-2.5 text-xs font-bold flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FFE500] shrink-0" />
              StackMate applied: {aiNote}
            </span>
            <button type="button" onClick={clearAllFilters} className="underline whitespace-nowrap">
              Reset
            </button>
          </div>
        )}
      </div>

      {/* Exchange Type Segmented Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {EXCHANGE_TYPES.map((t) => {
            const active = exchangeType === t.value;
            return (
              <button
                key={t.label}
                type="button"
                onClick={() => {
                  setExchangeType(t.value);
                  setPage(1);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border-2 border-[#151515] whitespace-nowrap min-h-[40px] ${
                  active
                    ? 'bg-[#FF438F] text-white shadow-[3px_3px_0px_#151515]'
                    : 'bg-white text-[#151515] hover:bg-[#FAF7EF]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Sort listings"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            className="nb-input px-3 py-2 text-xs font-bold min-h-[40px]"
          >
            <option value="latest">Sort: Latest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="price_asc">Sort: Lowest Price</option>
            <option value="price_desc">Sort: Highest Price</option>
            <option value="popular">Sort: Most Popular</option>
          </select>

          <button
            type="button"
            onClick={clearAllFilters}
            className="nb-btn bg-white px-3 py-2 text-xs inline-flex items-center gap-1 min-h-[40px]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>
      </div>

      {/* Advanced Filter Drawer */}
      {showFilters && (
        <div className="nb-card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <label className="block text-xs font-extrabold mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="nb-input w-full px-3 py-2.5 text-sm font-semibold"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold mb-1">Condition</label>
            <select
              value={condition}
              onChange={(e) => {
                setCondition(e.target.value);
                setPage(1);
              }}
              className="nb-input w-full px-3 py-2.5 text-sm font-semibold"
            >
              <option value="">Any Condition</option>
              {['Brand New', 'Like New', 'Good', 'Fair', 'Needs Repair'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold mb-1">Availability</label>
            <select
              value={availability}
              onChange={(e) => {
                setAvailability(e.target.value);
                setPage(1);
              }}
              className="nb-input w-full px-3 py-2.5 text-sm font-semibold"
            >
              <option value="AVAILABLE">Available Now</option>
              <option value="ALL">All Statuses</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold mb-1">Price Range (₹)</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                placeholder="Min"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                className="nb-input w-full px-2.5 py-2 text-sm font-mono"
              />
              <input
                type="number"
                min={0}
                placeholder="Max"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className="nb-input w-full px-2.5 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="flex flex-col justify-between">
            <div>
              <label className="block text-xs font-extrabold mb-1">Branch</label>
              <input
                type="text"
                placeholder="ECE, CSE, EEE..."
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="nb-input w-full px-3 py-2 text-sm font-semibold"
              />
            </div>
            <button
              type="button"
              onClick={() => fetchListings({ page: 1 })}
              className="nb-btn bg-[#36DDA5] text-[#151515] py-2 text-xs mt-2 min-h-[38px]"
            >
              Apply Price & Branch
            </button>
          </div>
        </div>
      )}

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <SkeletonCard key={idx} />
          ))}
        </div>
      ) : listings.length === 0 ? (
        <EmptyState
          title="No matching campus resources"
          description="Try broadening your search keywords, clearing active filters, or posting a BUY request so classmates with spare gear can reach out."
          accent="#20C5DC"
          actionLabel="Clear All Filters"
          onAction={clearAllFilters}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {listings.map((item) => (
              <ListingCard
                key={item.id}
                listing={item}
                onOpen={(id) => onNavigate({ screen: 'listing-details', listingId: id })}
                onToggleSave={handleSaveToggle}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="nb-btn bg-white px-4 py-2 text-sm min-h-[44px]"
              >
                Previous
              </button>
              <span className="font-mono text-sm font-bold tabular-nums">
                Page {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="nb-btn bg-[#FFE500] px-4 py-2 text-sm min-h-[44px]"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Cpu,
  Gauge,
  Calculator,
  BookOpen,
  Wrench,
  Layers,
  Laptop,
  ShieldCheck,
  Package,
};

export const CategoriesScreen: React.FC<{
  onNavigate: (target: NavigationTarget) => void;
}> = ({ onNavigate }) => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ categories: Category[] }>('/api/categories')
      .then((res) => setCategories(res.categories))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="nb-card bg-[#20C5DC] p-6">
        <h1 className="font-display font-extrabold text-3xl text-[#151515]">Browse by Category</h1>
        <p className="text-sm font-semibold text-[#151515]/85 mt-1">
          Jump straight into electronics, lab instruments, calculators, textbooks, and workshop tools.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {categories.map((cat) => {
            const Icon = ICON_MAP[cat.icon] || Package;
            const isDarkBg = cat.color === '#8954F6' || cat.color === '#FF438F';
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() =>
                  onNavigate({
                    screen: 'explore',
                    initialFilters: { category: cat.slug },
                  })
                }
                className="nb-card-interactive p-5 text-left flex flex-col justify-between gap-4"
                style={{ backgroundColor: cat.color, color: isDarkBg ? '#FFFFFF' : '#151515' }}
              >
                <div className="flex items-start justify-between">
                  <div className="w-12 h-12 rounded-2xl bg-white text-[#151515] border-2 border-[#151515] shadow-[2px_2px_0px_#151515] flex items-center justify-center">
                    <Icon className="w-6 h-6" />
                  </div>
                  <span className="font-mono text-xs font-bold bg-white text-[#151515] border-2 border-[#151515] px-2.5 py-1 rounded-xl tabular-nums">
                    {cat.active_count ?? 0} live
                  </span>
                </div>
                <div>
                  <h2 className="font-display font-extrabold text-xl">{cat.name}</h2>
                  <p className={`text-xs font-semibold mt-1 leading-relaxed ${isDarkBg ? 'text-white/90' : 'text-[#151515]/80'}`}>
                    {cat.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
