import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ManagementAuthProvider, useManagementAuth } from './context/ManagementAuthContext';
import { UnifiedLoginPage } from './pages/UnifiedLoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { MyRoomPage } from './pages/MyRoomPage';
import { MessTokensPage } from './pages/MessTokensPage';
import { OutingRequestsPage } from './pages/OutingRequestsPage';
import { LeavesPage } from './pages/LeavesPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { Sidebar } from './components/Sidebar';
import { DashboardHeader } from './components/DashboardHeader';
import { PlaceholderModule } from './components/PlaceholderModule';
import { apiService } from './services/api';
import { managementRealtime } from './services/management-realtime';

// Step 10 & 11 Management Components
import { ManagementSidebar } from './components/ManagementSidebar';
import { ManagementHeader } from './components/ManagementHeader';
import { ManagementDashboardPage } from './pages/ManagementDashboardPage';
import { BlockManagementPage } from './pages/BlockManagementPage';
import { RoomManagementPage } from './pages/RoomManagementPage';
import { MessManagementPage } from './pages/MessManagementPage';
import { OutingApprovalsPage } from './pages/OutingApprovalsPage';
import { ManagementLeavesPage } from './pages/ManagementLeavesPage';
import { GuestBillingManagementPage } from './pages/GuestBillingManagementPage';
import { ManagementLogHistoryPage } from './pages/ManagementLogHistoryPage';
import { ManagementOutingLogHistoryPage } from './pages/ManagementOutingLogHistoryPage';
import { ManagementUserManagementPage } from './pages/ManagementUserManagementPage';
import { OutingLogHistoryPage } from './pages/OutingLogHistoryPage';
import { FeeManagementPage } from './pages/FeeManagementPage';
import { FeeCollectionPage } from './pages/FeeCollectionPage';
import { ManagementNotificationsPage } from './pages/ManagementNotificationsPage';
import { ManagementHostelApplicationsPage } from './pages/ManagementHostelApplicationsPage';
import { HostelApplicationPage } from './pages/HostelApplicationPage';
import { StudentRegistrationPage } from './pages/StudentRegistrationPage';
import { getRoleDashboardTitle, getRoleDashboardSubtitle } from './utils/roleUtils';
import { MyFeesPage } from './pages/MyFeesPage';
import { ProfilePage } from './pages/ProfilePage';
import { Lock, X, LayoutDashboard, UtensilsCrossed, Footprints, IndianRupee, Bed } from 'lucide-react';

const ROUTE_MODULE_NAMES: Record<string, string> = {
  '/complaints': 'Complaints & Grievances',
};

const AuthenticatedApp: React.FC<{
  currentPath: string;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}> = ({ currentPath, onNavigate, onLogout }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  // Authoritative global unread count fetching and SSE synchronization
  useEffect(() => {
    let isMounted = true;
    apiService
      .getUnreadNotificationCount()
      .then((res) => {
        if (isMounted) setUnreadCount(res.unreadCount);
      })
      .catch(() => { });

    const unsubscribe = apiService.subscribeToNotificationEvents((event) => {
      if (typeof event.unreadCount === 'number') {
        if (isMounted) setUnreadCount(event.unreadCount);
      } else {
        apiService
          .getUnreadNotificationCount()
          .then((res) => {
            if (isMounted) setUnreadCount(res.unreadCount);
          })
          .catch(() => { });
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const isKnownPlaceholderRoute = Object.keys(ROUTE_MODULE_NAMES).includes(currentPath);

  const getPageTitle = (path: string) => {
    if (path === '/dashboard') return 'Dashboard';
    if (path === '/my-room') return 'My Room';
    if (path === '/mess-tokens') return 'Mess Tokens';
    if (path === '/outing-requests') return 'Outing Requests';
    if (path === '/complaints') return 'Complaints';
    if (path === '/leaves') return 'Leaves & Suspension';
    if (path === '/notifications') return 'Notifications';
    if (path === '/hostel-application') return 'Hostel Application & Status';
    if (path === '/my-fees') return 'My Fees & Payments';
    if (path === '/profile') return 'My Profile';
    return ROUTE_MODULE_NAMES[path] || 'Hostel Portal';
  };

  return (
    <div className="portal-layout student-portal-shell">
      {/* Sidebar: Sticky Desktop & Sliding Mobile Drawer */}
      <Sidebar
        currentPath={currentPath}
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        onNavigate={onNavigate}
        onLogout={onLogout}
        unreadNotificationsCount={unreadCount}
      />

      {/* Main View Container */}
      <div className="portal-main-area">
        {/* Top Header */}
        <DashboardHeader
          pageTitle={getPageTitle(currentPath)}
          onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
          unreadNotificationsCount={unreadCount}
          onNavigate={onNavigate}
          onLogout={onLogout}
        />

        {/* Dynamic Route Content */}
        <main className="portal-content-body">
          {currentPath === '/dashboard' && (
            <DashboardPage onNavigate={onNavigate} />
          )}

          {currentPath === '/my-room' && (
            <MyRoomPage />
          )}

          {currentPath === '/mess-tokens' && (
            <MessTokensPage />
          )}

          {currentPath === '/outing-requests' && (
            <OutingRequestsPage />
          )}

          {currentPath === '/leaves' && (
            <LeavesPage />
          )}

          {currentPath === '/notifications' && (
            <NotificationsPage
              onNavigate={onNavigate}
              onUnreadCountChange={(count) => setUnreadCount(count)}
            />
          )}

          {currentPath === '/hostel-application' && (
            <HostelApplicationPage />
          )}

          {currentPath === '/my-fees' && (
            <MyFeesPage />
          )}

          {currentPath === '/profile' && (
            <ProfilePage onNavigate={onNavigate} />
          )}

          {isKnownPlaceholderRoute && (
            <PlaceholderModule
              moduleName={ROUTE_MODULE_NAMES[currentPath]}
              onBackToDashboard={() => onNavigate('/dashboard')}
            />
          )}

          {!isKnownPlaceholderRoute &&
            currentPath !== '/dashboard' &&
            currentPath !== '/my-room' &&
            currentPath !== '/mess-tokens' &&
            currentPath !== '/outing-requests' &&
            currentPath !== '/complaints' &&
            currentPath !== '/leaves' &&
            currentPath !== '/notifications' &&
            currentPath !== '/hostel-application' &&
            currentPath !== '/my-fees' &&
            currentPath !== '/profile' && (
              <DashboardPage onNavigate={onNavigate} />
            )}
        </main>

        {/* Mobile Quick Bottom Navigation */}
        <nav className="sp-mobile-bottom-nav" aria-label="Quick Mobile Navigation">
          {[
            { path: '/dashboard', label: 'Home', icon: LayoutDashboard },
            { path: '/mess-tokens', label: 'Mess', icon: UtensilsCrossed },
            { path: '/outing-requests', label: 'Outing', icon: Footprints },
            { path: '/my-fees', label: 'Fees', icon: IndianRupee },
            { path: '/my-room', label: 'Room', icon: Bed },
          ].map((tab) => {
            const TabIcon = tab.icon;
            const active = currentPath === tab.path;
            return (
              <button
                key={tab.path}
                type="button"
                onClick={() => onNavigate(tab.path)}
                className={`sp-mobile-bottom-btn ${active ? 'active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <TabIcon size={18} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};

// Authenticated Management Portal Application Layout
const AuthenticatedManagementApp: React.FC<{
  currentPath: string;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}> = ({ currentPath, onNavigate, onLogout }) => {
  const { user } = useManagementAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moduleNotice, setModuleNotice] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState(true);
  const [refreshHandler, setRefreshHandler] = useState<(() => void) | null>(null);

  const routePath = currentPath.split('?')[0];
  const isBlockPage = routePath === '/management/blocks';
  const isRoomPage = routePath === '/management/rooms';
  const isMessPage = routePath === '/management/mess';
  const isOutingsPage = routePath === '/management/outings';
  const isLeavesPage = routePath === '/management/leaves';
  const isGuestBillingPage = routePath === '/management/guest-billing' || routePath === '/management/billing';
  const isLogHistoryPage = routePath === '/management/log-history' || routePath === '/management/logs';
  const isOutingLogHistoryPage = routePath === '/management/outing-log-history' || routePath === '/management/outing-logs';
  const isUserManagementPage = routePath === '/management/users';
  const isFeeManagementPage = routePath === '/management/fee-management';
  const isFeeCollectionPage = routePath === '/management/fee-collection';
  const isNotificationsPage = routePath === '/management/notifications';
  const isHostelApplicationsPage = routePath === '/management/hostel-applications';

  // Keep header SSE indicator synchronized across all management modules
  useEffect(() => {
    const unsubscribe = managementRealtime.subscribe(
      () => {},
      (connected) => setIsRealtimeConnected(connected)
    );
    return () => unsubscribe();
  }, []);

  const handleModuleNotice = React.useCallback((name: string) => {
    setModuleNotice(name);
  }, []);

  const handleRefreshStateChange = React.useCallback((refreshing: boolean, connected: boolean) => {
    setIsRefreshing(refreshing);
    setIsRealtimeConnected(connected);
  }, []);

  const handleRegisterRefreshHandler = React.useCallback((fn: () => void) => {
    setRefreshHandler(() => fn);
  }, []);

  return (
    <div className="portal-layout management-layout">
      {/* Management Sidebar */}
      <ManagementSidebar
        currentPath={currentPath}
        isOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        onNavigate={onNavigate}
        onLogout={onLogout}
        onDisabledNotice={handleModuleNotice}
      />

      <div className="portal-main-area management-main-area">
        {/* Operational Header */}
        <ManagementHeader
          user={user}
          onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
          onLogout={onLogout}
          onNavigate={onNavigate}
          onRefresh={refreshHandler || undefined}
          isRefreshing={isRefreshing}
          isRealtimeConnected={isRealtimeConnected}
          pageTitle={getRoleDashboardTitle(user?.role)}
          pageSubtitle={getRoleDashboardSubtitle(user?.role)}
        />

        {/* Management Content View */}
        <main className="portal-content-body management-content-body">
          {isHostelApplicationsPage ? (
            <ManagementHostelApplicationsPage onNavigate={onNavigate} />
          ) : isNotificationsPage ? (
            <ManagementNotificationsPage />
          ) : routePath === '/management/outing-log-history' ? (
            <ManagementOutingLogHistoryPage onNavigate={onNavigate} />
          ) : isOutingLogHistoryPage ? (
            <OutingLogHistoryPage onNavigate={onNavigate} />
          ) : isFeeCollectionPage ? (
            <FeeCollectionPage onNavigate={onNavigate} />
          ) : isFeeManagementPage ? (
            <FeeManagementPage onNavigate={onNavigate} />
          ) : isUserManagementPage ? (
            <ManagementUserManagementPage onNavigate={onNavigate} />
          ) : isLogHistoryPage ? (
            <ManagementLogHistoryPage onNavigate={onNavigate} />
          ) : isGuestBillingPage ? (
            <GuestBillingManagementPage onNavigate={onNavigate} />
          ) : isLeavesPage ? (
            <ManagementLeavesPage onNavigate={onNavigate} />
          ) : isOutingsPage ? (
            <OutingApprovalsPage onNavigate={onNavigate} />
          ) : isMessPage ? (
            <MessManagementPage onNavigate={onNavigate} />
          ) : isRoomPage ? (
            <RoomManagementPage onNavigate={onNavigate} />
          ) : isBlockPage ? (
            <BlockManagementPage onNavigate={onNavigate} />
          ) : (
            <ManagementDashboardPage
              onNavigate={onNavigate}
              onModuleNotice={handleModuleNotice}
              onRefreshStateChange={handleRefreshStateChange}
              registerRefreshHandler={handleRegisterRefreshHandler}
            />
          )}
        </main>
      </div>


      {/* Notice Dialog for Modules Scheduled for Subsequent Steps */}
      {moduleNotice && (
        <div className="mgmt-modal-backdrop" onClick={() => setModuleNotice(null)}>
          <div className="mgmt-notice-modal" onClick={(e) => e.stopPropagation()}>
            <div className="notice-modal-header">
              <div className="notice-icon-circle">
                <Lock size={20} />
              </div>
              <h3 className="notice-modal-title">Module Scheduled</h3>
              <button
                type="button"
                className="notice-close-btn"
                onClick={() => setModuleNotice(null)}
                aria-label="Close dialog"
              >
                <X size={18} />
              </button>
            </div>
            <div className="notice-modal-body">
              <p className="notice-modal-text">
                The <strong>{moduleNotice}</strong> module is scheduled for future implementation according to the system roadmap.
              </p>
              <p className="notice-modal-sub">
                Current implementation is focused on active <strong>Admin Portal</strong> modules. All operational analytics and actionable summary counts are active on the dashboard.
              </p>
            </div>
            <div className="notice-modal-footer">
              <button
                type="button"
                className="btn-primary"
                onClick={() => setModuleNotice(null)}
              >
                Return to Dashboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const AppContent: React.FC = () => {
  const { isAuthenticated: isStudentAuth, isLoading: isStudentLoading, logout: studentLogout } = useAuth();
  const { isAuthenticated: isMgmtAuth, isLoading: isMgmtLoading, logout: mgmtLogout } = useManagementAuth();

  const [currentPath, setCurrentPath] = useState<string>(() => {
    return (window.location.pathname || '/login') + (window.location.search || '');
  });

  // Synchronize state with browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      const path = (window.location.pathname || '/login') + (window.location.search || '');
      setCurrentPath(path);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = (path: string) => {
    const currentFull = window.location.pathname + window.location.search;
    if (currentFull !== path) {
      window.history.pushState({}, '', path);
    }
    setCurrentPath(path);
  };

  const isManagementRoute = currentPath.split('?')[0].startsWith('/management');

  // Route protection for Management vs Student routes
  useEffect(() => {
    if (isManagementRoute) {
      if (isMgmtLoading) return;

      if (isMgmtAuth) {
        if (currentPath === '/management/login') {
          navigateTo('/management/dashboard');
        }
      } else {
        if (currentPath !== '/management/login') {
          navigateTo('/management/login');
        }
      }
    } else {
      if (isStudentLoading) return;

      if (isStudentAuth) {
        if (currentPath === '/login' || currentPath === '/') {
          navigateTo('/dashboard');
        }
      } else {
        if (
          currentPath !== '/login' &&
          currentPath !== '/student/register' &&
          currentPath !== '/register'
        ) {
          navigateTo('/login');
        }
      }
    }
  }, [
    isManagementRoute,
    isMgmtAuth,
    isMgmtLoading,
    isStudentAuth,
    isStudentLoading,
    currentPath,
  ]);

  // Loading state
  if ((isManagementRoute && isMgmtLoading) || (!isManagementRoute && isStudentLoading)) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#F8FAFC',
          gap: '1rem',
        }}
      >
        <div
          className="spinner"
          style={{
            width: '36px',
            height: '36px',
            borderTopColor: '#151B54',
            borderColor: 'rgba(21, 27, 84, 0.15)',
          }}
        />
        <p style={{ color: '#64748B', fontSize: '0.9rem', fontWeight: 500 }}>
          {isManagementRoute ? 'Loading Management Portal...' : 'Loading student portal...'}
        </p>
      </div>
    );
  }

  // --- MANAGEMENT PORTAL ROUTING ---
  if (isManagementRoute) {
    if (isMgmtAuth) {
      return (
        <AuthenticatedManagementApp
          currentPath={currentPath}
          onNavigate={navigateTo}
          onLogout={async () => {
            managementRealtime.disconnect();
            await mgmtLogout();
            navigateTo('/login');
          }}
        />
      );
    }

    return (
      <UnifiedLoginPage
        onLoginSuccess={(role) => {
          if (role === 'STUDENT') {
            navigateTo('/dashboard');
          } else {
            navigateTo('/management/dashboard');
          }
        }}
        onNavigateToRegister={() => navigateTo('/student/register')}
      />
    );
  }

  // --- STUDENT PORTAL ROUTING ---
  if (isStudentAuth) {
    return (
      <AuthenticatedApp
        currentPath={currentPath}
        onNavigate={navigateTo}
        onLogout={async () => {
          await studentLogout();
          navigateTo('/login');
        }}
      />
    );
  }

  if (currentPath === '/student/register' || currentPath === '/register') {
    return (
      <StudentRegistrationPage
        onNavigateToLogin={() => navigateTo('/login')}
      />
    );
  }

  return (
    <UnifiedLoginPage
      onLoginSuccess={(role) => {
        if (role === 'STUDENT') {
          navigateTo('/dashboard');
        } else {
          navigateTo('/management/dashboard');
        }
      }}
      onNavigateToRegister={() => navigateTo('/student/register')}
    />
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <ManagementAuthProvider>
        <AppContent />
      </ManagementAuthProvider>
    </AuthProvider>
  );
};

export default App;
