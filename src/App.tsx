import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessage,
  DashboardSummary,
  NavigationTarget,
  ToastMessage,
  User,
} from './types';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api';
import { AppShell } from './components/AppShell';
import { OfflineBanner, ToastContainer } from './components/BrandUI';
import { LoginScreen, WelcomeScreen } from './screens/AuthScreens';
import { HomeScreen } from './screens/HomeScreen';
import { CategoriesScreen, ExploreScreen } from './screens/ExploreAndCategories';
import { ListingDetailsScreen } from './screens/ListingDetailsScreen';
import { ListingFormScreen } from './screens/ListingFormScreen';
import { MyListingsScreen, RequestsScreen, SavedItemsScreen } from './screens/ManagementScreens';
import { MessagesScreen } from './screens/MessagesScreen';
import {
  EditProfileScreen,
  NotificationsScreen,
  OfflineErrorScreen,
  SettingsScreen,
  UserProfileScreen,
} from './screens/ProfileAndNotifications';
import { SustainabilityScreen } from './screens/SustainabilityScreen';
import { StackMatePanel } from './screens/StackMateScreen';
import {
  AdminCategoriesScreen,
  AdminDashboardScreen,
  AdminUsersScreen,
} from './screens/AdminScreens';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [authView, setAuthView] = useState<'welcome' | 'login'>('welcome');

  const [navStack, setNavStack] = useState<NavigationTarget[]>([{ screen: 'home' }]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [stackMateDrawerOpen, setStackMateDrawerOpen] = useState(false);
  const [realtimeEvent, setRealtimeEvent] = useState<{
    type: string;
    conversationId?: number;
    message?: ChatMessage;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  const addToast = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const refreshSummary = useCallback(async () => {
    try {
      const data = await apiFetch<DashboardSummary>('/api/dashboard/summary');
      setSummary(data);
    } catch {
      // Ignore transient summary errors
    }
  }, []);

  // Restore existing HttpOnly cookie session on initial load
  useEffect(() => {
    apiFetch<{ user: User; token?: string }>('/api/auth/me')
      .then((res) => {
        if (res.token) setAuthToken(res.token);
        setUser(res.user);
        refreshSummary();
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, [refreshSummary]);

  // Real-time WebSocket connection when authenticated
  useEffect(() => {
    if (!user) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const token = getAuthToken();
      const wsUrl = `${protocol}//${window.location.host}/ws${
        token ? `?token=${encodeURIComponent(token)}` : ''
      }`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (evt) => {
        try {
          const data = JSON.parse(evt.data);
          if (data.type === 'message:new' || data.type === 'messages:read') {
            setRealtimeEvent(data);
            refreshSummary();
          } else if (data.type === 'notification:new') {
            refreshSummary();
            if (data.notification?.title) {
              addToast(`${data.notification.title}: ${data.notification.body}`, 'info');
            }
          }
        } catch {
          // Ignore invalid WS messages
        }
      };

      ws.onclose = () => {
        if (!cancelled) {
          reconnectTimer = window.setTimeout(connect, 4000);
        }
      };
    };

    connect();
    return () => {
      cancelled = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [user, addToast, refreshSummary]);

  // Android / Browser hardware Back button integration
  useEffect(() => {
    const onPopState = () => {
      setNavStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const currentTarget = navStack[navStack.length - 1] || { screen: 'home' };

  const navigate = useCallback((target: NavigationTarget) => {
    setStackMateDrawerOpen(false);
    setNavStack((prev) => {
      const next = [...prev.slice(-14), target];
      return next;
    });
    try {
      window.history.pushState({ screen: target.screen }, '');
    } catch {
      // Ignore sandbox history restrictions
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const goBack = useCallback(() => {
    setNavStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : [{ screen: 'home' }]));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleLoginSuccess = (loggedInUser: User, token: string) => {
    setAuthToken(token);
    setUser(loggedInUser);
    setNavStack([{ screen: 'home' }]);
    addToast(`Welcome back, ${loggedInUser.fullName}!`, 'success');
    refreshSummary();
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed with local cleanup
    }
    setAuthToken(null);
    setUser(null);
    setSummary(null);
    setNavStack([{ screen: 'home' }]);
    setAuthView('login');
    addToast('Signed out safely.', 'info');
  };

  const handleToggleSave = async (listingId: number): Promise<boolean> => {
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/saved/${listingId}`, {
        method: 'POST',
      });
      addToast(res.saved ? 'Saved to your bookmarks!' : 'Removed from saved items.', 'info');
      refreshSummary();
      return res.saved;
    } catch (err: any) {
      addToast(err.message || 'Could not update saved item.', 'error');
      return false;
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-[#FFE500] flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-2xl bg-white border-[3px] border-[#151515] shadow-[5px_5px_0px_#151515] flex flex-col items-center justify-center gap-1.5 p-3 mb-4">
          <span className="w-full h-2 rounded-full bg-[#FFE500] border border-[#151515]" />
          <span className="w-4/5 h-2 rounded-full bg-[#FF438F] border border-[#151515] self-start" />
          <span className="w-full h-2 rounded-full bg-[#36DDA5] border border-[#151515]" />
        </div>
        <h1 className="font-display font-extrabold text-3xl text-[#151515]">Student Stack</h1>
        <p className="text-sm font-bold text-[#151515]/80 mt-1">Share More. Waste Less.</p>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        {authView === 'welcome' ? (
          <WelcomeScreen onContinue={() => setAuthView('login')} />
        ) : (
          <LoginScreen
            onLoginSuccess={handleLoginSuccess}
            onBackToWelcome={() => setAuthView('welcome')}
          />
        )}
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const renderScreen = () => {
    switch (currentTarget.screen) {
      case 'home':
        return (
          <HomeScreen
            user={user}
            summary={summary}
            onNavigate={navigate}
            onToggleSave={handleToggleSave}
          />
        );
      case 'explore':
        return (
          <ExploreScreen
            initialFilters={currentTarget.initialFilters}
            onNavigate={navigate}
            onToggleSave={handleToggleSave}
          />
        );
      case 'categories':
        return <CategoriesScreen onNavigate={navigate} />;
      case 'listing-details':
        return currentTarget.listingId ? (
          <ListingDetailsScreen
            listingId={currentTarget.listingId}
            user={user}
            onNavigate={navigate}
            onBack={goBack}
            onToggleSave={handleToggleSave}
            onToast={addToast}
            onRefreshSummary={refreshSummary}
          />
        ) : (
          <ExploreScreen onNavigate={navigate} onToggleSave={handleToggleSave} />
        );
      case 'create-listing':
        return (
          <ListingFormScreen
            mode="create"
            user={user}
            onNavigate={navigate}
            onBack={goBack}
            onToast={addToast}
            onRefreshSummary={refreshSummary}
          />
        );
      case 'edit-listing':
        return (
          <ListingFormScreen
            mode="edit"
            listingId={currentTarget.listingId}
            user={user}
            onNavigate={navigate}
            onBack={goBack}
            onToast={addToast}
            onRefreshSummary={refreshSummary}
          />
        );
      case 'my-listings':
        return (
          <MyListingsScreen
            user={user}
            onNavigate={navigate}
            onToast={addToast}
            onRefreshSummary={refreshSummary}
          />
        );
      case 'my-requests':
        return (
          <RequestsScreen
            scope="sent"
            user={user}
            onNavigate={navigate}
            onToast={addToast}
            onRefreshSummary={refreshSummary}
          />
        );
      case 'received-requests':
        return (
          <RequestsScreen
            scope="received"
            user={user}
            onNavigate={navigate}
            onToast={addToast}
            onRefreshSummary={refreshSummary}
          />
        );
      case 'history':
        return (
          <RequestsScreen
            scope="history"
            user={user}
            onNavigate={navigate}
            onToast={addToast}
            onRefreshSummary={refreshSummary}
          />
        );
      case 'saved':
        return <SavedItemsScreen onNavigate={navigate} onToggleSave={handleToggleSave} />;
      case 'messages':
        return (
          <MessagesScreen
            user={user}
            initialConversationId={currentTarget.conversationId}
            incomingEvent={realtimeEvent}
            onNavigate={navigate}
            onToast={addToast}
            onRefreshSummary={refreshSummary}
          />
        );
      case 'profile':
        return (
          <UserProfileScreen
            profileId={currentTarget.profileId ?? user.id}
            currentUser={user}
            onNavigate={navigate}
            onToggleSave={handleToggleSave}
          />
        );
      case 'edit-profile':
        return (
          <EditProfileScreen
            user={user}
            onUserUpdated={setUser}
            onBack={goBack}
            onToast={addToast}
          />
        );
      case 'notifications':
        return <NotificationsScreen onNavigate={navigate} onRefreshSummary={refreshSummary} />;
      case 'sustainability':
        return <SustainabilityScreen onNavigate={navigate} />;
      case 'stackmate':
        return <StackMatePanel onNavigate={navigate} />;
      case 'admin':
        return <AdminDashboardScreen user={user} onNavigate={navigate} onToast={addToast} />;
      case 'admin-users':
        return <AdminUsersScreen user={user} onNavigate={navigate} onToast={addToast} />;
      case 'admin-categories':
        return <AdminCategoriesScreen user={user} onNavigate={navigate} onToast={addToast} />;
      case 'settings':
        return <SettingsScreen user={user} onNavigate={navigate} onLogout={handleLogout} />;
      case 'offline':
        return <OfflineErrorScreen onRetry={() => navigate({ screen: 'home' })} />;
      default:
        return (
          <HomeScreen
            user={user}
            summary={summary}
            onNavigate={navigate}
            onToggleSave={handleToggleSave}
          />
        );
    }
  };

  return (
    <>
      <OfflineBanner onOpenOfflineScreen={() => navigate({ screen: 'offline' })} />

      <AppShell
        user={user}
        activeScreen={currentTarget.screen}
        canGoBack={navStack.length > 1}
        summary={summary}
        onNavigate={navigate}
        onBack={goBack}
        onLogout={handleLogout}
        onOpenStackMate={() => setStackMateDrawerOpen(true)}
      >
        {renderScreen()}
      </AppShell>

      {/* Floating StackMate AI Quick-Chat Drawer */}
      {stackMateDrawerOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-end sm:p-5">
          <div className="w-full sm:w-[430px] h-[82vh] sm:h-[640px] nb-card-lg rounded-b-none sm:rounded-3xl overflow-hidden bg-white flex flex-col">
            <StackMatePanel
              compact
              onNavigate={navigate}
              onClose={() => setStackMateDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}
