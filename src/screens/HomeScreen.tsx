import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Compass,
  Leaf,
  Package,
  Plus,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { DashboardSummary, Listing, NavigationTarget, User } from '../types';
import { apiFetch } from '../lib/api';
import { ListingCard, SafeImage, SkeletonCard, StudentStackLogo } from '../components/BrandUI';

const HERO_IMG = '/src/assets/images/hero_campus_resources_1796746456320.jpg';

interface HomeScreenProps {
  user: User;
  summary: DashboardSummary | null;
  onNavigate: (target: NavigationTarget) => void;
  onToggleSave: (listingId: number) => Promise<boolean>;
}

type SectionKey =
  | 'recent'
  | 'popular'
  | 'borrow'
  | 'rent'
  | 'free'
  | 'electronics'
  | 'books'
  | 'recommended';

export const HomeScreen: React.FC<HomeScreenProps> = ({
  user,
  summary,
  onNavigate,
  onToggleSave,
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [allListings, setAllListings] = useState<Listing[]>([]);
  const [recommended, setRecommended] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<SectionKey>('recent');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const [allRes, recRes] = await Promise.all([
          apiFetch<{ listings: Listing[] }>('/api/listings?availability=AVAILABLE&limit=80'),
          apiFetch<{ listings: Listing[] }>('/api/ai/recommendations'),
        ]);
        if (!active) return;
        setAllListings(allRes.listings);
        setRecommended(recRes.listings);
      } catch (err) {
        console.error(err);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const handleToggleSaveLocal = async (id: number) => {
    const saved = await onToggleSave(id);
    setAllListings((prev) => prev.map((item) => (item.id === id ? { ...item, isSaved: saved } : item)));
    setRecommended((prev) => prev.map((item) => (item.id === id ? { ...item, isSaved: saved } : item)));
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate({ screen: 'explore', initialFilters: { q: searchInput.trim() } });
  };

  const recentListings = allListings.slice(0, 6);
  const popularListings = [...allListings].sort((a, b) => b.viewsCount - a.viewsCount).slice(0, 6);
  const borrowListings = allListings.filter((l) => l.exchangeType === 'BORROW');
  const rentListings = allListings.filter((l) => l.exchangeType === 'RENT');
  const freeListings = allListings.filter((l) => l.exchangeType === 'DONATE' || l.exchangeType === 'BORROW');
  const electronicsListings = allListings.filter(
    (l) => l.isElectronic || ['electronics-iot', 'lab-instruments', 'project-kits', 'lab-gear-apparel'].includes(l.categorySlug)
  );
  const booksListings = allListings.filter((l) => l.categorySlug === 'textbooks-notes');

  const sectionTabs: Array<{ key: SectionKey; label: string; items: Listing[] }> = [
    { key: 'recent', label: 'Recently Added', items: recentListings },
    { key: 'popular', label: 'Popular on Campus', items: popularListings },
    { key: 'borrow', label: 'Available to Borrow', items: borrowListings },
    { key: 'rent', label: 'Available for Rent', items: rentListings },
    { key: 'free', label: 'Free Resources', items: freeListings },
    { key: 'electronics', label: 'Electronics & Lab', items: electronicsListings },
    { key: 'books', label: 'Books & Notes', items: booksListings },
    { key: 'recommended', label: 'Recommended for You', items: recommended },
  ];

  const currentSection = sectionTabs.find((s) => s.key === activeTab) || sectionTabs[0];

  return (
    <div className="space-y-8">
      {/* Bold Yellow Hero Section */}
      <section className="nb-card-lg bg-[#FFE500] p-6 sm:p-8 lg:p-10 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div>
              <div className="flex items-center gap-3">
                <StudentStackLogo compact size="md" />
                <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#151515]/80">
                  Welcome, {user.fullName} · Share More. Waste Less.
                </p>
              </div>
              <h1 className="font-display font-extrabold text-3xl sm:text-5xl leading-[1.04] tracking-tight text-[#151515] mt-3">
                Your Campus. Your Resources.
              </h1>
              <p className="text-base sm:text-lg font-semibold text-[#151515]/85 mt-3">
                Find what you need. Share what you don&apos;t.
              </p>
            </div>

            <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2.5 max-w-xl">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#151515] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search calculators, Arduino, multimeters, books..."
                  className="nb-input w-full pl-10 pr-4 py-3 text-sm font-semibold min-h-[48px]"
                />
              </div>
              <button
                type="submit"
                className="nb-btn bg-[#151515] text-[#FFE500] px-5 py-3 text-sm whitespace-nowrap min-h-[48px]"
              >
                Search Resources
              </button>
            </form>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate({ screen: 'explore' })}
                className="nb-btn bg-white text-[#151515] px-5 py-2.5 text-sm inline-flex items-center gap-2 min-h-[44px]"
              >
                <Compass className="w-4 h-4" />
                Explore Resources
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ screen: 'create-listing' })}
                className="nb-btn bg-[#FF438F] text-white px-5 py-2.5 text-sm inline-flex items-center gap-2 min-h-[44px]"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                List an Item
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ screen: 'stackmate' })}
                className="nb-btn bg-[#8954F6] text-white px-5 py-2.5 text-sm inline-flex items-center gap-2 min-h-[44px]"
              >
                <Sparkles className="w-4 h-4 text-[#FFE500]" />
                Ask StackMate AI
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border-[3px] border-[#151515] shadow-[5px_5px_0px_#151515] overflow-hidden bg-white aspect-[16/10]">
              <SafeImage
                src={HERO_IMG}
                alt="Colorful illustration of campus academic equipment"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Personalized Student Dashboard Overview Cards */}
      <section aria-label="Your exchange overview" className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        {[
          {
            label: 'My Listings',
            value: summary?.totalListings ?? 0,
            sub: `${summary?.activeListings ?? 0} active`,
            bg: 'bg-white text-[#151515]',
            screen: 'my-listings' as const,
          },
          {
            label: 'Pending Requests',
            value: summary?.pendingRequests ?? 0,
            sub: 'Awaiting action',
            bg: 'bg-[#FF438F] text-white',
            screen: 'received-requests' as const,
          },
          {
            label: 'Accepted',
            value: summary?.acceptedRequests ?? 0,
            sub: 'In progress',
            bg: 'bg-[#20C5DC] text-[#151515]',
            screen: 'my-requests' as const,
          },
          {
            label: 'Completed',
            value: summary?.completedExchanges ?? 0,
            sub: 'Resources reused',
            bg: 'bg-[#36DDA5] text-[#151515]',
            screen: 'history' as const,
          },
          {
            label: 'SDG 12 Impact',
            value: allListings.length,
            sub: 'Live on campus',
            bg: 'bg-[#8954F6] text-white',
            screen: 'sustainability' as const,
          },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => onNavigate({ screen: card.screen })}
            className={`nb-card-interactive p-4 text-left flex flex-col justify-between ${card.bg}`}
          >
            <div className="text-xs font-extrabold opacity-90">{card.label}</div>
            <div className="font-mono font-bold text-3xl tabular-nums mt-2 leading-none">
              {card.value}
            </div>
            <div className="text-[11px] font-bold opacity-85 mt-1.5">{card.sub}</div>
          </button>
        ))}
      </section>

      {/* Curated Interactive Marketplace Sections */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-[#151515]">
              Campus Resource Collections
            </h2>
            <p className="text-sm text-[#55524B] mt-0.5">
              Live listings from RV students — switch collections to browse every category and mode.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'explore' })}
            className="text-sm font-extrabold inline-flex items-center gap-1.5 underline underline-offset-4 hover:text-[#8954F6] self-start sm:self-auto"
          >
            View full catalog
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Collection Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 no-scrollbar">
          {sectionTabs.map((tab) => {
            const active = tab.key === activeTab;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold border-2 border-[#151515] whitespace-nowrap shrink-0 min-h-[42px] transition-all ${
                  active
                    ? 'bg-[#FFE500] text-[#151515] shadow-[3px_3px_0px_#151515]'
                    : 'bg-white text-[#2C2A25] hover:bg-[#FAF7EF]'
                }`}
              >
                {tab.label} ({tab.items.length})
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonCard key={i} />
            ))}
          </div>
        ) : currentSection.items.length === 0 ? (
          <div className="nb-card p-8 text-center">
            <Package className="w-9 h-9 mx-auto mb-2 text-[#151515]" />
            <p className="font-display font-bold text-lg">No items in {currentSection.label} right now</p>
            <p className="text-sm text-[#55524B] mt-1">Be the first student to share an item here.</p>
            <button
              type="button"
              onClick={() => onNavigate({ screen: 'create-listing' })}
              className="nb-btn bg-[#FFE500] px-5 py-2.5 text-sm mt-4"
            >
              Post a Listing
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {currentSection.items.map((item) => (
              <ListingCard
                key={item.id}
                listing={item}
                onOpen={(id) => onNavigate({ screen: 'listing-details', listingId: id })}
                onToggleSave={handleToggleSaveLocal}
              />
            ))}
          </div>
        )}
      </section>

      {/* Secondary Spotlight Row: Recommended for You & SDG 12 Banner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-7 nb-card bg-[#36DDA5] p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase bg-white text-[#151515] border-2 border-[#151515] px-3 py-1 rounded-xl">
              <Leaf className="w-3.5 h-3.5 text-[#151515]" />
              SDG 12 · Responsible Consumption
            </div>
            <h3 className="font-display font-extrabold text-2xl sm:text-3xl mt-3 text-[#151515]">
              Every resource reused is an opportunity to reduce unnecessary consumption and waste.
            </h3>
            <p className="text-sm font-semibold text-[#151515]/85 mt-2.5">
              Track real completed campus exchanges, donated books, borrowed toolkits, and
              recirculated electronics on our live Sustainability Dashboard.
            </p>
          </div>
          <div className="mt-5">
            <button
              type="button"
              onClick={() => onNavigate({ screen: 'sustainability' })}
              className="nb-btn bg-[#151515] text-[#FFE500] px-5 py-3 text-sm inline-flex items-center gap-2 min-h-[44px]"
            >
              Open Sustainability Dashboard
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 nb-card bg-[#FF438F] text-white p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase bg-[#151515] text-[#FFE500] px-3 py-1 rounded-xl">
              <TrendingUp className="w-3.5 h-3.5" />
              Quick Lab Shortcuts
            </div>
            <h3 className="font-display font-extrabold text-2xl mt-3">
              Need gear for next week&apos;s lab?
            </h3>
            <p className="text-sm font-medium text-white/90 mt-2">
              Jump straight to electronics, free donations, or ask StackMate AI in plain English.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 mt-5">
            <button
              type="button"
              onClick={() => onNavigate({ screen: 'explore', initialFilters: { exchangeType: 'BORROW' } })}
              className="nb-btn bg-[#FFE500] text-[#151515] py-2.5 px-3 text-xs min-h-[44px]"
            >
              Borrow Free
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ screen: 'explore', initialFilters: { exchangeType: 'RENT' } })}
              className="nb-btn bg-white text-[#151515] py-2.5 px-3 text-xs min-h-[44px]"
            >
              Rent Lab Gear
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ screen: 'explore', initialFilters: { exchangeType: 'DONATE' } })}
              className="nb-btn bg-[#36DDA5] text-[#151515] py-2.5 px-3 text-xs min-h-[44px]"
            >
              Free Donations
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ screen: 'categories' })}
              className="nb-btn bg-[#20C5DC] text-[#151515] py-2.5 px-3 text-xs min-h-[44px]"
            >
              All Categories
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
