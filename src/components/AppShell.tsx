import React, { useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Bookmark,
  Compass,
  Grid2x2,
  History,
  Home,
  Inbox,
  Leaf,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Plus,
  Search,
  Send,
  Settings,
  Shield,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { DashboardSummary, NavigationTarget, ScreenName, User } from '../types';
import { StudentStackLogo } from './BrandUI';

interface AppShellProps {
  user: User;
  activeScreen: ScreenName;
  canGoBack: boolean;
  summary: DashboardSummary | null;
  onNavigate: (target: NavigationTarget) => void;
  onBack: () => void;
  onLogout: () => void;
  onOpenStackMate: () => void;
  children: React.ReactNode;
}

const SCREEN_TITLES: Partial<Record<ScreenName, string>> = {
  home: 'Student Stack',
  explore: 'Explore',
  categories: 'Categories',
  'listing-details': 'Resource Details',
  'create-listing': 'List an Item',
  'edit-listing': 'Edit Listing',
  'my-listings': 'My Listings',
  'my-requests': 'My Requests',
  'received-requests': 'Received Requests',
  messages: 'Messages',
  saved: 'Saved Items',
  profile: 'Profile',
  'edit-profile': 'Edit Profile',
  notifications: 'Notifications',
  history: 'Exchange History',
  sustainability: 'Sustainability',
  stackmate: 'StackMate AI',
  admin: 'Admin Dashboard',
  'admin-users': 'User Management',
  'admin-categories': 'Categories Admin',
  settings: 'Settings',
  offline: 'Connection Status',
};

export const AppShell: React.FC<AppShellProps> = ({
  user,
  activeScreen,
  canGoBack,
  summary,
  onNavigate,
  onBack,
  onLogout,
  onOpenStackMate,
  children,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems: Array<{
    screen: ScreenName;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge?: number;
    adminOnly?: boolean;
  }> = [
    { screen: 'home', label: 'Home', Icon: Home },
    { screen: 'explore', label: 'Explore', Icon: Compass },
    { screen: 'categories', label: 'Categories', Icon: Grid2x2 },
    { screen: 'my-listings', label: 'My Listings', Icon: Package },
    { screen: 'my-requests', label: 'My Requests', Icon: Send },
    {
      screen: 'received-requests',
      label: 'Received',
      Icon: Inbox,
      badge: summary?.pendingRequests,
    },
    {
      screen: 'messages',
      label: 'Messages',
      Icon: MessageSquare,
      badge: summary?.unreadMessages,
    },
    { screen: 'saved', label: 'Saved Items', Icon: Bookmark },
    {
      screen: 'notifications',
      label: 'Notifications',
      Icon: Bell,
      badge: summary?.unreadNotifications,
    },
    { screen: 'history', label: 'History', Icon: History },
    { screen: 'profile', label: 'Profile', Icon: UserIcon },
    { screen: 'sustainability', label: 'Sustainability', Icon: Leaf },
    { screen: 'stackmate', label: 'StackMate AI', Icon: Sparkles },
    { screen: 'admin', label: 'Admin Panel', Icon: Shield, adminOnly: true },
    { screen: 'settings', label: 'Settings', Icon: Settings },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || user.role === 'ADMIN');

  const isNavActive = (screen: ScreenName) => {
    if (activeScreen === screen) return true;
    if (screen === 'admin' && (activeScreen === 'admin-users' || activeScreen === 'admin-categories')) {
      return true;
    }
    if (screen === 'profile' && activeScreen === 'edit-profile') return true;
    return false;
  };

  const handleNavClick = (screen: ScreenName) => {
    setDrawerOpen(false);
    if (screen === 'profile') {
      onNavigate({ screen: 'profile', profileId: user.id });
    } else {
      onNavigate({ screen });
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7EF] text-[#151515] flex flex-col lg:flex-row">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-68 lg:fixed lg:inset-y-0 lg:left-0 bg-[#FAF7EF] border-r-[3px] border-[#151515] z-30">
        <div className="p-5 border-b-[2.5px] border-[#151515] flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'home' })}
            className="text-left focus-visible:outline-none"
          >
            <StudentStackLogo />
          </button>
        </div>

        <div className="p-4 border-b-2 border-[#151515]/10">
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'create-listing' })}
            className="nb-btn w-full bg-[#FF438F] text-white py-3 px-4 text-sm flex items-center justify-center gap-2 min-h-[44px]"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            List a Resource
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1.5" aria-label="Primary navigation">
          {visibleNav.map(({ screen, label, Icon, badge }) => {
            const active = isNavActive(screen);
            return (
              <button
                key={screen}
                type="button"
                onClick={() => handleNavClick(screen)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold transition-all min-h-[42px] whitespace-nowrap ${
                  active
                    ? 'bg-[#FFE500] text-[#151515] border-2 border-[#151515] shadow-[3px_3px_0px_#151515]'
                    : 'text-[#2C2A25] hover:bg-white hover:border-2 hover:border-[#151515]/30 border-2 border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </span>
                {badge && badge > 0 ? (
                  <span className="font-mono text-[11px] font-bold bg-[#FF438F] text-white border border-[#151515] px-1.5 py-0.5 rounded-md tabular-nums">
                    {badge > 99 ? '99+' : badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t-[2.5px] border-[#151515] bg-white">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onNavigate({ screen: 'profile', profileId: user.id })}
              className="flex items-center gap-2.5 min-w-0 text-left"
            >
              <div className="w-9 h-9 rounded-xl bg-[#8954F6] text-white border-2 border-[#151515] font-display font-extrabold text-sm flex items-center justify-center shrink-0">
                {user.fullName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold truncate">{user.fullName}</div>
                <div className="text-[11px] text-[#55524B] truncate">{user.role === 'ADMIN' ? 'Administrator' : user.branch}</div>
              </div>
            </button>
            <button
              type="button"
              onClick={onLogout}
              title="Log out"
              aria-label="Log out"
              className="min-w-[38px] min-h-[38px] rounded-xl border-2 border-[#151515] bg-[#FAF7EF] text-[#151515] hover:bg-[#FF438F] hover:text-white flex items-center justify-center transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Android-Style Top App Bar (54px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[56px] bg-[#FFE500] text-[#151515] border-b-[2.5px] border-[#151515] px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {canGoBack && activeScreen !== 'home' ? (
            <button
              type="button"
              onClick={onBack}
              aria-label="Go back"
              className="min-w-[44px] min-h-[44px] -ml-1 rounded-xl text-[#151515] flex items-center justify-center active:bg-black/10"
            >
              <ArrowLeft className="w-5 h-5 stroke-[2.5]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="min-w-[44px] min-h-[44px] -ml-1 rounded-xl text-[#151515] flex items-center justify-center active:bg-black/10"
            >
              <Menu className="w-5 h-5 stroke-[2.5]" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'home' })}
            aria-label="Student Stack Home"
            className="flex items-center gap-2 min-w-0 text-left text-[#151515]"
          >
            <StudentStackLogo compact size="sm" />
            <span className="font-display font-extrabold text-lg tracking-tight text-[#151515] truncate">
              {SCREEN_TITLES[activeScreen] || 'Student Stack'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'explore' })}
            aria-label="Search resources"
            className="min-w-[44px] min-h-[44px] rounded-xl text-[#151515] flex items-center justify-center active:bg-black/10"
          >
            <Search className="w-5 h-5 stroke-[2.5]" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'notifications' })}
            aria-label="Notifications"
            className="relative min-w-[44px] min-h-[44px] rounded-xl text-[#151515] flex items-center justify-center active:bg-black/10"
          >
            <Bell className="w-5 h-5 stroke-[2.5]" />
            {summary && summary.unreadNotifications > 0 && (
              <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF438F] text-white border-[1.5px] border-[#151515] font-mono text-[10px] font-bold flex items-center justify-center">
                {summary.unreadNotifications > 9 ? '9+' : summary.unreadNotifications}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ screen: 'profile', profileId: user.id })}
            aria-label="Profile"
            className="w-9 h-9 rounded-xl bg-[#8954F6] text-white border-2 border-[#151515] font-display font-extrabold text-sm flex items-center justify-center"
          >
            {user.fullName.charAt(0).toUpperCase()}
          </button>
        </div>
      </header>

      {/* Mobile Slide-Over Navigation Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative w-72 max-w-[84vw] bg-[#FAF7EF] border-r-[3px] border-[#151515] flex flex-col h-full z-10">
            <div className="p-4 bg-[#FFE500] border-b-[2.5px] border-[#151515] flex items-center justify-between">
              <StudentStackLogo />
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="min-w-[44px] min-h-[44px] rounded-xl text-[#151515] flex items-center justify-center active:bg-black/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleNav.map(({ screen, label, Icon, badge }) => {
                const active = isNavActive(screen);
                return (
                  <button
                    key={screen}
                    type="button"
                    onClick={() => handleNavClick(screen)}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-bold min-h-[44px] ${
                      active
                        ? 'bg-[#FFE500] text-[#151515] border-2 border-[#151515] shadow-[3px_3px_0px_#151515]'
                        : 'text-[#151515] hover:bg-white'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      {label}
                    </span>
                    {badge && badge > 0 ? (
                      <span className="font-mono text-[11px] font-bold bg-[#FF438F] text-white border border-[#151515] px-1.5 py-0.5 rounded-md">
                        {badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            <div className="p-3 border-t-2 border-[#151515] bg-white">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onLogout();
                }}
                className="nb-btn w-full bg-[#FF438F] text-white py-2.5 text-sm flex items-center justify-center gap-2 min-h-[44px]"
              >
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 lg:ml-68 pb-24 lg:pb-12 min-w-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 lg:py-8">
          {children}
        </div>
      </main>

      {/* Floating StackMate AI Assistant Trigger */}
      {activeScreen !== 'stackmate' && activeScreen !== 'messages' && (
        <button
          type="button"
          onClick={onOpenStackMate}
          aria-label="Open StackMate AI Assistant"
          className="fixed bottom-20 right-4 lg:bottom-7 lg:right-7 z-40 nb-btn bg-[#8954F6] text-white px-4 py-3 rounded-2xl flex items-center gap-2 min-h-[48px] shadow-[4px_4px_0px_#151515]"
        >
          <Sparkles className="w-5 h-5 text-[#FFE500]" />
          <span className="text-sm font-extrabold hidden sm:inline whitespace-nowrap">StackMate AI</span>
        </button>
      )}

      {/* Mobile Android-Style Bottom Navigation Bar (60px) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-[62px] bg-white border-t-[2.5px] border-[#151515] grid grid-cols-5 items-center px-1"
      >
        {[
          { screen: 'home' as ScreenName, label: 'Home', Icon: Home },
          { screen: 'explore' as ScreenName, label: 'Explore', Icon: Compass },
          { screen: 'create-listing' as ScreenName, label: 'Post', Icon: Plus, primary: true },
          {
            screen: 'messages' as ScreenName,
            label: 'Chat',
            Icon: MessageSquare,
            badge: summary?.unreadMessages,
          },
          { screen: 'sustainability' as ScreenName, label: 'SDG 12', Icon: Leaf },
        ].map((tab) => {
          const active = isNavActive(tab.screen);
          const Icon = tab.Icon;
          if (tab.primary) {
            return (
              <button
                key={tab.screen}
                type="button"
                onClick={() => onNavigate({ screen: tab.screen })}
                aria-label="Create new listing"
                className="flex flex-col items-center justify-center min-h-[48px]"
              >
                <span className="w-11 h-11 rounded-2xl bg-[#FF438F] text-white border-2 border-[#151515] shadow-[2px_2px_0px_#151515] flex items-center justify-center -mt-3">
                  <Icon className="w-5 h-5 stroke-[3]" />
                </span>
              </button>
            );
          }
          return (
            <button
              key={tab.screen}
              type="button"
              onClick={() => onNavigate({ screen: tab.screen })}
              className={`relative flex flex-col items-center justify-center min-h-[48px] rounded-xl mx-0.5 transition-colors ${
                active ? 'bg-[#FFE500] text-[#151515] border-2 border-[#151515]' : 'text-[#4B4840]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-extrabold mt-0.5 leading-none">{tab.label}</span>
              {tab.badge && tab.badge > 0 ? (
                <span className="absolute top-1 right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#FF438F] text-white border border-[#151515] font-mono text-[9px] font-bold flex items-center justify-center">
                  {tab.badge > 9 ? '9+' : tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
