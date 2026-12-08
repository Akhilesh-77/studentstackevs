import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  Download,
  Gift,
  Handshake,
  Package,
  Repeat,
  ShoppingBag,
  Tag,
  Timer,
  WifiOff,
  CheckCircle2,
  AlertTriangle,
  Info,
  X,
} from 'lucide-react';
import type { ExchangeType, Listing, ToastMessage } from '../types';
import { formatINR } from '../lib/api';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const EXCHANGE_STYLES: Record<
  ExchangeType,
  { label: string; bg: string; text: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  SELL: { label: 'Sell', bg: 'bg-[#FFE500]', text: 'text-[#151515]', Icon: Tag },
  BUY: { label: 'Wanted (Buy)', bg: 'bg-[#20C5DC]', text: 'text-[#151515]', Icon: ShoppingBag },
  RENT: { label: 'Rent', bg: 'bg-[#8954F6]', text: 'text-white', Icon: Timer },
  BORROW: { label: 'Borrow', bg: 'bg-[#36DDA5]', text: 'text-[#151515]', Icon: Handshake },
  EXCHANGE: { label: 'Exchange', bg: 'bg-[#FF438F]', text: 'text-white', Icon: Repeat },
  DONATE: { label: 'Free Donate', bg: 'bg-[#36DDA5]', text: 'text-[#151515]', Icon: Gift },
};

export const ExchangeBadge: React.FC<{ type: ExchangeType; compact?: boolean }> = ({
  type,
  compact = false,
}) => {
  const cfg = EXCHANGE_STYLES[type] || EXCHANGE_STYLES.SELL;
  const Icon = cfg.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 border-2 border-[#151515] font-extrabold tracking-tight whitespace-nowrap shrink-0 ${
        cfg.bg
      } ${cfg.text} ${compact ? 'px-2 py-0.5 text-[11px] rounded-lg' : 'px-2.5 py-1 text-xs rounded-xl shadow-[2px_2px_0px_#151515]'}`}
    >
      <Icon className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      {cfg.label}
    </span>
  );
};

export const OFFICIAL_LOGO_URL = '/student-stack-logo.jpg';
export const OFFICIAL_LOGO_FALLBACK =
  'https://ik.imagekit.io/tpnulqz2ai/e3517460-49c3-4ce7-85e1-ba5afa1bef1c.jpg';

export const StudentStackLogo: React.FC<{ compact?: boolean; size?: 'sm' | 'md' | 'lg' }> = ({
  compact = false,
  size = 'md',
}) => {
  const [src, setSrc] = useState(OFFICIAL_LOGO_URL);
  const boxSize =
    size === 'sm' ? 'w-8 h-8 rounded-lg' : size === 'lg' ? 'w-14 h-14 rounded-2xl' : 'w-11 h-11 rounded-xl';
  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <div
        className={`${boxSize} bg-[#0b0a18] border-2 border-[#151515] shadow-[3px_3px_0px_#151515] overflow-hidden shrink-0 flex items-center justify-center`}
      >
        <img
          src={src}
          alt="Student Stack official logo"
          referrerPolicy="no-referrer"
          onError={() => {
            if (src !== OFFICIAL_LOGO_FALLBACK) setSrc(OFFICIAL_LOGO_FALLBACK);
          }}
          className="w-full h-full object-contain"
        />
      </div>
      {!compact && (
        <span className="font-display font-extrabold text-xl tracking-tight text-[#151515] whitespace-nowrap">
          Student Stack
        </span>
      )}
    </div>
  );
};

export const SafeImage: React.FC<{
  src?: string | null;
  alt: string;
  className?: string;
  fallbackColor?: string;
}> = ({ src, alt, className = 'w-full h-full object-cover', fallbackColor = '#FFE500' }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    const isDarkFallback =
      fallbackColor === '#8954F6' || fallbackColor === '#FF438F' || fallbackColor === '#151515';
    const fgClass = isDarkFallback ? 'text-white' : 'text-[#151515]';
    return (
      <div
        className={`flex flex-col items-center justify-center p-4 text-center ${className}`}
        style={{ backgroundColor: fallbackColor }}
      >
        <Package className={`w-10 h-10 mb-1.5 ${fgClass}`} />
        <span className={`text-xs font-bold line-clamp-2 max-w-[160px] ${fgClass}`}>{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export function getPriceDisplay(listing: Listing): { main: string; sub?: string } {
  if (listing.exchangeType === 'DONATE') return { main: 'FREE', sub: 'Donation' };
  if (listing.exchangeType === 'BORROW')
    return { main: 'FREE', sub: listing.rentalDuration ? `Borrow · ${listing.rentalDuration}` : 'Borrow' };
  if (listing.exchangeType === 'EXCHANGE') return { main: 'SWAP', sub: 'Open trade' };
  if (listing.exchangeType === 'RENT')
    return {
      main: formatINR(listing.rentalPrice),
      sub: listing.rentalDuration || 'per week',
    };
  if (listing.exchangeType === 'BUY')
    return { main: `Budget ${formatINR(listing.price)}`, sub: 'Looking to buy' };
  return { main: formatINR(listing.price) };
}

export const ListingCard: React.FC<{
  listing: Listing;
  onOpen: (id: number) => void;
  onToggleSave?: (id: number) => void;
}> = ({ listing, onOpen, onToggleSave }) => {
  const priceInfo = getPriceDisplay(listing);
  const cover = listing.images[0] || null;

  return (
    <article
      onClick={() => onOpen(listing.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(listing.id);
        }
      }}
      className="nb-card-interactive overflow-hidden flex flex-col cursor-pointer group focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FFE500]"
    >
      <div className="relative aspect-[4/3] w-full bg-[#FAF7EF] border-b-[2.5px] border-[#151515] overflow-hidden">
        <SafeImage
          src={cover}
          alt={listing.title}
          fallbackColor={listing.categoryColor || '#FFE500'}
          className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200 ${
            listing.availabilityStatus === 'SOLD' ? 'opacity-75 grayscale-[25%]' : ''
          }`}
        />
        <div className="absolute top-3 left-3">
          <ExchangeBadge type={listing.exchangeType} compact />
        </div>
        {onToggleSave && (
          <button
            type="button"
            aria-label={listing.isSaved ? 'Remove from saved items' : 'Save item'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(listing.id);
            }}
            className={`absolute top-2.5 right-2.5 min-w-[40px] min-h-[40px] rounded-xl border-2 border-[#151515] flex items-center justify-center shadow-[2px_2px_0px_#151515] transition-colors ${
              listing.isSaved ? 'bg-[#FF438F] text-white' : 'bg-white text-[#151515] hover:bg-[#FFE500]'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${listing.isSaved ? 'fill-current' : ''}`} />
          </button>
        )}
        {listing.availabilityStatus !== 'AVAILABLE' && (
          <div
            className={`absolute bottom-2.5 left-3 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg border-2 ${
              listing.availabilityStatus === 'SOLD'
                ? 'bg-[#151515] text-[#FFE500] border-[#FFE500] shadow-[2px_2px_0px_#151515]'
                : 'bg-[#151515] text-[#FFE500] border-[#151515]'
            }`}
          >
            {listing.availabilityStatus}
          </div>
        )}
      </div>

      <div className="p-4 flex flex-col flex-1 justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#55524B] truncate">
            {listing.categoryName} · {listing.condition}
            {listing.isSeed ? ' · Demo' : ''}
          </p>
          <h3 className="font-display font-bold text-base leading-snug text-[#151515] mt-1 line-clamp-2">
            {listing.title}
          </h3>
        </div>

        <div className="pt-2 border-t border-[#151515]/12 flex items-end justify-between gap-2">
          <div>
            <div className="font-mono font-bold text-lg text-[#151515] tabular-nums leading-none">
              {priceInfo.main}
            </div>
            {priceInfo.sub && (
              <div className="text-[11px] font-semibold text-[#55524B] mt-1">{priceInfo.sub}</div>
            )}
          </div>
          <div className="text-right min-w-0">
            <div className="text-xs font-bold text-[#151515] truncate max-w-[120px]">
              {listing.ownerName}
            </div>
            <div className="text-[11px] text-[#55524B] truncate max-w-[120px]">
              {listing.exchangeLocation}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
};

export const SkeletonCard: React.FC = () => (
  <div className="nb-card overflow-hidden animate-pulse">
    <div className="aspect-[4/3] bg-[#EAE4D3] border-b-2 border-[#151515]/20" />
    <div className="p-4 space-y-3">
      <div className="h-3 w-28 bg-[#EAE4D3] rounded" />
      <div className="h-5 w-4/5 bg-[#EAE4D3] rounded" />
      <div className="h-6 w-20 bg-[#EAE4D3] rounded mt-2" />
    </div>
  </div>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  accent?: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, accent = '#FFE500', actionLabel, onAction }) => (
  <div className="nb-card p-8 text-center max-w-lg mx-auto my-6">
    <div
      className="w-16 h-16 rounded-2xl border-2 border-[#151515] shadow-[3px_3px_0px_#151515] mx-auto mb-4 flex items-center justify-center"
      style={{ backgroundColor: accent }}
    >
      <Package
        className={`w-8 h-8 ${
          accent === '#8954F6' || accent === '#FF438F' || accent === '#151515'
            ? 'text-white'
            : 'text-[#151515]'
        }`}
      />
    </div>
    <h3 className="font-display font-extrabold text-xl text-[#151515]">{title}</h3>
    <p className="text-sm text-[#4B4840] mt-2 leading-relaxed">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="nb-btn bg-[#FFE500] text-[#151515] px-5 py-2.5 text-sm mt-5 min-h-[44px]"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const PWAInstallButton: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#151515] bg-[#36DDA5] border-2 border-[#151515] px-3 py-1.5 rounded-xl">
        <CheckCircle2 className="w-4 h-4" />
        Installed on Device
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`nb-btn bg-[#36DDA5] text-[#151515] px-4 py-2.5 text-sm inline-flex items-center gap-2 min-h-[44px] whitespace-nowrap ${className}`}
      >
        <Download className="w-4 h-4" />
        Install Android App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`nb-btn bg-[#FFE500] text-[#151515] px-4 py-2.5 text-sm inline-flex items-center gap-2 min-h-[44px] whitespace-nowrap ${className}`}
        >
          <Download className="w-4 h-4" />
          Add to Home Screen
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="nb-card-lg p-6 max-w-sm w-full bg-[#FAF7EF]">
              <h3 className="font-display font-extrabold text-xl">Install Student Stack</h3>
              <p className="text-sm text-[#3F3D36] mt-2 leading-relaxed">
                1. Tap the <strong>Share</strong> icon in your browser toolbar.
                <br />
                2. Choose <strong>Add to Home Screen</strong> for a full-screen app experience.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="nb-btn bg-[#FFE500] w-full py-2.5 mt-4 text-sm min-h-[44px]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineBanner: React.FC<{ onOpenOfflineScreen: () => void }> = ({
  onOpenOfflineScreen,
}) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed top-2 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md bg-[#FF438F] text-white border-2 border-[#151515] shadow-[4px_4px_0px_#151515] rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs font-bold">
        <WifiOff className="w-4 h-4 shrink-0" />
        <span>Offline mode · Saved listings and activity remain available.</span>
      </div>
      <button
        type="button"
        onClick={onOpenOfflineScreen}
        className="text-xs font-extrabold underline whitespace-nowrap"
      >
        Details
      </button>
    </div>
  );
};

export const ToastContainer: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)]">
      {toasts.map((t) => {
        const bg =
          t.tone === 'success'
            ? 'bg-[#36DDA5] text-[#151515]'
            : t.tone === 'error'
            ? 'bg-[#FF438F] text-white'
            : 'bg-[#FFE500] text-[#151515]';
        const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'error' ? AlertTriangle : Info;
        return (
          <div
            key={t.id}
            className={`border-2 border-[#151515] shadow-[4px_4px_0px_#151515] rounded-2xl px-4 py-3 flex items-center justify-between gap-3 ${bg}`}
          >
            <div className="flex items-center gap-2.5 text-sm font-bold leading-snug">
              <Icon className="w-4 h-4 shrink-0" />
              <span>{t.text}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="p-1 rounded-lg hover:bg-black/10"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
