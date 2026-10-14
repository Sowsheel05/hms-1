import React, { useState, useRef, useEffect } from 'react';
import { Menu, LogOut, ChevronDown, Radio, Shield, Building2, Check, LayoutGrid, ClipboardList, BedDouble, UtensilsCrossed, Footprints, FileText, History, Users, Receipt, CreditCard, Landmark, Bell } from 'lucide-react';
import { ManagementUser, CollegeItem, managementApiService } from '../services/api';
import { getRoleDashboardTitle, getRoleDashboardSubtitle } from '../utils/roleUtils';

interface ManagementHeaderProps {
  user: ManagementUser | null;
  onToggleMobileMenu: () => void;
  onLogout: () => void;
  onNavigate?: (path: string) => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  isRealtimeConnected?: boolean;
  pageTitle?: string;
  pageSubtitle?: string;
}

export const ManagementHeader: React.FC<ManagementHeaderProps> = ({
  user,
  onToggleMobileMenu,
  onLogout,
  onNavigate,
  onRefresh,
  isRefreshing: _isRefreshing = false,
  isRealtimeConnected = true,
  pageTitle,
  pageSubtitle,
}) => {
  const effectivePageTitle = pageTitle || getRoleDashboardTitle(user?.role);
  const effectivePageSubtitle = pageSubtitle || getRoleDashboardSubtitle(user?.role);

  const [profileOpen, setProfileOpen] = useState(false);
  const [collegeDropdownOpen, setCollegeDropdownOpen] = useState(false);
  const [modulesDropdownOpen, setModulesDropdownOpen] = useState(false);
  const [colleges, setColleges] = useState<CollegeItem[]>([]);
  const [selectedCollege, setSelectedCollege] = useState<CollegeItem | null>(null);
  const [isCollegesLoading, setIsCollegesLoading] = useState(false);

  const profileMenuRef = useRef<HTMLDivElement>(null);
  const collegeMenuRef = useRef<HTMLDivElement>(null);
  const modulesMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
      if (collegeMenuRef.current && !collegeMenuRef.current.contains(e.target as Node)) {
        setCollegeDropdownOpen(false);
      }
      if (modulesMenuRef.current && !modulesMenuRef.current.contains(e.target as Node)) {
        setModulesDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isMultiCollegeUser = user?.role === 'SUPPORT_ADMIN';

  useEffect(() => {
    if (!isMultiCollegeUser) return;
    let isMounted = true;
    setIsCollegesLoading(true);

    managementApiService
      .getColleges()
      .then((res) => {
        if (isMounted && res.success && res.colleges.length > 0) {
          setColleges(res.colleges);
          const savedCode = localStorage.getItem('hms_active_college_code');
          const matched = res.colleges.find((c) => c.code === savedCode);
          const primary = res.colleges.find((c) => c.isPrimary) || res.colleges[0];
          setSelectedCollege(matched || primary);
          if (!savedCode && primary) {
            localStorage.setItem('hms_active_college_code', primary.code);
          }
        }
      })
      .catch((err) => {
        console.error('Failed to load multi-college list:', err);
      })
      .finally(() => {
        if (isMounted) setIsCollegesLoading(false);
      });
  }, [isMultiCollegeUser]);

  const handleSelectCollege = (college: CollegeItem) => {
    setSelectedCollege(college);
    localStorage.setItem('hms_active_college_code', college.code);
    setCollegeDropdownOpen(false);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('hms_college_changed'));
    }
    if (onRefresh) onRefresh();
  };

  const isGirls = user?.hostelScope === 'GIRLS' || user?.role === 'CHIEF_WARDEN_GIRLS' || user?.role === 'WARDEN_GIRLS' || user?.blockName?.toLowerCase().includes('girls') || user?.name?.toLowerCase().includes('girls');
  const isBoys = user?.hostelScope === 'BOYS' || user?.role === 'CHIEF_WARDEN_BOYS' || user?.role === 'WARDEN_BOYS' || user?.blockName?.toLowerCase().includes('boys') || user?.name?.toLowerCase().includes('boys');

  const getInitials = () => {
    if (isGirls) return 'G';
    if (isBoys) return 'B';
    if (user?.role === 'SUPPORT_ADMIN') return 'SA';
    if (user?.role === 'ADMIN') return 'AD';
    if (!user?.name) return 'AD';
    const parts = user.name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return user.name.slice(0, 2).toUpperCase();
  };

  const getHeaderDisplayName = () => {
    if (isGirls) return 'Girls Hostel Warden';
    if (isBoys) return 'Boys Hostel Warden';
    return user?.name || 'Administrator';
  };

  const getHeaderRoleSubtitle = () => {
    if (user?.role === 'SUPPORT_ADMIN') return 'Multi-College Support Admin';
    if (user?.role === 'CHIEF_WARDEN_GIRLS') return 'Chief Warden (Girls)';
    if (user?.role === 'CHIEF_WARDEN_BOYS') return 'Chief Warden (Boys)';
    if (user?.role === 'WARDEN_GIRLS') return 'Girls Hostel Warden';
    if (user?.role === 'WARDEN_BOYS') return 'Boys Hostel Warden';
    if (user?.role === 'CHIEF_WARDEN') return 'Chief Warden';
    if (user?.role === 'WARDEN') return isGirls ? 'Girls Hostel Warden' : isBoys ? 'Boys Hostel Warden' : 'Warden';
    if (user?.role === 'ADMIN') return 'College Administrator';
    return formatRole(user?.role);
  };

  const formatRole = (role?: string) => {
    if (!role) return 'College Administrator';
    switch (role) {
      case 'SUPPORT_ADMIN':
        return 'Multi-College Tech Support Admin';
      case 'ADMIN':
        return 'College Administrator';
      case 'HOSTEL_ADMIN':
        return 'Hostel Administrator';
      case 'WARDEN':
        return 'Warden';
      case 'WARDEN_BOYS':
        return 'Boys Hostel Warden';
      case 'WARDEN_GIRLS':
        return 'Girls Hostel Warden';
      case 'CHIEF_WARDEN':
        return 'Chief Warden';
      case 'CHIEF_WARDEN_BOYS':
        return 'Chief Warden (Boys)';
      case 'CHIEF_WARDEN_GIRLS':
        return 'Chief Warden (Girls)';
      case 'MAINTENANCE_STAFF':
        return 'Maintenance Staff';
      case 'MESS_STAFF':
        return 'Mess Staff';
      case 'STUDENT':
        return 'Student';
      default:
        return role.replace(/_/g, ' ');
    }
  };

  return (
    <header className="main-header management-header" aria-label="Admin Dashboard Top Bar">
      <div className="header-left-section">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="mobile-hamburger-btn"
          aria-label="Open management menu"
        >
          <Menu size={22} />
        </button>

        <div className="header-title-wrapper desktop-header-title">
          <h1 className="header-page-title">{effectivePageTitle}</h1>
          <p className="header-page-subtitle">{effectivePageSubtitle}</p>
        </div>
      </div>

      <div className="header-right-section" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        {/* Authoritative Hostel Scope Badge */}
        {isGirls ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '0.35rem 0.65rem',
              borderRadius: '0.5rem',
              background: '#FDF2F8',
              color: '#DB2777',
              border: '1px solid #FBCFE8',
            }}
            title="Authoritatively restricted to Girls Hostel data only"
          >
            🚺 Girls Hostel Only
          </span>
        ) : isBoys ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '0.35rem 0.65rem',
              borderRadius: '0.5rem',
              background: '#EFF6FF',
              color: '#2563EB',
              border: '1px solid #BFDBFE',
            }}
            title="Authoritatively restricted to Boys Hostel data only"
          >
            🚹 Boys Hostel Only
          </span>
        ) : (user?.role === 'ADMIN' || user?.hostelScope === 'ALL') ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '0.35rem 0.65rem',
              borderRadius: '0.5rem',
              background: '#ECFDF5',
              color: '#059669',
              border: '1px solid #A7F3D0',
            }}
            title="Full administrative access to both Boys and Girls Hostels"
          >
            🌐 Boys &amp; Girls Hostels
          </span>
        ) : null}

        {/* Multi-College Selector Dropdown (for Support Admin & Administrators) */}
        {isMultiCollegeUser && (
          <div className="college-dropdown-wrapper" ref={collegeMenuRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setCollegeDropdownOpen((prev) => !prev)}
              className="desktop-header-control"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.4rem 0.75rem',
                backgroundColor: '#F1F5F9',
                border: '1px solid #CBD5E1',
                borderRadius: '0.5rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                color: '#1E293B',
                cursor: 'pointer',
                transition: 'all 150ms ease',
              }}
              title="Switch active managed college campus in PostgreSQL"
            >
              <Building2 size={16} style={{ color: '#2563EB' }} />
              <span className="college-name-text" style={{ maxWidth: '210px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {selectedCollege ? selectedCollege.name : isCollegesLoading ? 'Loading Campus...' : 'All Campuses'}
              </span>
              <ChevronDown size={14} style={{ color: '#64748B' }} />
            </button>

            {collegeDropdownOpen && (
              <div
                className="college-dropdown-menu"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 0.5rem)',
                  right: 0,
                  width: '295px',
                  backgroundColor: '#FFFFFF',
                  borderRadius: '0.5rem',
                  boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
                  border: '1px solid #E2E8F0',
                  padding: '0.5rem',
                  zIndex: 100,
                }}
              >
                <div style={{ padding: '0.375rem 0.5rem', fontSize: '0.75rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Managed PostgreSQL Campuses ({colleges.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '4px' }}>
                  {colleges.map((col) => {
                    const isSelected = selectedCollege?.id === col.id;
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => handleSelectCollege(col)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          width: '100%',
                          padding: '0.5rem 0.625rem',
                          backgroundColor: isSelected ? '#EFF6FF' : 'transparent',
                          border: 'none',
                          borderRadius: '0.375rem',
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ fontSize: '0.85rem', fontWeight: isSelected ? 700 : 500, color: isSelected ? '#1E40AF' : '#1E293B' }}>
                            {col.name}
                          </span>
                          <span style={{ fontSize: '0.75rem', color: '#64748B' }}>
                            {col.code} • {col.location || 'Campus'}
                          </span>
                        </div>
                        {isSelected && <Check size={16} style={{ color: '#2563EB', flexShrink: 0 }} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Real-time SSE Pulse Badge */}
        <div
          className={`realtime-badge desktop-header-control ${isRealtimeConnected ? 'connected' : 'disconnected'}`}
          title={isRealtimeConnected ? 'Authoritative real-time SSE stream connected' : 'Connecting to real-time events...'}
        >
          <Radio size={13} className={isRealtimeConnected ? 'pulse-icon' : ''} />
          <span className="realtime-text">{isRealtimeConnected ? 'Live SSE' : 'Connecting'}</span>
        </div>


        {/* Quick Management Modules Dropdown - Accessible on All Screen Sizes */}
        {onNavigate && (
          <div className="modules-dropdown-wrapper" ref={modulesMenuRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setModulesDropdownOpen((prev) => !prev)}
              className="header-modules-btn"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.4rem 0.75rem',
                backgroundColor: '#F8FAFC',
                border: '1px solid #CBD5E1',
                borderRadius: '0.5rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                color: '#151B54',
                cursor: 'pointer',
                transition: 'all 150ms ease',
              }}
              title="Quick access to all management modules"
            >
              <LayoutGrid size={16} style={{ color: '#2563EB' }} />
              <span className="modules-nav-btn-text">Modules</span>
              <ChevronDown size={14} style={{ color: '#64748B' }} />
            </button>

            {modulesDropdownOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 0.5rem)',
                  right: 0,
                  width: '320px',
                  backgroundColor: '#FFFFFF',
                  borderRadius: '12px',
                  boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
                  border: '1px solid #E2E8F0',
                  padding: '0.75rem',
                  zIndex: 200,
                  maxHeight: '450px',
                  overflowY: 'auto'
                }}
              >
                <div style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', fontWeight: 800, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Management Navigation Directory
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginTop: '6px' }}>
                  {[
                    { id: 'dashboard', title: 'Dashboard', path: '/management/dashboard', icon: LayoutGrid, color: '#2563EB' },
                    { id: 'hostel-applications', title: 'Hostel Applications', path: '/management/hostel-applications', icon: ClipboardList, color: '#059669' },
                    { id: 'rooms', title: 'Room Allocation', path: '/management/rooms', icon: BedDouble, color: '#D97706' },
                    { id: 'blocks', title: 'Block Management', path: '/management/blocks', icon: Building2, color: '#4F46E5' },
                    { id: 'outings', title: 'Outing Approvals', path: '/management/outings', icon: Footprints, color: '#7C3AED' },
                    { id: 'leaves', title: 'Leaves & Suspension', path: '/management/leaves', icon: FileText, color: '#DC2626' },
                    { id: 'mess', title: 'Mess Management', path: '/management/mess', icon: UtensilsCrossed, color: '#EA580C' },
                    { id: 'outing-logs', title: 'Outing Log History', path: '/management/outing-logs', icon: History, color: '#0284C7' },
                    { id: 'fee-collection', title: 'Fee Collection', path: '/management/fee-collection', icon: Landmark, color: '#059669' },
                    { id: 'fee-management', title: 'Fee Management', path: '/management/fee-management', icon: CreditCard, color: '#D97706' },
                    { id: 'billing', title: 'Guest Billing', path: '/management/guest-billing', icon: Receipt, color: '#6366F1' },
                    { id: 'users', title: 'User Management', path: '/management/users', icon: Users, color: '#0284C7' },
                    { id: 'logs', title: 'System Logs', path: '/management/log-history', icon: History, color: '#475569' },
                    { id: 'notifications', title: 'Notifications', path: '/management/notifications', icon: Bell, color: '#EA580C' },
                  ]
                    .filter((m) => {
                      const r = user?.role?.toUpperCase() || '';
                      if (r === 'OFFICE_STAFF' || r === 'FINANCE_OFFICER') {
                        return ['dashboard', 'fee-collection', 'fee-management', 'billing'].includes(m.id);
                      }
                      if (r.includes('WARDEN')) {
                        return !['fee-management', 'fee-collection', 'users'].includes(m.id);
                      }
                      return true;
                    })
                    .map((m) => {
                      const IconComp = m.icon;
                      return (
                        <button
                          key={m.path}
                          type="button"
                          onClick={() => {
                            onNavigate(m.path);
                            setModulesDropdownOpen(false);
                          }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.65rem',
                          padding: '0.5rem 0.65rem',
                          borderRadius: '8px',
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          width: '100%',
                          transition: 'background 120ms ease'
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#F1F5F9')}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                      >
                        <div style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '6px',
                          backgroundColor: `${m.color}15`,
                          color: m.color,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          <IconComp size={15} />
                        </div>
                        <span style={{ fontSize: '0.825rem', fontWeight: 600, color: '#1E293B' }}>
                          {m.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Management User Profile Menu */}
        <div className="profile-dropdown-wrapper" ref={profileMenuRef}>
          <button
            type="button"
            onClick={() => setProfileOpen((prev) => !prev)}
            className="profile-trigger-btn management-profile-trigger"
            aria-expanded={profileOpen}
            aria-haspopup="true"
            aria-label="Open profile menu"
          >
            <div
              className="avatar-circle management-avatar-circle"
              style={{
                backgroundColor: user?.role === 'SUPPORT_ADMIN' ? '#047857' : isGirls ? '#4338CA' : isBoys ? '#2563EB' : '#151B54',
                color: '#FFFFFF',
                fontWeight: 600,
                fontSize: '0.95rem',
                flexShrink: 0,
              }}
            >
              {getInitials()}
            </div>
            <div className="profile-text-desktop" style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', justifyContent: 'center', whiteSpace: 'nowrap' }}>
              <span className="profile-name" style={{ fontWeight: 600, color: '#0F172A', fontSize: '0.85rem', lineHeight: '1.2' }}>
                {getHeaderDisplayName()}
              </span>
              <span className="profile-roll management-role-tag" style={{ color: '#64748B', fontSize: '0.75rem', lineHeight: '1.2', marginTop: '2px' }}>
                {getHeaderRoleSubtitle()}
              </span>
            </div>
            <ChevronDown size={14} className="profile-chevron" style={{ marginLeft: '4px' }} />
          </button>

          {profileOpen && (
            <div className="profile-dropdown-menu" role="menu">
              <div className="dropdown-user-info">
                <div className="dropdown-user-name" style={{ fontSize: '0.925rem', fontWeight: 700, color: '#0F172A' }}>
                  {user?.name}
                </div>
                <div className="dropdown-user-email" style={{ fontSize: '0.8rem', color: '#64748B', marginTop: '2px' }}>
                  {user?.jntuNo}
                </div>
                <div className={`dropdown-user-badge ${user?.role === 'SUPPORT_ADMIN' ? 'role-badge-admin' : user?.role === 'WARDEN' || user?.role?.includes('CHIEF_WARDEN') ? 'role-badge-warden' : 'role-badge-admin'}`}>
                  <Shield size={12} style={{ marginRight: 4 }} />
                  {formatRole(user?.role)}
                </div>
                {user?.blockName && (
                  <div className="dropdown-user-sub" style={{ fontSize: '0.78rem', color: '#64748B', marginTop: '4px' }}>
                    Assigned: {user.blockName}
                  </div>
                )}
              </div>

              <div className="dropdown-menu-divider" style={{ height: '1px', backgroundColor: '#E2E8F0', margin: '0.5rem 0' }} />

              <button
                type="button"
                onClick={() => {
                  setProfileOpen(false);
                  onLogout();
                }}
                className="dropdown-signout-btn"
                role="menuitem"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  width: '100%',
                  padding: '0.6rem 0.75rem',
                  backgroundColor: 'transparent',
                  border: 'none',
                  borderRadius: '0.375rem',
                  color: '#DC2626',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'background-color 150ms ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#FEF2F2')}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
              >
                <LogOut size={16} />
                <span>Log Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
