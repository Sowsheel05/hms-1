import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Users,
  BedDouble,
  Footprints,
  FileText,
  AlertCircle,
  RotateCw,
  Lock,
  ArrowUpRight,
  CheckCircle2,
  Layers,
  Building,
  Receipt,
  UtensilsCrossed,
  History,
  ClipboardList,
  CreditCard,
  Landmark,
  Bell,
  Search,
  ArrowRight,
  Compass,
  X,
  Sparkles,
} from 'lucide-react';
import {
  managementApiService,
  ManagementDashboardData,
  AttentionItem,
} from '../services/api';
import { useManagementAuth } from '../context/ManagementAuthContext';
import {
  getRoleDashboardTitle,
  getRoleDashboardSubtitle,
  getRolePortalBadge,
  getRoleDisplayName,
} from '../utils/roleUtils';

interface ManagementDashboardPageProps {
  onNavigate?: (path: string) => void;
  onModuleNotice?: (moduleName: string) => void;
  onRefreshStateChange?: (isRefreshing: boolean, isConnected: boolean) => void;
  registerRefreshHandler?: (refreshFn: () => void) => void;
}

export interface AdminModuleDef {
  id: string;
  title: string;
  path: string;
  icon: React.ComponentType<{ size?: number; className?: string; style?: React.CSSProperties }>;
  category: 'Admissions & Rooms' | 'Student Movement' | 'Finance & Billing' | 'Services & Security';
  description: string;
  badge?: string;
  color: string;
  allowedRoles?: string[];
}

const ALL_MODULES: AdminModuleDef[] = [
  {
    id: 'hostel-applications',
    title: 'Hostel Applications',
    path: '/management/hostel-applications',
    icon: ClipboardList,
    category: 'Admissions & Rooms',
    description: 'Review incoming admission applications, verify student documents, and process enrollments.',
    badge: 'Admissions',
    color: '#2563EB',
  },
  {
    id: 'rooms',
    title: 'Room Allocation',
    path: '/management/rooms',
    icon: BedDouble,
    category: 'Admissions & Rooms',
    description: 'Allocate beds, reassign occupants, track bed statuses, and inspect room inventories.',
    badge: 'Rooms & Beds',
    color: '#059669',
  },
  {
    id: 'blocks',
    title: 'Block Management',
    path: '/management/blocks',
    icon: Building,
    category: 'Admissions & Rooms',
    description: 'Manage hostel blocks, wings, floors, room capacities, and gender configurations.',
    badge: 'Facilities',
    color: '#0284C7',
  },
  {
    id: 'outings',
    title: 'Outing Requests',
    path: '/management/outings',
    icon: Footprints,
    category: 'Student Movement',
    description: 'Review and approve day outing passes, monitor active gate movement, and track returns.',
    badge: 'Day Passes',
    color: '#D97706',
  },
  {
    id: 'leaves',
    title: 'Leaves & Suspension',
    path: '/management/leaves',
    icon: FileText,
    category: 'Student Movement',
    description: 'Process overnight leave requests, parent consent approvals, and disciplinary suspensions.',
    badge: 'Overnight Leaves',
    color: '#DC2626',
  },
  {
    id: 'outing-logs',
    title: 'Outing Log History',
    path: '/management/outing-logs',
    icon: ClipboardList,
    category: 'Student Movement',
    description: 'Examine gate security logs, verified QR checkouts, and biometric entry timestamps.',
    badge: 'Gate Logs',
    color: '#7C3AED',
  },
  {
    id: 'logs',
    title: 'Audit & Activity Logs',
    path: '/management/log-history',
    icon: History,
    category: 'Student Movement',
    description: 'Full administrative audit trail tracking state transitions, approvals, and system logs.',
    badge: 'Audit Trail',
    color: '#475569',
  },
  {
    id: 'fee-collection',
    title: 'Fee Collection',
    path: '/management/fee-collection',
    icon: Landmark,
    category: 'Finance & Billing',
    description: 'Record student cash/DD payments, generate printable digital receipts, and view payment logs.',
    badge: 'Cash Receipts',
    color: '#059669',
  },
  {
    id: 'fee-management',
    title: 'Fee Management',
    path: '/management/fee-management',
    icon: CreditCard,
    category: 'Finance & Billing',
    description: 'Configure fee structures, apply late payment penalties, and track pending dues.',
    badge: 'Dues & Structure',
    color: '#D97706',
  },
  {
    id: 'billing',
    title: 'Guest Billing',
    path: '/management/guest-billing',
    icon: Receipt,
    category: 'Finance & Billing',
    description: 'Create and track invoices for guest room stays, amenities, and visitor dining charges.',
    badge: 'Guest Stays',
    color: '#4F46E5',
  },
  {
    id: 'mess',
    title: 'Mess Management',
    path: '/management/mess',
    icon: UtensilsCrossed,
    category: 'Services & Security',
    description: 'View dining menus, dietary schedules, daily mess attendance, and meal distribution logs.',
    badge: 'Dining',
    color: '#EA580C',
  },
  {
    id: 'notifications',
    title: 'Notifications & Alerts',
    path: '/management/notifications',
    icon: Bell,
    category: 'Services & Security',
    description: 'Publish notices to students and staff, schedule announcements, and send urgent alerts.',
    badge: 'Broadcast',
    color: '#0284C7',
  },
  {
    id: 'users',
    title: 'User Management',
    path: '/management/users',
    icon: Users,
    category: 'Services & Security',
    description: 'Create and configure staff accounts, assign warden blocks, and manage system access.',
    badge: 'Admin Only',
    color: '#9333EA',
    allowedRoles: ['ADMIN', 'SUPER_ADMIN'],
  },
];

const CATEGORIES = [
  'ALL',
  'Admissions & Rooms',
  'Student Movement',
  'Finance & Billing',
  'Services & Security',
];

export const ManagementDashboardPage: React.FC<ManagementDashboardPageProps> = ({
  onNavigate,
  onModuleNotice,
  onRefreshStateChange,
  registerRefreshHandler,
}) => {
  const { user } = useManagementAuth();
  const [data, setData] = useState<ManagementDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isRealtimeConnected, setIsRealtimeConnected] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);

  const roleUpper = (user?.role || '').toUpperCase();
  const isOfficeStaff = roleUpper === 'OFFICE_STAFF' || roleUpper === 'STAFF' || roleUpper === 'FINANCE_OFFICER';
  const isWarden = !isOfficeStaff && (roleUpper === 'WARDEN' || roleUpper.includes('WARDEN'));
  const isAdmissionOfficer = roleUpper === 'ADMISSION_OFFICER';

  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [moduleSearch, setModuleSearch] = useState<string>('');

  const roleFilteredModules = useMemo(() => {
    return ALL_MODULES.filter((mod) => {
      if (mod.allowedRoles && (!user?.role || !mod.allowedRoles.includes(user.role))) {
        return false;
      }
      if (isWarden) {
        return !['fee-management', 'fee-collection', 'users'].includes(mod.id);
      }
      if (isAdmissionOfficer) {
        return ['hostel-applications', 'rooms', 'blocks', 'notifications'].includes(mod.id);
      }
      if (isOfficeStaff) {
        return ['fee-collection', 'fee-management', 'billing'].includes(mod.id);
      }
      return true;
    });
  }, [user?.role, isWarden, isAdmissionOfficer, isOfficeStaff]);

  const displayedModules = useMemo(() => {
    return roleFilteredModules.filter((mod) => {
      const matchesCategory = selectedCategory === 'ALL' || mod.category === selectedCategory;
      if (!matchesCategory) return false;

      if (!moduleSearch.trim()) return true;
      const q = moduleSearch.toLowerCase();
      return (
        mod.title.toLowerCase().includes(q) ||
        mod.description.toLowerCase().includes(q) ||
        mod.category.toLowerCase().includes(q) ||
        (mod.badge && mod.badge.toLowerCase().includes(q))
      );
    });
  }, [roleFilteredModules, selectedCategory, moduleSearch]);

  const onRefreshStateChangeRef = useRef(onRefreshStateChange);
  const isRefreshingRef = useRef(isRefreshing);
  const isRealtimeConnectedRef = useRef(isRealtimeConnected);

  useEffect(() => {
    onRefreshStateChangeRef.current = onRefreshStateChange;
    isRefreshingRef.current = isRefreshing;
    isRealtimeConnectedRef.current = isRealtimeConnected;
  });

  const fetchDashboardData = useCallback(async (isBackground = false) => {
    if (!isBackground) {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
      onRefreshStateChangeRef.current?.(true, isRealtimeConnectedRef.current);
    }
    setError(null);

    try {
      let response: ManagementDashboardData;
      try {
        response = await managementApiService.getDashboard();
      } catch (firstErr: any) {
        if (firstErr?.name === 'TypeError' || /failed to fetch/i.test(firstErr?.message || '')) {
          await new Promise((r) => setTimeout(r, 350));
          response = await managementApiService.getDashboard();
        } else {
          throw firstErr;
        }
      }
      setData(response);
      setLastRefreshedAt(new Date());
    } catch (err: any) {
      console.error('Failed to load dashboard data:', err);
      setError(err.message || 'Unable to load operational metrics. Please try again.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
      onRefreshStateChangeRef.current?.(false, isRealtimeConnectedRef.current);
    }
  }, []);

  const fetchDashboardDataRef = useRef(fetchDashboardData);
  useEffect(() => {
    fetchDashboardDataRef.current = fetchDashboardData;
  }, [fetchDashboardData]);

  useEffect(() => {
    fetchDashboardData(false);
  }, [fetchDashboardData]);

  // Register manual refresh handler with parent layout
  useEffect(() => {
    if (registerRefreshHandler) {
      registerRefreshHandler(() => fetchDashboardDataRef.current(true));
    }
  }, [registerRefreshHandler]);

  // Real-time SSE synchronization
  useEffect(() => {
    const unsubscribe = managementApiService.subscribeToEvents(
      (_event) => {
        fetchDashboardDataRef.current(true);
      },
      (connected) => {
        setIsRealtimeConnected(connected);
        onRefreshStateChangeRef.current?.(isRefreshingRef.current, connected);
      }
    );
    return () => unsubscribe();
  }, []);

  const handleAttentionClick = (item: AttentionItem) => {
    if (!item.isAvailable && onModuleNotice) {
      onModuleNotice(item.targetModule);
      return;
    }

    if (onNavigate) {
      const lowerMod = (item.targetModule || '').toLowerCase();
      const lowerCat = (item.category || '').toLowerCase();
      if (lowerMod.includes('leave') || lowerCat.includes('leave')) {
        onNavigate('/management/leaves');
      } else if (lowerMod.includes('outing') || lowerCat.includes('outing')) {
        onNavigate('/management/outings');
      } else if (lowerMod.includes('room') || lowerCat.includes('room') || lowerCat.includes('allocation')) {
        onNavigate('/management/rooms');
      } else if (lowerMod.includes('application') || lowerCat.includes('application')) {
        onNavigate('/management/hostel-applications');
      } else if (lowerMod.includes('block')) {
        onNavigate('/management/blocks');
      } else if (lowerMod.includes('fee collection') || lowerCat.includes('fee collection')) {
        onNavigate('/management/fee-collection');
      } else if (lowerMod.includes('fee') || lowerCat.includes('finance')) {
        onNavigate('/management/fee-management');
      } else if (lowerMod.includes('guest') || lowerMod.includes('billing')) {
        onNavigate('/management/guest-billing');
      } else if (lowerMod.includes('mess')) {
        onNavigate('/management/mess');
      } else if (lowerMod.includes('user')) {
        onNavigate('/management/users');
      } else if (lowerMod.includes('notification')) {
        onNavigate('/management/notifications');
      } else if (lowerMod.includes('log')) {
        onNavigate('/management/log-history');
      }
    }
  };

  const formatTimestamp = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch { return dateStr; }
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch { return dateStr; }
  };

  // Loading skeleton
  if (isLoading && !data) {
    return (
      <div className="management-dashboard-view" aria-busy="true">
        <div className="admin-dash-hero skeleton-block" style={{ height: '56px', borderRadius: '12px' }} />
        <div className="admin-summary-grid">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="admin-summary-card skeleton-card" style={{ minHeight: '115px' }} />
          ))}
        </div>
        <div className="admin-section-heading skeleton-block" style={{ height: '24px', width: '200px', margin: '1.25rem 0 0.85rem' }} />
        <div className="admin-modules-grid">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="admin-module-card skeleton-card" style={{ minHeight: '105px' }} />
          ))}
        </div>
      </div>
    );
  }

  // Error state
  if (error && !data) {
    return (
      <div className="management-dashboard-view">
        <div className="mgmt-error-card" role="alert">
          <AlertCircle size={40} className="mgmt-error-icon" />
          <h2 className="mgmt-error-title">Unable to Load Operational Dashboard</h2>
          <p className="mgmt-error-msg">{error}</p>
          <button
            type="button"
            onClick={() => fetchDashboardData(false)}
            className="btn-primary"
            style={{ marginTop: '1rem' }}
          >
            <RotateCw size={16} style={{ marginRight: '6px' }} />
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const residents = data.residents;
  const rooms = data.rooms;
  const requests = data.requests;
  const attentionItems = data.attention || [];
  const recentActivity = data.recentActivity || [];

  // Room occupancy donut chart values
  const totalR = rooms.totalRooms || 1;
  const occupiedPct = Math.round(((rooms.occupied || 0) / totalR) * 100);
  const partialPct = Math.round(((rooms.partiallyOccupied || 0) / totalR) * 100);
  const vacantPct = Math.max(0, 100 - occupiedPct - partialPct);
  const circ = 251.2;
  const strokeOccupied = (occupiedPct / 100) * circ;
  const strokePartial = (partialPct / 100) * circ;
  const strokeVacant = (vacantPct / 100) * circ;

  // Resident presence percentages
  const totalRes = residents.totalResidents || 1;
  const insidePct = Math.round((residents.currentlyInside / totalRes) * 100);
  const outsidePct = Math.round((residents.currentlyOutside / totalRes) * 100);
  const onLeavePct = Math.round((residents.onLeave / totalRes) * 100);
  const suspendedPct = Math.round((residents.suspended / totalRes) * 100);

  // Filter attention items by role
  const roleAttentionItems = attentionItems.filter((item) => {
    if (isOfficeStaff) {
      const lower = (item.category + ' ' + item.targetModule).toLowerCase();
      return lower.includes('fee') || lower.includes('billing');
    }
    if (isWarden) {
      const lower = (item.category + ' ' + item.targetModule).toLowerCase();
      return lower.includes('outing') || lower.includes('leave') || lower.includes('room') || lower.includes('occupancy');
    }
    return true;
  });

  return (
    <div className="management-dashboard-view">
      {/* ─────────────────────────────────────────────────────────────
          1. ROLE-SPECIFIC HERO HEADER
         ───────────────────────────────────────────────────────────── */}
      <div className="admin-dash-hero" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.4rem' }}>
            <span
              style={{
                background: isOfficeStaff ? '#FEF3C7' : isWarden ? '#CCFBF1' : 'rgba(21, 27, 84, 0.08)',
                color: isOfficeStaff ? '#B45309' : isWarden ? '#0F766E' : 'var(--primary-navy)',
                fontWeight: 800,
                fontSize: '0.72rem',
                letterSpacing: '0.06em',
                padding: '0.22rem 0.65rem',
                borderRadius: '6px',
                border: isOfficeStaff ? '1px solid #FDE68A' : isWarden ? '1px solid #99F6E4' : '1px solid rgba(21, 27, 84, 0.15)',
              }}
            >
              {getRolePortalBadge(user?.role)}
            </span>
            <span style={{ fontSize: '0.82rem', color: '#64748B' }}>
              Welcome back, <strong>{user?.name || getRoleDisplayName(user?.role)}</strong>
            </span>
          </div>
          <h1 className="admin-dash-title" style={{ margin: 0 }}>
            {getRoleDashboardTitle(user?.role)}
          </h1>
          <p className="admin-dash-subtitle" style={{ marginTop: '0.3rem', marginBottom: 0 }}>
            {getRoleDashboardSubtitle(user?.role)}
          </p>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          2. ROLE-SPECIFIC SUMMARY KPI OVERVIEW CARDS
         ───────────────────────────────────────────────────────────── */}
      <section className="admin-summary-grid" aria-label="Summary Overview">
        {/* Card 1: Total Students (Common to All Roles) */}
        <div
          className="admin-summary-card card-students"
          onClick={() => onNavigate?.('/management/hostel-applications')}
          style={{ cursor: 'pointer' }}
          title="View Student Records & Hostel Applications"
        >
          <div className="summary-card-header">
            <span className="summary-card-title">Total Students</span>
            <div className="summary-card-icon-wrap icon-blue">
              <Users size={18} />
            </div>
          </div>
          <div className="summary-card-value">
            {residents.totalStudents ?? residents.totalResidents}
          </div>
          <div className="summary-card-status status-neutral">
            {residents.newStudentsThisWeek && residents.newStudentsThisWeek > 0
              ? `+${residents.newStudentsThisWeek} NEW THIS WEEK`
              : 'ACADEMIC YEAR 2026-2027'}
          </div>
        </div>

        {/* OFFICE STAFF CARDS */}
        {isOfficeStaff ? (
          <>
            {/* Card 2: Fee Collection */}
            <div
              className="admin-summary-card card-rooms"
              onClick={() => onNavigate?.('/management/fee-collection')}
              style={{ cursor: 'pointer' }}
              title="Open Fee Collection & Receipt Counter"
            >
              <div className="summary-card-header">
                <span className="summary-card-title">Fee Collection</span>
                <div className="summary-card-icon-wrap icon-emerald">
                  <Landmark size={18} />
                </div>
              </div>
              <div className="summary-card-value" style={{ fontSize: '1.25rem' }}>
                Cash Receipts
              </div>
              <div className="summary-card-status status-positive">
                COLLECT & ISSUE RECEIPTS →
              </div>
            </div>

            {/* Card 3: Fee Management */}
            <div
              className="admin-summary-card card-leaves"
              onClick={() => onNavigate?.('/management/fee-management')}
              style={{ cursor: 'pointer' }}
              title="Open Fee Structures & Dues"
            >
              <div className="summary-card-header">
                <span className="summary-card-title">Fee Management</span>
                <div className="summary-card-icon-wrap icon-amber">
                  <CreditCard size={18} />
                </div>
              </div>
              <div className="summary-card-value" style={{ fontSize: '1.25rem' }}>
                Structure & Dues
              </div>
              <div className="summary-card-status status-neutral">
                FINES & REMINDERS →
              </div>
            </div>

            {/* Card 4: Guest Billing */}
            <div
              className="admin-summary-card card-outings"
              onClick={() => onNavigate?.('/management/guest-billing')}
              style={{ cursor: 'pointer' }}
              title="Open Guest Stays & Billing Register"
            >
              <div className="summary-card-header">
                <span className="summary-card-title">Guest Stays</span>
                <div className="summary-card-icon-wrap icon-indigo">
                  <Receipt size={18} />
                </div>
              </div>
              <div className="summary-card-value" style={{ fontSize: '1.25rem' }}>
                Guest Billing
              </div>
              <div className="summary-card-status status-neutral">
                INVOICES & STAYS →
              </div>
            </div>
          </>
        ) : isWarden ? (
          /* WARDEN CARDS */
          <>
            {/* Card 2: Room Occupancy */}
            <div
              className="admin-summary-card card-rooms"
              onClick={() => onNavigate?.('/management/rooms')}
              style={{ cursor: 'pointer' }}
              title="View Room Allocations and Vacant Beds"
            >
              <div className="summary-card-header">
                <span className="summary-card-title">Hostel Rooms</span>
                <div className="summary-card-icon-wrap icon-emerald">
                  <BedDouble size={18} />
                </div>
              </div>
              <div className="summary-card-value">
                {rooms.totalRooms}
              </div>
              <div className="summary-card-status status-positive">
                {rooms.occupancyPercentage}% OCCUPIED ({rooms.vacant} VACANT)
              </div>
            </div>

            {/* Card 3: Active Leaves */}
            <div
              className="admin-summary-card card-leaves"
              onClick={() => onNavigate?.('/management/leaves')}
              style={{ cursor: 'pointer' }}
              title="Review Active and Pending Leave Applications"
            >
              <div className="summary-card-header">
                <span className="summary-card-title">Active Leaves</span>
                <div className="summary-card-icon-wrap icon-amber">
                  <FileText size={18} />
                </div>
              </div>
              <div className="summary-card-value">
                {requests.activeLeaves ?? residents.onLeave ?? 0}
              </div>
              <div className="summary-card-status status-neutral">
                {requests.pendingLeaves > 0 ? `${requests.pendingLeaves} AWAITING APPROVAL` : 'ALL LEAVES PROCESSED'}
              </div>
            </div>

            {/* Card 4: Outings */}
            <div
              className="admin-summary-card card-outings"
              onClick={() => onNavigate?.('/management/outings')}
              style={{ cursor: 'pointer' }}
              title="Review Pending Movement Passes"
            >
              <div className="summary-card-header">
                <span className="summary-card-title">Pending Outings</span>
                <div className="summary-card-icon-wrap icon-indigo">
                  <Footprints size={18} />
                </div>
              </div>
              <div className="summary-card-value">
                {requests.pendingOutings}
              </div>
              <div className="summary-card-status status-warning">
                {requests.pendingOutings > 0 ? 'AWAITING APPROVAL →' : 'NONE PENDING'}
              </div>
            </div>
          </>
        ) : (
          /* ADMIN CARDS */
          <>
            {/* Card 2: Rooms */}
            <div
              className="admin-summary-card card-rooms"
              onClick={() => onNavigate?.('/management/rooms')}
              style={{ cursor: 'pointer' }}
              title="Manage Rooms and Capacity"
            >
              <div className="summary-card-header">
                <span className="summary-card-title">Rooms</span>
                <div className="summary-card-icon-wrap icon-emerald">
                  <BedDouble size={18} />
                </div>
              </div>
              <div className="summary-card-value">
                {rooms.totalRooms}
              </div>
              <div className="summary-card-status status-positive">
                {rooms.occupancyPercentage}% OCCUPIED
              </div>
            </div>

            {/* Card 3: Active Leaves */}
            <div
              className="admin-summary-card card-leaves"
              onClick={() => onNavigate?.('/management/leaves')}
              style={{ cursor: 'pointer' }}
              title="Review Leave Requests and Absence"
            >
              <div className="summary-card-header">
                <span className="summary-card-title">Active Leaves</span>
                <div className="summary-card-icon-wrap icon-amber">
                  <FileText size={18} />
                </div>
              </div>
              <div className="summary-card-value">
                {requests.activeLeaves ?? residents.onLeave ?? 0}
              </div>
              <div className="summary-card-status status-neutral">
                {requests.pendingLeaves > 0 ? `${requests.pendingLeaves} AWAITING APPROVAL` : 'ALL LEAVES PROCESSED'}
              </div>
            </div>

            {/* Card 4: Outings */}
            <div
              className="admin-summary-card card-outings"
              onClick={() => onNavigate?.('/management/outings')}
              style={{ cursor: 'pointer' }}
              title="Manage Movement Passes"
            >
              <div className="summary-card-header">
                <span className="summary-card-title">Outings</span>
                <div className="summary-card-icon-wrap icon-indigo">
                  <Footprints size={18} />
                </div>
              </div>
              <div className="summary-card-value">
                {requests.pendingOutings}
              </div>
              <div className="summary-card-status status-warning">
                AWAITING APPROVAL
              </div>
            </div>
          </>
        )}
      </section>

      {/* ─────────────────────────────────────────────────────────────
          3. OFFICE STAFF DEDICATED QUICK ACTIONS HUB
         ───────────────────────────────────────────────────────────── */}
      {isOfficeStaff && (
        <section
          style={{
            background: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: '16px',
            padding: '1.25rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
          aria-label="Staff Quick Actions"
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Sparkles size={20} style={{ color: '#D97706' }} />
              <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                Staff Quick Actions Hub
              </h2>
            </div>
            <span style={{ fontSize: '0.75rem', color: '#64748B', fontWeight: 600 }}>
              Primary Financial & Operational Workflows
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
            {/* Action 1: Fee Collection */}
            <div
              onClick={() => onNavigate?.('/management/fee-collection')}
              style={{
                background: '#F0FDF4',
                border: '1px solid #BBF7D0',
                borderRadius: '12px',
                padding: '1rem',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.4rem' }}>
                <div style={{ background: '#059669', color: '#FFF', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Landmark size={18} />
                </div>
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#065F46' }}>
                  Collect Fee & Issue Receipt
                </h3>
              </div>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#047857' }}>
                Accept student cash/DD payments, generate official receipt, and record in ledger.
              </p>
            </div>


            {/* Action 3: Fee Management */}
            <div
              onClick={() => onNavigate?.('/management/fee-management')}
              style={{
                background: '#FFFBEB',
                border: '1px solid #FDE68A',
                borderRadius: '12px',
                padding: '1rem',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.4rem' }}>
                <div style={{ background: '#D97706', color: '#FFF', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CreditCard size={18} />
                </div>
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#92400E' }}>
                  Fee Structures & Dues
                </h3>
              </div>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#B45309' }}>
                Configure monthly hostel dues, apply late penalties, and reconcile bank accounts.
              </p>
            </div>

            {/* Action 4: Guest Billing */}
            <div
              onClick={() => onNavigate?.('/management/guest-billing')}
              style={{
                background: '#EEF2FF',
                border: '1px solid #C7D2FE',
                borderRadius: '12px',
                padding: '1rem',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.4rem' }}>
                <div style={{ background: '#4F46E5', color: '#FFF', width: '32px', height: '32px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Receipt size={18} />
                </div>
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#3730A3' }}>
                  Guest Stays & Billing
                </h3>
              </div>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#4338CA' }}>
                Check in visiting parents or guests, generate itemized bills, and record settlement.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* ─────────────────────────────────────────────────────────────
          4. PROMINENT MANAGEMENT MODULES DIRECTORY
             (Solves Issue #7: Modules clearly visible & navigable on Admin & Staff Dashboards)
         ───────────────────────────────────────────────────────────── */}
      <section
        className="admin-modules-section"
        aria-label="Management Modules Directory"
        style={{
          background: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: '18px',
          padding: '1.35rem',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.03)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.15rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.25rem' }}>
              <Compass size={22} style={{ color: 'var(--primary-navy)' }} />
              <h2 className="admin-section-heading" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800 }}>
                {isOfficeStaff ? 'Office Staff Operational Modules' : isWarden ? 'Warden Management Modules' : 'Institutional Management Modules Directory'}
              </h2>
              <span style={{ fontSize: '0.75rem', background: '#F1F5F9', color: '#475569', padding: '0.18rem 0.6rem', borderRadius: '12px', fontWeight: 700 }}>
                {displayedModules.length} of {roleFilteredModules.length} Available
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748B' }}>
              Direct access to all institutional residential, administrative, financial, and student subsystems.
            </p>
          </div>

          {/* Quick Search Input */}
          <div style={{ position: 'relative', width: '280px', maxWidth: '100%' }}>
            <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: '#94A3B8', pointerEvents: 'none' }} />
            <input
              type="text"
              placeholder="Search modules..."
              value={moduleSearch}
              onChange={(e) => setModuleSearch(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem 2rem 0.55rem 2.25rem',
                fontSize: '0.85rem',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                background: '#F8FAFC',
                color: '#0F172A',
                outline: 'none',
              }}
            />
            {moduleSearch && (
              <button
                type="button"
                onClick={() => setModuleSearch('')}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#94A3B8',
                  padding: '2px',
                  display: 'flex',
                }}
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Category Filters */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginBottom: '1.25rem' }}>
          {CATEGORIES.map((cat) => {
            const isSelected = selectedCategory === cat;
            const count = cat === 'ALL'
              ? roleFilteredModules.length
              : roleFilteredModules.filter((m) => m.category === cat).length;

            if (count === 0 && cat !== 'ALL') return null;

            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.38rem 0.8rem',
                  borderRadius: '20px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  border: isSelected ? '1px solid var(--primary-navy)' : '1px solid #E2E8F0',
                  background: isSelected ? 'var(--primary-navy)' : '#FFFFFF',
                  color: isSelected ? '#FFFFFF' : '#475569',
                  boxShadow: isSelected ? '0 2px 6px rgba(21, 27, 84, 0.15)' : 'none',
                }}
              >
                <span>{cat}</span>
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '0.1rem 0.4rem',
                    borderRadius: '10px',
                    background: isSelected ? 'rgba(255, 255, 255, 0.25)' : '#F1F5F9',
                    color: isSelected ? '#FFFFFF' : '#64748B',
                  }}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Module Cards Grid */}
        {displayedModules.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', background: '#F8FAFC', borderRadius: '16px', border: '1px dashed #CBD5E1' }}>
            <p style={{ margin: 0, fontWeight: 600, color: '#475569' }}>No modules match "{moduleSearch}"</p>
            <p style={{ margin: '0.25rem 0 0.75rem', fontSize: '0.85rem', color: '#94A3B8' }}>Try adjusting your search query or selected category.</p>
            <button
              type="button"
              onClick={() => { setSelectedCategory('ALL'); setModuleSearch(''); }}
              className="btn-secondary"
              style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
            {displayedModules.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.id}
                  onClick={() => {
                    if (onNavigate) {
                      onNavigate(mod.path);
                    } else if (onModuleNotice) {
                      onModuleNotice(mod.title);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (onNavigate) onNavigate(mod.path);
                    }
                  }}
                  style={{
                    background: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '16px',
                    padding: '1.2rem',
                    display: 'flex',
                    flexDirection: 'column',
                    cursor: 'pointer',
                    transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                    position: 'relative',
                    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-3px)';
                    e.currentTarget.style.borderColor = mod.color;
                    e.currentTarget.style.boxShadow = `0 10px 24px -6px ${mod.color}25`;
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.borderColor = '#E2E8F0';
                    e.currentTarget.style.boxShadow = '0 1px 3px rgba(0, 0, 0, 0.02)';
                  }}
                  aria-label={`Open ${mod.title}`}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                    <div
                      style={{
                        width: '44px',
                        height: '44px',
                        borderRadius: '12px',
                        background: `${mod.color}15`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: mod.color,
                      }}
                    >
                      <Icon size={22} />
                    </div>
                    {mod.badge && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          padding: '0.2rem 0.55rem',
                          borderRadius: '8px',
                          background: '#F1F5F9',
                          color: '#475569',
                          letterSpacing: '0.02em',
                        }}
                      >
                        {mod.badge}
                      </span>
                    )}
                  </div>

                  <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#0F172A', margin: '0 0 0.35rem 0' }}>
                    {mod.title}
                  </h3>

                  <p style={{ fontSize: '0.82rem', color: '#64748B', margin: '0 0 0.85rem 0', lineHeight: 1.45, flex: 1 }}>
                    {mod.description}
                  </p>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.65rem', borderTop: '1px solid #F1F5F9', marginTop: 'auto' }}>
                    <span style={{ fontSize: '0.72rem', color: '#94A3B8', fontWeight: 600 }}>
                      {mod.category}
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.8rem', fontWeight: 700, color: mod.color }}>
                      Launch <ArrowRight size={14} />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ─────────────────────────────────────────────────────────────
          5. ACTIONABLE ATTENTION QUEUE
         ───────────────────────────────────────────────────────────── */}
      <section className="mgmt-section" aria-label="Actionable Operational Items">
        <div className="mgmt-section-header">
          <div>
            <h2 className="mgmt-section-title">
              {isOfficeStaff ? 'Financial & Billing Action Items' : isWarden ? 'Warden Approval Queue' : 'Requires Attention'}
            </h2>
            <p className="mgmt-section-subtitle">
              {isOfficeStaff ? 'Fee reconciliation alerts, pending dues, and guest billing items' : isWarden ? 'Pending outing passes, overnight leave authorizations, and warden review items' : 'Items requiring administrative review or operational clearance'}
            </p>
          </div>
          <span className="mgmt-attention-count-badge">{roleAttentionItems.length} items</span>
        </div>

        {roleAttentionItems.length === 0 ? (
          <div className="mgmt-empty-attention">
            <CheckCircle2 size={32} className="text-emerald" />
            <p className="mgmt-empty-title">All Caught Up</p>
            <p className="mgmt-empty-desc">No pending operational items requiring immediate clearance.</p>
          </div>
        ) : (
          <div className="mgmt-attention-grid">
            {roleAttentionItems.map((item) => {
              const urgencyClass =
                item.urgency === 'URGENT' ? 'severity-urgent'
                : item.urgency === 'HIGH' ? 'severity-high'
                : item.urgency === 'MEDIUM' ? 'severity-medium'
                : 'severity-low';

              return (
                <div
                  key={item.id}
                  onClick={() => handleAttentionClick(item)}
                  className={`mgmt-attention-card ${urgencyClass} ${!item.isAvailable ? 'disabled-target' : ''}`}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && handleAttentionClick(item)}
                  title={!item.isAvailable ? `${item.targetModule} is scheduled for a future module` : item.title}
                >
                  <div className="mgmt-attention-header">
                    <span className={`mgmt-severity-pill ${urgencyClass}`}>{item.urgency}</span>
                    <span className="mgmt-attention-module-tag">
                      {!item.isAvailable && <Lock size={11} style={{ marginRight: 3 }} />}
                      {item.category}
                    </span>
                  </div>
                  <div className="mgmt-attention-body">
                    <div className="mgmt-attention-count">{item.count}</div>
                    <div className="mgmt-attention-label">{item.title}</div>
                    {item.description && (
                      <div className="mgmt-attention-desc">{item.description}</div>
                    )}
                  </div>
                  <div className="mgmt-attention-footer">
                    <span className="mgmt-target-note">
                      {!item.isAvailable ? 'Module scheduled' : 'Review items'}
                    </span>
                    <ArrowUpRight size={14} className="mgmt-target-arrow" />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ─────────────────────────────────────────────────────────────
          6. VISUAL ANALYTICS (OCCUPANCY & RESIDENTIAL PRESENCE)
             (Displayed on Admin and Warden Dashboards)
         ───────────────────────────────────────────────────────────── */}
      {!isOfficeStaff && (
        <section className="mgmt-analytics-grid" aria-label="Visual Analytics">
          {/* Room Occupancy Donut */}
          <div className="mgmt-card analytics-card">
            <div className="mgmt-card-header">
              <div>
                <h3 className="mgmt-card-title">Room Occupancy Breakdown</h3>
                <p className="mgmt-card-subtitle">Authoritative bed and room allocations from PostgreSQL</p>
              </div>
              <span className="badge-pill">{rooms.totalRooms} total rooms</span>
            </div>

            <div className="mgmt-donut-container">
              <div className="donut-chart-wrapper">
                <svg width="140" height="140" viewBox="0 0 100 100" className="donut-chart">
                  <circle cx="50" cy="50" r="40" fill="transparent" stroke="#F1F5F9" strokeWidth="12" />
                  <circle cx="50" cy="50" r="40" fill="transparent" stroke="#E2E8F0" strokeWidth="12"
                    strokeDasharray={`${strokeVacant} ${circ}`} strokeDashoffset={0} transform="rotate(-90 50 50)" />
                  {strokePartial > 0 && (
                    <circle cx="50" cy="50" r="40" fill="transparent" stroke="#F59E0B" strokeWidth="12"
                      strokeDasharray={`${strokePartial} ${circ}`} strokeDashoffset={-strokeVacant} transform="rotate(-90 50 50)" />
                  )}
                  {strokeOccupied > 0 && (
                    <circle cx="50" cy="50" r="40" fill="transparent" stroke="#151B54" strokeWidth="12"
                      strokeDasharray={`${strokeOccupied} ${circ}`} strokeDashoffset={-(strokeVacant + strokePartial)} transform="rotate(-90 50 50)" />
                  )}
                </svg>
                <div className="donut-center-label">
                  <span className="donut-pct">{rooms.occupancyPercentage}%</span>
                  <span className="donut-sub">Occupied</span>
                </div>
              </div>

              <div className="donut-legend">
                <div className="legend-row">
                  <span className="legend-dot" style={{ backgroundColor: '#151B54' }} />
                  <span className="legend-label">Fully Occupied</span>
                  <span className="legend-val">{rooms.occupied} rooms</span>
                </div>
                <div className="legend-row">
                  <span className="legend-dot" style={{ backgroundColor: '#F59E0B' }} />
                  <span className="legend-label">Partially Occupied</span>
                  <span className="legend-val">{rooms.partiallyOccupied} rooms</span>
                </div>
                <div className="legend-row">
                  <span className="legend-dot" style={{ backgroundColor: '#CBD5E1' }} />
                  <span className="legend-label">Fully Vacant</span>
                  <span className="legend-val">{rooms.vacant} rooms</span>
                </div>
                <div className="legend-divider" />
                <div className="legend-row summary-row">
                  <span className="legend-label">Total Beds</span>
                  <span className="legend-val">{rooms.allocatedBeds} / {rooms.totalCapacity} allocated</span>
                </div>
              </div>
            </div>
          </div>

          {/* Resident Presence Distribution */}
          <div className="mgmt-card analytics-card">
            <div className="mgmt-card-header">
              <div>
                <h3 className="mgmt-card-title">Resident Presence Distribution</h3>
                <p className="mgmt-card-subtitle">Derived from gate movements, outings, and active passes</p>
              </div>
              <span className="badge-pill">{residents.totalResidents} residents</span>
            </div>

            <div className="presence-stack-container">
              <div className="presence-stacked-bar" role="progressbar" aria-label="Presence Distribution">
                <div className="bar-segment seg-inside" style={{ width: `${insidePct}%` }}
                  title={`Inside: ${residents.currentlyInside} (${insidePct}%)`} />
                <div className="bar-segment seg-outside" style={{ width: `${outsidePct}%` }}
                  title={`Outside: ${residents.currentlyOutside} (${outsidePct}%)`} />
                <div className="bar-segment seg-leave" style={{ width: `${onLeavePct}%` }}
                  title={`On Leave: ${residents.onLeave} (${onLeavePct}%)`} />
                <div className="bar-segment seg-suspended" style={{ width: `${suspendedPct}%` }}
                  title={`Suspended: ${residents.suspended} (${suspendedPct}%)`} />
              </div>

              <div className="presence-stat-list">
                <div className="presence-stat-item">
                  <div className="stat-bullet bg-emerald" />
                  <div className="stat-content">
                    <span className="stat-name">Inside Hostel</span>
                    <span className="stat-desc">Confirmed on premises</span>
                  </div>
                  <span className="stat-count">{residents.currentlyInside} ({insidePct}%)</span>
                </div>
                <div className="presence-stat-item">
                  <div className="stat-bullet bg-amber" />
                  <div className="stat-content">
                    <span className="stat-name">Currently Outside</span>
                    <span className="stat-desc">Gate pass active or verified exit</span>
                  </div>
                  <span className="stat-count">{residents.currentlyOutside} ({outsidePct}%)</span>
                </div>
                <div className="presence-stat-item">
                  <div className="stat-bullet bg-indigo" />
                  <div className="stat-content">
                    <span className="stat-name">On Approved Leave</span>
                    <span className="stat-desc">Multi-day sanctioned leave</span>
                  </div>
                  <span className="stat-count">{residents.onLeave} ({onLeavePct}%)</span>
                </div>
                <div className="presence-stat-item">
                  <div className="stat-bullet bg-crimson" />
                  <div className="stat-content">
                    <span className="stat-name">Suspended</span>
                    <span className="stat-desc">Disciplinary campus bar in effect</span>
                  </div>
                  <span className="stat-count">{residents.suspended} ({suspendedPct}%)</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ─────────────────────────────────────────────────────────────
          7. OPERATIONAL ACTIVITY AUDIT STREAM
         ───────────────────────────────────────────────────────────── */}
      <section className="mgmt-card mgmt-feed-section" aria-label="Operational Logs">
        <div className="mgmt-card-header mgmt-feed-header">
          <div>
            <h3 className="mgmt-card-title">Authoritative Operational Logs</h3>
            <p className="mgmt-card-subtitle">Real-time domain records from PostgreSQL ActivityLog</p>
          </div>
          {lastRefreshedAt && (
            <span style={{ fontSize: '0.75rem', color: '#94A3B8' }}>
              Synced {lastRefreshedAt.toLocaleTimeString()}
            </span>
          )}
        </div>

        <div className="mgmt-activity-feed">
          {recentActivity.length === 0 ? (
            <div className="mgmt-feed-empty">
              <Layers size={28} className="text-slate" />
              <p>No recent activity records logged.</p>
            </div>
          ) : (
            <div className="activity-timeline">
              {recentActivity.slice(0, 10).map((act) => (
                <div key={act.id} className="activity-item">
                  <div className="activity-dot-wrapper">
                    <div className="activity-dot" />
                    <div className="activity-line" />
                  </div>
                  <div className="activity-content">
                    <div className="activity-top">
                      <span className="activity-type-badge">{act.activityType}</span>
                      {act.student && (
                        <span className="activity-actor">{act.student.name} ({act.student.jntuNo})</span>
                      )}
                      <span className="activity-time">{formatDate(act.timestamp)} {formatTimestamp(act.timestamp)}</span>
                    </div>
                    <p className="activity-desc">{act.description}</p>
                    {act.student?.blockName && (
                      <div className="activity-meta">
                        <span>Block: {act.student.blockName}</span>
                        {act.student.roomNumber && <span> • Room {act.student.roomNumber}</span>}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
