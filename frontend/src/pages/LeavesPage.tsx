import React, { useState, useEffect, useCallback } from 'react';
import {
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Plus,
  RefreshCw,
  X,
  MapPin,
  Eye,
  Trash2,
  CalendarCheck,
  Home,
  Stethoscope,
  GraduationCap,
  Sparkles,
  Send,
  User,
  Copy,
  Check,
  Phone,
} from 'lucide-react';
import {
  apiService,
  LeavesData,
  LeaveRequestItem,
  CreateLeavePayload,
} from '../services/api';

export const LeavesPage: React.FC = () => {
  const [data, setData] = useState<LeavesData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [_isRefreshing, setIsRefreshing] = useState<boolean>(false);

  // Main Segmented View (Leaves vs Suspensions)
  const [activeSection, setActiveSection] = useState<'LEAVES' | 'SUSPENSIONS'>('LEAVES');

  // Filters & Tabs
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  // Modals
  const [isApplyModalOpen, setIsApplyModalOpen] = useState<boolean>(false);
  const [selectedLeaveId, setSelectedLeaveId] = useState<string | null>(null);
  const [selectedLeave, setSelectedLeave] = useState<LeaveRequestItem | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState<boolean>(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Cancellation
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelConfirmId, setCancelConfirmId] = useState<string | null>(null);

  // Notifications
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [realtimeNotice, setRealtimeNotice] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const handleCopyToken = (token: string) => {
    navigator.clipboard.writeText(token);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  // Form State
  const [leaveType, setLeaveType] = useState<string>('WEEKEND_PASS');
  const [destination, setDestination] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [emergencyContact, setEmergencyContact] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Clear toast notifications after 5 seconds
  useEffect(() => {
    if (actionSuccess) {
      const timer = setTimeout(() => setActionSuccess(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [actionSuccess]);

  useEffect(() => {
    if (actionError) {
      const timer = setTimeout(() => setActionError(null), 6000);
      return () => clearTimeout(timer);
    }
  }, [actionError]);

  useEffect(() => {
    if (realtimeNotice) {
      const timer = setTimeout(() => setRealtimeNotice(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [realtimeNotice]);

  /**
   * Fetch leaves data
   */
  const fetchLeaves = useCallback(async (isSilent = false) => {
    if (isSilent) setIsRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await apiService.getLeaves();
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Unable to load leave requests.');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  /**
   * Fetch authoritative leave detail
   */
  const fetchLeaveDetail = useCallback(async (id: string) => {
    setIsDetailLoading(true);
    setDetailError(null);

    try {
      const res = await apiService.getLeaveDetail(id);
      setSelectedLeave(res.leave);
    } catch (err: any) {
      setDetailError(err.message || 'Unable to load leave details.');
    } finally {
      setIsDetailLoading(false);
    }
  }, []);

  const handleOpenDetail = (id: string) => {
    setSelectedLeaveId(id);
    setSelectedLeave(null);
    fetchLeaveDetail(id);
  };

  /**
   * Real-time SSE Connection & Auto-Synchronization
   */
  useEffect(() => {
    fetchLeaves();

    const unsubscribe = apiService.subscribeToLeaveEvents((event) => {
      let message = 'Your leave records have been synchronized.';
      if (event.type === 'LEAVE_APPROVED') message = 'Your leave request has been APPROVED!';
      else if (event.type === 'LEAVE_REJECTED') message = 'Notice: Your leave request was rejected.';
      else if (event.type === 'SUSPENSION_CREATED') message = 'Important notice: Administrative disciplinary suspension recorded.';
      else if (event.type === 'SUSPENSION_LIFTED') message = 'Disciplinary suspension has been lifted. Account restored.';

      setRealtimeNotice(message);
      fetchLeaves(true);

      // If active detail modal matches updated leave, refresh detail as well
      if (selectedLeaveId && event.leaveId === selectedLeaveId) {
        fetchLeaveDetail(selectedLeaveId);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [fetchLeaves, fetchLeaveDetail, selectedLeaveId]);

  /**
   * Form submission handler
   */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Client-side validations
    if (!destination.trim() || destination.trim().length < 2) {
      setFormError('Please enter a valid destination address.');
      return;
    }

    if (!startDate || !endDate) {
      setFormError('Both departure and return dates are required.');
      return;
    }

    const start = new Date(startDate);
    const end = new Date(endDate);
    const now = new Date();
    const todayFloor = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (start < todayFloor) {
      setFormError('Start date cannot be in the past.');
      return;
    }

    if (start >= end) {
      setFormError('Return date must be strictly after departure date.');
      return;
    }

    const durationDays = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
    if (durationDays > 30) {
      setFormError('Maximum allowed leave duration is 30 days.');
      return;
    }

    if (!reason.trim() || reason.trim().length < 5) {
      setFormError('Please provide a reason of at least 5 characters.');
      return;
    }

    setIsSubmitting(true);

    try {
      const payload: CreateLeavePayload = {
        leaveType,
        destination: destination.trim(),
        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate).toISOString(),
        reason: reason.trim(),
        emergencyContact: emergencyContact.trim() || undefined,
      };

      const res = await apiService.createLeave(payload);
      setActionSuccess(`Leave application ${res.leave.requestNumber || ''} submitted successfully.`);

      // Reset form & close modal
      setDestination('');
      setStartDate('');
      setEndDate('');
      setReason('');
      setEmergencyContact('');
      setIsApplyModalOpen(false);

      // Refresh list
      fetchLeaves(true);
    } catch (err: any) {
      setFormError(err.message || 'Failed to submit leave application.');
    } finally {
      setIsSubmitting(false);
    }
  };

  /**
   * Cancel leave handler
   */
  const handleCancelLeave = async (id: string) => {
    setCancellingId(id);
    setActionError(null);

    try {
      await apiService.cancelLeave(id);
      setActionSuccess('Leave application cancelled successfully.');
      setCancelConfirmId(null);
      if (selectedLeaveId === id) {
        fetchLeaveDetail(id);
      }
      fetchLeaves(true);
    } catch (err: any) {
      setActionError(err.message || 'Failed to cancel leave request.');
    } finally {
      setCancellingId(null);
    }
  };

  /**
   * Formatting helpers
   */
  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const formatDateTime = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getLeaveTypeIcon = (type: string) => {
    switch (type) {
      case 'WEEKEND_PASS':
      case 'HOME_LEAVE':
        return <Home size={16} className="text-blue-600" />;
      case 'FESTIVAL_VACATION':
        return <Sparkles size={16} className="text-amber-600" />;
      case 'OFFICIAL_DUTY':
      case 'ACADEMIC':
        return <GraduationCap size={16} className="text-purple-600" />;
      case 'MEDICAL':
        return <Stethoscope size={16} className="text-emerald-600" />;
      case 'EMERGENCY':
        return <AlertTriangle size={16} className="text-rose-600" />;
      case 'SPECIAL_LEAVE':
      default:
        return <Sparkles size={16} className="text-amber-600" />;
    }
  };

  const getLeaveTypeLabel = (type: string) => {
    switch (type) {
      case 'WEEKEND_PASS':
        return 'Weekend Pass';
      case 'FESTIVAL_VACATION':
        return 'Festival / Vacation';
      case 'OFFICIAL_DUTY':
        return 'Official Duty (OD)';
      case 'HOME_LEAVE':
        return 'Home Visit';
      case 'MEDICAL':
        return 'Medical Leave';
      case 'ACADEMIC':
        return 'Academic / Conference / Exam';
      case 'EMERGENCY':
        return 'Family Emergency';
      case 'SPECIAL_LEAVE':
        return 'Special Permission';
      default:
        return type.replace('_', ' ');
    }
  };

  const getLeaveTypeClass = (type: string) => {
    switch (type) {
      case 'WEEKEND_PASS':
      case 'HOME_LEAVE':
        return 'type-home';
      case 'FESTIVAL_VACATION':
        return 'type-special';
      case 'OFFICIAL_DUTY':
      case 'ACADEMIC':
        return 'type-academic';
      case 'MEDICAL':
        return 'type-medical';
      case 'EMERGENCY':
        return 'type-emergency';
      case 'SPECIAL_LEAVE':
      default:
        return 'type-special';
    }
  };

  const renderStatusBadge = (effectiveStatus: string) => {
    switch (effectiveStatus) {
      case 'PENDING':
        return (
          <span className="leave-status-badge badge-pending">
            <Clock size={13} />
            Pending Approval
          </span>
        );
      case 'APPROVED':
        return (
          <span className="leave-status-badge badge-approved">
            <CalendarCheck size={13} />
            Approved (Upcoming)
          </span>
        );
      case 'ACTIVE':
        return (
          <span className="leave-status-badge badge-active">
            <span className="pulse-dot" />
            Currently On Leave
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="leave-status-badge badge-completed">
            <CheckCircle2 size={13} />
            Completed
          </span>
        );
      case 'REJECTED':
        return (
          <span className="leave-status-badge badge-rejected">
            <XCircle size={13} />
            Rejected
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="leave-status-badge badge-cancelled">
            <X size={13} />
            Cancelled
          </span>
        );
      default:
        return (
          <span className="leave-status-badge badge-completed">
            {effectiveStatus}
          </span>
        );
    }
  };

  // Filter requests
  const filteredRequests = (data?.requests || []).filter((req) => {
    // Status Filter
    if (statusFilter === 'PENDING' && req.effectiveStatus !== 'PENDING') return false;
    if (statusFilter === 'APPROVED' && req.effectiveStatus !== 'APPROVED' && req.effectiveStatus !== 'ACTIVE') return false;
    if (statusFilter === 'COMPLETED' && req.effectiveStatus !== 'COMPLETED') return false;
    if (statusFilter === 'REJECTED' && req.effectiveStatus !== 'REJECTED') return false;
    if (statusFilter === 'CANCELLED' && req.effectiveStatus !== 'CANCELLED') return false;

    // Type Filter
    if (typeFilter !== 'ALL' && req.leaveType !== typeFilter) return false;

    return true;
  });

  const isSuspended = data?.currentStatus === 'SUSPENDED';

  return (
    <div className="portal-page-container">
      {/* Real-time Notification Banner */}
      {realtimeNotice && (
        <div style={{
          position: 'fixed',
          top: '1rem',
          right: '1rem',
          zIndex: 9999,
          background: '#0F172A',
          color: '#FFFFFF',
          padding: '0.75rem 1rem',
          borderRadius: '12px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.25)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          border: '1px solid rgba(99, 102, 241, 0.4)'
        }}>
          <Sparkles size={18} style={{ color: '#FBBF24', flexShrink: 0 }} />
          <span style={{ fontSize: '0.875rem', fontWeight: 500 }}>{realtimeNotice}</span>
          <button
            onClick={() => setRealtimeNotice(null)}
            style={{ background: 'transparent', border: 'none', color: 'rgba(255,255,255,0.7)', cursor: 'pointer', marginLeft: '0.5rem', display: 'flex' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Success Banner */}
      {actionSuccess && (
        <div style={{
          padding: '0.875rem 1.25rem',
          background: '#ECFDF5',
          border: '1px solid #A7F3D0',
          borderRadius: '12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          color: '#065F46',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          marginBottom: '1rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <CheckCircle2 size={20} style={{ color: '#059669', flexShrink: 0 }} />
            <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>{actionSuccess}</span>
          </div>
          <button
            onClick={() => setActionSuccess(null)}
            style={{ background: 'transparent', border: 'none', color: '#047857', cursor: 'pointer', display: 'flex' }}
          >
            <X size={18} />
          </button>
        </div>
      )}

      {/* Action Error Banner */}
      {actionError && (
        <div style={{
          padding: '0.875rem 1.25rem',
          background: '#FEF2F2',
          border: '1px solid #FECACA',
          borderRadius: '12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          color: '#991B1B',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          marginBottom: '1rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <AlertTriangle size={20} style={{ color: '#DC2626', flexShrink: 0 }} />
            <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>{actionError}</span>
          </div>
          <button
            onClick={() => setActionError(null)}
            style={{ background: 'transparent', border: 'none', color: '#B91C1C', cursor: 'pointer', display: 'flex' }}
          >
            <X size={18} />
          </button>
        </div>
      )}

      {/* Page Header */}
      <div className="portal-page-header">
        <div>
          <h1 className="portal-page-title">Leaves & Suspension</h1>
          <p className="portal-page-desc">
            Manage your temporary hostel leave requests, track approval status, and review administrative notices.
          </p>
        </div>
        <div className="portal-header-actions">
          <button
            type="button"
            className={`btn-primary-action ${isSuspended ? 'opacity-60 cursor-not-allowed' : ''}`}
            onClick={() => {
              if (isSuspended) {
                setActionError('Leave application blocked: Your account is currently suspended.');
              } else {
                setIsApplyModalOpen(true);
              }
            }}
            disabled={isSuspended}
          >
            <Plus size={18} />
            <span>Apply for Leave</span>
          </button>
        </div>
      </div>

      {/* Top Segmented Navigation: LEAVES vs SUSPENSIONS */}
      <div className="student-segmented-nav">
        <button
          type="button"
          onClick={() => setActiveSection('LEAVES')}
          className={`student-segmented-btn ${activeSection === 'LEAVES' ? 'active' : ''}`}
        >
          <CalendarCheck size={16} />
          <span>Leave Applications</span>
          {data && (
            <span className="student-segmented-badge">
              {data.summary.total}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('SUSPENSIONS')}
          className={`student-segmented-btn ${activeSection === 'SUSPENSIONS' ? 'active' : ''}`}
        >
          <ShieldAlert size={16} />
          <span>Hostel Suspensions</span>
          {isSuspended ? (
            <span className="student-segmented-badge-alert">
              ACTIVE
            </span>
          ) : (
            <span className="student-segmented-badge">
              {data?.suspensions?.length || 0}
            </span>
          )}
        </button>
      </div>

      {/* Loading state */}
      {loading && !data && (
        <div className="p-12 text-center">
          <div className="inline-block w-8 h-8 border-4 border-primary-navy border-t-transparent rounded-full animate-spin"></div>
          <p className="mt-4 text-sm text-slate-500 font-medium">Loading authoritative leave records...</p>
        </div>
      )}

      {/* General Error state */}
      {error && !data && (
        <div className="p-8 text-center bg-rose-50 border border-rose-200 rounded-2xl">
          <AlertTriangle size={36} className="mx-auto text-rose-500 mb-3" />
          <h3 className="text-base font-bold text-rose-900">Failed to load records</h3>
          <p className="text-sm text-rose-700 mt-1 mb-4">{error}</p>
          <button
            onClick={() => fetchLeaves()}
            className="btn-primary-action"
          >
            Retry
          </button>
        </div>
      )}

      {data && (
        <>
          {activeSection === 'LEAVES' ? (
            <>
              {/* Phase 14 & Phase 5: Student Authoritative Status Banner */}
              <div>
                {data.currentStatus === 'SUSPENDED' && data.activeSuspension ? (
                  <div className="suspension-alert-banner">
                    <div className="suspension-alert-icon">
                      <ShieldAlert size={28} />
                    </div>
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="suspension-badge">Account Suspended</span>
                          <span className="text-xs font-semibold text-rose-700">
                            Disciplinary Administrative Order
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-rose-800 bg-rose-100 px-2.5 py-1 rounded-md">
                          Enforced Until: {formatDate(data.activeSuspension.endDate)}
                        </span>
                      </div>

                      <h2 className="text-lg font-bold text-rose-950 mt-2 mb-1">
                        Disciplinary Suspension Active
                      </h2>
                      <p className="text-sm text-rose-800">
                        <strong>Reason:</strong> {data.activeSuspension.reason}
                      </p>
                      {data.activeSuspension.remarks && (
                        <p className="text-xs text-rose-700 mt-1 bg-white/70 p-2 rounded-lg border border-rose-200">
                          <strong>Administrative Remarks:</strong> {data.activeSuspension.remarks}
                        </p>
                      )}
                      <div className="mt-3 flex items-center gap-2 text-xs font-medium text-rose-800">
                        <AlertTriangle size={14} className="shrink-0" />
                        <span>
                          Under hostel administrative rules, leave requests and gate outing permissions are prohibited during suspension.
                        </span>
                      </div>
                    </div>
                  </div>
                ) : data.currentStatus === 'ON_LEAVE' && data.activeLeave ? (
                  <div className="active-leave-banner">
                    <div className="active-leave-icon">
                      <CalendarCheck size={28} />
                    </div>
                    <div className="flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="leave-status-badge badge-active">
                            <span className="pulse-dot" />
                            Currently On Leave
                          </span>
                          <span className={`leave-type-pill ${getLeaveTypeClass(data.activeLeave.leaveType)}`}>
                            {getLeaveTypeLabel(data.activeLeave.leaveType)}
                          </span>
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            backgroundColor: 'rgba(21, 27, 84, 0.08)',
                            color: '#151B54',
                            padding: '0.15rem 0.55rem',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            fontWeight: 700
                          }}>
                            <User size={13} />
                            <span>{data.student.name}</span>
                            <span style={{ fontFamily: 'monospace', color: '#0284C7' }}>({data.student.jntuNo})</span>
                          </span>
                        </div>
                        <span className="leave-request-id font-mono">
                          Token: {data.activeLeave.requestNumber}
                        </span>
                      </div>

                      <h2 className="text-lg font-bold text-indigo-950 mt-2 mb-1">
                        Active Leave Period in Progress
                      </h2>
                      <p className="text-sm text-indigo-800">
                        Pass Holder: <strong>{data.student.name} ({data.student.jntuNo})</strong> · Phone: <strong>{data.activeLeave.studentPhone || data.student.phone || '+91 98765 43210'}</strong> · Room {data.student.roomNumber || '—'} · Destination: <strong>{data.activeLeave.destination}</strong> · Expected return by{' '}
                        <strong>{formatDate(data.activeLeave.endDate)}</strong> ({data.activeLeave.durationDays} days total)
                      </p>
                      {data.activeLeave.approvedBy && (
                        <p className="text-xs text-indigo-700 mt-1">
                          Approved by: {data.activeLeave.approvedBy}
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="resident-status-card">
                    <div className="resident-info-group">
                      <div className="resident-icon-box">
                        <ShieldCheck size={24} />
                      </div>
                      <div>
                        <div className="resident-title-row">
                          <span className="resident-status-title">
                            Resident Status: Active in Hostel
                          </span>
                          <span className="resident-badge-active">
                            Good Standing
                          </span>
                        </div>
                        <p className="resident-meta-text">
                          <strong>{data.student.name}</strong> ({data.student.jntuNo}) ·{' '}
                          {data.student.blockName || 'Hostel'} - Room {data.student.roomNumber || 'Assigned'}
                        </p>
                      </div>
                    </div>
                    <div className="resident-status-aside">
                      <span className="resident-aside-label">Pending Applications</span>
                      <span className="resident-aside-value">
                        {data.summary.pending} request{data.summary.pending !== 1 ? 's' : ''}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Phase 8: KPI Statistics Summary */}
              <div className="leaves-kpi-grid">
                <div className="leave-kpi-card">
                  <span className="kpi-title">Total Leaves</span>
                  <span className="kpi-number">{data.summary.total}</span>
                  <span className="kpi-subtext">All-time applications</span>
                </div>

                <div className="leave-kpi-card">
                  <span className="kpi-title" style={{ color: '#B45309' }}>Pending</span>
                  <span className="kpi-number" style={{ color: '#92400E' }}>{data.summary.pending}</span>
                  <span className="kpi-subtext">Awaiting warden review</span>
                </div>

                <div className="leave-kpi-card">
                  <span className="kpi-title" style={{ color: '#047857' }}>Approved / Active</span>
                  <span className="kpi-number" style={{ color: '#065F46' }}>
                    {data.summary.approved + data.summary.active}
                  </span>
                  <span className="kpi-subtext">
                    {data.summary.active} currently active
                  </span>
                </div>

                <div className="leave-kpi-card">
                  <span className="kpi-title">Completed</span>
                  <span className="kpi-number">{data.summary.completed}</span>
                  <span className="kpi-subtext">Concluded leaves</span>
                </div>

                <div className="leave-kpi-card">
                  <span className="kpi-title" style={{ color: '#BE123C' }}>Rejected / Cancelled</span>
                  <span className="kpi-number" style={{ color: '#9F1239' }}>
                    {data.summary.rejected + data.summary.cancelled}
                  </span>
                  <span className="kpi-subtext">
                    {data.summary.rejected} rejected · {data.summary.cancelled} cancelled
                  </span>
                </div>
              </div>

              {/* Filters & Tabs Bar */}
              <div className="leaves-filter-toolbar">
                {/* Status Filter Tabs */}
                <div className="filter-pills-group">
                  {[
                    { key: 'ALL', label: 'All', count: data.summary.total },
                    { key: 'PENDING', label: 'Pending', count: data.summary.pending },
                    { key: 'APPROVED', label: 'Approved', count: data.summary.approved + data.summary.active },
                    { key: 'COMPLETED', label: 'Completed', count: data.summary.completed },
                    { key: 'REJECTED', label: 'Rejected', count: data.summary.rejected },
                    { key: 'CANCELLED', label: 'Cancelled', count: data.summary.cancelled },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`filter-pill-btn ${statusFilter === tab.key ? 'active' : ''}`}
                    >
                      <span>{tab.label}</span>
                      <span className="filter-pill-count">{tab.count}</span>
                    </button>
                  ))}
                </div>

                {/* Leave Type Selector */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                  <label htmlFor="leave-type-filter" style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748B', whiteSpace: 'nowrap' }}>
                    Type:
                  </label>
                  <select
                    id="leave-type-filter"
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="portal-select"
                    style={{ minWidth: '180px' }}
                  >
                    <option value="ALL">All Categories</option>
                    <option value="WEEKEND_PASS">Weekend Pass</option>
                    <option value="FESTIVAL_VACATION">Festival / Vacation</option>
                    <option value="OFFICIAL_DUTY">Official Duty (OD)</option>
                    <option value="ACADEMIC">Academic / Exam</option>
                    <option value="MEDICAL">Medical Leave</option>
                    <option value="EMERGENCY">Family Emergency</option>
                    <option value="HOME_LEAVE">Home Visit</option>
                    <option value="SPECIAL_LEAVE">Special Permission</option>
                  </select>
                </div>
              </div>

              {/* Phase 8 & 14: Leave Requests List */}
              {filteredRequests.length === 0 ? (
                <div className="empty-state-container">
                  <div style={{
                    width: '4rem',
                    height: '4rem',
                    background: '#F1F5F9',
                    color: '#94A3B8',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto 0.75rem auto'
                  }}>
                    <Calendar size={32} />
                  </div>
                  <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#1E293B', marginBottom: '0.35rem' }}>No Leave Requests Found</h3>
                  <p style={{ fontSize: '0.875rem', color: '#64748B', maxWidth: '28rem', margin: '0 auto 0.75rem auto', lineHeight: 1.5 }}>
                    {statusFilter !== 'ALL' || typeFilter !== 'ALL'
                      ? 'No applications match your selected filter criteria.'
                      : 'You have not submitted any leave applications yet. When you need to be away from the hostel, apply using the button below.'}
                  </p>
                  {!isSuspended && (
                    <button
                      type="button"
                      onClick={() => setIsApplyModalOpen(true)}
                      className="btn-primary-action inline-flex"
                    >
                      <Plus size={16} />
                      <span>Apply for Leave</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="leaves-cards-list">
                  {filteredRequests.map((req) => (
                    <div key={req.id} className="leave-card">
                      {/* Card Header: Type Badge, ID, Date Applied, & Status Badge */}
                      <div className="leave-card-header">
                        <div className="leave-card-top-left">
                          <div className={`leave-type-pill ${getLeaveTypeClass(req.leaveType)}`}>
                            {getLeaveTypeIcon(req.leaveType)}
                            <span>{getLeaveTypeLabel(req.leaveType)}</span>
                          </div>
                          <span className="leave-request-id">
                            {req.requestNumber || 'LEV-PENDING'}
                          </span>
                          <span className="text-xs text-slate-400">
                            · Applied {formatDate(req.createdAt)}
                          </span>
                        </div>
                        <div>{renderStatusBadge(req.effectiveStatus)}</div>
                      </div>

                      <div className="leave-card-body">
                        {/* Applicant Identity Badge */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.5rem',
                          padding: '0.4rem 0.65rem',
                          backgroundColor: '#F8FAFC',
                          borderRadius: '8px',
                          border: '1px solid #E2E8F0',
                          marginBottom: '0.65rem'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                            <User size={14} style={{ color: '#151B54', flexShrink: 0 }} />
                            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {req.student?.name || data?.student.name || 'Resident'}
                            </span>
                            <span style={{
                              backgroundColor: '#EEF2FF',
                              color: '#151B54',
                              padding: '0.1rem 0.4rem',
                              borderRadius: '4px',
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              fontFamily: 'monospace'
                            }}>
                              {req.student?.jntuNo || data?.student.jntuNo || 'ID'}
                            </span>
                          </div>
                          <span style={{ fontSize: '0.72rem', color: '#64748B', fontWeight: 600, flexShrink: 0 }}>
                            {req.student?.blockName || data?.student.blockName || 'Hostel'} · Rm {req.student?.roomNumber || data?.student.roomNumber || '—'}
                          </span>
                        </div>

                        <div>
                          {/* Date Range & Duration */}
                          <div className="leave-dates-box">
                            <div className="date-node">
                              <span className="date-label">Departure</span>
                              <span className="date-value">{formatDate(req.startDate)}</span>
                            </div>
                            <div className="duration-arrow">
                              <span className="duration-text">{req.durationDays} day{req.durationDays !== 1 ? 's' : ''}</span>
                              <div className="arrow-line" />
                            </div>
                            <div className="date-node">
                              <span className="date-label">Return</span>
                              <span className="date-value">{formatDate(req.endDate)}</span>
                            </div>
                          </div>

                          {/* Destination */}
                          <div className="leave-meta-row">
                            <MapPin size={15} className="text-slate-400 shrink-0 mt-0.5" />
                            <span className="text-slate-700 font-medium">{req.destination}</span>
                          </div>

                          {/* Reason */}
                          <div className="leave-reason-text">
                            "{req.reason}"
                          </div>
                        </div>

                        {/* Card Actions */}
                        <div className="leave-card-actions">
                          <button
                            type="button"
                            onClick={() => handleOpenDetail(req.id)}
                            className="btn-secondary-action"
                            style={{ fontSize: '0.8rem', padding: '0.5rem 0.85rem' }}
                          >
                            <Eye size={14} />
                            <span>View Details</span>
                          </button>

                          {req.status === 'PENDING' && (
                            <>
                              {cancelConfirmId === req.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleCancelLeave(req.id)}
                                    disabled={cancellingId === req.id}
                                    className="btn-destructive-action"
                                    style={{ fontSize: '0.8rem', padding: '0.5rem 0.75rem' }}
                                  >
                                    {cancellingId === req.id ? '...' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setCancelConfirmId(null)}
                                    className="btn-secondary-action"
                                    style={{ fontSize: '0.8rem', padding: '0.5rem 0.75rem' }}
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setCancelConfirmId(req.id)}
                                  className="btn-destructive-action"
                                  style={{ fontSize: '0.8rem', padding: '0.5rem 0.85rem' }}
                                >
                                  <Trash2 size={13} />
                                  <span>Cancel</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            /* Dedicated Hostel Suspensions Section */
            <div className="flex flex-col gap-6">
              {/* Disciplinary Standing Overview Banner */}
              {data.currentStatus === 'SUSPENDED' && data.activeSuspension ? (
                <div className="suspension-alert-banner">
                  <div className="suspension-alert-icon">
                    <ShieldAlert size={28} />
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="suspension-badge">Active Disciplinary Suspension</span>
                        <span className="text-xs font-semibold text-rose-700">
                          Administrative Action
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-rose-800 bg-rose-100 px-2.5 py-1 rounded-md">
                        Enforced Until: {formatDate(data.activeSuspension.endDate)}
                      </span>
                    </div>

                    <h2 className="text-lg font-bold text-rose-950 mt-2 mb-1">
                      Account Under Disciplinary Suspension
                    </h2>
                    <p className="text-sm text-rose-800">
                      <strong>Grounds:</strong> {data.activeSuspension.reason}
                    </p>
                    {data.activeSuspension.remarks && (
                      <p className="text-xs text-rose-700 mt-1 bg-white/70 p-2.5 rounded-lg border border-rose-200">
                        <strong>Administrative Remarks:</strong> {data.activeSuspension.remarks}
                      </p>
                    )}
                    <div className="mt-3 flex items-center gap-2 text-xs font-medium text-rose-800">
                      <AlertTriangle size={14} className="shrink-0" />
                      <span>
                        Under hostel administrative rules, gate outing requests and leave permissions are blocked while under suspension.
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{
                  padding: '1.5rem',
                  background: 'rgba(236, 253, 245, 0.7)',
                  border: '1px solid #A7F3D0',
                  borderRadius: '16px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '1rem',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                }}>
                  <div style={{
                    width: '3rem',
                    height: '3rem',
                    background: '#D1FAE5',
                    color: '#047857',
                    borderRadius: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <ShieldCheck size={28} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem', flexWrap: 'wrap' }}>
                      <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#064E3B' }}>
                        Disciplinary Record in Good Standing
                      </h3>
                      <span style={{
                        padding: '0.15rem 0.65rem',
                        background: '#D1FAE5',
                        color: '#065F46',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        borderRadius: '9999px'
                      }}>
                        Clean Status
                      </span>
                    </div>
                    <p style={{ fontSize: '0.875rem', color: '#065F46', lineHeight: 1.6 }}>
                      You currently have no active administrative suspensions or disciplinary restrictions. You are fully eligible for hostel gate outings, mess reservations, and leave requests subject to standard warden authorizations.
                    </p>
                  </div>
                </div>
              )}

              {/* Historical Disciplinary Log */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#0F172A' }}>Historical Disciplinary Records</h3>
                    <p style={{ fontSize: '0.75rem', color: '#64748B' }}>Official log of past and present disciplinary administrative actions</p>
                  </div>
                  <span style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    color: '#475569',
                    background: '#F1F5F9',
                    padding: '0.25rem 0.75rem',
                    borderRadius: '9999px'
                  }}>
                    {data.suspensions?.length || 0} Record{data.suspensions?.length !== 1 ? 's' : ''}
                  </span>
                </div>

                {(!data.suspensions || data.suspensions.length === 0) ? (
                  <div className="empty-state-container" style={{
                    background: '#FFFFFF',
                    border: '1px solid #E2E8F0',
                    borderRadius: '16px',
                    padding: '2.5rem',
                    textAlign: 'center'
                  }}>
                    <div style={{
                      width: '3.5rem',
                      height: '3.5rem',
                      background: '#ECFDF5',
                      color: '#059669',
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      margin: '0 auto 0.75rem auto'
                    }}>
                      <ShieldCheck size={28} />
                    </div>
                    <h4 style={{ fontSize: '1rem', fontWeight: 700, color: '#1E293B', marginBottom: '0.25rem' }}>No Disciplinary Suspensions Recorded</h4>
                    <p style={{ fontSize: '0.875rem', color: '#64748B', maxWidth: '28rem', margin: '0 auto', lineHeight: 1.5 }}>
                      Your administrative record is clean. No disciplinary actions or hostel suspensions have been issued for your student account.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {data.suspensions.map((s) => {
                      const isOrderActive = s.status === 'ACTIVE' && new Date(s.endDate) >= new Date();
                      return (
                        <div
                          key={s.id}
                          className={`student-suspension-card ${isOrderActive ? 'active-order' : ''}`}
                        >
                          <div className="student-suspension-header">
                            <div className="student-suspension-order-title">
                              {isOrderActive ? (
                                <ShieldAlert size={18} className="text-rose-600 shrink-0" />
                              ) : (
                                <CheckCircle2 size={18} className="text-slate-500 shrink-0" />
                              )}
                              <span>Order #{s.id.slice(0, 8).toUpperCase()}</span>
                              <span className="text-xs font-normal text-slate-400">
                                · Issued by {s.createdBy || 'Hostel Administration'}
                              </span>
                            </div>
                            <div>
                              {isOrderActive ? (
                                <span className="student-status-badge rejected">
                                  Active Suspension
                                </span>
                              ) : (
                                <span className="student-status-badge closed">
                                  Concluded / Lifted
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                                Effective Duration
                              </span>
                              <div className="flex items-center gap-2 text-slate-800 font-semibold">
                                <Calendar size={15} className="text-slate-400" />
                                <span>{formatDate(s.startDate)} — {formatDate(s.endDate)}</span>
                              </div>
                            </div>
                            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                                Grounds / Reason
                              </span>
                              <span className="text-slate-800 font-medium">{s.reason}</span>
                            </div>
                          </div>

                          {s.remarks && (
                            <div className="text-xs p-3 bg-amber-50/70 border border-amber-200 rounded-xl text-amber-900">
                              <strong>Administrative Remarks:</strong> {s.remarks}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Phase 9: Apply for Leave Modal */}
      {isApplyModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-dialog-box">
            <div className="modal-header-bar">
              <div>
                <h3 className="modal-header-title">Apply for Hostel Leave</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Submit temporary leave request for warden authorization
                </p>
              </div>
              <button
                type="button"
                className="btn-modal-close"
                onClick={() => {
                  setIsApplyModalOpen(false);
                  setFormError(null);
                }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="modal-body-scrollable">
                {formError && (
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2">
                    <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* Leave Type */}
                <div className="form-group-clean">
                  <label className="form-label-clean">
                    Leave Category <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value)}
                    className="portal-select"
                    required
                  >
                    <option value="WEEKEND_PASS">Weekend Pass</option>
                    <option value="FESTIVAL_VACATION">Festival / Vacation</option>
                    <option value="OFFICIAL_DUTY">Official Duty (OD)</option>
                    <option value="ACADEMIC">Academic / Conference / Exam</option>
                    <option value="MEDICAL">Medical Leave / Treatment</option>
                    <option value="EMERGENCY">Family Emergency</option>
                    <option value="HOME_LEAVE">Home Visit (Family Visit)</option>
                    <option value="SPECIAL_LEAVE">Special Permission</option>
                  </select>
                </div>

                {/* Destination */}
                <div className="form-group-clean">
                  <label className="form-label-clean">
                    Destination Address / City <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={destination}
                    onChange={(e) => setDestination(e.target.value)}
                    placeholder="e.g. Plot 42, Jubilee Hills, Hyderabad"
                    className="portal-input"
                    required
                    maxLength={150}
                  />
                </div>

                {/* Dates Grid */}
                <div className="form-grid-2col">
                  <div className="form-group-clean">
                    <label className="form-label-clean">
                      Departure Date <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="portal-input"
                      required
                    />
                  </div>
                  <div className="form-group-clean">
                    <label className="form-label-clean">
                      Return Date <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="portal-input"
                      required
                    />
                  </div>
                </div>

                {/* Reason */}
                <div className="form-group-clean">
                  <label className="form-label-clean">
                    Reason for Leave <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="State the purpose of your leave in detail (minimum 5 characters)..."
                    className="portal-textarea"
                    required
                    minLength={5}
                    maxLength={500}
                  />
                </div>

                {/* Emergency Contact */}
                <div className="form-group-clean">
                  <label className="form-label-clean">
                    Parent / Emergency Contact Number
                  </label>
                  <input
                    type="tel"
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="portal-input"
                  />
                </div>
              </div>

              <div className="modal-footer-bar">
                <button
                  type="button"
                  className="btn-secondary-action"
                  onClick={() => setIsApplyModalOpen(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary-action"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw size={16} className="spin-icon" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Send size={16} />
                      <span>Submit Application</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Phase 10: Authoritative Leave Details Modal */}
      {selectedLeaveId && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-dialog-box" style={{ maxWidth: '640px' }}>
            <div className="modal-header-bar">
              <div>
                <h3 className="modal-header-title">Leave Request Details</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Authoritative hostel administration verification record
                </p>
              </div>
              <button
                type="button"
                className="btn-modal-close"
                onClick={() => setSelectedLeaveId(null)}
              >
                <X size={20} />
              </button>
            </div>

            {isDetailLoading && (
              <div className="p-12 text-center">
                <div className="inline-block w-8 h-8 border-4 border-primary-navy border-t-transparent rounded-full animate-spin"></div>
                <p className="mt-3 text-sm text-slate-500 font-medium">Retrieving authoritative leave details...</p>
              </div>
            )}

            {detailError && (
              <div className="p-6 text-center text-rose-600 text-sm">
                <AlertTriangle size={24} className="mx-auto mb-2 text-rose-500" />
                <p>{detailError}</p>
              </div>
            )}

            {selectedLeave && (
              <div>
                <div className="modal-body-scrollable">
                  {/* Official Digital Leave Gate Pass Slip */}
                  <div style={{
                    background: 'linear-gradient(135deg, #151B54 0%, #1E293B 100%)',
                    color: '#FFFFFF',
                    borderRadius: '12px',
                    padding: '1.1rem 1.25rem',
                    marginBottom: '1.25rem',
                    boxShadow: '0 4px 14px rgba(21, 27, 84, 0.2)',
                    border: '1px solid rgba(255, 255, 255, 0.1)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255,255,255,0.15)', paddingBottom: '0.65rem', marginBottom: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <ShieldCheck size={18} style={{ color: '#38BDF8' }} />
                        <span style={{ fontSize: '0.75rem', fontWeight: 800, letterSpacing: '0.08em', color: '#93C5FD', textTransform: 'uppercase' }}>
                          Official Hostel Leave Gate Pass
                        </span>
                      </div>
                      <span style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '0.15rem 0.55rem',
                        borderRadius: '4px',
                        backgroundColor: selectedLeave.status === 'APPROVED' ? '#10B981' : selectedLeave.status === 'PENDING' ? '#F59E0B' : '#EF4444',
                        color: '#FFFFFF'
                      }}>
                        {selectedLeave.effectiveStatus || selectedLeave.status}
                      </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
                      <div>
                        <span style={{ display: 'block', fontSize: '0.68rem', fontWeight: 600, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          Pass Holder / Who Applied
                        </span>
                        <span style={{ display: 'block', fontSize: '1rem', fontWeight: 800, color: '#F8FAFC', marginTop: '0.1rem' }}>
                          {selectedLeave.student?.name || data?.student.name}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.2rem' }}>
                          <span style={{
                            backgroundColor: '#38BDF8',
                            color: '#0F172A',
                            padding: '0.1rem 0.45rem',
                            borderRadius: '4px',
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            fontFamily: 'monospace'
                          }}>
                            {selectedLeave.student?.jntuNo || data?.student.jntuNo}
                          </span>
                          <span style={{ fontSize: '0.74rem', color: '#CBD5E1' }}>
                            {selectedLeave.student?.blockName || data?.student.blockName || 'Hostel'} · Room {selectedLeave.student?.roomNumber || data?.student.roomNumber || '—'}
                          </span>
                        </div>

                        {/* Student Phone Number on Pass */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.4rem', flexWrap: 'wrap' }}>
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            backgroundColor: 'rgba(56, 189, 248, 0.18)',
                            color: '#7DD3FC',
                            padding: '0.18rem 0.55rem',
                            borderRadius: '5px',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            fontFamily: 'monospace'
                          }}>
                            <Phone size={12} />
                            <span>{selectedLeave.student?.phone || selectedLeave.studentPhone || data?.student.phone || '+91 98765 43210'}</span>
                          </span>
                          {selectedLeave.emergencyContact && (
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              backgroundColor: 'rgba(255, 255, 255, 0.1)',
                              color: '#E2E8F0',
                              padding: '0.18rem 0.45rem',
                              borderRadius: '5px',
                              fontSize: '0.72rem',
                              fontWeight: 600
                            }}>
                              <span>Parent: {selectedLeave.emergencyContact}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div>
                        <span style={{ display: 'block', fontSize: '0.68rem', fontWeight: 600, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          Leave Token Number
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem' }}>
                          <span style={{ fontSize: '0.95rem', fontWeight: 800, fontFamily: 'monospace', color: '#38BDF8', letterSpacing: '0.5px' }}>
                            {selectedLeave.requestNumber || selectedLeave.id}
                          </span>
                          {selectedLeave.requestNumber && (
                            <button
                              type="button"
                              onClick={() => handleCopyToken(selectedLeave.requestNumber!)}
                              title="Copy leave token"
                              style={{
                                background: 'rgba(255,255,255,0.12)',
                                border: 'none',
                                color: copiedToken === selectedLeave.requestNumber ? '#34D399' : '#CBD5E1',
                                borderRadius: '4px',
                                padding: '0.2rem 0.4rem',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                fontSize: '0.68rem'
                              }}
                            >
                              {copiedToken === selectedLeave.requestNumber ? <Check size={12} /> : <Copy size={12} />}
                              <span>{copiedToken === selectedLeave.requestNumber ? 'Copied' : 'Copy'}</span>
                            </button>
                          )}
                        </div>
                        <span style={{ display: 'block', fontSize: '0.72rem', color: '#94A3B8', marginTop: '0.25rem' }}>
                          Category: {getLeaveTypeLabel(selectedLeave.leaveType)} · {selectedLeave.durationDays} Days
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Header Reference & Status */}
                  <div className="details-status-bar">
                    <div>
                      <span className="detail-field-label" style={{ display: 'block', marginBottom: '2px' }}>
                        APPLICATION REFERENCE
                      </span>
                      <span className="details-ref">
                        {selectedLeave.requestNumber || 'LEV-PENDING'}
                      </span>
                    </div>
                    <div>{renderStatusBadge(selectedLeave.effectiveStatus)}</div>
                  </div>

                  {/* Visual Chronological Timeline */}
                  {selectedLeave.timeline && selectedLeave.timeline.length > 0 && (
                    <div style={{
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      borderRadius: '12px',
                      padding: '1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem'
                    }}>
                      <span className="detail-field-label" style={{ display: 'block' }}>
                        LIFECYCLE PROGRESSION
                      </span>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        {selectedLeave.timeline.map((step, idx) => (
                          <div key={idx} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                            <div
                              style={{
                                width: '24px',
                                height: '24px',
                                borderRadius: '50%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
                                fontSize: '0.75rem',
                                fontWeight: 700,
                                backgroundColor: step.current
                                  ? '#151B54'
                                  : step.completed
                                  ? '#10B981'
                                  : '#E2E8F0',
                                color: step.completed || step.current ? '#FFFFFF' : '#64748B'
                              }}
                            >
                              {step.completed ? '✓' : idx + 1}
                            </div>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.25rem' }}>
                                <span style={{
                                  fontSize: '0.82rem',
                                  fontWeight: 700,
                                  color: step.current ? '#151B54' : '#1E293B'
                                }}>
                                  {step.title}
                                </span>
                                <span style={{ fontSize: '0.72rem', color: '#94A3B8' }}>
                                  {formatDateTime(step.timestamp)}
                                </span>
                              </div>
                              <p style={{ fontSize: '0.78rem', color: '#64748B', marginTop: '0.15rem', lineHeight: 1.4 }}>
                                {step.description}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Key Details Grid */}
                  <div className="details-grid-2col">
                    <div className="detail-field">
                      <span className="detail-field-label">CATEGORY</span>
                      <span className="detail-field-val" style={{ fontWeight: 600 }}>
                        {getLeaveTypeLabel(selectedLeave.leaveType)}
                      </span>
                    </div>

                    <div className="detail-field">
                      <span className="detail-field-label">DURATION</span>
                      <span className="detail-field-val" style={{ fontWeight: 600 }}>
                        {selectedLeave.durationDays} Consecutive Days
                      </span>
                    </div>

                    <div className="detail-field">
                      <span className="detail-field-label">DEPARTURE DATE</span>
                      <span className="detail-field-val">
                        {formatDate(selectedLeave.startDate)}
                      </span>
                    </div>

                    <div className="detail-field">
                      <span className="detail-field-label">RETURN DATE</span>
                      <span className="detail-field-val">
                        {formatDate(selectedLeave.endDate)}
                      </span>
                    </div>
                  </div>

                  {/* Destination & Reason */}
                  <div className="details-section-box">
                    <div className="detail-field">
                      <span className="detail-field-label">DESTINATION ADDRESS</span>
                      <span className="detail-field-val" style={{ fontWeight: 600, color: '#0F172A' }}>
                        {selectedLeave.destination || 'Not specified'}
                      </span>
                    </div>

                    <div className="detail-field">
                      <span className="detail-field-label">REASON FOR APPLICATION</span>
                      <p style={{ fontSize: '0.875rem', color: '#334155', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                        {selectedLeave.reason}
                      </p>
                    </div>
                  </div>

                  {/* Phone Numbers & Contacts */}
                  <div className="details-grid-2col">
                    <div className="detail-field">
                      <span className="detail-field-label">STUDENT PHONE NUMBER</span>
                      <span className="detail-field-val" style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        color: '#0284C7',
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        fontSize: '0.95rem'
                      }}>
                        <Phone size={14} />
                        {selectedLeave.student?.phone || selectedLeave.studentPhone || data?.student.phone || '+91 98765 43210'}
                      </span>
                    </div>

                    <div className="detail-field">
                      <span className="detail-field-label">EMERGENCY / PARENT PHONE</span>
                      <span className="detail-field-val" style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        color: selectedLeave.emergencyContact ? '#E11D48' : '#64748B',
                        fontFamily: 'monospace',
                        fontWeight: 600,
                        fontSize: '0.95rem'
                      }}>
                        {selectedLeave.emergencyContact ? (
                          <>
                            <Phone size={14} />
                            {selectedLeave.emergencyContact}
                          </>
                        ) : (
                          'None provided'
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Administrative Notes */}
                  {selectedLeave.status === 'APPROVED' && (
                    <div style={{
                      background: '#ECFDF5',
                      border: '1px solid #A7F3D0',
                      borderRadius: '12px',
                      padding: '0.9rem 1rem'
                    }}>
                      <span className="detail-field-label" style={{ color: '#065F46', display: 'block', marginBottom: '0.3rem' }}>
                        APPROVAL RECORD
                      </span>
                      <p style={{ fontSize: '0.85rem', color: '#064E3B' }}>
                        Authorized by <strong>{selectedLeave.approvedBy || 'Hostel Warden'}</strong> on{' '}
                        {formatDateTime(selectedLeave.approvedAt || selectedLeave.updatedAt)}
                      </p>
                      {selectedLeave.remarks && (
                        <p style={{ fontSize: '0.8rem', color: '#047857', marginTop: '0.25rem', fontStyle: 'italic' }}>
                          Remarks: {selectedLeave.remarks}
                        </p>
                      )}
                    </div>
                  )}

                  {selectedLeave.status === 'REJECTED' && (
                    <div style={{
                      background: '#FEF2F2',
                      border: '1px solid #FECACA',
                      borderRadius: '12px',
                      padding: '0.9rem 1rem'
                    }}>
                      <span className="detail-field-label" style={{ color: '#991B1B', display: 'block', marginBottom: '0.3rem' }}>
                        REJECTION INFORMATION
                      </span>
                      <p style={{ fontSize: '0.85rem', color: '#7F1D1D' }}>
                        {selectedLeave.rejectionReason || 'Application rejected by administration.'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="modal-footer-bar">
                  {selectedLeave.status === 'PENDING' && (
                    <button
                      type="button"
                      className="btn-destructive-action"
                      disabled={cancellingId === selectedLeave.id}
                      onClick={() => handleCancelLeave(selectedLeave.id)}
                    >
                      <Trash2 size={15} />
                      <span>{cancellingId === selectedLeave.id ? 'Cancelling...' : 'Cancel Leave'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary-action"
                    onClick={() => setSelectedLeaveId(null)}
                  >
                    Close Details
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default LeavesPage;
