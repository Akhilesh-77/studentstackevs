import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderPlus,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  Users,
  Layers,
  X,
} from 'lucide-react';
import type { Category, Listing, NavigationTarget, User } from '../types';
import { apiFetch, formatRelativeDate } from '../lib/api';
import { ExchangeBadge } from '../components/BrandUI';

interface AdminStats {
  totalUsers: number;
  totalListings: number;
  activeListings: number;
  completedExchanges: number;
  pendingRequests: number;
  openReports: number;
  recentActivity: Array<{
    kind: string;
    label: string;
    actor: string;
    meta: string;
    created_at: string;
  }>;
}

interface AdminReport {
  id: number;
  listing_id: number;
  listing_title: string;
  reporter_name: string;
  reporter_email: string;
  reason: string;
  details: string;
  status: string;
  admin_notes: string;
  created_at: string;
}

export const AdminDashboardScreen: React.FC<{
  user: User;
  onNavigate: (target: NavigationTarget) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ user, onNavigate, onToast }) => {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmRemove, setConfirmRemove] = useState<
    | { kind: 'listing'; id: number; title: string }
    | { kind: 'report'; reportId: number; title: string }
    | null
  >(null);
  const [removing, setRemoving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [s, r, l] = await Promise.all([
        apiFetch<AdminStats>('/api/admin/stats'),
        apiFetch<{ reports: AdminReport[] }>('/api/admin/reports'),
        apiFetch<{ listings: Listing[] }>('/api/admin/listings'),
      ]);
      setStats(s);
      setReports(r.reports);
      setListings(l.listings);
    } catch (err: any) {
      onToast(err.message || 'Administrator access denied.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user.role === 'ADMIN') load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.role]);

  if (user.role !== 'ADMIN') {
    return (
      <div className="nb-card bg-[#FF438F] text-white p-8 text-center">
        <Shield className="w-10 h-10 mx-auto mb-2" />
        <h1 className="font-display font-extrabold text-2xl">Administrator Access Required</h1>
        <p className="text-sm mt-1">
          Student accounts cannot access moderation tools. Role permissions are enforced automatically.
        </p>
      </div>
    );
  }

  const executeConfirmedRemoval = async () => {
    if (!confirmRemove) return;
    setRemoving(true);
    try {
      if (confirmRemove.kind === 'listing') {
        await apiFetch(`/api/admin/listings/${confirmRemove.id}`, { method: 'DELETE' });
        onToast(`Removed listing "${confirmRemove.title}".`, 'info');
      } else {
        await apiFetch(`/api/admin/reports/${confirmRemove.reportId}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'RESOLVED', removeListing: true }),
        });
        onToast('Listing removed & report resolved.', 'success');
      }
      setConfirmRemove(null);
      load();
    } catch (err: any) {
      onToast(err.message || 'Could not complete moderation action.', 'error');
    } finally {
      setRemoving(false);
    }
  };

  const handleReportDecision = async (reportId: number, status: string, removeListing = false) => {
    try {
      await apiFetch(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, removeListing }),
      });
      onToast(removeListing ? 'Listing removed & report resolved.' : `Report marked ${status}.`, 'success');
      load();
    } catch (err: any) {
      onToast(err.message || 'Report action failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="nb-card-lg bg-[#FFE500] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 bg-[#151515] text-[#FFE500] px-3 py-1 rounded-xl text-xs font-extrabold">
            <Shield className="w-3.5 h-3.5" />
            Verified Campus Administrator
          </div>
          <h1 className="font-display font-extrabold text-3xl mt-2">Admin Control Center</h1>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'admin-users' })}
            className="nb-btn bg-[#20C5DC] px-4 py-2.5 text-xs inline-flex items-center gap-1.5 min-h-[42px]"
          >
            <Users className="w-4 h-4" />
            Manage Users
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'admin-categories' })}
            className="nb-btn bg-[#36DDA5] px-4 py-2.5 text-xs inline-flex items-center gap-1.5 min-h-[42px]"
          >
            <Layers className="w-4 h-4" />
            Manage Categories
          </button>
        </div>
      </div>

      {loading || !stats ? (
        <div className="nb-card p-6 text-center font-bold">Loading platform statistics...</div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            {[
              { label: 'Total Users', val: stats.totalUsers, bg: 'bg-white' },
              { label: 'Total Listings', val: stats.totalListings, bg: 'bg-[#FFE500]' },
              { label: 'Active Listings', val: stats.activeListings, bg: 'bg-[#36DDA5]' },
              { label: 'Completed', val: stats.completedExchanges, bg: 'bg-[#20C5DC]' },
              { label: 'Pending Reqs', val: stats.pendingRequests, bg: 'bg-[#8954F6] text-white' },
              { label: 'Open Reports', val: stats.openReports, bg: 'bg-[#FF438F] text-white' },
            ].map((s) => (
              <div key={s.label} className={`nb-card p-4 ${s.bg}`}>
                <div className="text-xs font-extrabold opacity-85">{s.label}</div>
                <div className="font-mono font-bold text-3xl tabular-nums mt-1">{s.val}</div>
              </div>
            ))}
          </div>

          {/* Reports Queue */}
          <section className="nb-card p-6 space-y-4">
            <h2 className="font-display font-extrabold text-xl flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-[#FF438F]" />
              Reported Listings Queue ({reports.length})
            </h2>
            {reports.length === 0 ? (
              <p className="text-sm text-[#55524B] font-medium">
                No reported listings at the moment. Campus marketplace is clean!
              </p>
            ) : (
              <div className="space-y-3">
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-4 rounded-xl bg-[#FAF7EF] border-2 border-[#151515] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-extrabold text-base">{rep.listing_title}</span>
                        <span className="font-mono text-[11px] font-bold bg-white border border-[#151515] px-2 py-0.5 rounded-md">
                          {rep.status}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#FF438F]">Reason: {rep.reason}</p>
                      {rep.details && <p className="text-xs text-[#3F3D36]">{rep.details}</p>}
                      <p className="text-[11px] text-[#55524B]">
                        Reported by {rep.reporter_name} · {formatRelativeDate(rep.created_at)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReportDecision(rep.id, 'DISMISSED', false)}
                        className="nb-btn bg-white px-3 py-2 text-xs min-h-[38px]"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReportDecision(rep.id, 'RESOLVED', false)}
                        className="nb-btn bg-[#36DDA5] px-3 py-2 text-xs min-h-[38px]"
                      >
                        Mark Resolved
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmRemove({
                            kind: 'report',
                            reportId: rep.id,
                            title: rep.listing_title,
                          })
                        }
                        className="nb-btn bg-[#FF438F] text-white px-3 py-2 text-xs min-h-[38px]"
                      >
                        Remove Listing
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Listing Moderation & Platform Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 nb-card p-6 space-y-4">
              <h2 className="font-display font-extrabold text-xl">Listing Moderation ({listings.length})</h2>
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {listings.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-[#FAF7EF] border-2 border-[#151515] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <ExchangeBadge type={item.exchangeType} compact />
                        <span className="text-[11px] font-mono font-bold">{item.availabilityStatus}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate({ screen: 'listing-details', listingId: item.id })}
                        className="font-display font-bold text-sm hover:underline truncate block mt-1"
                      >
                        {item.title}
                      </button>
                      <div className="text-xs text-[#55524B] truncate">
                        by {item.ownerName} · {item.categoryName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmRemove({
                          kind: 'listing',
                          id: item.id,
                          title: item.title,
                        })
                      }
                      className="nb-btn bg-[#FF438F] text-white px-3 py-2 text-xs inline-flex items-center gap-1 shrink-0 min-h-[38px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 nb-card p-6 space-y-4">
              <h2 className="font-display font-extrabold text-xl">Platform Activity</h2>
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {stats.recentActivity.map((act, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl bg-white border-2 border-[#151515]/20 text-xs space-y-0.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold text-[#8954F6]">
                        {act.kind} · {act.meta}
                      </span>
                      <span className="font-mono text-[#55524B]">{formatRelativeDate(act.created_at)}</span>
                    </div>
                    <div className="font-bold text-[#151515]">{act.label}</div>
                    <div className="text-[#55524B]">by {act.actor}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Moderation Removal Confirmation Modal */}
      {confirmRemove && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="nb-card-lg bg-[#FAF7EF] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl flex items-center gap-2 text-[#151515]">
                <Trash2 className="w-5 h-5 text-[#FF438F]" />
                Remove Listing?
              </h2>
              <button
                type="button"
                onClick={() => setConfirmRemove(null)}
                className="p-2 rounded-xl hover:bg-black/5"
                aria-label="Close confirmation dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm font-medium text-[#2C2A25] leading-relaxed">
              Permanently remove <strong>&ldquo;{confirmRemove.title}&rdquo;</strong> from the
              marketplace{confirmRemove.kind === 'report' ? ' and mark this report resolved' : ''}?
              This action cannot be undone.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setConfirmRemove(null)}
                className="nb-btn flex-1 bg-white text-[#151515] py-2.5 text-sm min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={executeConfirmedRemoval}
                className="nb-btn flex-1 bg-[#FF438F] text-white py-2.5 text-sm min-h-[44px]"
              >
                {removing ? 'Removing...' : 'Yes, Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =====================================
// SCREEN 21: USER MANAGEMENT
// =====================================
export const AdminUsersScreen: React.FC<{
  user: User;
  onNavigate: (target: NavigationTarget) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ user, onNavigate, onToast }) => {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ users: any[] }>('/api/admin/users');
      setUsers(res.users);
    } catch (err: any) {
      onToast(err.message || 'Could not load users.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user.role === 'ADMIN') load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.role]);

  if (user.role !== 'ADMIN') return null;

  const toggleSuspend = async (targetId: number, currentSuspended: boolean) => {
    try {
      await apiFetch(`/api/admin/users/${targetId}/suspend`, {
        method: 'PATCH',
        body: JSON.stringify({ suspended: !currentSuspended }),
      });
      onToast(!currentSuspended ? 'Account suspended & sessions revoked.' : 'Account reactivated.', 'success');
      load();
    } catch (err: any) {
      onToast(err.message || 'Action failed.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="nb-card bg-[#20C5DC] p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-3xl">User Management</h1>
          <p className="text-sm font-semibold text-[#151515]/85">
            Inspect campus accounts and suspend or reactivate student access.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ screen: 'admin' })}
          className="nb-btn bg-white px-4 py-2 text-xs min-h-[40px]"
        >
          Back to Admin
        </button>
      </div>

      {loading ? (
        <div className="nb-card p-6 text-center font-bold">Loading users...</div>
      ) : (
        <div className="space-y-3">
          {users.map((u) => (
            <div
              key={u.id}
              className="nb-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-display font-extrabold text-lg">{u.full_name}</span>
                  <span
                    className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg border-2 border-[#151515] ${
                      u.role === 'ADMIN' ? 'bg-[#FFE500]' : 'bg-[#36DDA5]'
                    }`}
                  >
                    {u.role}
                  </span>
                  {Boolean(u.is_suspended) && (
                    <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg bg-[#FF438F] text-white border-2 border-[#151515]">
                      SUSPENDED
                    </span>
                  )}
                </div>
                <div className="font-mono text-xs text-[#55524B] mt-0.5">{u.email}</div>
                <div className="text-xs font-semibold text-[#2C2A25] mt-1">
                  {u.branch} · {u.listings_count} listings · {u.completed_count} completed exchanges
                </div>
              </div>

              {u.role !== 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => toggleSuspend(u.id, Boolean(u.is_suspended))}
                  className={`nb-btn px-4 py-2.5 text-xs inline-flex items-center gap-1.5 min-h-[42px] shrink-0 ${
                    u.is_suspended ? 'bg-[#36DDA5]' : 'bg-[#FF438F] text-white'
                  }`}
                >
                  {u.is_suspended ? (
                    <>
                      <UserCheck className="w-4 h-4" /> Reactivate Account
                    </>
                  ) : (
                    <>
                      <UserX className="w-4 h-4" /> Suspend Account
                    </>
                  )}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// =====================================
// SCREEN 22: CATEGORY MANAGEMENT
// =====================================
export const AdminCategoriesScreen: React.FC<{
  user: User;
  onNavigate: (target: NavigationTarget) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}> = ({ user, onNavigate, onToast }) => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#FFE500');
  const [isElectronic, setIsElectronic] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    const res = await apiFetch<{ categories: Category[] }>('/api/categories');
    setCategories(res.categories);
  };

  useEffect(() => {
    if (user.role === 'ADMIN') load();
  }, [user.role]);

  if (user.role !== 'ADMIN') return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiFetch('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name, description, color, isElectronic }),
      });
      setName('');
      setDescription('');
      onToast('Category created!', 'success');
      load();
    } catch (err: any) {
      onToast(err.message || 'Could not create category.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const confirmDeleteCategory = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/admin/categories/${deleteTarget.id}`, { method: 'DELETE' });
      onToast(`Category "${deleteTarget.name}" deleted.`, 'info');
      setDeleteTarget(null);
      load();
    } catch (err: any) {
      onToast(err.message || 'Cannot delete category.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="nb-card bg-[#36DDA5] p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-3xl">Category Management</h1>
          <p className="text-sm font-semibold text-[#151515]/85">
            Add or organize academic resource categories and mark electronic gear for SDG 12 tracking.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate({ screen: 'admin' })}
          className="nb-btn bg-white px-4 py-2 text-xs min-h-[40px]"
        >
          Back to Admin
        </button>
      </div>

      <form onSubmit={handleCreate} className="nb-card p-6 space-y-4">
        <h2 className="font-display font-extrabold text-xl flex items-center gap-2">
          <FolderPlus className="w-5 h-5" />
          Add New Category
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1">Category Name *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              placeholder="e.g., Robotics & Drones"
              className="nb-input w-full px-3.5 py-2.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase mb-1">Accent Color</label>
            <div className="flex items-center gap-2">
              {['#FFE500', '#36DDA5', '#20C5DC', '#FF438F', '#8954F6'].map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  className={`w-9 h-9 rounded-xl border-2 border-[#151515] ${
                    color === swatch ? 'ring-2 ring-offset-2 ring-[#151515]' : ''
                  }`}
                  style={{ backgroundColor: swatch }}
                  aria-label={`Select color ${swatch}`}
                />
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-extrabold uppercase mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary of items in this category..."
              className="nb-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-sm font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={isElectronic}
              onChange={(e) => setIsElectronic(e.target.checked)}
              className="w-4 h-4 accent-[#151515]"
            />
            Count items as Electronic Gear in SDG 12 tracking
          </label>
        </div>
        <button
          type="submit"
          disabled={creating}
          className="nb-btn bg-[#FFE500] px-5 py-2.5 text-sm inline-flex items-center gap-2 min-h-[44px]"
        >
          <CheckCircle2 className="w-4 h-4" />
          {creating ? 'Creating...' : 'Create Category'}
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {categories.map((cat) => (
          <div key={cat.id} className="nb-card p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-xl border-2 border-[#151515] shrink-0"
                style={{ backgroundColor: cat.color }}
              />
              <div className="min-w-0">
                <div className="font-display font-extrabold text-base truncate">{cat.name}</div>
                <div className="text-xs text-[#55524B] truncate">
                  {cat.active_count ?? 0} active · {cat.is_electronic ? 'Electronic' : 'Non-electronic'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDeleteTarget(cat)}
              aria-label={`Delete ${cat.name}`}
              className="nb-btn bg-white hover:bg-[#FF438F] hover:text-white p-2 min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>

      {/* Category Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="nb-card-lg bg-[#FAF7EF] max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b-2 border-[#151515]">
              <h2 className="font-display font-extrabold text-xl flex items-center gap-2 text-[#151515]">
                <Trash2 className="w-5 h-5 text-[#FF438F]" />
                Delete Category?
              </h2>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-2 rounded-xl hover:bg-black/5"
                aria-label="Close confirmation dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm font-medium text-[#2C2A25] leading-relaxed">
              Delete the category <strong>&ldquo;{deleteTarget.name}&rdquo;</strong>? Categories
              that still contain listings cannot be removed.
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="nb-btn flex-1 bg-white text-[#151515] py-2.5 text-sm min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteCategory}
                className="nb-btn flex-1 bg-[#FF438F] text-white py-2.5 text-sm min-h-[44px]"
              >
                {deleting ? 'Deleting...' : 'Delete Category'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
