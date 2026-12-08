import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Bell,
  Check,
  CheckCheck,
  Database,
  Edit3,
  History,
  Lock,
  LogOut,
  MapPin,
  Package,
  RefreshCw,
  Shield,
  Smartphone,
  Star,
  Tag,
  Trash2,
  Upload,
  Wallet,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { Listing, NavigationTarget, NotificationItem, ScreenName, User } from '../types';
import { apiFetch, formatRelativeDate, uploadImages } from '../lib/api';
import { validateUpiIdFormat } from '../lib/localDb';
import { EmptyState, ListingCard, PWAInstallButton, SafeImage } from '../components/BrandUI';
import { useOnlineStatus } from '../hooks/usePWAInstall';

// =====================================
// SCREEN 14: USER PROFILE
// =====================================
export const UserProfileScreen: React.FC<{
  profileId: number;
  currentUser: User;
  onUserUpdated?: (user: User) => void;
  onNavigate: (target: NavigationTarget) => void;
  onToggleSave: (listingId: number) => Promise<boolean>;
  onToast?: (text: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ profileId, currentUser, onUserUpdated, onNavigate, onToggleSave, onToast }) => {
  const [data, setData] = useState<{
    profile: {
      id: number;
      email: string;
      fullName: string;
      avatarUrl: string;
      branch: string;
      academicYear: string;
      semester: number;
      bio: string;
      preferredLocation: string;
      upiId?: string;
      verifiedEmail: boolean;
      role: string;
      createdAt: string;
      completedExchanges: number;
      averageRating: number | null;
      reviewCount: number;
      soldCount?: number;
      pendingRequestsCount?: number;
    };
    activeListings: Listing[];
    soldListings?: Listing[];
    reviews: Array<{
      id: number;
      rating: number;
      comment: string;
      reviewer_name: string;
      reviewer_branch: string;
      listing_title: string;
      created_at: string;
    }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [editingUpi, setEditingUpi] = useState(false);
  const [upiInput, setUpiInput] = useState('');
  const [upiError, setUpiError] = useState('');
  const [savingUpi, setSavingUpi] = useState(false);

  useEffect(() => {
    setLoading(true);
    setEditingUpi(false);
    setUpiError('');
    apiFetch<any>(`/api/profiles/${profileId}`)
      .then((res) => {
        setData(res);
        setUpiInput(res?.profile?.upiId || '');
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [profileId]);

  const handleSaveUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateUpiIdFormat(upiInput);
    if (!check.valid) {
      setUpiError(check.error || 'Invalid UPI ID format.');
      return;
    }
    setUpiError('');
    setSavingUpi(true);
    try {
      const res = await apiFetch<{ user: User }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ upiId: check.normalized }),
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              profile: { ...prev.profile, upiId: res.user.upiId || '' },
            }
          : prev
      );
      setUpiInput(res.user.upiId || '');
      setEditingUpi(false);
      onUserUpdated?.(res.user);
      onToast?.(
        res.user.upiId ? 'UPI ID saved to your profile.' : 'UPI ID removed from your profile.',
        'success'
      );
    } catch (err: any) {
      const msg = err.message || 'Could not save UPI ID.';
      setUpiError(msg);
      onToast?.(msg, 'error');
    } finally {
      setSavingUpi(false);
    }
  };

  const handleClearUpi = async () => {
    setSavingUpi(true);
    setUpiError('');
    try {
      const res = await apiFetch<{ user: User }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ upiId: '' }),
      });
      setData((prev) =>
        prev ? { ...prev, profile: { ...prev.profile, upiId: '' } } : prev
      );
      setUpiInput('');
      setEditingUpi(false);
      onUserUpdated?.(res.user);
      onToast?.('UPI ID removed from your profile.', 'info');
    } catch (err: any) {
      onToast?.(err.message || 'Could not remove UPI ID.', 'error');
    } finally {
      setSavingUpi(false);
    }
  };

  if (loading) {
    return <div className="nb-card p-8 text-center font-bold">Loading student profile...</div>;
  }
  if (!data) {
    return <EmptyState title="Profile not found" description="This user profile could not be loaded." />;
  }

  const { profile, activeListings, soldListings = [], reviews } = data;
  const isMe = profile.id === currentUser.id;

  return (
    <div className="space-y-6">
      <div className="nb-card-lg bg-[#FFE500] p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-3xl bg-[#8954F6] text-white border-[3px] border-[#151515] shadow-[4px_4px_0px_#151515] overflow-hidden flex items-center justify-center font-display font-extrabold text-3xl shrink-0">
            {profile.avatarUrl ? (
              <SafeImage src={profile.avatarUrl} alt={profile.fullName} />
            ) : (
              profile.fullName.charAt(0).toUpperCase()
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl">{profile.fullName}</h1>
              {profile.verifiedEmail && (
                <span className="inline-flex items-center gap-1 text-xs font-extrabold bg-[#36DDA5] text-[#151515] border-2 border-[#151515] px-2.5 py-0.5 rounded-xl">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  Verified RV Email
                </span>
              )}
            </div>
            <p className="text-sm font-bold text-[#151515]/80 mt-1">
              {profile.branch} · {profile.academicYear} · Semester {profile.semester}
            </p>
            <p className="text-xs font-semibold text-[#151515]/75 mt-1 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              Preferred Handover: {profile.preferredLocation} · Joined {formatRelativeDate(profile.createdAt)}
            </p>
          </div>
        </div>

        {isMe && (
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'edit-profile' })}
            className="nb-btn bg-white px-5 py-3 text-sm inline-flex items-center gap-2 min-h-[46px] self-start md:self-center"
          >
            <Edit3 className="w-4 h-4" />
            Edit Profile
          </button>
        )}
      </div>

      {profile.bio && (
        <div className="nb-card p-5 text-sm font-medium text-[#2C2A25]">{profile.bio}</div>
      )}

      {/* Profile Metrics */}
      <div className="grid grid-cols-3 gap-4">
        <div className="nb-card bg-white p-4 text-center">
          <div className="font-mono font-bold text-2xl tabular-nums">{activeListings.length}</div>
          <div className="text-xs font-bold text-[#55524B]">Active Listings</div>
        </div>
        <div className="nb-card bg-[#36DDA5] p-4 text-center">
          <div className="font-mono font-bold text-2xl tabular-nums">{profile.completedExchanges}</div>
          <div className="text-xs font-bold text-[#151515]">Completed Exchanges</div>
        </div>
        <div className="nb-card bg-[#20C5DC] p-4 text-center">
          <div className="font-mono font-bold text-2xl tabular-nums inline-flex items-center gap-1">
            <Star className="w-5 h-5 fill-[#FFE500]" />
            {profile.averageRating ?? '—'}
          </div>
          <div className="text-xs font-bold text-[#151515]">
            {profile.reviewCount} Peer Review{profile.reviewCount === 1 ? '' : 's'}
          </div>
        </div>
      </div>

      {/* Private UPI Settings & My Activity Shortcuts (Visible ONLY to Account Owner) */}
      {isMe && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Private UPI ID Card */}
          <div className="lg:col-span-7 nb-card bg-white p-5 sm:p-6 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#FFE500] border-2 border-[#151515] flex items-center justify-center shrink-0">
                  <Wallet className="w-4 h-4 text-[#151515]" />
                </div>
                <div>
                  <h2 className="font-display font-extrabold text-lg leading-tight">
                    UPI Payment ID
                  </h2>
                  <div className="inline-flex items-center gap-1 text-[11px] font-bold text-[#55524B]">
                    <Lock className="w-3 h-3" />
                    Private setting · Shown only during purchase checkout
                  </div>
                </div>
              </div>

              {!editingUpi && (
                <button
                  type="button"
                  onClick={() => {
                    setUpiInput(profile.upiId || '');
                    setUpiError('');
                    setEditingUpi(true);
                  }}
                  className="nb-btn bg-[#FFE500] text-[#151515] px-3.5 py-2 text-xs inline-flex items-center gap-1.5 min-h-[38px]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  {profile.upiId ? 'Edit UPI ID' : 'Add UPI ID'}
                </button>
              )}
            </div>

            {!editingUpi ? (
              <div className="p-3.5 rounded-xl bg-[#FAF7EF] border-2 border-[#151515] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-[#55524B]">
                    Saved Seller UPI ID
                  </div>
                  {profile.upiId ? (
                    <div className="font-mono font-bold text-base text-[#151515] mt-0.5 break-all">
                      {profile.upiId}
                    </div>
                  ) : (
                    <div className="text-sm font-semibold text-[#55524B] mt-0.5">
                      Not added yet — add your UPI ID so campus buyers can pay you via UPI apps.
                    </div>
                  )}
                </div>
                {profile.upiId && (
                  <span className="text-[11px] font-extrabold bg-[#36DDA5] text-[#151515] border-2 border-[#151515] px-2.5 py-0.5 rounded-lg">
                    Ready for UPI
                  </span>
                )}
              </div>
            ) : (
              <form onSubmit={handleSaveUpi} className="space-y-3">
                <div>
                  <label htmlFor="profile-upi-input" className="block text-xs font-extrabold uppercase mb-1">
                    Your UPI ID (VPA)
                  </label>
                  <input
                    id="profile-upi-input"
                    type="text"
                    value={upiInput}
                    onChange={(e) => {
                      setUpiInput(e.target.value);
                      if (upiError) setUpiError('');
                    }}
                    placeholder="e.g. yourname@okaxis or 9876543210@ybl"
                    autoComplete="off"
                    className="nb-input w-full px-3.5 py-2.5 text-sm font-mono font-semibold"
                  />
                  {upiError && (
                    <p className="text-xs font-bold text-[#D91663] mt-1.5" role="alert">
                      {upiError}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingUpi}
                    className="nb-btn bg-[#36DDA5] text-[#151515] px-4 py-2 text-xs inline-flex items-center gap-1.5 min-h-[40px]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {savingUpi ? 'Saving...' : 'Save UPI ID'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingUpi(false);
                      setUpiInput(profile.upiId || '');
                      setUpiError('');
                    }}
                    className="nb-btn bg-white text-[#151515] px-3.5 py-2 text-xs min-h-[40px]"
                  >
                    Cancel
                  </button>
                  {profile.upiId && (
                    <button
                      type="button"
                      disabled={savingUpi}
                      onClick={handleClearUpi}
                      className="nb-btn bg-[#FF438F] text-white px-3.5 py-2 text-xs inline-flex items-center gap-1 min-h-[40px] ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </form>
            )}

            <p className="text-[11px] font-medium text-[#55524B] leading-relaxed">
              Shown only to buyers inside the &ldquo;Buy Now&rdquo; flow for your active priced items.
              Student Stack <strong>never</strong> asks for or stores UPI PINs, bank passwords, or card details.
            </p>
          </div>

          {/* Quick Activity Overview Card */}
          <div className="lg:col-span-5 nb-card bg-[#FAF7EF] p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-display font-extrabold text-lg">My Campus Activity</h2>
              <p className="text-xs font-semibold text-[#55524B] mt-0.5">
                Jump straight to your listings, sold items, and purchase/exchange history.
              </p>
              <div className="grid grid-cols-2 gap-2.5 mt-3.5">
                <button
                  type="button"
                  onClick={() => onNavigate({ screen: 'my-listings' })}
                  className="p-3 rounded-xl bg-white border-2 border-[#151515] hover:bg-[#FFE500]/40 text-left transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <Package className="w-4 h-4 text-[#151515]" />
                    <span className="font-mono font-bold text-lg tabular-nums">{activeListings.length}</span>
                  </div>
                  <div className="text-xs font-extrabold mt-1">Manage Listings</div>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate({ screen: 'my-listings' })}
                  className="p-3 rounded-xl bg-white border-2 border-[#151515] hover:bg-[#36DDA5]/40 text-left transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <Tag className="w-4 h-4 text-[#151515]" />
                    <span className="font-mono font-bold text-lg tabular-nums">{profile.soldCount ?? soldListings.length}</span>
                  </div>
                  <div className="text-xs font-extrabold mt-1">Sold &amp; Handed Over</div>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate({ screen: 'history' })}
              className="nb-btn w-full bg-[#20C5DC] text-[#151515] py-2.5 px-4 text-xs inline-flex items-center justify-center gap-2 min-h-[42px]"
            >
              <History className="w-4 h-4" />
              Open My Activity &amp; History
            </button>
          </div>
        </div>
      )}

      {/* Active Listings */}
      <section className="space-y-4">
        <h2 className="font-display font-extrabold text-2xl">Active Campus Listings</h2>
        {activeListings.length === 0 ? (
          <div className="nb-card p-6 text-sm font-semibold text-[#55524B]">
            No active listings from this member right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {activeListings.map((item) => (
              <ListingCard
                key={item.id}
                listing={item}
                onOpen={(id) => onNavigate({ screen: 'listing-details', listingId: id })}
                onToggleSave={onToggleSave}
              />
            ))}
          </div>
        )}
      </section>

      {/* Sold Items (Owner View on Profile) */}
      {isMe && soldListings.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-extrabold text-2xl">Sold &amp; Completed Items ({soldListings.length})</h2>
            <button
              type="button"
              onClick={() => onNavigate({ screen: 'my-listings' })}
              className="text-xs font-extrabold underline"
            >
              Manage in My Listings
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {soldListings.slice(0, 3).map((item) => (
              <ListingCard
                key={item.id}
                listing={item}
                onOpen={(id) => onNavigate({ screen: 'listing-details', listingId: id })}
              />
            ))}
          </div>
        </section>
      )}

      {/* Reviews */}
      <section className="space-y-4">
        <h2 className="font-display font-extrabold text-2xl">Ratings & Reviews</h2>
        {reviews.length === 0 ? (
          <div className="nb-card p-6 text-sm font-semibold text-[#55524B]">
            No reviews yet. Reviews appear automatically after completed exchanges.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reviews.map((rev) => (
              <div key={rev.id} className="nb-card p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-display font-extrabold text-sm">{rev.reviewer_name}</span>
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-bold bg-[#FFE500] border border-[#151515] px-2 py-0.5 rounded-lg">
                    <Star className="w-3.5 h-3.5 fill-[#151515]" />
                    {rev.rating}/5
                  </span>
                </div>
                <p className="text-sm font-medium text-[#2C2A25]">&ldquo;{rev.comment}&rdquo;</p>
                <p className="text-xs text-[#55524B] font-semibold">
                  {rev.listing_title} · {formatRelativeDate(rev.created_at)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
      {/* Discreet bottom-right Database Explorer entry (Profile page only) */}
      <div className="flex justify-end pt-4 pb-20 lg:pb-16">
        <button
          type="button"
          onClick={() => onNavigate({ screen: 'database-explorer' })}
          title="Database Explorer"
          aria-label="Open Database Explorer"
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[#55524B]/60 hover:text-[#151515] hover:bg-[#151515]/8 border border-transparent hover:border-[#151515]/20 transition-colors"
        >
          <Database className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

// =====================================
// SCREEN 15: EDIT PROFILE
// =====================================
export const EditProfileScreen: React.FC<{
  user: User;
  onUserUpdated: (user: User) => void;
  onBack: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ user, onUserUpdated, onBack, onToast }) => {
  const [fullName, setFullName] = useState(user.fullName);
  const [branch, setBranch] = useState(user.branch);
  const [academicYear, setAcademicYear] = useState(user.academicYear);
  const [semester, setSemester] = useState(String(user.semester));
  const [bio, setBio] = useState(user.bio);
  const [preferredLocation, setPreferredLocation] = useState(user.preferredLocation);
  const [upiId, setUpiId] = useState(user.upiId || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [saving, setSaving] = useState(false);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    try {
      const urls = await uploadImages([files[0]]);
      setAvatarUrl(urls[0]);
      onToast('Profile photo uploaded!', 'success');
    } catch (err: any) {
      onToast(err.message || 'Upload failed.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const upiCheck = validateUpiIdFormat(upiId);
    if (!upiCheck.valid) {
      onToast(upiCheck.error || 'Please enter a valid UPI ID format.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ user: User }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          branch,
          academicYear,
          semester: Number(semester),
          bio,
          preferredLocation,
          upiId: upiCheck.normalized,
          avatarUrl,
        }),
      });
      onUserUpdated(res.user);
      onToast('Profile updated!', 'success');
      onBack();
    } catch (err: any) {
      onToast(err.message || 'Could not update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="font-display font-extrabold text-3xl">Edit Profile</h1>
      <form onSubmit={handleSubmit} className="nb-card-lg p-6 sm:p-8 space-y-5 bg-white">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[#8954F6] text-white border-2 border-[#151515] overflow-hidden flex items-center justify-center font-display font-extrabold text-2xl shrink-0">
            {avatarUrl ? <SafeImage src={avatarUrl} alt={fullName} /> : fullName.charAt(0)}
          </div>
          <label className="nb-btn bg-[#FFE500] px-4 py-2 text-xs inline-flex items-center gap-2 cursor-pointer min-h-[42px]">
            <Upload className="w-4 h-4" />
            Change Profile Photo
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleAvatarUpload} className="hidden" />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-extrabold uppercase mb-1">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="nb-input w-full px-3.5 py-2.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1">Branch / Department</label>
            <input
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              required
              className="nb-input w-full px-3.5 py-2.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1">Academic Year</label>
            <select
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="nb-input w-full px-3.5 py-2.5 text-sm font-semibold"
            >
              {['1st Year', '2nd Year', '3rd Year', '4th Year', 'PG', 'Faculty'].map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1">Semester</label>
            <select
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
              className="nb-input w-full px-3.5 py-2.5 text-sm font-semibold"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                <option key={s} value={s}>
                  Semester {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1">Preferred Handover Spot</label>
            <input
              type="text"
              value={preferredLocation}
              onChange={(e) => setPreferredLocation(e.target.value)}
              className="nb-input w-full px-3.5 py-2.5 text-sm font-semibold"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-extrabold uppercase mb-1">
              UPI ID (Optional · Private Seller Setting)
            </label>
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g. yourname@okaxis or 9876543210@ybl"
              autoComplete="off"
              className="nb-input w-full px-3.5 py-2.5 text-sm font-mono font-semibold"
            />
            <p className="text-[11px] font-medium text-[#55524B] mt-1">
              Optional private payment handle. Never enter a UPI PIN or bank password.
            </p>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-extrabold uppercase mb-1">Bio</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="nb-input w-full p-3 text-sm"
            />
          </div>
        </div>

        <div className="flex gap-3">
          <button type="button" onClick={onBack} className="nb-btn bg-white px-5 py-3 text-sm min-h-[46px]">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="nb-btn flex-1 bg-[#36DDA5] py-3 text-sm min-h-[46px]">
            {saving ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </div>
      </form>
    </div>
  );
};

// =====================================
// SCREEN 16: NOTIFICATIONS
// =====================================
export const NotificationsScreen: React.FC<{
  onNavigate: (target: NavigationTarget) => void;
  onRefreshSummary: () => void;
}> = ({ onNavigate, onRefreshSummary }) => {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationItem[] }>('/api/notifications');
      setItems(res.notifications);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const markRead = async (item: NotificationItem) => {
    if (!item.is_read) {
      await apiFetch(`/api/notifications/${item.id}/read`, { method: 'PATCH' });
      setItems((prev) => prev.map((n) => (n.id === item.id ? { ...n, is_read: 1 } : n)));
      onRefreshSummary();
    }
    if (item.link_screen) {
      const target: NavigationTarget = { screen: item.link_screen as ScreenName };
      if (item.link_screen === 'messages' && item.link_id) target.conversationId = item.link_id;
      if (item.link_screen === 'profile' && item.link_id) target.profileId = item.link_id;
      onNavigate(target);
    }
  };

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    onRefreshSummary();
  };

  return (
    <div className="space-y-6">
      <div className="nb-card bg-[#FFE500] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-3xl flex items-center gap-2.5">
            <Bell className="w-7 h-7" />
            Notifications
          </h1>
          <p className="text-sm font-semibold text-[#151515]/80 mt-0.5">
            Stay updated on requests, messages, return reminders, and completed exchanges.
          </p>
        </div>
        <button
          type="button"
          onClick={markAllRead}
          className="nb-btn bg-white px-4 py-2.5 text-xs inline-flex items-center gap-1.5 min-h-[42px]"
        >
          <CheckCheck className="w-4 h-4" />
          Mark All Read
        </button>
      </div>

      {loading ? (
        <div className="nb-card p-6 text-center font-bold">Loading notifications...</div>
      ) : items.length === 0 ? (
        <EmptyState
          title="All caught up!"
          description="You have no campus notifications yet."
          accent="#36DDA5"
        />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => markRead(n)}
              className={`nb-card-interactive w-full p-4 text-left flex items-start justify-between gap-4 ${
                n.is_read ? 'bg-white' : 'bg-[#FFE500]/35'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-display font-extrabold text-base">{n.title}</span>
                  {!n.is_read && (
                    <span className="text-[10px] font-extrabold bg-[#FF438F] text-white border border-[#151515] px-2 py-0.5 rounded-md">
                      NEW
                    </span>
                  )}
                </div>
                <p className="text-sm font-medium text-[#2C2A25]">{n.body}</p>
                <p className="text-xs font-mono text-[#55524B]">{formatRelativeDate(n.created_at)}</p>
              </div>
              <span className="text-xs font-extrabold underline shrink-0">Open</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// =====================================
// SCREEN 24: SETTINGS
// =====================================
export const SettingsScreen: React.FC<{
  user: User;
  onNavigate: (target: NavigationTarget) => void;
  onLogout: () => void;
}> = ({ user, onNavigate, onLogout }) => {
  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="nb-card bg-[#8954F6] text-white p-6">
        <h1 className="font-display font-extrabold text-3xl">App Settings</h1>
        <p className="text-sm font-semibold text-white/90 mt-1">
          Account details, Android installation, and project documentation.
        </p>
      </div>

      <div className="nb-card p-6 space-y-4">
        <h2 className="font-display font-extrabold text-xl flex items-center gap-2">
          <Smartphone className="w-5 h-5 text-[#8954F6]" />
          Android App Installation
        </h2>
        <p className="text-sm text-[#3F3D36] leading-relaxed">
          Install Student Stack directly onto your Android home screen for standalone full-screen
          navigation, app icon, splash screen, and offline support. For a signed native APK via
          Capacitor, follow the build steps included in <code className="font-mono font-bold">ANDROID_BUILD.md</code>.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'offline' })}
            className="nb-btn bg-white px-4 py-2.5 text-sm min-h-[44px]"
          >
            Check Connectivity State
          </button>
        </div>
      </div>

      <div className="nb-card p-6 space-y-3">
        <h2 className="font-display font-extrabold text-xl flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#36DDA5]" />
          Signed-In Account
        </h2>
        <div className="text-sm space-y-1 font-medium">
          <div>
            <strong>Name:</strong> {user.fullName}
          </div>
          <div>
            <strong>College Email:</strong> <span className="font-mono">{user.email}</span>
          </div>
          <div>
            <strong>Role:</strong> {user.role}
          </div>
          <div>
            <strong>Department:</strong> {user.branch} ({user.academicYear})
          </div>
        </div>
        <p className="text-xs text-[#55524B] pt-2 border-t border-[#151515]/10">
          Your account, listings, requests, saved items, and messages stay saved persistently
          across sessions.
        </p>
        <div className="pt-2 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'edit-profile' })}
            className="nb-btn bg-[#FFE500] px-5 py-2.5 text-sm min-h-[44px]"
          >
            Edit Profile
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="nb-btn bg-[#FF438F] text-white px-5 py-2.5 text-sm inline-flex items-center gap-2 min-h-[44px]"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};

// =====================================
// SCREEN 25: OFFLINE / ERROR STATE
// =====================================
export const OfflineErrorScreen: React.FC<{
  errorMessage?: string;
  onRetry: () => void;
}> = ({ errorMessage, onRetry }) => {
  const isOnline = useOnlineStatus();
  return (
    <div className="max-w-lg mx-auto py-8">
      <div className="nb-card-lg bg-white p-8 text-center space-y-4">
        <div
          className={`w-16 h-16 rounded-2xl border-2 border-[#151515] shadow-[3px_3px_0px_#151515] mx-auto flex items-center justify-center ${
            isOnline ? 'bg-[#36DDA5]' : 'bg-[#FFE500] text-[#151515]'
          }`}
        >
          {isOnline ? <Wifi className="w-8 h-8" /> : <WifiOff className="w-8 h-8" />}
        </div>
        <h1 className="font-display font-extrabold text-2xl">
          {isOnline ? 'Connected · Student Stack Ready' : 'Offline Mode · Cached Access Active'}
        </h1>
        <p className="text-sm font-medium text-[#4B4840] leading-relaxed">
          {errorMessage ||
            (isOnline
              ? 'Your connection is active and your Student Stack listings, requests, and messages are up to date.'
              : 'No internet connection detected. You can still browse saved listings, manage requests, and view your messages while offline.')}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="nb-btn bg-[#FFE500] px-6 py-3 text-sm inline-flex items-center gap-2 min-h-[46px]"
        >
          <RefreshCw className="w-4 h-4" />
          Return to Dashboard
        </button>
      </div>
    </div>
  );
};
