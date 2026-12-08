import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  Plus,
  Repeat,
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

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ listings: Listing[] }>(
        `/api/listings?ownerId=${user.id}&availability=ALL&limit=50`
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

  const updateStatus = async (id: number, status: AvailabilityStatus) => {
    try {
      await apiFetch(`/api/listings/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setListings((prev) =>
        prev.map((l) => (l.id === id ? { ...l, availabilityStatus: status } : l))
      );
      onToast(`Listing marked as ${status}.`, 'success');
      onRefreshSummary();
    } catch (err: any) {
      onToast(err.message || 'Status update failed.', 'error');
    }
  };

  const handleDelete = async (id: number, title: string) => {
    try {
      await apiFetch(`/api/listings/${id}`, { method: 'DELETE' });
      setListings((prev) => prev.filter((l) => l.id !== id));
      onToast(`Deleted "${title}".`, 'info');
      onRefreshSummary();
    } catch (err: any) {
      onToast(err.message || 'Could not delete listing.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="nb-card bg-[#FFE500] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-3xl">My Listings</h1>
          <p className="text-sm font-semibold text-[#151515]/80 mt-0.5">
            Edit, pause, reactivate, or update handover status for your campus resources.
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
        <div className="space-y-4">
          {listings.map((item) => {
            const priceInfo = getPriceDisplay(item);
            return (
              <div
                key={item.id}
                className="nb-card p-4 sm:p-5 flex flex-col sm:flex-row gap-4 justify-between"
              >
                <div className="flex gap-4 min-w-0">
                  <button
                    type="button"
                    onClick={() => onNavigate({ screen: 'listing-details', listingId: item.id })}
                    className="w-24 h-24 rounded-2xl overflow-hidden border-2 border-[#151515] shrink-0"
                  >
                    <SafeImage src={item.images[0]} alt={item.title} fallbackColor={item.categoryColor} />
                  </button>
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <ExchangeBadge type={item.exchangeType} compact />
                      <span className="font-mono text-xs font-bold bg-[#FAF7EF] border border-[#151515] px-2 py-0.5 rounded-md">
                        {item.availabilityStatus}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate({ screen: 'listing-details', listingId: item.id })}
                      className="font-display font-extrabold text-lg text-left hover:underline block truncate max-w-md"
                    >
                      {item.title}
                    </button>
                    <div className="text-xs font-semibold text-[#55524B]">
                      <span className="font-mono font-bold text-[#151515]">{priceInfo.main}</span> ·{' '}
                      {item.categoryName} · {item.viewsCount} views
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate({ screen: 'edit-listing', listingId: item.id })}
                    className="nb-btn bg-[#FFE500] px-3 py-2 text-xs inline-flex items-center gap-1 min-h-[40px]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>

                  {item.availabilityStatus === 'AVAILABLE' ? (
                    <button
                      type="button"
                      onClick={() => updateStatus(item.id, 'PAUSED')}
                      className="nb-btn bg-white px-3 py-2 text-xs inline-flex items-center gap-1 min-h-[40px]"
                    >
                      <PauseCircle className="w-3.5 h-3.5" />
                      Pause
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateStatus(item.id, 'AVAILABLE')}
                      className="nb-btn bg-[#36DDA5] px-3 py-2 text-xs inline-flex items-center gap-1 min-h-[40px]"
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      Reactivate
                    </button>
                  )}

                  <select
                    aria-label="Update item status"
                    value={item.availabilityStatus}
                    onChange={(e) => updateStatus(item.id, e.target.value as AvailabilityStatus)}
                    className="nb-input px-2.5 py-2 text-xs font-bold min-h-[40px]"
                  >
                    <option value="AVAILABLE">Available</option>
                    <option value="PAUSED">Paused</option>
                    <option value="UNAVAILABLE">Unavailable</option>
                    <option value="SOLD">Mark Sold</option>
                    <option value="EXCHANGED">Mark Exchanged</option>
                    <option value="DONATED">Mark Donated</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => handleDelete(item.id, item.title)}
                    aria-label="Delete listing"
                    className="nb-btn bg-[#FF438F] text-white px-3 py-2 text-xs inline-flex items-center gap-1 min-h-[40px]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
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
// SCREENS 10, 11, 17: REQUESTS & HISTORY
// =====================================
export const RequestsScreen: React.FC<{
  scope: 'sent' | 'received' | 'history';
  user: User;
  onNavigate: (target: NavigationTarget) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  onRefreshSummary: () => void;
}> = ({ scope, user, onNavigate, onToast, onRefreshSummary }) => {
  const [requests, setRequests] = useState<ExchangeRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewTarget, setReviewTarget] = useState<ExchangeRequestRecord | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ requests: ExchangeRequestRecord[] }>(
        `/api/requests?scope=${scope}`
      );
      setRequests(res.requests);
    } catch (err: any) {
      onToast(err.message || 'Could not load requests.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope]);

  const performAction = async (reqId: number, action: string, successMsg: string) => {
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
      ? { title: 'My Requests', sub: 'Track outgoing requests, cancel pending offers, and confirm returns.', bg: 'bg-[#20C5DC]' }
      : scope === 'received'
      ? { title: 'Received Requests', sub: 'Accept, reject, or confirm physical handovers on your listings.', bg: 'bg-[#FF438F] text-white' }
      : { title: 'Exchange History', sub: 'Completed, cancelled, and past campus exchanges with verified peer reviews.', bg: 'bg-[#36DDA5]' };

  const statusColor = (status: string) => {
    if (status === 'ACCEPTED') return 'bg-[#20C5DC] text-[#151515]';
    if (status === 'COMPLETED') return 'bg-[#36DDA5] text-[#151515]';
    if (status === 'REJECTED' || status === 'CANCELLED') return 'bg-[#FF438F] text-white';
    return 'bg-[#FFE500] text-[#151515]';
  };

  return (
    <div className="space-y-6">
      <div className={`nb-card p-6 ${headerMeta.bg}`}>
        <h1 className="font-display font-extrabold text-3xl">{headerMeta.title}</h1>
        <p className="text-sm font-semibold opacity-90 mt-1">{headerMeta.sub}</p>
      </div>

      {loading ? (
        <div className="space-y-4">
          <SkeletonCard />
        </div>
      ) : requests.length === 0 ? (
        <EmptyState
          title={
            scope === 'sent'
              ? 'No outgoing requests yet'
              : scope === 'received'
              ? 'No incoming requests right now'
              : 'No past exchange history yet'
          }
          description="Explore live campus listings or list your unused academic equipment to get started."
          actionLabel="Explore Marketplace"
          onAction={() => onNavigate({ screen: 'explore' })}
        />
      ) : (
        <div className="space-y-4">
          {requests.map((req) => {
            const isOwner = req.owner_id === user.id;
            const otherUserId = isOwner ? req.requester_id : req.owner_id;
            const otherUserName = isOwner ? req.requester_name : req.owner_name;
            const isLoan = req.request_type === 'RENT' || req.request_type === 'BORROW';
            const myReturnConfirmed = isOwner
              ? Boolean(req.return_confirmed_by_owner)
              : Boolean(req.return_confirmed_by_requester);

            return (
              <div key={req.id} className="nb-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex gap-4 min-w-0">
                    <button
                      type="button"
                      onClick={() => onNavigate({ screen: 'listing-details', listingId: req.listing_id })}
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
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate({ screen: 'listing-details', listingId: req.listing_id })}
                        className="font-display font-extrabold text-lg text-left hover:underline block"
                      >
                        {req.listing_title}
                      </button>
                      <p className="text-xs font-semibold text-[#55524B]">
                        {isOwner ? 'Requested by' : 'Owner'}:{' '}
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
                    <div className="font-mono font-bold text-lg bg-[#FAF7EF] border-2 border-[#151515] px-3 py-1 rounded-xl shrink-0 self-start tabular-nums">
                      {formatINR(req.proposed_price)}
                    </div>
                  )}
                </div>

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
                          Swap Offer{req.proposed_price && req.proposed_price > 0 ? ` + ${formatINR(req.proposed_price)} top-up` : ' (Pure Swap)'}
                        </div>
                        {req.offered_listing_id ? (
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate({ screen: 'listing-details', listingId: req.offered_listing_id! })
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
                  <p className="text-sm bg-[#FAF7EF] border-2 border-[#151515]/20 rounded-xl p-3 font-medium">
                    &ldquo;{req.message}&rdquo;
                  </p>
                )}

                {isLoan && (req.start_date || req.expected_return_date) && (
                  <div className="text-xs font-bold text-[#151515] bg-[#FFE500]/40 border border-[#151515] rounded-xl px-3.5 py-2 flex flex-wrap gap-4">
                    {req.rental_duration && <span>Duration: {req.rental_duration}</span>}
                    {req.start_date && <span>Start: {req.start_date}</span>}
                    {req.expected_return_date && <span>Expected Return: {req.expected_return_date}</span>}
                    {req.status === 'ACCEPTED' && (
                      <span>
                        Return confirmations: Requester {req.return_confirmed_by_requester ? '✓' : 'Pending'} · Owner{' '}
                        {req.return_confirmed_by_owner ? '✓' : 'Pending'}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => openChatWith(otherUserId, req.listing_id)}
                    className="nb-btn bg-white px-3.5 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Message {otherUserName.split(' ')[0]}
                  </button>

                  {isOwner && req.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        onClick={() => performAction(req.id, 'accept', 'Request accepted! Coordinate handover via Messages.')}
                        className="nb-btn bg-[#36DDA5] px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Accept Request
                      </button>
                      <button
                        type="button"
                        onClick={() => performAction(req.id, 'reject', 'Request declined.')}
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
                      onClick={() => performAction(req.id, 'cancel', 'Request cancelled.')}
                      className="nb-btn bg-[#FF438F] text-white px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Cancel Request
                    </button>
                  )}

                  {req.status === 'ACCEPTED' && isLoan && !myReturnConfirmed && (
                    <button
                      type="button"
                      onClick={() =>
                        performAction(
                          req.id,
                          'confirm_return',
                          'Return confirmed! Once both sides confirm, the exchange completes.'
                        )
                      }
                      className="nb-btn bg-[#FFE500] px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Confirm Physical Return
                    </button>
                  )}

                  {req.status === 'ACCEPTED' && !isLoan && (
                    <button
                      type="button"
                      onClick={() =>
                        performAction(
                          req.id,
                          'complete',
                          'Exchange marked completed! Sustainability stats updated.'
                        )
                      }
                      className="nb-btn bg-[#36DDA5] px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Confirm Handover Completed
                    </button>
                  )}

                  {req.status === 'COMPLETED' && !req.has_reviewed && (
                    <button
                      type="button"
                      onClick={() => setReviewTarget(req)}
                      className="nb-btn bg-[#FFE500] px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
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
