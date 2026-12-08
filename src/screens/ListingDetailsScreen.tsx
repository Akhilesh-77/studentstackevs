import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  Flag,
  MapPin,
  MessageSquare,
  Plus,
  Repeat,
  Send,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { Listing, NavigationTarget, User } from '../types';
import { apiFetch, formatINR, formatRelativeDate } from '../lib/api';
import { ExchangeBadge, getPriceDisplay, SafeImage } from '../components/BrandUI';

interface SwapMatchListing extends Listing {
  matchScore: number;
  matchReason: string;
  estimatedDelta?: number;
}

interface ExistingRequestSummary {
  id: number;
  status: string;
  paymentMethod?: string;
  upiStatus?: string;
}

interface ListingDetailsProps {
  listingId: number;
  user: User;
  onNavigate: (target: NavigationTarget) => void;
  onBack: () => void;
  onToggleSave: (listingId: number) => Promise<boolean>;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  onRefreshSummary: () => void;
}

function buildUpiPaymentUri(params: {
  upiId: string;
  sellerName: string;
  amount: number;
  productTitle: string;
}): string {
  const qs = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.sellerName.trim().slice(0, 50),
    am: params.amount.toFixed(2),
    cu: 'INR',
    tn: `Student Stack - ${params.productTitle.trim().slice(0, 42)}`,
  });
  return `upi://pay?${qs.toString()}`;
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
  const [existingRequest, setExistingRequest] = useState<ExistingRequestSummary | null>(null);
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

  // Buy Using UPI modal state
  const [upiModalOpen, setUpiModalOpen] = useState(false);
  const [upiIntentOpened, setUpiIntentOpened] = useState(false);
  const [upiCopied, setUpiCopied] = useState(false);
  const [upiReferenceNote, setUpiReferenceNote] = useState('');
  const [upiBuyerMessage, setUpiBuyerMessage] = useState('');
  const [submittingUpi, setSubmittingUpi] = useState(false);

  // Seller Mark as Sold & Delete confirmation modals
  const [soldConfirmOpen, setSoldConfirmOpen] = useState(false);
  const [markingSold, setMarkingSold] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deletingListing, setDeletingListing] = useState(false);

  // Report modal state (Screen 23)
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Misleading item details');
  const [reportDetails, setReportDetails] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  // Swap Instead of Buy state
  const [mySwapItems, setMySwapItems] = useState<SwapMatchListing[]>([]);
  const [campusSwapIdeas, setCampusSwapIdeas] = useState<SwapMatchListing[]>([]);
  const [loadingSwaps, setLoadingSwaps] = useState(false);
  const [swapModalOpen, setSwapModalOpen] = useState(false);
  const [selectedSwapListingId, setSelectedSwapListingId] = useState<string>('');
  const [customSwapItemTitle, setCustomSwapItemTitle] = useState('');
  const [swapCashTopUp, setSwapCashTopUp] = useState('0');
  const [swapMessage, setSwapMessage] = useState('');
  const [submittingSwap, setSubmittingSwap] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{ listing: Listing; existingRequest: ExistingRequestSummary | null }>(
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

  useEffect(() => {
    if (!listing) return;
    if (listing.ownerId === user.id) return;
    if (listing.availabilityStatus !== 'AVAILABLE') return;
    if (listing.exchangeType !== 'SELL' && listing.exchangeType !== 'EXCHANGE') return;
    let active = true;
    setLoadingSwaps(true);
    apiFetch<{ mySwapItems: SwapMatchListing[]; suggestedCampusSwaps: SwapMatchListing[] }>(
      `/api/listings/${listing.id}/swap-matches`
    )
      .then((res) => {
        if (!active) return;
        setMySwapItems(res.mySwapItems || []);
        setCampusSwapIdeas(res.suggestedCampusSwaps || []);
      })
      .catch(() => {
        if (active) {
          setMySwapItems([]);
          setCampusSwapIdeas([]);
        }
      })
      .finally(() => {
        if (active) setLoadingSwaps(false);
      });
    return () => {
      active = false;
    };
  }, [listing?.id, listing?.ownerId, listing?.exchangeType, listing?.availabilityStatus, user.id]);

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
  const isSold = listing.availabilityStatus === 'SOLD';
  const payableAmount =
    listing.exchangeType === 'RENT' ? listing.rentalPrice : listing.price;
  const canBuyWithUpi =
    !isOwner &&
    isAvailable &&
    ((listing.exchangeType === 'SELL' && listing.price > 0) ||
      (listing.exchangeType === 'RENT' && listing.rentalPrice > 0));

  const getPrimaryActionLabel = () => {
    switch (listing.exchangeType) {
      case 'SELL':
        return 'Request to Buy (Pay at Handover)';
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

  const statusPillStyle = () => {
    if (listing.availabilityStatus === 'AVAILABLE') {
      return 'bg-[#36DDA5] text-[#151515]';
    }
    if (listing.availabilityStatus === 'SOLD') {
      return 'bg-[#151515] text-[#FFE500]';
    }
    if (listing.availabilityStatus === 'PAUSED' || listing.availabilityStatus === 'RENTED') {
      return 'bg-[#FFE500] text-[#151515]';
    }
    return 'bg-[#FAF7EF] text-[#151515]';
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

  const handleConfirmMarkSold = async () => {
    setMarkingSold(true);
    try {
      await apiFetch(`/api/listings/${listing.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'SOLD' }),
      });
      setListing((prev) => (prev ? { ...prev, availabilityStatus: 'SOLD' } : prev));
      setSoldConfirmOpen(false);
      onToast('Listing marked as Sold and moved to your Sold section.', 'success');
      onRefreshSummary();
    } catch (err: any) {
      onToast(err.message || 'Could not update listing status.', 'error');
    } finally {
      setMarkingSold(false);
    }
  };

  const handleConfirmDeleteListing = async () => {
    setDeletingListing(true);
    try {
      await apiFetch(`/api/listings/${listing.id}`, { method: 'DELETE' });
      setDeleteConfirmOpen(false);
      onToast(`Deleted "${listing.title}".`, 'info');
      onRefreshSummary();
      onNavigate({ screen: 'my-listings' });
    } catch (err: any) {
      onToast(err.message || 'Could not delete listing.', 'error');
    } finally {
      setDeletingListing(false);
    }
  };

  const openUpiCheckoutModal = () => {
    setUpiIntentOpened(false);
    setUpiCopied(false);
    setUpiReferenceNote('');
    setUpiBuyerMessage(
      `Hi ${listing.ownerName.split(' ')[0]}, I'd like to buy "${listing.title}" for ${formatINR(payableAmount)} via UPI and pick it up at ${listing.exchangeLocation}.`
    );
    setUpiModalOpen(true);
  };

  const handleLaunchUpiApp = () => {
    if (!listing.ownerUpiId) return;
    const uri = buildUpiPaymentUri({
      upiId: listing.ownerUpiId,
      sellerName: listing.ownerName,
      amount: payableAmount,
      productTitle: listing.title,
    });
    const link = document.createElement('a');
    link.href = uri;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setUpiIntentOpened(true);
    onToast(
      'UPI payment intent launched. Complete payment in your UPI app, then notify the seller below.',
      'info'
    );
  };

  const handleCopyUpiId = async () => {
    if (!listing.ownerUpiId) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(listing.ownerUpiId);
      }
      setUpiCopied(true);
      onToast('Seller UPI ID copied to clipboard.', 'success');
      window.setTimeout(() => setUpiCopied(false), 2500);
    } catch {
      onToast(`Seller UPI ID: ${listing.ownerUpiId}`, 'info');
    }
  };

  const handleSubmitUpiPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!listing.ownerUpiId) return;
    setSubmittingUpi(true);
    try {
      const res = await apiFetch<ExistingRequestSummary>('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          listingId: listing.id,
          proposedPrice: payableAmount,
          paymentMethod: 'UPI',
          upiStatus: upiIntentOpened ? 'BUYER_MARKED_PAID' : 'INTENT_OPENED',
          upiReferenceNote: upiReferenceNote.trim(),
          message:
            upiBuyerMessage.trim() ||
            `Initiated ${formatINR(payableAmount)} UPI payment for "${listing.title}". Please verify receipt in your UPI app.`,
          rentalDuration: listing.exchangeType === 'RENT' ? rentalDuration : '',
          startDate: listing.exchangeType === 'RENT' ? startDate : '',
          expectedReturnDate: listing.exchangeType === 'RENT' ? expectedReturnDate : '',
        }),
      });
      setExistingRequest(res);
      setUpiModalOpen(false);
      onToast(
        'Purchase attempt sent! The seller will verify payment in their UPI app and confirm the sale.',
        'success'
      );
      onRefreshSummary();
    } catch (err: any) {
      onToast(err.message || 'Could not record UPI purchase attempt.', 'error');
    } finally {
      setSubmittingUpi(false);
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingReq(true);
    try {
      const res = await apiFetch<ExistingRequestSummary>('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          listingId: listing.id,
          message: reqMessage,
          proposedPrice: proposedPrice !== '' ? Number(proposedPrice) : undefined,
          paymentMethod: listing.exchangeType === 'SELL' || listing.exchangeType === 'RENT' ? 'CASH_OR_HANDOVER' : '',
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

  const openSwapModalWith = (item?: SwapMatchListing) => {
    if (item) {
      setSelectedSwapListingId(String(item.id));
      setCustomSwapItemTitle('');
      setSwapCashTopUp(String(item.estimatedDelta && item.estimatedDelta > 0 ? item.estimatedDelta : 0));
      setSwapMessage(
        `Hi ${listing.ownerName.split(' ')[0]}! Would you be open to swapping my "${item.title}" for your "${listing.title}" instead of a cash purchase?`
      );
    } else {
      setSelectedSwapListingId(mySwapItems.length > 0 ? String(mySwapItems[0].id) : 'custom');
      setCustomSwapItemTitle('');
      setSwapCashTopUp('0');
      setSwapMessage(
        `Hi ${listing.ownerName.split(' ')[0]}! I'd love to propose an item swap for your "${listing.title}" on campus.`
      );
    }
    setSwapModalOpen(true);
  };

  const handleSubmitSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    const isCustom = selectedSwapListingId === 'custom' || !selectedSwapListingId;
    if (isCustom && customSwapItemTitle.trim().length < 3) {
      onToast('Please enter the name of the academic item you want to swap.', 'error');
      return;
    }
    setSubmittingSwap(true);
    try {
      const res = await apiFetch<ExistingRequestSummary>('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          listingId: listing.id,
          requestType: 'EXCHANGE',
          offeredListingId: isCustom ? undefined : Number(selectedSwapListingId),
          offeredItemTitle: isCustom ? customSwapItemTitle.trim() : undefined,
          proposedPrice: Math.max(0, Number(swapCashTopUp) || 0),
          message: swapMessage.trim(),
        }),
      });
      setExistingRequest(res);
      setSwapModalOpen(false);
      onToast('Swap proposal sent to the owner! Track it in My Requests.', 'success');
      onRefreshSummary();
    } catch (err: any) {
      onToast(err.message || 'Could not send swap proposal.', 'error');
    } finally {
      setSubmittingSwap(false);
    }
  };

  const photos = listing.images.length > 0 ? listing.images : [null];
  const canSwapInsteadOfBuy =
    !isOwner &&
    isAvailable &&
    (listing.exchangeType === 'SELL' || listing.exchangeType === 'EXCHANGE');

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
          <div className="nb-card-lg overflow-hidden bg-white aspect-[4/3] relative">
            <SafeImage
              src={photos[activeImg]}
              alt={`${listing.title} — view ${activeImg + 1}`}
              fallbackColor={listing.categoryColor}
              className={`w-full h-full object-cover ${isSold ? 'opacity-75 grayscale-[25%]' : ''}`}
            />
            {isSold && (
              <div className="absolute top-3 right-3 bg-[#151515] text-[#FFE500] border-2 border-[#FFE500] shadow-[3px_3px_0px_#151515] font-display font-extrabold text-xs sm:text-sm uppercase tracking-wider px-3.5 py-1.5 rounded-xl">
                SOLD
              </div>
            )}
            {photos.length > 1 && (
              <>
                <span className="absolute top-3 left-3 bg-[#151515]/90 text-[#FFE500] font-mono text-xs font-bold px-2.5 py-1 rounded-lg border border-[#FFE500]/40">
                  Photo {activeImg + 1} / {photos.length}
                </span>
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() => setActiveImg((prev) => (prev - 1 + photos.length) % photos.length)}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl bg-white/95 text-[#151515] border-2 border-[#151515] shadow-[3px_3px_0px_#151515] flex items-center justify-center hover:bg-[#FFE500]"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() => setActiveImg((prev) => (prev + 1) % photos.length)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl bg-white/95 text-[#151515] border-2 border-[#151515] shadow-[3px_3px_0px_#151515] flex items-center justify-center hover:bg-[#FFE500]"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>
          {photos.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {photos.map((img, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setActiveImg(i)}
                  aria-label={`View photo ${i + 1}`}
                  className={`w-24 h-18 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                    activeImg === i
                      ? 'border-[#151515] shadow-[3px_3px_0px_#FFE500] opacity-100'
                      : 'border-[#151515]/30 opacity-70 hover:opacity-100'
                  }`}
                >
                  <SafeImage src={img} alt={`${listing.title} angle ${i + 1}`} />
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
                <div className="text-xs text-[#55524B] font-semibold">Status</div>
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

          {/* Swap Instead of Buy Module */}
          {canSwapInsteadOfBuy && (
            <div className="nb-card bg-[#36DDA5]/25 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide bg-[#36DDA5] text-[#151515] border-2 border-[#151515] px-2.5 py-0.5 rounded-lg">
                    <Repeat className="w-3.5 h-3.5" />
                    Swap Instead of Buy · SDG 12
                  </div>
                  <h2 className="font-display font-extrabold text-xl text-[#151515] mt-2">
                    Exchange an Academic Item Instead of Paying Cash
                  </h2>
                  <p className="text-xs sm:text-sm font-medium text-[#2C2A25] mt-0.5">
                    Offer one of your available resources to {listing.ownerName.split(' ')[0]} and keep campus gear circulating.
                  </p>
                </div>
                {!existingRequest && (
                  <button
                    type="button"
                    onClick={() => openSwapModalWith()}
                    className="nb-btn bg-[#8954F6] text-white px-4 py-2.5 text-xs inline-flex items-center gap-1.5 min-h-[42px] shrink-0"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    Propose a Swap
                  </button>
                )}
              </div>

              {loadingSwaps ? (
                <div className="p-4 rounded-xl bg-white border-2 border-[#151515] text-xs font-bold animate-pulse">
                  Matching your available resources for swap...
                </div>
              ) : mySwapItems.length > 0 ? (
                <div className="space-y-2.5">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-[#151515]">
                    Your Available Items You Can Offer ({mySwapItems.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {mySwapItems.slice(0, 4).map((item) => {
                      const itemPrice = getPriceDisplay(item);
                      return (
                        <div
                          key={item.id}
                          className="p-3 rounded-2xl bg-white border-2 border-[#151515] shadow-[3px_3px_0px_#151515] flex flex-col justify-between gap-2.5"
                        >
                          <div className="flex gap-3 min-w-0">
                            <div className="w-16 h-16 rounded-xl overflow-hidden border-2 border-[#151515] shrink-0">
                              <SafeImage src={item.images[0]} alt={item.title} fallbackColor={item.categoryColor} />
                            </div>
                            <div className="min-w-0">
                              <div className="text-[10px] font-extrabold uppercase text-[#8954F6]">
                                {item.matchReason}
                              </div>
                              <div className="font-display font-extrabold text-sm leading-snug line-clamp-2">
                                {item.title}
                              </div>
                              <div className="text-xs font-mono font-bold text-[#55524B] mt-0.5">
                                {itemPrice.main} · {item.condition}
                              </div>
                            </div>
                          </div>
                          {!existingRequest && (
                            <button
                              type="button"
                              onClick={() => openSwapModalWith(item)}
                              className="nb-btn w-full bg-[#FFE500] text-[#151515] py-2 text-xs inline-flex items-center justify-center gap-1.5 min-h-[38px]"
                            >
                              <Repeat className="w-3.5 h-3.5" />
                              Offer This in Swap
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-white border-2 border-[#151515] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-display font-extrabold text-sm">
                      No active listings of your own yet
                    </div>
                    <p className="text-xs font-medium text-[#55524B] mt-0.5">
                      You can still propose a custom swap item directly or list unused gear in 30 seconds.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    {!existingRequest && (
                      <button
                        type="button"
                        onClick={() => openSwapModalWith()}
                        className="nb-btn bg-[#FFE500] px-3.5 py-2 text-xs min-h-[38px]"
                      >
                        Propose Custom Swap
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate({ screen: 'create-listing' })}
                      className="nb-btn bg-[#36DDA5] px-3.5 py-2 text-xs inline-flex items-center gap-1 min-h-[38px]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      List Item
                    </button>
                  </div>
                </div>
              )}

              {campusSwapIdeas.length > 0 && (
                <div className="space-y-2 pt-2 border-t-2 border-[#151515]/15">
                  <div className="text-xs font-extrabold uppercase tracking-wide text-[#55524B]">
                    Or Explore Free / Swap-Friendly Alternatives on Campus
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {campusSwapIdeas.slice(0, 2).map((alt) => (
                      <button
                        key={alt.id}
                        type="button"
                        onClick={() => onNavigate({ screen: 'listing-details', listingId: alt.id })}
                        className="p-2.5 rounded-xl bg-white border-2 border-[#151515] hover:bg-[#FFE500]/30 text-left flex items-center gap-3 transition-colors"
                      >
                        <div className="w-12 h-12 rounded-lg overflow-hidden border border-[#151515] shrink-0">
                          <SafeImage src={alt.images[0]} alt={alt.title} />
                        </div>
                        <div className="min-w-0">
                          <ExchangeBadge type={alt.exchangeType} compact />
                          <div className="font-display font-bold text-xs truncate mt-1">{alt.title}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Contiguous Action & Seller Module */}
        <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-6">
          <div className="nb-card-lg p-6 space-y-4 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <ExchangeBadge type={listing.exchangeType} />
                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-xl border-2 border-[#151515] text-[11px] font-extrabold uppercase tracking-wide ${statusPillStyle()}`}
                >
                  {listing.availabilityStatus}
                </span>
              </div>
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

            {isSold && (
              <div className="p-3.5 rounded-xl bg-[#151515] text-[#FFE500] border-2 border-[#151515] text-xs font-extrabold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>SOLD — This resource is no longer available for purchase.</span>
              </div>
            )}

            {isOwner ? (
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl bg-[#FAF7EF] border-2 border-[#151515] text-xs font-bold text-[#4B4840]">
                  This is your own listing. You cannot buy or request your own item, but you can manage it here.
                </div>

                {!isSold && (
                  <>
                    <button
                      type="button"
                      onClick={() => onNavigate({ screen: 'edit-listing', listingId: listing.id })}
                      className="nb-btn w-full bg-[#FFE500] text-[#151515] py-3.5 text-sm flex items-center justify-center gap-2 min-h-[48px]"
                    >
                      <Edit3 className="w-4 h-4" />
                      Edit Listing
                    </button>

                    {(listing.availabilityStatus === 'AVAILABLE' ||
                      listing.availabilityStatus === 'PAUSED') && (
                      <button
                        type="button"
                        onClick={() => setSoldConfirmOpen(true)}
                        className="nb-btn w-full bg-[#36DDA5] text-[#151515] py-3 text-sm flex items-center justify-center gap-2 min-h-[46px]"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Mark as Sold
                      </button>
                    )}
                  </>
                )}

                <button
                  type="button"
                  onClick={() => onNavigate({ screen: 'received-requests' })}
                  className="nb-btn w-full bg-white text-[#151515] py-3 text-sm min-h-[44px]"
                >
                  View Incoming Requests
                </button>

                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(true)}
                  className="nb-btn w-full bg-[#FF438F] text-white py-3 text-sm flex items-center justify-center gap-2 min-h-[44px]"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete Listing
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {existingRequest ? (
                  <div className="p-4 rounded-xl bg-[#36DDA5] border-2 border-[#151515] space-y-2">
                    <div className="text-sm font-extrabold text-[#151515] flex items-center justify-between gap-2">
                      <span>
                        {existingRequest.paymentMethod === 'UPI'
                          ? `UPI Purchase · ${existingRequest.status}`
                          : `Request ${existingRequest.status}`}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({
                            screen:
                              existingRequest.paymentMethod === 'UPI' ? 'history' : 'my-requests',
                          })
                        }
                        className="underline font-extrabold text-xs"
                      >
                        Track Status
                      </button>
                    </div>
                    {existingRequest.paymentMethod === 'UPI' && existingRequest.status === 'PENDING' && (
                      <p className="text-xs font-semibold text-[#151515]/85">
                        Seller notified. Waiting for {listing.ownerName.split(' ')[0]} to verify receipt in their UPI app and confirm the sale.
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    {canBuyWithUpi && (
                      <button
                        type="button"
                        onClick={openUpiCheckoutModal}
                        className="nb-btn w-full bg-[#FFE500] text-[#151515] py-3.5 text-base flex items-center justify-center gap-2 min-h-[52px]"
                      >
                        <Smartphone className="w-4 h-4" />
                        {listing.exchangeType === 'RENT'
                          ? `Rent Now · Pay via UPI (${formatINR(payableAmount)})`
                          : `Buy Now · Pay via UPI (${formatINR(payableAmount)})`}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!isAvailable}
                      onClick={() => setReqModalOpen(true)}
                      className={`nb-btn w-full py-3.5 text-sm sm:text-base flex items-center justify-center gap-2 min-h-[48px] ${
                        isAvailable
                          ? 'bg-[#FF438F] text-white'
                          : 'bg-[#E5E0D5] text-[#55524B] cursor-not-allowed opacity-80'
                      }`}
                    >
                      <Send className="w-4 h-4" />
                      {isAvailable
                        ? getPrimaryActionLabel()
                        : isSold
                        ? 'Sold — No Longer Available'
                        : `Currently ${listing.availabilityStatus}`}
                    </button>
                  </>
                )}

                {!existingRequest && canSwapInsteadOfBuy && listing.exchangeType === 'SELL' && (
                  <button
                    type="button"
                    onClick={() => openSwapModalWith()}
                    className="nb-btn w-full bg-[#36DDA5] text-[#151515] py-3 text-sm flex items-center justify-center gap-2 min-h-[46px]"
                  >
                    <Repeat className="w-4 h-4" />
                    Swap Instead of Buy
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

      {/* Buy Using UPI Modal */}
      {upiModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="nb-card-lg bg-[#FAF7EF] w-full sm:max-w-lg rounded-b-none sm:rounded-3xl p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl flex items-center gap-2 text-[#151515]">
                <Smartphone className="w-5 h-5 text-[#8954F6]" />
                {listing.exchangeType === 'RENT' ? 'Rent Using UPI' : 'Buy Using UPI'}
              </h2>
              <button
                type="button"
                onClick={() => setUpiModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-black/5 text-[#151515]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Item & Amount Summary */}
              <div className="p-4 rounded-2xl bg-[#FFE500] border-2 border-[#151515] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#151515]/75">
                    Campus Resource
                  </div>
                  <div className="font-display font-extrabold text-base text-[#151515] truncate">
                    {listing.title}
                  </div>
                  <div className="text-xs font-bold text-[#151515]/80 mt-0.5">
                    Seller: {listing.ownerName}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#151515]/75">
                    Amount
                  </div>
                  <div className="font-mono font-extrabold text-2xl text-[#151515] tabular-nums">
                    {formatINR(payableAmount)}
                  </div>
                </div>
              </div>

              {listing.ownerUpiId ? (
                <form onSubmit={handleSubmitUpiPurchase} className="space-y-4">
                  {/* Seller UPI ID Display */}
                  <div className="p-4 rounded-2xl bg-white border-2 border-[#151515] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#55524B]">
                          Seller&rsquo;s Saved UPI ID
                        </div>
                        <div className="font-mono font-extrabold text-base text-[#151515] mt-0.5 break-all">
                          {listing.ownerUpiId}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyUpiId}
                        className="nb-btn bg-[#FAF7EF] text-[#151515] px-3 py-2 text-xs inline-flex items-center gap-1.5 min-h-[38px] shrink-0"
                      >
                        {upiCopied ? <Check className="w-3.5 h-3.5 text-[#151515]" /> : <Copy className="w-3.5 h-3.5" />}
                        {upiCopied ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={handleLaunchUpiApp}
                      className="nb-btn w-full bg-[#36DDA5] text-[#151515] py-3 text-sm inline-flex items-center justify-center gap-2 min-h-[46px]"
                    >
                      <ExternalLink className="w-4 h-4" />
                      Pay {formatINR(payableAmount)} via UPI App
                    </button>

                    {upiIntentOpened && (
                      <div className="p-2.5 rounded-xl bg-[#36DDA5]/25 border border-[#151515] text-xs font-bold text-[#151515]">
                        UPI payment app request opened with product name &amp; amount prefilled.
                        If no UPI app opened on this device, copy the UPI ID above and pay from your phone&rsquo;s UPI app.
                      </div>
                    )}
                  </div>

                  {/* Honest Non-Verification & Safety Notice */}
                  <div className="p-3.5 rounded-xl bg-white border-2 border-[#151515] flex items-start gap-2.5 text-xs text-[#2C2A25]">
                    <ShieldCheck className="w-4 h-4 text-[#8954F6] shrink-0 mt-0.5" />
                    <p className="font-semibold leading-relaxed">
                      <strong>Honest UPI Notice:</strong> Student Stack cannot automatically verify UPI transactions.
                      Never share your UPI PIN or bank password anywhere. After paying in your UPI app, notify{' '}
                      {listing.ownerName.split(' ')[0]} below so they can verify receipt in their own UPI app and confirm the sale.
                    </p>
                  </div>

                  {listing.exchangeType === 'RENT' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-extrabold uppercase mb-1">Start Date</label>
                        <input
                          type="date"
                          value={startDate}
                          onChange={(e) => setStartDate(e.target.value)}
                          required
                          className="nb-input w-full px-3 py-2 text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold uppercase mb-1">Return Date</label>
                        <input
                          type="date"
                          value={expectedReturnDate}
                          onChange={(e) => setExpectedReturnDate(e.target.value)}
                          required
                          className="nb-input w-full px-3 py-2 text-sm font-mono"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-extrabold uppercase mb-1">
                      Optional Non-Sensitive Payment Note (e.g., UTR last 4 digits)
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={upiReferenceNote}
                      onChange={(e) => setUpiReferenceNote(e.target.value)}
                      placeholder="e.g., Paid via GPay · Ref ending 4821 (never enter PIN)"
                      className="nb-input w-full px-3.5 py-2.5 text-sm font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold uppercase mb-1">
                      Pickup Message to {listing.ownerName.split(' ')[0]}
                    </label>
                    <textarea
                      rows={2}
                      value={upiBuyerMessage}
                      onChange={(e) => setUpiBuyerMessage(e.target.value)}
                      required
                      className="nb-input w-full p-3 text-sm font-medium"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submittingUpi}
                    className="nb-btn w-full bg-[#FFE500] text-[#151515] py-3.5 text-sm min-h-[48px] inline-flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {submittingUpi
                      ? 'Recording Purchase Attempt...'
                      : upiIntentOpened
                      ? 'I Completed UPI Payment — Notify Seller'
                      : 'Record UPI Purchase & Notify Seller'}
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-white border-2 border-[#151515] text-sm font-semibold text-[#2C2A25] space-y-2">
                    <div className="flex items-center gap-2 font-display font-extrabold text-base text-[#151515]">
                      <AlertTriangle className="w-5 h-5 text-[#FF438F] shrink-0" />
                      Seller UPI ID Not Available Yet
                    </div>
                    <p className="text-xs leading-relaxed">
                      {listing.ownerName} hasn&rsquo;t added a UPI ID to their Student Stack profile yet. You can still send a standard purchase request or message them on campus.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setUpiModalOpen(false);
                        setReqModalOpen(true);
                      }}
                      className="nb-btn flex-1 bg-[#FFE500] text-[#151515] py-3 text-sm min-h-[46px]"
                    >
                      Send Purchase Request
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUpiModalOpen(false);
                        handleContactSeller();
                      }}
                      className="nb-btn flex-1 bg-[#20C5DC] text-[#151515] py-3 text-sm min-h-[46px]"
                    >
                      Message Seller
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Seller Mark as Sold Confirmation Modal */}
      {soldConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="nb-card-lg bg-[#FAF7EF] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl flex items-center gap-2 text-[#151515]">
                <CheckCircle2 className="w-5 h-5 text-[#36DDA5]" />
                Mark Item as Sold?
              </h2>
              <button
                type="button"
                onClick={() => setSoldConfirmOpen(false)}
                className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center hover:bg-black/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm font-medium text-[#2C2A25] leading-relaxed">
              Mark <strong>&ldquo;{listing.title}&rdquo;</strong> as <strong>SOLD</strong>? It will move to your Sold section and will no longer be available for purchase on campus.
            </p>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setSoldConfirmOpen(false)}
                className="nb-btn flex-1 bg-white text-[#151515] py-2.5 text-sm min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={markingSold}
                onClick={handleConfirmMarkSold}
                className="nb-btn flex-1 bg-[#36DDA5] text-[#151515] py-2.5 text-sm min-h-[44px]"
              >
                {markingSold ? 'Updating...' : 'Yes, Mark as Sold'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Seller Delete Confirmation Modal */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="nb-card-lg bg-[#FAF7EF] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl flex items-center gap-2 text-[#151515]">
                <Trash2 className="w-5 h-5 text-[#FF438F]" />
                Delete Listing?
              </h2>
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(false)}
                className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center hover:bg-black/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm font-medium text-[#2C2A25] leading-relaxed">
              Permanently delete <strong>&ldquo;{listing.title}&rdquo;</strong> from your listings? This cannot be undone.
            </p>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(false)}
                className="nb-btn flex-1 bg-white text-[#151515] py-2.5 text-sm min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingListing}
                onClick={handleConfirmDeleteListing}
                className="nb-btn flex-1 bg-[#FF438F] text-white py-2.5 text-sm min-h-[44px]"
              >
                {deletingListing ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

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

      {/* Swap Instead of Buy Modal */}
      {swapModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="nb-card-lg bg-[#FAF7EF] w-full sm:max-w-lg rounded-b-none sm:rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl flex items-center gap-2">
                <Repeat className="w-5 h-5 text-[#8954F6]" />
                Propose a Campus Swap
              </h2>
              <button
                type="button"
                onClick={() => setSwapModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-black/5"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitSwap} className="mt-4 space-y-4">
              <div className="p-3.5 rounded-xl bg-white border-2 border-[#151515] text-sm font-bold">
                Swapping for: {listing.title}{' '}
                {listing.price > 0 && (
                  <span className="font-mono text-[#8954F6]">({formatINR(listing.price)})</span>
                )}
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase mb-1.5">
                  Choose Item You Are Offering *
                </label>
                <select
                  value={selectedSwapListingId}
                  onChange={(e) => setSelectedSwapListingId(e.target.value)}
                  className="nb-input w-full px-3.5 py-2.5 text-sm font-semibold min-h-[44px]"
                >
                  {mySwapItems.map((item) => (
                    <option key={item.id} value={String(item.id)}>
                      {item.title} ({item.price > 0 ? formatINR(item.price) : item.exchangeType} · {item.condition})
                    </option>
                  ))}
                  <option value="custom">+ Offer another unlisted academic item</option>
                </select>
              </div>

              {(selectedSwapListingId === 'custom' || !selectedSwapListingId) && (
                <div>
                  <label className="block text-xs font-extrabold uppercase mb-1">
                    Your Item Name &amp; Condition *
                  </label>
                  <input
                    type="text"
                    value={customSwapItemTitle}
                    onChange={(e) => setCustomSwapItemTitle(e.target.value)}
                    required
                    placeholder="e.g., ESP32 DevKit + Breadboard (Like New)"
                    className="nb-input w-full px-3.5 py-2.5 text-sm font-semibold"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold uppercase mb-1">
                  Optional Cash Top-Up (₹) — leave 0 for pure swap
                </label>
                <input
                  type="number"
                  min={0}
                  value={swapCashTopUp}
                  onChange={(e) => setSwapCashTopUp(e.target.value)}
                  className="nb-input w-full px-3.5 py-2.5 text-sm font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase mb-1">
                  Message to {listing.ownerName}
                </label>
                <textarea
                  rows={3}
                  value={swapMessage}
                  onChange={(e) => setSwapMessage(e.target.value)}
                  required
                  placeholder="Explain why this swap works well and where you can meet on campus..."
                  className="nb-input w-full p-3.5 text-sm font-medium"
                />
              </div>

              <button
                type="submit"
                disabled={submittingSwap}
                className="nb-btn w-full bg-[#36DDA5] text-[#151515] py-3.5 text-sm min-h-[48px] inline-flex items-center justify-center gap-2"
              >
                <Repeat className="w-4 h-4" />
                {submittingSwap ? 'Sending Swap Proposal...' : 'Send Swap Proposal'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

