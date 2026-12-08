import React, { useEffect, useState } from 'react';
import { ArrowLeft, BadgeIndianRupee, Check, ImagePlus, RefreshCw, Sparkles, Trash2, Upload } from 'lucide-react';
import type { Category, ExchangeType, FairPriceSuggestion, ItemCondition, Listing, NavigationTarget, User } from '../types';
import { apiFetch, formatINR, uploadImages } from '../lib/api';
import { SafeImage } from '../components/BrandUI';

interface ListingFormProps {
  mode: 'create' | 'edit';
  listingId?: number;
  user: User;
  onNavigate: (target: NavigationTarget) => void;
  onBack: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
  onRefreshSummary: () => void;
}

const EXCHANGE_OPTIONS: ExchangeType[] = ['SELL', 'RENT', 'BORROW', 'DONATE', 'EXCHANGE', 'BUY'];
const CONDITION_OPTIONS: ItemCondition[] = ['Brand New', 'Like New', 'Good', 'Fair', 'Needs Repair'];

export const ListingFormScreen: React.FC<ListingFormProps> = ({
  mode,
  listingId,
  user,
  onNavigate,
  onBack,
  onToast,
  onRefreshSummary,
}) => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [pricingAi, setPricingAi] = useState(false);
  const [fairPrice, setFairPrice] = useState<FairPriceSuggestion | null>(null);
  const [formError, setFormError] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [exchangeType, setExchangeType] = useState<ExchangeType>('SELL');
  const [price, setPrice] = useState('');
  const [rentalPrice, setRentalPrice] = useState('');
  const [rentalDuration, setRentalDuration] = useState('per week');
  const [condition, setCondition] = useState<ItemCondition>('Like New');
  const [quantity, setQuantity] = useState('1');
  const [branch, setBranch] = useState(user.branch || '');
  const [semester, setSemester] = useState(String(user.semester || 4));
  const [exchangeLocation, setExchangeLocation] = useState(user.preferredLocation || 'Central Library Steps');
  const [instructions, setInstructions] = useState('');
  const [aiFeatures, setAiFeatures] = useState('');
  const [images, setImages] = useState<string[]>([]);

  useEffect(() => {
    apiFetch<{ categories: Category[] }>('/api/categories')
      .then((res) => {
        setCategories(res.categories);
        if (mode === 'create' && res.categories.length > 0 && !categoryId) {
          setCategoryId(String(res.categories[0].id));
        }
      })
      .catch(console.error);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mode === 'edit' && listingId) {
      setLoading(true);
      apiFetch<{ listing: Listing }>(`/api/listings/${listingId}`)
        .then(({ listing }) => {
          setTitle(listing.title);
          setDescription(listing.description);
          setCategoryId(String(listing.categoryId));
          setSubcategory(listing.subcategory);
          setExchangeType(listing.exchangeType);
          setPrice(String(listing.price));
          setRentalPrice(String(listing.rentalPrice));
          setRentalDuration(listing.rentalDuration);
          setCondition(listing.condition);
          setQuantity(String(listing.quantity));
          setBranch(listing.branch);
          setSemester(listing.semester ? String(listing.semester) : '');
          setExchangeLocation(listing.exchangeLocation);
          setInstructions(listing.instructions);
          setImages(listing.images);
        })
        .catch((err) => onToast(err.message || 'Could not load listing.', 'error'))
        .finally(() => setLoading(false));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, listingId]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (images.length + files.length > 5) {
      onToast('You can upload up to 5 photos per listing.', 'error');
      return;
    }
    setUploading(true);
    try {
      const urls = await uploadImages(files);
      setImages((prev) => [...prev, ...urls]);
      onToast(`${urls.length} photo${urls.length > 1 ? 's' : ''} uploaded!`, 'success');
    } catch (err: any) {
      onToast(err.message || 'Photo upload failed.', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleGenerateDescription = async () => {
    if (!title.trim()) {
      onToast('Enter an item title first so StackMate AI can draft a description.', 'info');
      return;
    }
    setGeneratingAi(true);
    try {
      const selectedCat = categories.find((c) => String(c.id) === categoryId)?.name || '';
      const res = await apiFetch<{ description: string }>('/api/ai/generate-description', {
        method: 'POST',
        body: JSON.stringify({
          title,
          category: selectedCat,
          condition,
          exchangeType,
          features: aiFeatures,
          branch,
          semester,
        }),
      });
      setDescription(res.description);
      onToast('StackMate AI drafted your description! Feel free to edit it.', 'success');
    } catch (err: any) {
      onToast(err.message || 'Could not generate description.', 'error');
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleSuggestFairPrice = async () => {
    if (title.trim().length < 2) {
      onToast('Enter an item title first so Fair Price AI can benchmark it.', 'info');
      return;
    }
    if (exchangeType !== 'SELL' && exchangeType !== 'RENT') {
      return;
    }
    setPricingAi(true);
    try {
      const selectedCat = categories.find((c) => String(c.id) === categoryId)?.name || '';
      const res = await apiFetch<{ suggestion: FairPriceSuggestion }>('/api/ai/fair-price', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          categoryId: Number(categoryId) || undefined,
          category: selectedCat,
          condition,
          exchangeType,
          rentalDuration,
          description: description.trim() || aiFeatures.trim(),
          branch,
        }),
      });
      setFairPrice(res.suggestion);
      if (exchangeType === 'RENT') {
        setRentalPrice(String(res.suggestion.suggestedPrice));
      } else {
        setPrice(String(res.suggestion.suggestedPrice));
      }
      onToast(
        `Fair Price AI suggested ${formatINR(res.suggestion.suggestedPrice)} — edit freely anytime!`,
        'success'
      );
    } catch (err: any) {
      onToast(err.message || 'Could not calculate fair price.', 'error');
    } finally {
      setPricingAi(false);
    }
  };

  const applySuggestedAmount = (amount: number) => {
    if (exchangeType === 'RENT') {
      setRentalPrice(String(amount));
    } else {
      setPrice(String(amount));
    }
    onToast(`Applied ${formatINR(amount)} to your listing price.`, 'info');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const fail = (msg: string) => {
      setFormError(msg);
      onToast(msg, 'error');
    };

    if (title.trim().length < 3) {
      fail('Item title must be at least 3 characters.');
      return;
    }
    if (!categoryId) {
      fail('Please choose a category for this resource.');
      return;
    }
    if (description.trim().length < 10) {
      fail('Description must be at least 10 characters.');
      return;
    }

    const numericPrice = Number(price);
    const numericRentalPrice = Number(rentalPrice);
    const numericQty = Number(quantity);

    if (exchangeType === 'SELL') {
      if (price.trim() === '' || !Number.isFinite(numericPrice) || numericPrice <= 0) {
        fail('Please enter a valid selling price greater than ₹0.');
        return;
      }
    }
    if (exchangeType === 'RENT') {
      if (
        rentalPrice.trim() === '' ||
        !Number.isFinite(numericRentalPrice) ||
        numericRentalPrice <= 0
      ) {
        fail('Please enter a valid rental price greater than ₹0.');
        return;
      }
      if (!rentalDuration.trim()) {
        fail('Please enter a rental duration (e.g., per week).');
        return;
      }
    }
    if (exchangeType === 'BUY') {
      if (price.trim() !== '' && (!Number.isFinite(numericPrice) || numericPrice < 0)) {
        fail('Target budget cannot be negative.');
        return;
      }
    }
    if (!Number.isInteger(numericQty) || numericQty < 1 || numericQty > 99) {
      fail('Quantity must be a whole number between 1 and 99.');
      return;
    }
    if (!exchangeLocation.trim()) {
      fail('Please enter a preferred campus exchange location.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        categoryId: Number(categoryId),
        subcategory: subcategory.trim(),
        exchangeType,
        price:
          exchangeType === 'SELL' || exchangeType === 'BUY'
            ? Math.max(0, Math.round(numericPrice || 0))
            : 0,
        rentalPrice:
          exchangeType === 'RENT' ? Math.max(0, Math.round(numericRentalPrice || 0)) : 0,
        rentalDuration:
          exchangeType === 'RENT' || exchangeType === 'BORROW' ? rentalDuration.trim() : '',
        condition,
        quantity: numericQty,
        branch: branch.trim(),
        semester: semester ? Number(semester) : null,
        exchangeLocation: exchangeLocation.trim(),
        instructions: instructions.trim(),
        images,
      };

      if (mode === 'edit' && listingId) {
        await apiFetch(`/api/listings/${listingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        onToast('Listing updated successfully!', 'success');
        onNavigate({ screen: 'listing-details', listingId });
      } else {
        const res = await apiFetch<{ listing: Listing }>('/api/listings', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('Your resource is now live on Student Stack!', 'success');
        onRefreshSummary();
        onNavigate({ screen: 'listing-details', listingId: res.listing.id });
      }
    } catch (err: any) {
      onToast(err.message || 'Could not save listing.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="nb-card p-8 text-center font-bold">Loading listing editor...</div>;
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="nb-btn bg-white px-4 py-2 text-sm inline-flex items-center gap-2 min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl">
          {mode === 'edit' ? 'Edit Resource Listing' : 'List a Campus Resource'}
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="nb-card-lg bg-white p-6 sm:p-8 space-y-6">
        {formError && (
          <div className="p-3.5 rounded-xl bg-[#FF438F] text-white border-2 border-[#151515] text-xs font-extrabold">
            {formError}
          </div>
        )}
        {/* Exchange Mode Selector */}
        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wide mb-2">
            Exchange Mode *
          </label>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {EXCHANGE_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setExchangeType(opt)}
                className={`py-2.5 px-2 rounded-xl text-xs font-extrabold border-2 border-[#151515] min-h-[44px] transition-all ${
                  exchangeType === opt
                    ? 'bg-[#FFE500] shadow-[3px_3px_0px_#151515]'
                    : 'bg-[#FAF7EF] hover:bg-white'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>

        {/* Title & Category */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-extrabold uppercase mb-1.5">Item Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Casio fx-991EX Scientific Calculator"
              required
              className="nb-input w-full px-4 py-3 text-sm font-semibold min-h-[48px]"
            />
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase mb-1.5">Category *</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              required
              className="nb-input w-full px-3.5 py-3 text-sm font-semibold min-h-[48px]"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase mb-1.5">Subcategory</label>
            <input
              type="text"
              value={subcategory}
              onChange={(e) => setSubcategory(e.target.value)}
              placeholder="e.g., Microcontroller Kit, Lab Coat"
              className="nb-input w-full px-3.5 py-3 text-sm font-semibold min-h-[48px]"
            />
          </div>
        </div>

        {/* StackMate AI Description Generator */}
        <div className="p-4 rounded-2xl bg-[#FAF7EF] border-2 border-[#151515] space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="font-display font-extrabold text-sm flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#8954F6]" />
                StackMate AI Description Generator
              </div>
              <p className="text-xs text-[#55524B]">
                Add optional highlights (accessories, condition notes) and let StackMate write a crisp description.
              </p>
            </div>
            <button
              type="button"
              disabled={generatingAi}
              onClick={handleGenerateDescription}
              className="nb-btn bg-[#8954F6] text-white px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px] whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FFE500]" />
              {generatingAi ? 'Generating...' : 'Generate Description'}
            </button>
          </div>
          <input
            type="text"
            value={aiFeatures}
            onChange={(e) => setAiFeatures(e.target.value)}
            placeholder="Optional key features: e.g., includes slide cover, fresh battery, used for 1 semester"
            className="nb-input w-full px-3.5 py-2 text-xs font-medium"
          />
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1">Description *</label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              placeholder="Describe the item's working condition, included accessories, and why it's useful for classmates..."
              className="nb-input w-full p-3.5 text-sm font-medium"
            />
          </div>
        </div>

        {/* Fair Price AI Assistant (for SELL and RENT) */}
        {(exchangeType === 'SELL' || exchangeType === 'RENT') && (
          <div className="p-4 sm:p-5 rounded-2xl bg-[#FFE500]/35 border-2 border-[#151515] shadow-[4px_4px_0px_#151515] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="font-display font-extrabold text-sm sm:text-base flex items-center gap-1.5 text-[#151515]">
                  <BadgeIndianRupee className="w-4 h-4 text-[#151515]" />
                  Fair Price AI
                  <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md bg-[#151515] text-[#FFE500]">
                    {exchangeType === 'RENT' ? 'Rental Rate' : 'Resale Value'}
                  </span>
                </div>
                <p className="text-xs font-medium text-[#2C2A25] mt-0.5">
                  Get a student-fair price estimate from item name, condition, category &amp; live campus comparables. You can edit the price anytime.
                </p>
              </div>
              <button
                type="button"
                disabled={pricingAi}
                onClick={handleSuggestFairPrice}
                className="nb-btn bg-[#FFE500] text-[#151515] px-4 py-2.5 text-xs inline-flex items-center justify-center gap-1.5 min-h-[42px] whitespace-nowrap shrink-0"
              >
                {pricingAi ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {pricingAi ? 'Calculating...' : fairPrice ? 'Recalculate Fair Price' : 'Suggest Fair Price'}
              </button>
            </div>

            {fairPrice && (
              <div className="p-4 rounded-xl bg-white border-2 border-[#151515] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#55524B]">
                      Recommended Fair Price ({fairPrice.unitLabel})
                    </div>
                    <div className="flex items-baseline gap-2.5 mt-0.5">
                      <span className="font-mono font-extrabold text-2xl text-[#151515] tabular-nums">
                        {formatINR(fairPrice.suggestedPrice)}
                      </span>
                      <span className="text-xs font-mono font-bold text-[#55524B]">
                        Fair range: {formatINR(fairPrice.minPrice)} – {formatINR(fairPrice.maxPrice)}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-extrabold px-2.5 py-1 rounded-lg border-2 border-[#151515] bg-[#36DDA5] text-[#151515]">
                      {fairPrice.confidence} Confidence
                    </span>
                    <span className="text-[11px] font-extrabold px-2.5 py-1 rounded-lg border-2 border-[#151515] bg-[#FAF7EF] text-[#151515]">
                      {fairPrice.source === 'gemini-ai' ? 'Gemini AI' : 'Campus Benchmark'}
                      {fairPrice.comparableCount > 0 ? ` · ${fairPrice.comparableCount} comps` : ''}
                    </span>
                  </div>
                </div>

                <p className="text-xs font-semibold text-[#2C2A25] leading-relaxed">
                  {fairPrice.reasoning}
                </p>

                {fairPrice.fallbackReason && (
                  <p className="text-[11px] font-semibold text-[#55524B] bg-[#FAF7EF] border border-[#151515]/25 rounded-lg px-2.5 py-1.5">
                    Note: {fairPrice.fallbackReason}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => applySuggestedAmount(fairPrice.minPrice)}
                    className="px-3 py-1.5 rounded-lg border-2 border-[#151515] bg-[#FAF7EF] hover:bg-[#36DDA5]/40 text-xs font-extrabold font-mono min-h-[36px]"
                  >
                    Quick Sale: {formatINR(fairPrice.minPrice)}
                  </button>
                  <button
                    type="button"
                    onClick={() => applySuggestedAmount(fairPrice.suggestedPrice)}
                    className="px-3 py-1.5 rounded-lg border-2 border-[#151515] bg-[#FFE500] text-[#151515] text-xs font-extrabold font-mono inline-flex items-center gap-1 min-h-[36px]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Use Fair: {formatINR(fairPrice.suggestedPrice)}
                  </button>
                  <button
                    type="button"
                    onClick={() => applySuggestedAmount(fairPrice.maxPrice)}
                    className="px-3 py-1.5 rounded-lg border-2 border-[#151515] bg-[#FAF7EF] hover:bg-[#20C5DC]/30 text-xs font-extrabold font-mono min-h-[36px]"
                  >
                    Top Value: {formatINR(fairPrice.maxPrice)}
                  </button>
                </div>

                {fairPrice.tips.length > 0 && (
                  <ul className="text-[11px] font-medium text-[#55524B] space-y-1 pt-1 border-t border-[#151515]/15">
                    {fairPrice.tips.map((tip, idx) => (
                      <li key={idx}>• {tip}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {/* Price / Rental / Condition / Qty */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {(exchangeType === 'SELL' || exchangeType === 'BUY') && (
            <div>
              <label className="block text-xs font-extrabold uppercase mb-1.5">
                {exchangeType === 'BUY' ? 'Target Budget (₹)' : 'Selling Price (₹) *'}
              </label>
              <input
                type="number"
                min={exchangeType === 'SELL' ? 1 : 0}
                step="1"
                required={exchangeType === 'SELL'}
                value={price}
                onChange={(e) => {
                  setPrice(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder={exchangeType === 'SELL' ? 'e.g., 450' : 'e.g., 500'}
                className="nb-input w-full px-3.5 py-3 text-sm font-mono font-bold"
              />
            </div>
          )}

          {exchangeType === 'RENT' && (
            <div>
              <label className="block text-xs font-extrabold uppercase mb-1.5">
                Rental Price (₹) *
              </label>
              <input
                type="number"
                min={1}
                step="1"
                required
                value={rentalPrice}
                onChange={(e) => {
                  setRentalPrice(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="e.g., 100"
                className="nb-input w-full px-3.5 py-3 text-sm font-mono font-bold"
              />
            </div>
          )}

          {(exchangeType === 'RENT' || exchangeType === 'BORROW') && (
            <div>
              <label className="block text-xs font-extrabold uppercase mb-1.5">
                Rental / Borrow Duration
              </label>
              <input
                type="text"
                value={rentalDuration}
                onChange={(e) => setRentalDuration(e.target.value)}
                placeholder="e.g., per week, 2 weeks"
                className="nb-input w-full px-3.5 py-3 text-sm font-semibold"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-extrabold uppercase mb-1.5">Condition *</label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as ItemCondition)}
              className="nb-input w-full px-3.5 py-3 text-sm font-semibold"
            >
              {CONDITION_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase mb-1.5">Quantity *</label>
            <input
              type="number"
              min={1}
              max={99}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="nb-input w-full px-3.5 py-3 text-sm font-mono font-bold"
            />
          </div>
        </div>

        {/* Academic Details & Campus Location */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1.5">Branch</label>
            <input
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="ECE, CSE, EEE, Mech..."
              className="nb-input w-full px-3.5 py-3 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1.5">Semester</label>
            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="nb-input w-full px-3.5 py-3 text-sm font-semibold"
            >
              <option value="">Any</option>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>
                  Semester {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1.5">
              Preferred Campus Location *
            </label>
            <input
              type="text"
              value={exchangeLocation}
              onChange={(e) => setExchangeLocation(e.target.value)}
              required
              placeholder="Central Library Steps"
              className="nb-input w-full px-3.5 py-3 text-sm font-semibold"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase mb-1.5">
            Additional Handover Instructions
          </label>
          <input
            type="text"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="e.g., Available after 1 PM near ECE Atrium; bring college ID"
            className="nb-input w-full px-3.5 py-3 text-sm font-medium"
          />
        </div>

        {/* Multi-Photo Upload */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5">
              <ImagePlus className="w-4 h-4" />
              Photos ({images.length}/5 · JPEG/PNG/WebP up to 5MB)
            </label>
            <label className="nb-btn bg-[#36DDA5] text-[#151515] px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer min-h-[40px]">
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'Uploading...' : 'Upload Photos'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={uploading}
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
          </div>

          {images.length > 0 && (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
              {images.map((url, idx) => (
                <div
                  key={`${url}-${idx}`}
                  className="relative aspect-square rounded-xl overflow-hidden border-2 border-[#151515]"
                >
                  <SafeImage src={url} alt={`Upload ${idx + 1}`} />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="absolute top-1.5 right-1.5 w-7 h-7 rounded-lg bg-[#FF438F] text-white border border-[#151515] flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-2 flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={saving || uploading}
            className="nb-btn flex-1 bg-[#FFE500] text-[#151515] py-3.5 text-base min-h-[50px]"
          >
            {saving
              ? 'Saving...'
              : mode === 'edit'
              ? 'Save Changes'
              : 'Publish Resource to Campus'}
          </button>
        </div>
      </form>
    </div>
  );
};
