import React, { useEffect, useState } from 'react';
import { Cpu, Gift, Handshake, Leaf, Recycle, RefreshCw } from 'lucide-react';
import type { NavigationTarget, SustainabilityStats } from '../types';
import { apiFetch, formatRelativeDate } from '../lib/api';
import { ExchangeBadge } from '../components/BrandUI';

export const SustainabilityScreen: React.FC<{
  onNavigate: (target: NavigationTarget) => void;
}> = ({ onNavigate }) => {
  const [stats, setStats] = useState<SustainabilityStats | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SustainabilityStats>('/api/sustainability');
      setStats(res);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading || !stats) {
    return (
      <div className="nb-card p-8 text-center font-display font-bold">
        Calculating live sustainability metrics from database records...
      </div>
    );
  }

  const metricCards = [
    {
      label: 'Resources Reused',
      value: stats.resourcesReused,
      Icon: Recycle,
      bg: 'bg-[#36DDA5]',
    },
    {
      label: 'Items Donated',
      value: stats.itemsDonated,
      Icon: Gift,
      bg: 'bg-[#FF438F] text-white',
    },
    {
      label: 'Items Borrowed & Rented',
      value: stats.itemsBorrowed,
      Icon: Handshake,
      bg: 'bg-[#20C5DC]',
    },
    {
      label: 'Exchanges Completed',
      value: stats.exchangesCompleted,
      Icon: Leaf,
      bg: 'bg-[#FFE500]',
    },
    {
      label: 'Electronics Recirculated',
      value: stats.electronicItemsRecirculated,
      Icon: Cpu,
      bg: 'bg-[#8954F6] text-white',
    },
  ];

  const maxCat = Math.max(1, ...stats.categoryBreakdown.map((c) => c.completed_count + c.active_count));

  return (
    <div className="space-y-7">
      {/* SDG 12 Hero Banner */}
      <section className="nb-card-lg bg-[#36DDA5] p-6 sm:p-9">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 bg-[#151515] text-[#FFE500] text-xs font-extrabold uppercase px-3 py-1 rounded-xl">
              <Leaf className="w-4 h-4" />
              SDG 12 – Responsible Consumption and Production
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#151515] mt-3 leading-tight">
              Every resource reused is an opportunity to reduce unnecessary consumption and waste.
            </h1>
            <p className="text-sm sm:text-base font-semibold text-[#151515]/85 mt-3 leading-relaxed">
              Every counter below is calculated directly from real, verified completed exchanges and
              recirculated listings stored in the Student Stack database — no simulated numbers.
            </p>
          </div>
          <button
            type="button"
            onClick={load}
            className="nb-btn bg-white px-4 py-2.5 text-xs inline-flex items-center gap-1.5 min-h-[42px]"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh Live Metrics
          </button>
        </div>
      </section>

      {/* 5 Live Sustainability Counters */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {metricCards.map(({ label, value, Icon, bg }) => (
          <div key={label} className={`nb-card p-5 flex flex-col justify-between gap-3 ${bg}`}>
            <Icon className="w-6 h-6" />
            <div>
              <div className="font-mono font-bold text-4xl tabular-nums leading-none">{value}</div>
              <div className="text-xs font-extrabold mt-2">{label}</div>
            </div>
          </div>
        ))}
      </section>

      {/* Category Activity + Recent Verified Exchanges */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 nb-card p-6 space-y-4">
          <h2 className="font-display font-extrabold text-2xl">
            Campus Circularity by Category
          </h2>
          <p className="text-xs font-semibold text-[#55524B]">
            Showing active shared items and completed exchanges across academic departments.
          </p>
          <div className="space-y-3.5 pt-2">
            {stats.categoryBreakdown.map((cat) => {
              const total = cat.completed_count + cat.active_count;
              const pct = Math.max(6, Math.round((total / maxCat) * 100));
              return (
                <div key={cat.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>
                      {cat.name} {cat.is_electronic ? '· Electronic' : ''}
                    </span>
                    <span className="font-mono tabular-nums">
                      {cat.completed_count} reused · {cat.active_count} active
                    </span>
                  </div>
                  <div className="w-full h-4 bg-[#FAF7EF] border-2 border-[#151515] rounded-full overflow-hidden">
                    <div
                      className="h-full border-r-2 border-[#151515]"
                      style={{ width: `${pct}%`, backgroundColor: cat.color || '#FFE500' }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 nb-card p-6 space-y-4">
          <h2 className="font-display font-extrabold text-2xl">Recent Verified Reuses</h2>
          {stats.recentCompleted.length === 0 ? (
            <p className="text-sm font-medium text-[#55524B]">
              Complete an exchange in My Requests or Received Requests to record your first campus reuse!
            </p>
          ) : (
            <div className="space-y-3">
              {stats.recentCompleted.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-[#FAF7EF] border-2 border-[#151515] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <ExchangeBadge type={item.request_type} compact />
                    <span className="font-mono text-[11px] text-[#55524B]">
                      {formatRelativeDate(item.updated_at)}
                    </span>
                  </div>
                  <div className="font-display font-bold text-sm">{item.title}</div>
                  <div className="text-xs font-semibold text-[#55524B]">
                    {item.category_name} {item.is_electronic ? '· E-waste prevented via reuse' : ''}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* SDG 12 Educational Pillars */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {[
          {
            title: 'Extend Electronics Lifespan',
            body: 'Multimeters, Arduino kits, breadboards, and scientific calculators remain functional for years after a single semester lab ends. Recirculating them prevents premature e-waste.',
            bg: 'bg-[#FFE500]',
          },
          {
            title: 'Responsible Consumption',
            body: 'Borrowing and renting short-term lab equipment eliminates duplicate single-use purchases across batches while keeping academic essentials affordable for every student.',
            bg: 'bg-white',
          },
          {
            title: 'Circular Campus Culture',
            body: 'Donating and exchanging textbooks, lab coats, and tools builds mutual student trust and aligns daily campus habits directly with UN SDG 12.',
            bg: 'bg-[#20C5DC]',
          },
        ].map((card) => (
          <div key={card.title} className={`nb-card p-6 ${card.bg}`}>
            <h3 className="font-display font-extrabold text-xl">{card.title}</h3>
            <p className="text-sm font-medium mt-2 leading-relaxed">{card.body}</p>
          </div>
        ))}
      </section>

      <div className="text-center">
        <button
          type="button"
          onClick={() => onNavigate({ screen: 'create-listing' })}
          className="nb-btn bg-[#FF438F] text-white px-6 py-3.5 text-sm min-h-[48px]"
        >
          List an Unused Item & Contribute to SDG 12
        </button>
      </div>
    </div>
  );
};
