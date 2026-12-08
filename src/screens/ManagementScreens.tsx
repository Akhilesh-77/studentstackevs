import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  Plus,
  Repeat,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AvailabilityStatus,
  ExchangeRequestRecord,
  Listing,
  NavigationTarget,
  User,
} from '../types';
import { apiFetch, formatINR, formatRelativeDate } from '../lib/api';
import {
  EmptyState,
  ExchangeBadge,
  getPriceDisplay,
  ListingCard,
  SafeImage,
  SkeletonCard,
} from '../components/BrandUI';

function isClosedListingStatus(status: AvailabilityStatus): boolean {
  return status === 'SOLD' || status === 'EXCHANGED' || status === 'DONATED';
}

function listingStatusBadgeClass(status: AvailabilityStatus): string {
  if (status === 'AVAILABLE') return 'bg-[#36DDA5] text-[#151515]';
  if (status === 'SOLD') return 'bg-[#151515] text-[#FFE500]';
  if (status === 'EXCHANGED' || status === 'DONATED') return 'bg-[#8954F6] text-white';
  if (status === 'PAUSED' || status === 'RENTED') return 'bg-[#FFE500] text-[#151515]';
  return 'bg-[#FAF7EF] text-[#151515]';
}

// =====================================
// SCREEN 9: MY LISTINGS
// =====================================
export const MyListingsScreen: React.FC<{
  user: User;
  onNavigate: (target: NavigationTarget) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  onRefreshSummary: () => void;
}> = ({ user, onNavigate, onToast, onRefreshSummary }) => {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'all' | 'active' | 'sold'>('all');
  const [soldConfirmTarget, setSoldConfirmTarget] = useState<Listing | null>(null);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<Listing | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ listings: Listing[] }>(
        `/api/listings?ownerId=${user.id}&availability=ALL&limit=100`
      );
      setListings(res.listings);
    } catch (err: any) {
      onToast(err.message || 'Could not load your listings.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  const updateStatus = async (id: number, status: AvailabilityStatus, customMsg?: string) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/listings/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setListings((prev) =>
        prev.map((l) => (l.id === id ? { ...l, availabilityStatus: status } : l))
      );
      onToast(customMsg || `Listing marked as ${status}.`, 'success');
      onRefreshSummary();
    } catch (err: any) {
      onToast(err.message || 'Status update failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const confirmMarkSold = async () => {
    if (!soldConfirmTarget) return;
    await updateStatus(
      soldConfirmTarget.id,
      'SOLD',
      `"${soldConfirmTarget.title}" marked as Sold and moved to your Sold section.`
    );
    setSoldConfirmTarget(null);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmTarget) return;
    const target = deleteConfirmTarget;
    setBusyId(target.id);
    try {
      await apiFetch(`/api/listings/${target.id}`, { method: 'DELETE' });
      setListings((prev) => prev.filter((l) => l.id !== target.id));
      setDeleteConfirmTarget(null);
      onToast(`Deleted "${target.title}".`, 'info');
      onRefreshSummary();
    } catch (err: any) {
      onToast(err.message || 'Could not delete listing.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const activeListings = listings.filter((l) => !isClosedListingStatus(l.availabilityStatus));
  const soldListings = listings.filter((l) => isClosedListingStatus(l.availabilityStatus));

  const renderListingRow = (item: Listing, isSoldSection: boolean) => {
    const priceInfo = getPriceDisplay(item);
    const isBusy = busyId === item.id;

    return (
      <div
        key={item.id}
        className={`nb-card p-4 sm:p-5 flex flex-col sm:flex-row gap-4 justify-between ${
          isSoldSection ? 'bg-[#FAF7EF]' : 'bg-white'
        }`}
      >
        <div className="flex gap-4 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'listing-details', listingId: item.id })}
            className="relative w-24 h-24 rounded-2xl overflow-hidden border-2 border-[#151515] shrink-0"
          >
            <SafeImage
              src={item.images[0]}
              alt={item.title}
              fallbackColor={item.categoryColor}
              className={`w-full h-full object-cover ${isSoldSection ? 'opacity-80 grayscale-[25%]' : ''}`}
            />
            {item.availabilityStatus === 'SOLD' && (
              <span className="absolute bottom-1 left-1 right-1 bg-[#151515] text-[#FFE500] text-[10px] font-extrabold text-center py-0.5 rounded-md">
                SOLD
              </span>
            )}
          </button>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <ExchangeBadge type={item.exchangeType} compact />
              <span
                className={`font-mono text-[11px] font-extrabold border-2 border-[#151515] px-2 py-0.5 rounded-lg uppercase ${listingStatusBadgeClass(
                  item.availabilityStatus
                )}`}
              >
                {item.availabilityStatus}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ screen: 'listing-details', listingId: item.id })}
              className="font-display font-extrabold text-lg text-left hover:underline block truncate max-w-md text-[#151515]"
            >
              {item.title}
            </button>
            <div className="text-xs font-semibold text-[#55524B]">
              <span className="font-mono font-bold text-[#151515]">{priceInfo.main}</span> ·{' '}
              {item.categoryName} · {item.viewsCount} views
            </div>
            {isSoldSection && (
              <p className="text-[11px] font-bold text-[#55524B]">
                No longer available for purchase on campus.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0">
          {!isSoldSection ? (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onNavigate({ screen: 'edit-listing', listingId: item.id })}
                className="nb-btn bg-[#FFE500] text-[#151515] px-3 py-2 text-xs inline-flex items-center gap-1 min-h-[40px]"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => setSoldConfirmTarget(item)}
                className="nb-btn bg-[#36DDA5] text-[#151515] px-3.5 py-2 text-xs inline-flex items-center gap-1 min-h-[40px]"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark as Sold
              </button>

              {item.availabilityStatus === 'AVAILABLE' ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => updateStatus(item.id, 'PAUSED')}
                  className="nb-btn bg-white text-[#151515] px-3 py-2 text-xs inline-flex items-center gap-1 min-h-[40px]"
                >
                  <PauseCircle className="w-3.5 h-3.5" />
                  Pause
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => updateStatus(item.id, 'AVAILABLE')}
                  className="nb-btn bg-[#20C5DC] text-[#151515] px-3 py-2 text-xs inline-flex items-center gap-1 min-h-[40px]"
                >
                  <PlayCircle className="w-3.5 h-3.5" />
                  Reactivate
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate({ screen: 'listing-details', listingId: item.id })}
              className="nb-btn bg-white text-[#151515] px-3.5 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
            >
              <Eye className="w-3.5 h-3.5" />
              View Details
            </button>
          )}

          <button
            type="button"
            disabled={isBusy}
            onClick={() => setDeleteConfirmTarget(item)}
            aria-label="Delete listing"
            className="nb-btn bg-[#FF438F] text-white px-3 py-2 text-xs inline-flex items-center gap-1 min-h-[40px]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="nb-card bg-[#FFE500] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-3xl text-[#151515]">My Listings</h1>
          <p className="text-sm font-semibold text-[#151515]/80 mt-0.5">
            Edit active items, mark completed sales as Sold, or remove listings cleanly.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ screen: 'create-listing' })}
          className="nb-btn bg-[#FF438F] text-white px-5 py-3 text-sm inline-flex items-center gap-2 min-h-[46px]"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          New Listing
        </button>
      </div>

      {/* Section Filter Tabs */}
      {!loading && listings.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5">
          {[
            { id: 'all' as const, label: `All (${listings.length})` },
            { id: 'active' as const, label: `Active (${activeListings.length})` },
            { id: 'sold' as const, label: `Sold (${soldListings.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`nb-btn px-4 py-2 text-xs min-h-[40px] ${
                tab === item.id
                  ? 'bg-[#151515] text-[#FFE500]'
                  : 'bg-white text-[#151515]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : listings.length === 0 ? (
        <EmptyState
          title="You haven't listed any resources yet"
          description="Turn unused calculators, textbooks, or Arduino kits into circular campus gear."
          actionLabel="Create Your First Listing"
          onAction={() => onNavigate({ screen: 'create-listing' })}
        />
      ) : (
        <div className="space-y-8">
          {(tab === 'all' || tab === 'active') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-extrabold text-xl text-[#151515]">
                  Active Listings ({activeListings.length})
                </h2>
              </div>
              {activeListings.length === 0 ? (
                <div className="nb-card bg-white p-6 text-center text-sm font-semibold text-[#55524B]">
                  No active listings right now.
                </div>
              ) : (
                <div className="space-y-4">
                  {activeListings.map((item) => renderListingRow(item, false))}
                </div>
              )}
            </section>
          )}

          {(tab === 'all' || tab === 'sold') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-extrabold text-xl text-[#151515] flex items-center gap-2">
                  <span>Sold &amp; Completed</span>
                  <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-lg bg-[#151515] text-[#FFE500]">
                    {soldListings.length}
                  </span>
                </h2>
              </div>
              {soldListings.length === 0 ? (
                <div className="nb-card bg-[#FAF7EF] p-6 text-center text-sm font-semibold text-[#55524B]">
                  Items you mark as Sold will automatically appear here and become unavailable for purchase.
                </div>
              ) : (
                <div className="space-y-4">
                  {soldListings.map((item) => renderListingRow(item, true))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Mark as Sold Confirmation Modal */}
      {soldConfirmTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="nb-card-lg bg-[#FAF7EF] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl flex items-center gap-2 text-[#151515]">
                <CheckCircle2 className="w-5 h-5 text-[#36DDA5]" />
                Mark Item as Sold?
              </h2>
              <button
                type="button"
                onClick={() => setSoldConfirmTarget(null)}
                className="p-2 rounded-xl hover:bg-black/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm font-medium text-[#2C2A25] leading-relaxed">
              Are you sure you want to mark <strong>&ldquo;{soldConfirmTarget.title}&rdquo;</strong> as{' '}
              <strong>SOLD</strong>? It will move to the Sold section and buyers will no longer be able to purchase it.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSoldConfirmTarget(null)}
                className="nb-btn flex-1 bg-white text-[#151515] py-2.5 text-sm min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === soldConfirmTarget.id}
                onClick={confirmMarkSold}
                className="nb-btn flex-1 bg-[#36DDA5] text-[#151515] py-2.5 text-sm min-h-[44px]"
              >
                {busyId === soldConfirmTarget.id ? 'Updating...' : 'Yes, Mark Sold'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="nb-card-lg bg-[#FAF7EF] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl flex items-center gap-2 text-[#151515]">
                <Trash2 className="w-5 h-5 text-[#FF438F]" />
                Delete Listing?
              </h2>
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="p-2 rounded-xl hover:bg-black/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm font-medium text-[#2C2A25] leading-relaxed">
              Permanently delete <strong>&ldquo;{deleteConfirmTarget.title}&rdquo;</strong>? This permanently removes this listing and cannot be undone.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDeleteConfirmTarget(null)}
                className="nb-btn flex-1 bg-white text-[#151515] py-2.5 text-sm min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deleteConfirmTarget.id}
                onClick={confirmDelete}
                className="nb-btn flex-1 bg-[#FF438F] text-white py-2.5 text-sm min-h-[44px]"
              >
                {busyId === deleteConfirmTarget.id ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =====================================
// SHARED REVIEW MODAL
// =====================================
const ReviewModal: React.FC<{
  request: ExchangeRequestRecord;
  onClose: () => void;
  onSubmitted: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ request, onClose, onSubmitted, onToast }) => {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({ requestId: request.id, rating, comment }),
      });
      onToast('Thanks! Your campus trust review has been saved.', 'success');
      onSubmitted();
      onClose();
    } catch (err: any) {
      onToast(err.message || 'Could not submit review.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
      <div className="nb-card-lg bg-[#FAF7EF] max-w-md w-full p-6">
        <div className="flex items-center justify-between pb-3 border-b-2 border-[#151515]">
          <h2 className="font-display font-extrabold text-xl">Rate Your Exchange</h2>
          <button type="button" onClick={onClose} className="p-2">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="text-sm font-bold">{request.listing_title}</div>
          <div>
            <label className="block text-xs font-extrabold uppercase mb-2">Star Rating</label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className={`w-11 h-11 rounded-xl border-2 border-[#151515] flex items-center justify-center ${
                    star <= rating ? 'bg-[#FFE500]' : 'bg-white'
                  }`}
                >
                  <Star className={`w-5 h-5 ${star <= rating ? 'fill-[#151515]' : ''}`} />
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1">Written Feedback</label>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              required
              placeholder="Was the handover punctual and the resource as described?"
              className="nb-input w-full p-3 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="nb-btn w-full bg-[#36DDA5] py-3 text-sm min-h-[46px]"
          >
            {submitting ? 'Submitting...' : 'Submit Verified Review'}
          </button>
        </form>
      </div>
    </div>
  );
};

// =====================================
// SCREENS 10, 11, 17: REQUESTS & MY ACTIVITY / HISTORY
// =====================================
interface ConfirmRequestAction {
  req: ExchangeRequestRecord;
  action: 'confirm_sale' | 'reject' | 'cancel';
  title: string;
  body: string;
  confirmLabel: string;
  confirmClass: string;
  successMsg: string;
}

export const RequestsScreen: React.FC<{
  scope: 'sent' | 'received' | 'history';
  user: User;
  onNavigate: (target: NavigationTarget) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  onRefreshSummary: () => void;
}> = ({ scope, user, onNavigate, onToast, onRefreshSummary }) => {
  const [requests, setRequests] = useState<ExchangeRequestRecord[]>([]);
  const [soldListings, setSoldListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewTarget, setReviewTarget] = useState<ExchangeRequestRecord | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmRequestAction | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<
    'all' | 'purchases' | 'pending' | 'accepted' | 'completed' | 'sold' | 'cancelled'
  >('all');

  const load = async () => {
    setLoading(true);
    try {
      if (scope === 'history') {
        const [reqRes, listRes] = await Promise.all([
          apiFetch<{ requests: ExchangeRequestRecord[] }>('/api/requests?scope=all'),
          apiFetch<{ listings: Listing[] }>(
            `/api/listings?ownerId=${user.id}&availability=ALL&limit=100`
          ),
        ]);
        setRequests(reqRes.requests);
        setSoldListings(
          listRes.listings.filter((l) => isClosedListingStatus(l.availabilityStatus))
        );
      } else {
        const res = await apiFetch<{ requests: ExchangeRequestRecord[] }>(
          `/api/requests?scope=${scope}`
        );
        setRequests(res.requests);
        setSoldListings([]);
      }
    } catch (err: any) {
      onToast(err.message || 'Could not load activity.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setHistoryFilter('all');
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, user.id]);

  const performAction = async (reqId: number, action: string, successMsg: string) => {
    setBusyAction(true);
    try {
      await apiFetch(`/api/requests/${reqId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      onToast(successMsg, 'success');
      onRefreshSummary();
      await load();
    } catch (err: any) {
      onToast(err.message || 'Action failed.', 'error');
    } finally {
      setBusyAction(false);
      setConfirmAction(null);
    }
  };

  const openChatWith = async (otherUserId: number, listingId: number) => {
    try {
      const res = await apiFetch<{ conversationId: number }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ otherUserId, listingId }),
      });
      onNavigate({ screen: 'messages', conversationId: res.conversationId });
    } catch (err: any) {
      onToast(err.message || 'Could not open chat.', 'error');
    }
  };

  const headerMeta =
    scope === 'sent'
      ? {
          title: 'My Requests',
          sub: 'Track outgoing purchase attempts, swap offers, and borrowing requests.',
          bg: 'bg-[#20C5DC] text-[#151515]',
        }
      : scope === 'received'
      ? {
          title: 'Received Requests',
          sub: 'Accept, reject, verify UPI purchase attempts, or confirm completed sales.',
          bg: 'bg-[#FF438F] text-white',
        }
      : {
          title: 'My Activity & History',
          sub: 'Purchase attempts, pending & accepted requests, completed exchanges, and your sold items.',
          bg: 'bg-[#36DDA5] text-[#151515]',
        };

  const statusColor = (status: string) => {
    if (status === 'ACCEPTED') return 'bg-[#20C5DC] text-[#151515]';
    if (status === 'COMPLETED') return 'bg-[#36DDA5] text-[#151515]';
    if (status === 'REJECTED' || status === 'CANCELLED') return 'bg-[#FF438F] text-white';
    return 'bg-[#FFE500] text-[#151515]';
  };

  const filteredRequests =
    scope !== 'history'
      ? requests
      : requests.filter((req) => {
          if (historyFilter === 'all') return true;
          if (historyFilter === 'purchases') {
            return req.payment_method === 'UPI' || req.request_type === 'SELL';
          }
          if (historyFilter === 'pending') return req.status === 'PENDING';
          if (historyFilter === 'accepted') return req.status === 'ACCEPTED';
          if (historyFilter === 'completed') return req.status === 'COMPLETED';
          if (historyFilter === 'cancelled') {
            return req.status === 'CANCELLED' || req.status === 'REJECTED';
          }
          if (historyFilter === 'sold') return false;
          return true;
        });

  const showSoldSectionInHistory =
    scope === 'history' && (historyFilter === 'all' || historyFilter === 'sold');

  const isEmptyHistory =
    scope === 'history' &&
    filteredRequests.length === 0 &&
    (!showSoldSectionInHistory || soldListings.length === 0);

  return (
    <div className="space-y-6">
      <div className={`nb-card p-6 ${headerMeta.bg}`}>
        <h1 className="font-display font-extrabold text-3xl">{headerMeta.title}</h1>
        <p className="text-sm font-semibold opacity-90 mt-1">{headerMeta.sub}</p>
      </div>

      {/* History Activity Filter Pills */}
      {scope === 'history' && !loading && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all' as const, label: `All (${requests.length + soldListings.length})` },
            {
              id: 'purchases' as const,
              label: `Purchases (${
                requests.filter((r) => r.payment_method === 'UPI' || r.request_type === 'SELL').length
              })`,
            },
            {
              id: 'pending' as const,
              label: `Pending (${requests.filter((r) => r.status === 'PENDING').length})`,
            },
            {
              id: 'accepted' as const,
              label: `Accepted (${requests.filter((r) => r.status === 'ACCEPTED').length})`,
            },
            {
              id: 'completed' as const,
              label: `Completed (${requests.filter((r) => r.status === 'COMPLETED').length})`,
            },
            {
              id: 'sold' as const,
              label: `Sold Items (${soldListings.length})`,
            },
            {
              id: 'cancelled' as const,
              label: `Cancelled / Rejected (${
                requests.filter((r) => r.status === 'CANCELLED' || r.status === 'REJECTED').length
              })`,
            },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setHistoryFilter(pill.id)}
              className={`nb-btn px-3.5 py-2 text-xs min-h-[38px] ${
                historyFilter === pill.id
                  ? 'bg-[#151515] text-[#FFE500]'
                  : 'bg-white text-[#151515]'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <SkeletonCard />
        </div>
      ) : (scope !== 'history' && requests.length === 0) || isEmptyHistory ? (
        <EmptyState
          title={
            scope === 'sent'
              ? 'No outgoing requests yet'
              : scope === 'received'
              ? 'No incoming requests right now'
              : 'No matching activity yet'
          }
          description="Explore live campus listings, propose a swap, or list your unused academic equipment to get started."
          actionLabel="Explore Marketplace"
          onAction={() => onNavigate({ screen: 'explore' })}
        />
      ) : (
        <div className="space-y-6">
          {/* Sold Items Section in History */}
          {showSoldSectionInHistory && soldListings.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display font-extrabold text-xl text-[#151515] flex items-center gap-2">
                <span>Your Sold &amp; Completed Items</span>
                <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-lg bg-[#151515] text-[#FFE500]">
                  {soldListings.length}
                </span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {soldListings.map((item) => {
                  const priceInfo = getPriceDisplay(item);
                  return (
                    <div
                      key={item.id}
                      className="nb-card bg-[#FAF7EF] p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate({ screen: 'listing-details', listingId: item.id })
                          }
                          className="w-16 h-16 rounded-xl overflow-hidden border-2 border-[#151515] shrink-0"
                        >
                          <SafeImage
                            src={item.images[0]}
                            alt={item.title}
                            fallbackColor={item.categoryColor}
                          />
                        </button>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md border border-[#151515] ${listingStatusBadgeClass(
                                item.availabilityStatus
                              )}`}
                            >
                              {item.availabilityStatus}
                            </span>
                            <span className="text-[11px] font-mono font-bold text-[#151515]">
                              {priceInfo.main}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate({ screen: 'listing-details', listingId: item.id })
                            }
                            className="font-display font-extrabold text-sm text-left hover:underline truncate block max-w-[220px] mt-1"
                          >
                            {item.title}
                          </button>
                          <div className="text-[11px] font-semibold text-[#55524B]">
                            Updated {formatRelativeDate(item.updatedAt)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({ screen: 'listing-details', listingId: item.id })
                        }
                        className="nb-btn bg-white text-[#151515] px-3 py-1.5 text-xs shrink-0 min-h-[36px]"
                      >
                        View
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Requests & Purchase Attempts */}
          {filteredRequests.length > 0 && (
            <section className="space-y-4">
              {scope === 'history' && (
                <h2 className="font-display font-extrabold text-xl text-[#151515]">
                  Requests &amp; Purchase Attempts ({filteredRequests.length})
                </h2>
              )}
              {filteredRequests.map((req) => {
                const isOwner = req.owner_id === user.id;
                const otherUserId = isOwner ? req.requester_id : req.owner_id;
                const otherUserName = isOwner ? req.requester_name : req.owner_name;
                const isLoan = req.request_type === 'RENT' || req.request_type === 'BORROW';
                const isUpiPurchase = req.payment_method === 'UPI';
                const myReturnConfirmed = isOwner
                  ? Boolean(req.return_confirmed_by_owner)
                  : Boolean(req.return_confirmed_by_requester);
                const canSellerConfirmSale =
                  isOwner &&
                  (req.status === 'PENDING' || req.status === 'ACCEPTED') &&
                  (req.request_type === 'SELL' || isUpiPurchase);

                return (
                  <div key={req.id} className="nb-card bg-white p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="flex gap-4 min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate({ screen: 'listing-details', listingId: req.listing_id })
                          }
                          className="w-20 h-20 rounded-xl overflow-hidden border-2 border-[#151515] shrink-0"
                        >
                          <SafeImage src={req.listing_image} alt={req.listing_title} />
                        </button>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <ExchangeBadge type={req.request_type} compact />
                            <span
                              className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg border-2 border-[#151515] ${statusColor(
                                req.status
                              )}`}
                            >
                              {req.status}
                            </span>
                            {isUpiPurchase && (
                              <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg border-2 border-[#151515] bg-[#8954F6] text-white inline-flex items-center gap-1">
                                <Smartphone className="w-3 h-3" />
                                UPI Purchase
                              </span>
                            )}
                            {req.availability_status === 'SOLD' && (
                              <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-lg border-2 border-[#151515] bg-[#151515] text-[#FFE500]">
                                SOLD
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate({ screen: 'listing-details', listingId: req.listing_id })
                            }
                            className="font-display font-extrabold text-lg text-left hover:underline block text-[#151515]"
                          >
                            {req.listing_title}
                          </button>
                          <p className="text-xs font-semibold text-[#55524B]">
                            {isOwner ? 'Buyer / Requester' : 'Seller / Owner'}:{' '}
                            <button
                              type="button"
                              onClick={() => onNavigate({ screen: 'profile', profileId: otherUserId })}
                              className="text-[#151515] font-extrabold underline"
                            >
                              {otherUserName}
                            </button>{' '}
                            · {req.exchange_location} · {formatRelativeDate(req.updated_at)}
                          </p>
                        </div>
                      </div>

                      {req.proposed_price !== null && req.proposed_price > 0 && (
                        <div className="font-mono font-bold text-lg bg-[#FAF7EF] border-2 border-[#151515] px-3 py-1 rounded-xl shrink-0 self-start tabular-nums text-[#151515]">
                          {formatINR(req.proposed_price)}
                        </div>
                      )}
                    </div>

                    {/* UPI Purchase Status & Honest Verification Notice */}
                    {isUpiPurchase && (
                      <div className="p-3.5 rounded-xl bg-[#FAF7EF] border-2 border-[#151515] space-y-1.5">
                        <div className="flex items-center gap-2 text-xs font-extrabold text-[#151515]">
                          <ShieldCheck className="w-4 h-4 text-[#8954F6] shrink-0" />
                          <span>
                            {req.upi_status === 'SELLER_CONFIRMED' || req.status === 'COMPLETED'
                              ? 'Sale Confirmed by Seller'
                              : isOwner
                              ? 'Buyer Reported UPI Payment — Verify in Your UPI App Before Confirming'
                              : 'UPI Purchase Attempt Recorded — Awaiting Seller Confirmation'}
                          </span>
                        </div>
                        {req.upi_reference_note && (
                          <div className="text-xs font-mono font-bold text-[#2C2A25] pl-6">
                            Buyer Note: {req.upi_reference_note}
                          </div>
                        )}
                      </div>
                    )}

                    {req.offered_item_title && (
                      <div className="p-3 rounded-xl bg-[#36DDA5]/25 border-2 border-[#151515] flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          {req.offered_listing_image && (
                            <div className="w-12 h-12 rounded-lg overflow-hidden border-2 border-[#151515] shrink-0">
                              <SafeImage src={req.offered_listing_image} alt={req.offered_item_title} />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-[10px] font-extrabold uppercase tracking-wide text-[#151515] inline-flex items-center gap-1">
                              <Repeat className="w-3 h-3 text-[#8954F6]" />
                              Swap Offer
                              {req.proposed_price && req.proposed_price > 0
                                ? ` + ${formatINR(req.proposed_price)} top-up`
                                : ' (Pure Swap)'}
                            </div>
                            {req.offered_listing_id ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onNavigate({
                                    screen: 'listing-details',
                                    listingId: req.offered_listing_id!,
                                  })
                                }
                                className="font-display font-extrabold text-sm text-left hover:underline block truncate"
                              >
                                {req.offered_item_title}
                              </button>
                            ) : (
                              <div className="font-display font-extrabold text-sm truncate">
                                {req.offered_item_title}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {req.message && (
                      <p className="text-sm bg-[#FAF7EF] border-2 border-[#151515]/20 rounded-xl p-3 font-medium text-[#151515]">
                        &ldquo;{req.message}&rdquo;
                      </p>
                    )}

                    {isLoan && (req.start_date || req.expected_return_date) && (
                      <div className="text-xs font-bold text-[#151515] bg-[#FFE500]/40 border border-[#151515] rounded-xl px-3.5 py-2 flex flex-wrap gap-4">
                        {req.rental_duration && <span>Duration: {req.rental_duration}</span>}
                        {req.start_date && <span>Start: {req.start_date}</span>}
                        {req.expected_return_date && (
                          <span>Expected Return: {req.expected_return_date}</span>
                        )}
                        {req.status === 'ACCEPTED' && (
                          <span>
                            Return confirmations: Requester{' '}
                            {req.return_confirmed_by_requester ? '✓' : 'Pending'} · Owner{' '}
                            {req.return_confirmed_by_owner ? '✓' : 'Pending'}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openChatWith(otherUserId, req.listing_id)}
                        className="nb-btn bg-white text-[#151515] px-3.5 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Message {otherUserName.split(' ')[0]}
                      </button>

                      {canSellerConfirmSale && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({
                              req,
                              action: 'confirm_sale',
                              title: 'Confirm Sale & Mark as Sold?',
                              body: isUpiPurchase
                                ? `Only confirm after you have verified receipt of ${formatINR(
                                    req.proposed_price || req.listing_price
                                  )} in your own UPI app. Confirming will complete this purchase and mark "${
                                    req.listing_title
                                  }" as SOLD.`
                                : `Confirm this sale to ${otherUserName} and mark "${req.listing_title}" as SOLD?`,
                              confirmLabel: 'Confirm Sale & Mark Sold',
                              confirmClass: 'bg-[#36DDA5] text-[#151515]',
                              successMsg:
                                'Sale confirmed! Listing has been marked as Sold.',
                            })
                          }
                          className="nb-btn bg-[#FFE500] text-[#151515] px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirm Sale &amp; Mark Sold
                        </button>
                      )}

                      {isOwner && req.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              performAction(
                                req.id,
                                'accept',
                                'Request accepted! Coordinate handover via Messages.'
                              )
                            }
                            className="nb-btn bg-[#36DDA5] text-[#151515] px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Accept Request
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              setConfirmAction({
                                req,
                                action: 'reject',
                                title: 'Reject Request?',
                                body: `Decline ${otherUserName}'s request for "${req.listing_title}"?`,
                                confirmLabel: 'Yes, Reject',
                                confirmClass: 'bg-[#FF438F] text-white',
                                successMsg: 'Request declined.',
                              })
                            }
                            className="nb-btn bg-[#FF438F] text-white px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </>
                      )}

                      {!isOwner && req.status === 'PENDING' && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            setConfirmAction({
                              req,
                              action: 'cancel',
                              title: 'Cancel Request?',
                              body: `Cancel your pending request for "${req.listing_title}"?`,
                              confirmLabel: 'Yes, Cancel Request',
                              confirmClass: 'bg-[#FF438F] text-white',
                              successMsg: 'Request cancelled.',
                            })
                          }
                          className="nb-btn bg-[#FF438F] text-white px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel Request
                        </button>
                      )}

                      {req.status === 'ACCEPTED' && isLoan && !myReturnConfirmed && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            performAction(
                              req.id,
                              'confirm_return',
                              'Return confirmed! Once both sides confirm, the exchange completes.'
                            )
                          }
                          className="nb-btn bg-[#FFE500] text-[#151515] px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirm Physical Return
                        </button>
                      )}

                      {req.status === 'ACCEPTED' && !isLoan && !canSellerConfirmSale && (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() =>
                            performAction(
                              req.id,
                              'complete',
                              'Exchange marked completed! Sustainability stats updated.'
                            )
                          }
                          className="nb-btn bg-[#36DDA5] text-[#151515] px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Confirm Handover Completed
                        </button>
                      )}

                      {req.status === 'COMPLETED' && !req.has_reviewed && (
                        <button
                          type="button"
                          onClick={() => setReviewTarget(req)}
                          className="nb-btn bg-[#FFE500] text-[#151515] px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                        >
                          <Star className="w-3.5 h-3.5" />
                          Leave Review
                        </button>
                      )}

                      {req.status === 'COMPLETED' && Boolean(req.has_reviewed) && (
                        <span className="text-xs font-extrabold text-[#36DDA5] bg-[#151515] px-3 py-1.5 rounded-xl">
                          Review Submitted ✓
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </div>
      )}

      {/* Confirmation Modal for Confirm Sale / Reject / Cancel */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="nb-card-lg bg-[#FAF7EF] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl text-[#151515]">
                {confirmAction.title}
              </h2>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="p-2 rounded-xl hover:bg-black/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm font-medium text-[#2C2A25] leading-relaxed">
              {confirmAction.body}
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="nb-btn flex-1 bg-white text-[#151515] py-2.5 text-sm min-h-[44px]"
              >
                Go Back
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() =>
                  performAction(
                    confirmAction.req.id,
                    confirmAction.action,
                    confirmAction.successMsg
                  )
                }
                className={`nb-btn flex-1 py-2.5 text-sm min-h-[44px] ${confirmAction.confirmClass}`}
              >
                {busyAction ? 'Processing...' : confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {reviewTarget && (
        <ReviewModal
          request={reviewTarget}
          onClose={() => setReviewTarget(null)}
          onSubmitted={load}
          onToast={onToast}
        />
      )}
    </div>
  );
};

// =====================================
// SCREEN 13: SAVED ITEMS
// =====================================
export const SavedItemsScreen: React.FC<{
  onNavigate: (target: NavigationTarget) => void;
  onToggleSave: (listingId: number) => Promise<boolean>;
}> = ({ onNavigate, onToggleSave }) => {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ listings: Listing[] }>('/api/saved')
      .then((res) => setListings(res.listings))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const handleUnsave = async (id: number) => {
    const saved = await onToggleSave(id);
    if (!saved) {
      setListings((prev) => prev.filter((l) => l.id !== id));
    }
  };

  return (
    <div className="space-y-6">
      <div className="nb-card bg-[#FF438F] text-white p-6">
        <h1 className="font-display font-extrabold text-3xl">Saved Resources</h1>
        <p className="text-sm font-semibold text-white/90 mt-1">
          Bookmarked academic items ready when your next lab or semester starts.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : listings.length === 0 ? (
        <EmptyState
          title="No saved items yet"
          description="Tap the bookmark button on any campus listing to keep track of it here."
          accent="#FF438F"
          actionLabel="Explore Marketplace"
          onAction={() => onNavigate({ screen: 'explore' })}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {listings.map((item) => (
            <ListingCard
              key={item.id}
              listing={item}
              onOpen={(id) => onNavigate({ screen: 'listing-details', listingId: id })}
              onToggleSave={handleUnsave}
            />
          ))}
        </div>
      )}
    </div>
  );
};
