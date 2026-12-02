import React, { useEffect } from 'react';
import {
  LayoutDashboard,
  Bed,
  UtensilsCrossed,
  Footprints,
  FileText,
  Bell,
  LogOut,
  X,
  Building2,
  IndianRupee,
  UserCircle,
} from 'lucide-react';
import { APP_BRANDING } from '../config/branding';
import { useAuth } from '../context/AuthContext';

export interface NavItem {
  id: string;
  label: string;
  path: string;
  section: 'Overview' | 'Daily Services' | 'Finance & Account';
  icon: React.ComponentType<{ size?: number; className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', path: '/dashboard', section: 'Overview', icon: LayoutDashboard },
  { id: 'room', label: 'My Room', path: '/my-room', section: 'Overview', icon: Bed },
  { id: 'hostel-application', label: 'Hostel Application', path: '/hostel-application', section: 'Overview', icon: Building2 },
  { id: 'mess', label: 'Mess Tokens', path: '/mess-tokens', section: 'Daily Services', icon: UtensilsCrossed },
  { id: 'outings', label: 'Outing Requests', path: '/outing-requests', section: 'Daily Services', icon: Footprints },
  { id: 'leaves', label: 'Leaves & Suspension', path: '/leaves', section: 'Daily Services', icon: FileText },
  { id: 'my-fees', label: 'My Fees', path: '/my-fees', section: 'Finance & Account', icon: IndianRupee },
  { id: 'notifications', label: 'Notifications', path: '/notifications', section: 'Finance & Account', icon: Bell },
  { id: 'profile', label: 'My Profile', path: '/profile', section: 'Finance & Account', icon: UserCircle },
];

const SECTIONS: NavItem['section'][] = ['Overview', 'Daily Services', 'Finance & Account'];

interface SidebarProps {
  currentPath: string;
  isOpen: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  unreadNotificationsCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentPath,
  isOpen,
  onClose,
  onNavigate,
  onLogout,
  unreadNotificationsCount = 0,
}) => {
  const { user } = useAuth();

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const handleItemClick = (path: string) => {
    onNavigate(path);
    onClose();
  };

  return (
    <>
      {isOpen && (
        <div
          className="drawer-backdrop"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`dashboard-sidebar ${isOpen ? 'drawer-open' : ''}`}
        aria-label="Hostel Navigation"
      >
        <div className="sidebar-header">
          <div className="sidebar-brand-group">
            <div className="sidebar-brand-icon" aria-hidden="true">
              <Building2 size={20} />
            </div>
            <div className="sidebar-brand-text">
              <span className="sidebar-brand-name">{APP_BRANDING.appName}</span>
              <span className="sidebar-brand-sub student-portal-badge">STUDENT PORTAL</span>
            </div>
          </div>

          <button
            className="mobile-close-btn"
            onClick={onClose}
            aria-label="Close navigation menu"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {SECTIONS.map((section) => (
            <React.Fragment key={section}>
              <div className="sidebar-nav-section-label">{section}</div>
              {NAV_ITEMS.filter((item) => item.section === section).map((item) => {
                const Icon = item.icon;
                const isActive = currentPath === item.path;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item.path)}
                    className={`sidebar-nav-item nav-item-${item.id} ${isActive ? 'active' : ''}`}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span className={`nav-item-icon nav-icon-${item.id}`} aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <span className="nav-item-label">{item.label}</span>
                    {item.id === 'notifications' && unreadNotificationsCount > 0 && (
                      <span className="sidebar-nav-badge" aria-label={`${unreadNotificationsCount} unread`}>
                        {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </React.Fragment>
          ))}
        </nav>

        <div className="sidebar-footer">
          {user?.roomNumber && (
            <div
              onClick={() => handleItemClick('/my-room')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') handleItemClick('/my-room');
              }}
              role="button"
              tabIndex={0}
              style={{
                marginBottom: '0.75rem',
                padding: '0.7rem 0.85rem',
                background: 'rgba(255, 255, 255, 0.06)',
                borderRadius: '10px',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background 0.2s',
              }}
              title="Click to view full room details"
            >
              <div style={{ fontSize: '0.66rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#94A3B8', fontWeight: 700 }}>
                Allocated Room
              </div>
              <div style={{ fontSize: '0.875rem', fontWeight: 700, color: '#A5B4FC', marginTop: '0.15rem' }}>
                Room {user.roomNumber} · {user.bedNumber || 'Bed-1'}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#CBD5E1', marginTop: '0.1rem' }}>
                {user.blockName || 'Alliance Hostel'} · {user.floorName || 'Floor 1'}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onLogout}
            className="sidebar-logout-btn"
          >
            <LogOut size={18} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  );
};
