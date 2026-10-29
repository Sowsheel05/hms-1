import React, { useState, useEffect, useCallback } from 'react';
import {
  CreditCard,
  CheckCircle,
  AlertTriangle,
  Clock,
  RefreshCw,
  Bell,
  Receipt,
  ChevronDown,
  ChevronUp,
  IndianRupee,
} from 'lucide-react';
import { apiService } from '../services/api';
import { ErrorBoundary } from '../components/ErrorBoundary';

type FeeStatus = 'PAID' | 'PARTIAL' | 'UNPAID';

interface FeeSummary {
  totalFee: number;
  paidAmount: number;
  concessionAmount: number;
  dueAmount: number;
  fineAmount: number;
  totalDue: number;
  refundedAmount: number;
  status: FeeStatus;
}

const statusColor: Record<string, string> = {
  PAID: '#059669',
  PARTIAL: '#d97706',
  UNPAID: '#e11d48',
  OVERPAID: '#7c3aed',
};

const methodLabel: Record<string, string> = {
  UPI: '📱 UPI',
  CHEQUE: '🏦 Cheque',
  SBI_COLLECT: '🏛️ SBI Collect',
  CASH: '💵 Cash',
};

const MyFeesPageContent: React.FC = () => {
  const [data, setData] = useState<Awaited<ReturnType<typeof apiService.getMyFees>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedPayments, setExpandedPayments] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiService.getMyFees();
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load fee details.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const fmt = (n?: number | null) => `₹${Number(n ?? 0).toLocaleString('en-IN')}`;

  const statusIcon = (s: string) => {
    if (s === 'PAID') return <CheckCircle size={16} style={{ color: '#059669' }} />;
    if (s === 'PARTIAL') return <Clock size={16} style={{ color: '#d97706' }} />;
    return <AlertTriangle size={16} style={{ color: '#e11d48' }} />;
  };

  if (loading) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center' }}>
        <RefreshCw size={28} className="animate-spin" style={{ color: '#2563eb', margin: '0 auto 1rem' }} />
        <p style={{ color: '#64748b' }}>Loading your fee details…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '3rem', textAlign: 'center' }}>
        <AlertTriangle size={32} style={{ color: '#e11d48', margin: '0 auto 1rem' }} />
        <p style={{ color: '#e11d48', fontWeight: 600 }}>{error}</p>
        <button
          onClick={load}
          style={{ marginTop: '1rem', padding: '0.5rem 1.25rem', borderRadius: '6px', background: '#2563eb', color: '#fff', border: 'none', cursor: 'pointer', fontWeight: 600 }}
        >
          Try Again
        </button>
      </div>
    );
  }

  const summary = data?.summary as FeeSummary | undefined;
  const feeItems = data?.feeItems || [];
  const payments = data?.payments || [];
  const reminders = data?.reminders || [];

  return (
    <div style={{ maxWidth: '860px', margin: '0 auto', padding: '1.5rem 1rem' }}>
      {/* ── Reminders ── */}
      {reminders.length > 0 && (
        <div style={{ marginBottom: '1.5rem' }}>
          {reminders.map((r) => (
            <div
              key={r.id}
              style={{
                display: 'flex',
                gap: '0.75rem',
                alignItems: 'flex-start',
                background: '#fffbeb',
                border: '1px solid #fbbf24',
                borderRadius: '10px',
                padding: '0.875rem 1rem',
                marginBottom: '0.5rem',
              }}
            >
              <Bell size={18} style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }} />
              <div>
                <p style={{ fontWeight: 700, color: '#92400e', fontSize: '0.875rem', margin: 0 }}>{r.title}</p>
                <p style={{ color: '#78350f', fontSize: '0.8125rem', margin: '0.25rem 0 0' }}>{r.message}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Summary Cards ── */}
      {summary ? (
        <>
          {/* Overall Status Banner */}
          <div
            style={{
              background: summary.status === 'PAID'
                ? 'linear-gradient(135deg,#d1fae5,#a7f3d0)'
                : summary.status === 'PARTIAL'
                  ? 'linear-gradient(135deg,#fef3c7,#fde68a)'
                  : 'linear-gradient(135deg,#fee2e2,#fecaca)',
              borderRadius: '12px',
              padding: '1.25rem 1.5rem',
              marginBottom: '1.25rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}
          >
            <div>
              <p style={{ margin: 0, fontSize: '0.8125rem', fontWeight: 600, color: '#374151', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {data?.academicYear?.code || 'Current Year'} · Fee Status
              </p>
              <p
                style={{
                  margin: '0.25rem 0 0',
                  fontSize: '1.75rem',
                  fontWeight: 800,
                  color: statusColor[summary.status] || '#374151',
                }}
              >
                {summary.status === 'PAID' ? '✅ All Clear' : summary.status === 'PARTIAL' ? '⚠️ Partially Paid' : '🔴 Dues Pending'}
              </p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <p style={{ margin: 0, fontSize: '0.8125rem', color: '#6b7280' }}>Outstanding Due</p>
              <p style={{ margin: 0, fontSize: '2rem', fontWeight: 800, color: summary.dueAmount > 0 ? '#e11d48' : '#059669' }}>
                {fmt(summary.dueAmount)}
              </p>
            </div>
          </div>

          {/* Stats Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
              gap: '0.875rem',
              marginBottom: '1.5rem',
            }}
          >
            {[
              { label: 'Total Fee', value: summary.totalFee, icon: <IndianRupee size={18} />, color: '#3b82f6' },
              { label: 'Paid', value: summary.paidAmount, icon: <CheckCircle size={18} />, color: '#059669' },
              { label: 'Concession', value: summary.concessionAmount, icon: <CreditCard size={18} />, color: '#7c3aed' },
              { label: 'Fine / Penalty', value: summary.fineAmount, icon: <AlertTriangle size={18} />, color: '#e11d48' },
              { label: 'Balance Due', value: summary.dueAmount, icon: <Clock size={18} />, color: '#d97706' },
            ].map((c) => (
              <div
                key={c.label}
                style={{
                  background: '#fff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  padding: '1rem',
                  boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: c.color, marginBottom: '0.4rem' }}>
                  {c.icon}
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{c.label}</span>
                </div>
                <p style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: '#1e293b' }}>{fmt(c.value)}</p>
              </div>
            ))}
          </div>
        </>
      ) : (
        <div style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
          <IndianRupee size={36} style={{ margin: '0 auto 1rem', opacity: 0.35 }} />
          <p style={{ fontWeight: 600 }}>No fee records found for the current academic year.</p>
          <p style={{ fontSize: '0.875rem' }}>Your fees will appear here once they are assigned by the hostel administration.</p>
        </div>
      )}

      {/* ── Fee Breakdown Table ── */}
      {feeItems.length > 0 && (
        <div
          style={{
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            overflow: 'hidden',
            boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
            marginBottom: '1.5rem',
          }}
        >
          <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #f1f5f9', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Receipt size={16} /> Fee Breakdown
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <th style={{ textAlign: 'left', padding: '0.65rem 1rem', color: '#475569', fontWeight: 700 }}>Fee Type</th>
                  <th style={{ textAlign: 'center', padding: '0.65rem 0.75rem', color: '#475569', fontWeight: 700 }}>Module</th>
                  <th style={{ textAlign: 'right', padding: '0.65rem 0.75rem', color: '#475569', fontWeight: 700 }}>Total</th>
                  <th style={{ textAlign: 'right', padding: '0.65rem 0.75rem', color: '#475569', fontWeight: 700 }}>Paid</th>
                  <th style={{ textAlign: 'right', padding: '0.65rem 0.75rem', color: '#475569', fontWeight: 700 }}>Due</th>
                  <th style={{ textAlign: 'center', padding: '0.65rem 0.75rem', color: '#475569', fontWeight: 700 }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {feeItems.map((item, idx) => (
                  <tr key={item.id} style={{ borderBottom: idx < feeItems.length - 1 ? '1px solid #f1f5f9' : undefined }}>
                    <td style={{ padding: '0.75rem 1rem', color: '#1e293b', fontWeight: 500 }}>
                      {item.feeType}
                      {item.isExtraFee && (
                        <span style={{ marginLeft: '0.4rem', fontSize: '0.7rem', background: '#f3f4f6', color: '#6b7280', borderRadius: '4px', padding: '1px 5px', fontWeight: 700 }}>
                          EXTRA
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center', padding: '0.75rem' }}>
                      <span style={{
                        fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase',
                        background: item.module === 'HOSTEL' ? '#eff6ff' : '#f0fdf4',
                        color: item.module === 'HOSTEL' ? '#2563eb' : '#059669',
                        borderRadius: '4px', padding: '2px 7px',
                      }}>
                        {item.module}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', padding: '0.75rem', color: '#374151' }}>{fmt(item.totalFee)}</td>
                    <td style={{ textAlign: 'right', padding: '0.75rem', color: '#059669', fontWeight: 600 }}>{fmt(item.paidAmount)}</td>
                    <td style={{ textAlign: 'right', padding: '0.75rem', fontWeight: 700, color: item.dueAmount > 0 ? '#e11d48' : '#059669' }}>
                      {fmt(item.dueAmount)}
                    </td>
                    <td style={{ textAlign: 'center', padding: '0.75rem' }}>
                      <span style={{
                        display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
                        fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase',
                        color: statusColor[item.status] || '#374151',
                      }}>
                        {statusIcon(item.status)} {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Payment History ── */}
      {payments.length > 0 && (
        <div
          style={{
            background: '#fff',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            overflow: 'hidden',
            boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
          }}
        >
          <button
            type="button"
            onClick={() => setExpandedPayments((v) => !v)}
            style={{
              width: '100%', padding: '1rem 1.25rem',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              background: 'none', border: 'none', cursor: 'pointer',
              fontWeight: 700, color: '#1e293b', fontSize: '0.9375rem',
              borderBottom: expandedPayments ? '1px solid #f1f5f9' : 'none',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CreditCard size={16} /> Payment History
              <span style={{ marginLeft: '0.4rem', fontSize: '0.75rem', background: '#eff6ff', color: '#2563eb', borderRadius: '999px', padding: '2px 9px', fontWeight: 700 }}>
                {payments.length}
              </span>
            </span>
            {expandedPayments ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>

          {expandedPayments && (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ textAlign: 'left', padding: '0.65rem 1rem', color: '#475569', fontWeight: 700 }}>Receipt #</th>
                    <th style={{ textAlign: 'left', padding: '0.65rem 0.75rem', color: '#475569', fontWeight: 700 }}>Method</th>
                    <th style={{ textAlign: 'right', padding: '0.65rem 0.75rem', color: '#475569', fontWeight: 700 }}>Amount</th>
                    <th style={{ textAlign: 'left', padding: '0.65rem 0.75rem', color: '#475569', fontWeight: 700 }}>Towards</th>
                    <th style={{ textAlign: 'left', padding: '0.65rem 0.75rem', color: '#475569', fontWeight: 700 }}>Date</th>
                    <th style={{ textAlign: 'center', padding: '0.65rem 0.75rem', color: '#475569', fontWeight: 700 }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p, idx) => (
                    <tr key={p.id} style={{ borderBottom: idx < payments.length - 1 ? '1px solid #f1f5f9' : undefined }}>
                      <td style={{ padding: '0.75rem 1rem', fontFamily: 'monospace', color: '#2563eb', fontWeight: 600, fontSize: '0.8125rem' }}>{p.receiptNumber}</td>
                      <td style={{ padding: '0.75rem', color: '#374151' }}>
                        {methodLabel[p.paymentMethod] || p.paymentMethod}
                      </td>
                      <td style={{ padding: '0.75rem', textAlign: 'right', fontWeight: 700, color: '#059669' }}>{fmt(p?.amount)}</td>
                      <td style={{ padding: '0.75rem', color: '#6b7280', fontSize: '0.8125rem' }}>
                        {(p?.allocations || []).map((a) => `${a?.feeType || 'Fee'} (${fmt(a?.amount)})`).join(', ') || '—'}
                      </td>
                      <td style={{ padding: '0.75rem', color: '#64748b', fontSize: '0.8125rem', whiteSpace: 'nowrap' }}>
                        {(() => {
                          try {
                            return p?.createdAt ? new Date(p.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
                          } catch {
                            return '—';
                          }
                        })()}
                      </td>
                      <td style={{ textAlign: 'center', padding: '0.75rem' }}>
                        <span style={{
                          fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase',
                          color: p?.status === 'COMPLETED' ? '#059669' : '#e11d48',
                        }}>
                          {p?.status === 'COMPLETED' ? '✅ PAID' : p?.status || 'PENDING'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Refresh button */}
      <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
            padding: '0.5rem 1.25rem', borderRadius: '8px',
            background: '#2563eb', color: '#fff', border: 'none',
            cursor: 'pointer', fontWeight: 600, fontSize: '0.875rem',
          }}
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>
    </div>
  );
};

export const MyFeesPage: React.FC = () => {
  return (
    <ErrorBoundary fallbackTitle="Unable to load fee & billing summary">
      <MyFeesPageContent />
    </ErrorBoundary>
  );
};

export default MyFeesPage;
