import React, { useState, useRef, useEffect } from 'react';
import { Menu, Bell, LogOut, ChevronDown, LayoutDashboard, UserCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface DashboardHeaderProps {
  pageTitle?: string;
  onToggleMobileMenu: () => void;
  unreadNotificationsCount?: number;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  pageTitle = 'Dashboard',
  onToggleMobileMenu,
  unreadNotificationsCount = 0,
  onNavigate,
  onLogout,
}) => {
  const { user } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Compute student initials for profile avatar
  const getInitials = (name?: string) => {
    if (!name) return 'ST';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const handleProfileClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setProfileOpen((prev) => !prev);
  };

  return (
    <header className="main-header" aria-label="Dashboard Top Bar">
      <div className="header-left-section">
        {/* Mobile Hamburger Button */}
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="mobile-hamburger-btn"
          aria-label="Open navigation menu"
        >
          <Menu size={22} />
        </button>

        <h1 className="header-page-title">{pageTitle}</h1>
      </div>

      <div className="header-right-section">
        {/* Notifications Icon Button */}
        <button
          type="button"
          onClick={() => onNavigate('/notifications')}
          className="header-icon-btn"
          aria-label={`Notifications ${unreadNotificationsCount > 0 ? `(${unreadNotificationsCount} unread)` : ''}`}
        >
          <Bell size={19} />
          {unreadNotificationsCount > 0 && (
            <span className="header-notif-count" aria-hidden="true">
              {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
            </span>
          )}
        </button>

        {/* Profile Avatar & Dropdown */}
        <div className="profile-dropdown-wrapper" ref={profileMenuRef}>
          <div
            className="profile-trigger-btn"
            onClick={handleProfileClick}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                handleProfileClick(e as any);
              }
            }}
            aria-label="Navigate to Student Home Dashboard"
            title="Click to go to Student Dashboard"
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center' }}
          >
            <div className="avatar-circle" style={{ overflow: 'hidden', padding: user?.profilePicture ? 0 : undefined }}>
              {user?.profilePicture
                ? <img src={user.profilePicture} alt={user.name || 'Profile'} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
                : getInitials(user?.name)}
            </div>
            <div className="profile-text-desktop">
              <span className="profile-name">{user?.name || 'Student'}</span>
              <span className="profile-roll">{user?.jntuNo}</span>
            </div>
            <button
              type="button"
              className="profile-chevron-btn"
              onClick={(e) => {
                e.stopPropagation();
                setProfileOpen((prev) => !prev);
              }}
              aria-expanded={profileOpen}
              aria-haspopup="true"
              aria-label="Open user profile menu"
              style={{
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                padding: '4px',
                marginLeft: '2px',
                color: 'inherit',
              }}
            >
              <ChevronDown size={14} className="profile-chevron" />
            </button>
          </div>

          {profileOpen && (
            <div className="profile-dropdown-menu" role="menu">
              <div
                className="dropdown-user-info"
                onClick={handleProfileClick}
                style={{ cursor: 'pointer' }}
                title="Go to Student Dashboard"
              >
                <div className="dropdown-user-name">{user?.name}</div>
                <div className="dropdown-user-email">{user?.email || user?.jntuNo}</div>
                <div className="dropdown-user-badge">Role: {user?.role || 'STUDENT'}</div>
                {user?.roomNumber && (
                  <div style={{ marginTop: '0.5rem', padding: '0.4rem 0.6rem', background: '#F0FDF4', borderRadius: '6px', border: '1px solid #BBF7D0', fontSize: '0.75rem', color: '#166534', fontWeight: 600 }}>
                    Room {user.roomNumber} ({user.bedNumber || 'Bed-1'}) • {user.blockName || 'Alliance Hostel'}
                  </div>
                )}
              </div>

              <div className="dropdown-divider" />

              <button
                type="button"
                role="menuitem"
                onClick={() => { setProfileOpen(false); onNavigate('/dashboard'); }}
                className="dropdown-signout-btn"
                style={{ color: '#2563EB', marginBottom: '4px' }}
              >
                <LayoutDashboard size={16} />
                <span>Student Dashboard</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => { setProfileOpen(false); onNavigate('/profile'); }}
                className="dropdown-signout-btn"
                style={{ color: '#4F46E5', marginBottom: '4px' }}
              >
                <UserCircle size={16} />
                <span>My Profile</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileOpen(false);
                  onLogout();
                }}
                className="dropdown-signout-btn"
              >
                <LogOut size={16} />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
