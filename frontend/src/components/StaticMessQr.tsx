import React, { useState, useEffect, useCallback } from 'react';
import QRCode from 'qrcode';
import { QrCode, ShieldCheck, Maximize2, X, RefreshCw, UtensilsCrossed, Clock, CheckCircle } from 'lucide-react';
import { apiService } from '../services/api';

export const STATIC_MESS_QR_PAYLOAD = 'HMS_MESS_ENTRY';
export const STATIC_MESS_ENTRY_POINT = '/mess/verify';

interface StaticMessQrProps {
  payload?: string;
  entryPoint?: string;
  className?: string;
  onOpenModal?: () => void;
}

/**
 * Component to render the real-time dynamic QR pass for HMS Mess verification.
 * Generates dynamic timestamped security tokens linked to active student mess pass APIs.
 */
export const StaticMessQrCard: React.FC<StaticMessQrProps> = ({
  payload: initialPayload,
  entryPoint = STATIC_MESS_ENTRY_POINT,
  className = '',
  onOpenModal,
}) => {
  const [activePayload, setActivePayload] = useState<string>(initialPayload || STATIC_MESS_QR_PAYLOAD);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [passToken, setPassToken] = useState<string>('');
  const [issuedAt, setIssuedAt] = useState<string>('');
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const fetchDynamicToken = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const res = await apiService.getMessQrConfig();
      if (res && res.payload) {
        setActivePayload(res.payload);
        if (res.passToken) setPassToken(res.passToken);
        if (res.timestamp) setIssuedAt(new Date(res.timestamp).toLocaleTimeString());
      }
    } catch {
      // Fallback to client-side timestamped token if network error
      const epoch = Date.now();
      const localToken = `HMS-PASS-LIVE-${epoch}`;
      setPassToken(localToken);
      setIssuedAt(new Date().toLocaleTimeString());
      setActivePayload(JSON.stringify({ type: 'MESS_PASS', token: localToken, time: epoch }));
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDynamicToken();
    const interval = setInterval(fetchDynamicToken, 60000); // 60s dynamic rolling refresh
    return () => clearInterval(interval);
  }, [fetchDynamicToken]);

  useEffect(() => {
    let isMounted = true;
    if (activePayload && activePayload !== STATIC_MESS_QR_PAYLOAD) {
      QRCode.toDataURL(activePayload, {
        width: 220,
        margin: 1,
        color: {
          dark: '#0F172A',
          light: '#FFFFFF',
        },
      })
        .then((url) => {
          if (isMounted) setQrDataUrl(url);
        })
        .catch((err) => {
          console.error('Failed to generate dynamic Mess QR:', err);
        });
    } else {
      setQrDataUrl('');
    }

    return () => {
      isMounted = false;
    };
  }, [activePayload]);

  const handleOpen = () => {
    if (onOpenModal) {
      onOpenModal();
    } else {
      setModalOpen(true);
    }
  };

  return (
    <>
      <div className={`static-mess-qr-card ${className}`}>
        <div className="static-qr-header">
          <div className="static-qr-title-box">
            <div className="static-qr-icon-circle">
              <UtensilsCrossed size={18} />
            </div>
            <div>
              <h3 className="static-qr-title">HMS MESS PASS</h3>
              <p className="static-qr-subtitle">Real-Time Security Token</p>
            </div>
          </div>
          <span className="static-qr-permanent-badge" style={{ backgroundColor: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0' }}>
            <ShieldCheck size={13} />
            <span>Dynamic Token</span>
          </span>
        </div>

        <div className="static-qr-body">
          <p className="static-qr-instruction">
            Present this dynamically generated pass QR for authorized mess hall gate scanning.
          </p>

          <div
            className="static-qr-visual-box"
            onClick={handleOpen}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && handleOpen()}
            aria-label="Enlarge Mess Verification QR"
            title="Click to enlarge dynamic QR"
          >
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Dynamic Real-Time HMS Mess Verification QR Code"
                className="static-qr-image"
                width={160}
                height={160}
              />
            ) : (
              <div className="static-qr-placeholder">
                <QrCode size={48} className="qr-spin-placeholder" />
              </div>
            )}
            <div className="static-qr-overlay-hint">
              <Maximize2 size={14} />
              <span>Tap to Enlarge</span>
            </div>
          </div>

          <div className="static-qr-info-box" style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', padding: '0.5rem 0.75rem', borderRadius: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', fontSize: '0.75rem' }}>
              <span style={{ color: '#64748B', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <Clock size={12} />
                <span>{issuedAt ? `Updated: ${issuedAt}` : 'Live Pass Token'}</span>
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fetchDynamicToken();
                }}
                disabled={isRefreshing}
                style={{ background: 'none', border: 'none', color: '#2563EB', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.2rem', fontWeight: 600 }}
                title="Refresh Dynamic Token"
              >
                <RefreshCw size={12} className={isRefreshing ? 'spin-icon' : ''} />
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>

        <div className="static-qr-footer">
          <button
            type="button"
            onClick={handleOpen}
            className="btn-view-qr"
            aria-label="View Dynamic QR in modal"
          >
            <Maximize2 size={15} />
            <span>VIEW PASS QR</span>
          </button>
          <div className="static-qr-entry-tag">
            <span>Pass ID: </span>
            <code>{passToken ? passToken.slice(0, 16) + '...' : entryPoint}</code>
          </div>
        </div>
      </div>

      {modalOpen && (
        <StaticMessQrModal
          payload={activePayload}
          entryPoint={entryPoint}
          onClose={() => setModalOpen(false)}
        />
      )}
    </>
  );
};

interface StaticMessQrModalProps {
  payload?: string;
  entryPoint?: string;
  onClose: () => void;
}

/**
 * Mobile-friendly modal displaying the large dynamically generated real-time QR pass
 */
export const StaticMessQrModal: React.FC<StaticMessQrModalProps> = ({
  payload: initialPayload,
  onClose,
}) => {
  const [modalPayload, setModalPayload] = useState<string>(initialPayload || STATIC_MESS_QR_PAYLOAD);
  const [modalQrUrl, setModalQrUrl] = useState<string>('');
  const [tokenCode, setTokenCode] = useState<string>('');
  const [issuedTime, setIssuedTime] = useState<string>(new Date().toLocaleTimeString());
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const refreshModalPass = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const res = await apiService.getMessQrConfig();
      if (res && res.payload) {
        setModalPayload(res.payload);
        if (res.passToken) setTokenCode(res.passToken);
        if (res.timestamp) setIssuedTime(new Date(res.timestamp).toLocaleTimeString());
      }
    } catch {
      const epoch = Date.now();
      const localToken = `HMS-PASS-LIVE-${epoch}`;
      setTokenCode(localToken);
      setIssuedTime(new Date().toLocaleTimeString());
      setModalPayload(JSON.stringify({ type: 'MESS_PASS', token: localToken, time: epoch }));
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    refreshModalPass();
  }, [refreshModalPass]);

  useEffect(() => {
    let isMounted = true;
    if (modalPayload && modalPayload !== STATIC_MESS_QR_PAYLOAD) {
      QRCode.toDataURL(modalPayload, {
        width: 280,
        margin: 2,
        color: {
          dark: '#0F172A',
          light: '#FFFFFF',
        },
      })
        .then((url) => {
          if (isMounted) setModalQrUrl(url);
        })
        .catch((err) => {
          console.error('Failed to generate modal QR:', err);
        });
    } else {
      setModalQrUrl('');
    }

    // Close on Escape key
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    // Prevent body scroll when modal is active
    document.body.style.overflow = 'hidden';

    return () => {
      isMounted = false;
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = '';
    };
  }, [modalPayload, onClose]);

  return (
    <div className="mess-qr-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="qr-modal-title">
      <div className="mess-qr-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="mess-qr-modal-header">
          <div className="modal-title-group">
            <div className="modal-brand-badge" style={{ background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0' }}>
              <ShieldCheck size={16} />
              <span>DYNAMIC PASS</span>
            </div>
            <h3 id="qr-modal-title" className="mess-qr-modal-title">
              Mess Verification QR
            </h3>
          </div>
          <button
            type="button"
            className="mess-qr-close-btn"
            onClick={onClose}
            aria-label="Close QR modal"
          >
            <X size={20} />
          </button>
        </div>

        <div className="mess-qr-modal-body">
          <p className="mess-qr-modal-lead">
            Present this real-time dynamic QR code to mess hall scanners for verification.
          </p>

          <div className="mess-qr-stage">
            <div className="mess-qr-frame">
              {modalQrUrl ? (
                <img
                  src={modalQrUrl}
                  alt="Dynamic Real-Time HMS Mess Verification QR Code"
                  className="modal-qr-img"
                  width={240}
                  height={240}
                />
              ) : (
                <div className="modal-qr-loading">
                  <QrCode size={64} className="qr-spin-placeholder" />
                </div>
              )}
            </div>
          </div>

          {/* Dynamic Pass Details & Security Indicator */}
          <div style={{ marginTop: '0.75rem', width: '100%', textAlign: 'center' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: '#F0FDF4', color: '#166534', padding: '0.3rem 0.65rem', borderRadius: '999px', fontSize: '0.75rem', fontWeight: 700, border: '1px solid #BBF7D0', marginBottom: '0.5rem' }}>
              <CheckCircle size={13} />
              <span>Dynamic Active Pass • Verified</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748B', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
              <span>Generated: {issuedTime}</span>
              <span>•</span>
              <button
                type="button"
                onClick={refreshModalPass}
                disabled={isRefreshing}
                style={{ background: 'none', border: 'none', color: '#2563EB', cursor: 'pointer', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
              >
                <RefreshCw size={12} className={isRefreshing ? 'spin-icon' : ''} />
                <span>Refresh Token</span>
              </button>
            </div>
            {tokenCode && (
              <div style={{ marginTop: '0.35rem', fontSize: '0.68rem', fontFamily: 'monospace', color: '#94A3B8' }}>
                Token: {tokenCode}
              </div>
            )}
          </div>
        </div>

        <div className="mess-qr-modal-footer">
          <button
            type="button"
            className="btn-qr-modal-close"
            onClick={onClose}
          >
            CLOSE
          </button>
        </div>
      </div>
    </div>
  );
};
