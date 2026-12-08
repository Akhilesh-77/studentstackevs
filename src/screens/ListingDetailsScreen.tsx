import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Calendar,
  Edit3,
  Flag,
  MapPin,
  MessageSquare,
  Send,
  Star,
  X,
} from 'lucide-react';
import type { Listing, NavigationTarget, User } from '../types';
import { apiFetch, formatRelativeDate } from '../lib/api';
import { ExchangeBadge, getPriceDisplay, SafeImage } from '../components/BrandUI';

interface ListingDetailsProps {
  listingId: number;
  user: User;
  onNavigate: (target: NavigationTarget) => void;
  onBack: () => void;
  onToggleSave: (listingId: number) => Promise<boolean>;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  onRefreshSummary: () => void;
}

export const ListingDetailsScreen: React.FC<ListingDetailsProps> = ({
  listingId,
  user,
  onNavigate,
  onBack,
  onToggleSave,
  onToast,
  onRefreshSummary,
}) => {
  const [listing, setListing] = useState<Listing | null>(null);
  const [existingRequest, setExistingRequest] = useState<{ id: number; status: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeImg, setActiveImg] = useState(0);

  // Request modal state
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqMessage, setReqMessage] = useState('');
  const [proposedPrice, setProposedPrice] = useState('');
  const [rentalDuration, setRentalDuration] = useState('');
  const [startDate, setStartDate] = useState('');
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  // Report modal state (Screen 23)
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Misleading item details');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{ listing: Listing; existingRequest: { id: number; status: string } | null }>(
      `/api/listings/${listingId}`
    )
      .then((res) => {
        if (!active) return;
        setListing(res.listing);
        setExistingRequest(res.existingRequest);
        setActiveImg(0);
        setProposedPrice(
          String(
            res.listing.exchangeType === 'RENT' ? res.listing.rentalPrice : res.listing.price
          )
        );
        setRentalDuration(res.listing.rentalDuration || '1 week');
        const today = new Date().toISOString().slice(0, 10);
        const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
        setStartDate(today);
        setExpectedReturnDate(nextWeek);
      })
      .catch((err) => {
        onToast(err.message || 'Could not load listing.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingId]);

  if (loading) {
    return (
      <div className="nb-card p-10 text-center font-display font-bold text-lg animate-pulse">
        Loading campus resource details...
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="nb-card p-8 text-center">
        <p className="font-display font-extrabold text-xl">Listing not found</p>
        <button type="button" onClick={onBack} className="nb-btn bg-[#FFE500] px-5 py-2.5 text-sm mt-4">
          Go Back
        </button>
      </div>
    );
  }

  const isOwner = listing.ownerId === user.id;
  const priceInfo = getPriceDisplay(listing);
  const isAvailable = listing.availabilityStatus === 'AVAILABLE';

  const getPrimaryActionLabel = () => {
    switch (listing.exchangeType) {
      case 'SELL':
        return 'Request to Buy';
      case 'BUY':
        return 'Offer Your Item';
      case 'RENT':
        return 'Request to Rent';
      case 'BORROW':
        return 'Request to Borrow';
      case 'EXCHANGE':
        return 'Propose an Exchange';
      case 'DONATE':
        return 'Request Donation';
    }
  };

  const handleSave = async () => {
    const saved = await onToggleSave(listing.id);
    setListing((prev) => (prev ? { ...prev, isSaved: saved } : prev));
  };

  const handleContactSeller = async () => {
    try {
      const res = await apiFetch<{ conversationId: number }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ otherUserId: listing.ownerId, listingId: listing.id }),
      });
      onNavigate({ screen: 'messages', conversationId: res.conversationId });
    } catch (err: any) {
      onToast(err.message || 'Unable to start chat.', 'error');
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReq(true);
    try {
      const res = await apiFetch<{ id: number; status: string }>('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          listingId: listing.id,
          message: reqMessage,
          proposedPrice: proposedPrice !== '' ? Number(proposedPrice) : undefined,
          rentalDuration,
          startDate,
          expectedReturnDate,
        }),
      });
      setExistingRequest(res);
      setReqModalOpen(false);
      setReqMessage('');
      onToast('Exchange request sent! Track updates in My Requests.', 'success');
      onRefreshSummary();
    } catch (err: any) {
      onToast(err.message || 'Failed to send request.', 'error');
    } finally {
      setSubmittingReq(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReport(true);
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          listingId: listing.id,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      setReportModalOpen(false);
      setReportDetails('');
      onToast('Listing reported to campus administrators for review.', 'info');
    } catch (err: any) {
      onToast(err.message || 'Could not submit report.', 'error');
    } finally {
      setSubmittingReport(false);
    }
  };

  const photos = listing.images.length > 0 ? listing.images : [null];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="nb-btn bg-white px-4 py-2 text-sm inline-flex items-center gap-2 min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            className={`nb-btn px-4 py-2 text-sm inline-flex items-center gap-2 min-h-[44px] ${
              listing.isSaved ? 'bg-[#FF438F] text-white' : 'bg-white text-[#151515]'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${listing.isSaved ? 'fill-current' : ''}`} />
            {listing.isSaved ? 'Saved' : 'Save'}
          </button>
          {!isOwner && (
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              aria-label="Report listing"
              className="nb-btn bg-white px-3.5 py-2 text-sm inline-flex items-center gap-1.5 min-h-[44px] text-[#151515]"
            >
              <Flag className="w-4 h-4 text-[#FF438F]" />
              <span className="hidden sm:inline">Report</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Photo Gallery */}
        <div className="lg:col-span-7 space-y-3">
          <div className="nb-card-lg overflow-hidden bg-white aspect-[4/3]">
            <SafeImage
              src={photos[activeImg]}
              alt={listing.title}
              fallbackColor={listing.categoryColor}
              className="w-full h-full object-cover"
            />
          </div>
          {photos.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {photos.map((img, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setActiveImg(i)}
                  className={`w-20 h-16 rounded-xl overflow-hidden border-2 shrink-0 ${
                    activeImg === i
                      ? 'border-[#151515] shadow-[3px_3px_0px_#FFE500]'
                      : 'border-[#151515]/30 opacity-75'
                  }`}
                >
                  <SafeImage src={img} alt={`${listing.title} photo ${i + 1}`} />
                </button>
              ))}
            </div>
          )}

          {/* Description & Specs */}
          <div className="nb-card p-6 space-y-4">
            <h2 className="font-display font-extrabold text-xl">About this Resource</h2>
            <p className="text-sm sm:text-base text-[#2C2A25] leading-relaxed whitespace-pre-line">
              {listing.description}
            </p>

            {listing.instructions && (
              <div className="p-4 rounded-xl bg-[#FAF7EF] border-2 border-[#151515]">
                <div className="text-xs font-extrabold uppercase tracking-wide text-[#55524B]">
                  Handover Instructions
                </div>
                <p className="text-sm font-semibold text-[#151515] mt-1">{listing.instructions}</p>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t-2 border-[#151515]/10 text-sm">
              <div>
                <div className="text-xs text-[#55524B] font-semibold">Condition</div>
                <div className="font-extrabold">{listing.condition}</div>
              </div>
              <div>
                <div className="text-xs text-[#55524B] font-semibold">Quantity</div>
                <div className="font-mono font-bold tabular-nums">{listing.quantity} unit(s)</div>
              </div>
              <div>
                <div className="text-xs text-[#55524B] font-semibold">Availability</div>
                <div className="font-extrabold">{listing.availabilityStatus}</div>
              </div>
              {listing.branch && (
                <div>
                  <div className="text-xs text-[#55524B] font-semibold">Branch</div>
                  <div className="font-extrabold">{listing.branch}</div>
                </div>
              )}
              {listing.semester && (
                <div>
                  <div className="text-xs text-[#55524B] font-semibold">Semester</div>
                  <div className="font-mono font-bold">Sem {listing.semester}</div>
                </div>
              )}
              <div>
                <div className="text-xs text-[#55524B] font-semibold">Listed</div>
                <div className="font-extrabold">{formatRelativeDate(listing.createdAt)}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Contiguous Action & Seller Module */}
        <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-6">
          <div className="nb-card-lg p-6 space-y-4 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ExchangeBadge type={listing.exchangeType} />
              <span className="text-xs font-bold text-[#55524B]">
                {listing.categoryName}
                {listing.subcategory ? ` · ${listing.subcategory}` : ''}
              </span>
            </div>

            <h1 className="font-display font-extrabold text-2xl sm:text-3xl leading-tight text-[#151515]">
              {listing.title}
            </h1>

            <div className="p-4 rounded-2xl bg-[#FFE500] border-2 border-[#151515] flex items-baseline justify-between gap-3">
              <div>
                <div className="font-mono font-bold text-3xl text-[#151515] tabular-nums">
                  {priceInfo.main}
                </div>
                {priceInfo.sub && (
                  <div className="text-xs font-extrabold text-[#151515]/80 mt-0.5">{priceInfo.sub}</div>
                )}
              </div>
              <div className="text-right text-xs font-bold text-[#151515] flex items-center gap-1">
                <MapPin className="w-4 h-4 shrink-0" />
                <span>{listing.exchangeLocation}</span>
              </div>
            </div>

            {isOwner ? (
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl bg-[#FAF7EF] border-2 border-[#151515] text-xs font-bold text-[#4B4840]">
                  This is your own listing. You cannot request your own item, but you can edit or manage incoming requests.
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate({ screen: 'edit-listing', listingId: listing.id })}
                  className="nb-btn w-full bg-[#FFE500] py-3.5 text-sm flex items-center justify-center gap-2 min-h-[48px]"
                >
                  <Edit3 className="w-4 h-4" />
                  Edit Listing
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ screen: 'received-requests' })}
                  className="nb-btn w-full bg-white py-3 text-sm min-h-[44px]"
                >
                  View Incoming Requests
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {existingRequest ? (
                  <div className="p-4 rounded-xl bg-[#36DDA5] border-2 border-[#151515] text-sm font-bold flex items-center justify-between gap-2">
                    <span>Request {existingRequest.status}</span>
                    <button
                      type="button"
                      onClick={() => onNavigate({ screen: 'my-requests' })}
                      className="underline font-extrabold"
                    >
                      Track Request
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!isAvailable}
                    onClick={() => setReqModalOpen(true)}
                    className="nb-btn w-full bg-[#FF438F] text-white py-3.5 text-base flex items-center justify-center gap-2 min-h-[50px]"
                  >
                    <Send className="w-4 h-4" />
                    {isAvailable ? getPrimaryActionLabel() : `Currently ${listing.availabilityStatus}`}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleContactSeller}
                  className="nb-btn w-full bg-[#20C5DC] text-[#151515] py-3 text-sm flex items-center justify-center gap-2 min-h-[46px]"
                >
                  <MessageSquare className="w-4 h-4" />
                  Contact {listing.ownerName.split(' ')[0]}
                </button>
              </div>
            )}
          </div>

          {/* Seller Trust Card */}
          <div
            onClick={() => onNavigate({ screen: 'profile', profileId: listing.ownerId })}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onNavigate({ screen: 'profile', profileId: listing.ownerId });
            }}
            className="nb-card-interactive p-5 flex items-center justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-[#8954F6] text-white border-2 border-[#151515] font-display font-extrabold text-lg flex items-center justify-center shrink-0">
                {listing.ownerName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-display font-extrabold text-base truncate">{listing.ownerName}</span>
                  {listing.ownerVerified && (
                    <BadgeCheck className="w-4 h-4 text-[#36DDA5] shrink-0" aria-label="Verified college email" />
                  )}
                </div>
                <div className="text-xs font-semibold text-[#55524B] truncate">
                  {listing.ownerBranch} · {listing.ownerYear}
                </div>
                <div className="text-xs font-bold text-[#151515] flex items-center gap-1 mt-0.5">
                  <Star className="w-3.5 h-3.5 fill-[#FFE500] text-[#151515]" />
                  <span>
                    {listing.ownerRating !== null
                      ? `${listing.ownerRating} (${listing.ownerReviewCount} review${listing.ownerReviewCount === 1 ? '' : 's'})`
                      : 'Verified RV Student'}
                  </span>
                </div>
              </div>
            </div>
            <span className="text-xs font-extrabold underline shrink-0">Profile</span>
          </div>
        </div>
      </div>

      {/* Exchange Request Modal */}
      {reqModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="nb-card-lg bg-[#FAF7EF] w-full sm:max-w-lg rounded-b-none sm:rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl">{getPrimaryActionLabel()}</h2>
              <button
                type="button"
                onClick={() => setReqModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-black/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRequest} className="mt-4 space-y-4">
              <div className="p-3.5 rounded-xl bg-white border-2 border-[#151515] text-sm font-bold">
                {listing.title} · <span className="font-mono">{priceInfo.main}</span>
              </div>

              {(listing.exchangeType === 'SELL' || listing.exchangeType === 'BUY' || listing.exchangeType === 'RENT') && (
                <div>
                  <label className="block text-xs font-extrabold uppercase mb-1">
                    Proposed Price (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={proposedPrice}
                    onChange={(e) => setProposedPrice(e.target.value)}
                    className="nb-input w-full px-3.5 py-2.5 text-sm font-mono font-bold"
                  />
                </div>
              )}

              {(listing.exchangeType === 'RENT' || listing.exchangeType === 'BORROW') && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-extrabold uppercase mb-1">
                      Duration
                    </label>
                    <input
                      type="text"
                      value={rentalDuration}
                      onChange={(e) => setRentalDuration(e.target.value)}
                      placeholder="e.g., 2 weeks"
                      required
                      className="nb-input w-full px-3.5 py-2.5 text-sm font-semibold"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold uppercase mb-1 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" /> Start Date
                      </label>
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        required
                        className="nb-input w-full px-3 py-2.5 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold uppercase mb-1 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" /> Return Date
                      </label>
                      <input
                        type="date"
                        value={expectedReturnDate}
                        onChange={(e) => setExpectedReturnDate(e.target.value)}
                        required
                        className="nb-input w-full px-3 py-2.5 text-sm font-mono"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold uppercase mb-1">
                  Message to {listing.ownerName}
                </label>
                <textarea
                  rows={3}
                  value={reqMessage}
                  onChange={(e) => setReqMessage(e.target.value)}
                  required
                  placeholder={
                    listing.exchangeType === 'EXCHANGE'
                      ? 'Describe what academic item you want to swap and when you can meet on campus...'
                      : 'Introduce yourself, your lab/course need, and when you can meet for handover...'
                  }
                  className="nb-input w-full p-3.5 text-sm font-medium"
                />
              </div>

              <button
                type="submit"
                disabled={submittingReq}
                className="nb-btn w-full bg-[#FFE500] text-[#151515] py-3.5 text-sm min-h-[48px]"
              >
                {submittingReq ? 'Sending Request...' : 'Send Campus Request'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Report Listing Modal (Screen 23) */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="nb-card-lg bg-[#FAF7EF] w-full sm:max-w-md rounded-b-none sm:rounded-3xl p-6">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl flex items-center gap-2">
                <Flag className="w-5 h-5 text-[#FF438F]" />
                Report Listing
              </h2>
              <button
                type="button"
                onClick={() => setReportModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitReport} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-extrabold uppercase mb-1">Reason</label>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="nb-input w-full px-3.5 py-2.5 text-sm font-semibold"
                >
                  <option>Misleading item details</option>
                  <option>Prohibited or non-academic item</option>
                  <option>Duplicate or spam listing</option>
                  <option>Unfair pricing / suspicious request</option>
                  <option>Damaged or unsafe equipment</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase mb-1">Additional Details</label>
                <textarea
                  rows={3}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Briefly explain what campus administrators should inspect..."
                  className="nb-input w-full p-3 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={submittingReport}
                className="nb-btn w-full bg-[#FF438F] text-white py-3 text-sm min-h-[46px]"
              >
                {submittingReport ? 'Submitting...' : 'Submit Report to Admin'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
