import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Html5Qrcode, Html5QrcodeScannerState } from 'html5-qrcode';
import {
  QrCode,
  X,
  CheckCircle2,
  AlertTriangle,
  Camera,
  RotateCw,
  UtensilsCrossed,
  Building2,
  Clock,
  ScanLine,
  Mail,
  Ticket,
  BedDouble,
} from 'lucide-react';
import { managementApiService } from '../services/api';

interface WardenQrScannerProps {
  onClose: () => void;
  defaultMeal?: string;
  defaultDate?: string;
}

interface VerifyResult {
  success: boolean;
  studentId?: string;
  studentName?: string;
  jntuNo?: string;
  email?: string;
  profilePicture?: string | null;
  photoUrl?: string | null;
  blockName?: string;
  floorName?: string | null;
  roomNumber?: string;
  bedNumber?: string | null;
  roomType?: string | null;
  allocationStatus?: string;
  tokenNumber?: string | null;
  indentStatus?: string;
  mealType?: string;
  date?: string;
  markedAt?: string;
  attendanceStatus?: string;
  message?: string;
  isAlreadyMarked?: boolean;
}

const SCANNER_ID = 'warden-qr-reader';

export const WardenQrScanner: React.FC<WardenQrScannerProps> = ({
  onClose,
  defaultMeal = 'LUNCH',
  defaultDate,
}) => {
  const todayStr = new Date().toISOString().split('T')[0];
  const [scannerMeal, setScannerMeal] = useState(defaultMeal);
  const [scannerDate, setScannerDate] = useState(defaultDate || todayStr);
  const [isScanning, setIsScanning] = useState(false);
  const [isCameraStarted, setIsCameraStarted] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [photoLoadError, setPhotoLoadError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastScannedAt, setLastScannedAt] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  const stopScanner = useCallback(async () => {
    if (scannerRef.current) {
      try {
        const state = scannerRef.current.getState();
        if (state === Html5QrcodeScannerState.SCANNING || state === Html5QrcodeScannerState.PAUSED) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setIsCameraStarted(false);
    setIsScanning(false);
  }, []);

  const handleScannedCode = useCallback(async (decodedText: string) => {
    if (isVerifying) return;

    // Debounce: ignore scans within 3s of last scan
    if (debounceRef.current) return;
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
    }, 3000);

    setIsVerifying(true);
    setVerifyResult(null);
    setPhotoLoadError(false);
    setError(null);
    setLastScannedAt(new Date().toLocaleTimeString());

    await stopScanner();

    try {
      // Parse signed dynamic QR payload (keeps full rawPayload for HMAC verification)
      let passToken: string = decodedText;
      try {
        const parsed = JSON.parse(decodedText);
        if (parsed.passToken) passToken = parsed.passToken;
        else if (parsed.token) passToken = parsed.token;
        else if (parsed.payload) passToken = parsed.payload;
      } catch {
        // raw string payload — backend will reject unauthenticated payloads
      }

      const res = await managementApiService.verifyMessQr({
        passToken,
        rawPayload: decodedText,
        mealType: scannerMeal,
        date: scannerDate,
      });

      setVerifyResult(res);
    } catch (err: any) {
      setVerifyResult({
        success: false,
        message: err.message || 'Verification failed. Please try again.',
      });
    } finally {
      setIsVerifying(false);
    }
  }, [isVerifying, scannerMeal, scannerDate, stopScanner]);

  const startScanner = useCallback(async () => {
    setVerifyResult(null);
    setError(null);
    setIsScanning(true);

    try {
      const html5Qr = new Html5Qrcode(SCANNER_ID, { verbose: false });
      scannerRef.current = html5Qr;

      const cameras = await Html5Qrcode.getCameras();
      if (!cameras || cameras.length === 0) {
        setError('No camera found on this device. Please allow camera access.');
        setIsScanning(false);
        return;
      }

      // Prefer back camera
      const backCamera = cameras.find(c => c.label.toLowerCase().includes('back') || c.label.toLowerCase().includes('rear'));
      const cameraId = backCamera?.id || cameras[cameras.length - 1].id;

      await html5Qr.start(
        cameraId,
        {
          fps: 10,
          qrbox: { width: 240, height: 240 },
          aspectRatio: 1.0,
          disableFlip: false,
        },
        (decodedText) => {
          handleScannedCode(decodedText);
        },
        () => {
          // scan failure — ignore
        }
      );

      setIsCameraStarted(true);
    } catch (err: any) {
      setError(
        err?.message?.includes('permission')
          ? 'Camera permission denied. Please allow camera access in your browser settings.'
          : 'Failed to start camera scanner. Try refreshing the page.'
      );
      setIsScanning(false);
    }
  }, [handleScannedCode]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopScanner();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [stopScanner]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { stopScanner(); onClose(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [stopScanner, onClose]);

  const handleRescan = async () => {
    setVerifyResult(null);
    setError(null);
    await startScanner();
  };

  const statusColor = verifyResult?.success
    ? verifyResult.isAlreadyMarked ? '#D97706' : '#059669'
    : '#DC2626';

  const statusBg = verifyResult?.success
    ? verifyResult.isAlreadyMarked ? '#FEF3C7' : '#D1FAE5'
    : '#FEE2E2';

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(15,23,42,0.75)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) { stopScanner(); onClose(); } }}
      role="dialog" aria-modal="true" aria-labelledby="warden-scanner-title"
    >
      <div style={{
        background: '#FFFFFF', borderRadius: '20px',
        width: '100%', maxWidth: '500px',
        maxHeight: '92vh', overflowY: 'auto',
        boxShadow: '0 25px 60px -10px rgba(0,0,0,0.35)',
      }}>
        {/* Header */}
        <div style={{
          background: 'linear-gradient(135deg, #151B54 0%, #2563EB 100%)',
          padding: '1.25rem 1.5rem',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: 40, height: 40, borderRadius: '10px',
              background: 'rgba(255,255,255,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <ScanLine size={22} color="#FFFFFF" />
            </div>
            <div>
              <h2 id="warden-scanner-title" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#FFFFFF' }}>
                Mess QR Scanner
              </h2>
              <p style={{ margin: 0, fontSize: '0.775rem', color: 'rgba(255,255,255,0.7)' }}>
                Warden attendance verification
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { stopScanner(); onClose(); }}
            style={{
              background: 'rgba(255,255,255,0.15)', border: 'none',
              borderRadius: '8px', padding: '0.5rem', cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#FFFFFF',
            }}
            aria-label="Close scanner"
          >
            <X size={20} />
          </button>
        </div>

        {/* Filters */}
        <div style={{
          padding: '1rem 1.25rem', background: '#F8FAFC',
          borderBottom: '1px solid #E2E8F0',
          display: 'flex', gap: '0.75rem', flexWrap: 'wrap',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: 1 }}>
            <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
              Meal Slot
            </label>
            <select
              value={scannerMeal}
              onChange={e => setScannerMeal(e.target.value)}
              style={{
                border: '1px solid #CBD5E1', borderRadius: '8px',
                padding: '0.45rem 0.75rem', fontSize: '0.85rem',
                fontWeight: 600, color: '#0F172A', background: '#FFFFFF',
                cursor: 'pointer',
              }}
            >
              <option value="BREAKFAST">🍳 Breakfast</option>
              <option value="LUNCH">🍲 Lunch</option>
              <option value="SNACKS">☕ Evening Snacks</option>
              <option value="DINNER">🍛 Dinner</option>
            </select>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: 1 }}>
            <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>
              Date
            </label>
            <input
              type="date"
              value={scannerDate}
              onChange={e => setScannerDate(e.target.value)}
              style={{
                border: '1px solid #CBD5E1', borderRadius: '8px',
                padding: '0.45rem 0.75rem', fontSize: '0.85rem',
                fontWeight: 600, color: '#0F172A', background: '#FFFFFF',
              }}
            />
          </div>
        </div>

        {/* Camera viewport */}
        <div style={{ padding: '1.25rem', background: '#0F172A', minHeight: '280px', position: 'relative' }}>
          {/* QR target div — html5-qrcode renders into here */}
          <div
            id={SCANNER_ID}
            style={{
              borderRadius: '12px',
              overflow: 'hidden',
              display: isCameraStarted ? 'block' : 'none',
            }}
          />

          {/* Placeholder when camera is off */}
          {!isCameraStarted && !isVerifying && !verifyResult && (
            <div style={{
              display: 'flex', flexDirection: 'column', alignItems: 'center',
              justifyContent: 'center', minHeight: '220px', gap: '1rem',
            }}>
              <div style={{
                width: 80, height: 80, borderRadius: '20px',
                background: 'rgba(255,255,255,0.08)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <QrCode size={40} color="rgba(255,255,255,0.5)" />
              </div>
              <p style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.875rem', textAlign: 'center', margin: 0 }}>
                Press <strong style={{ color: '#FFFFFF' }}>Start Scanner</strong> and point<br />
                your camera at the student's QR code
              </p>
            </div>
          )}

          {/* Verifying overlay */}
          {isVerifying && (
            <div style={{
              position: 'absolute', inset: 0,
              display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
              background: 'rgba(15,23,42,0.92)', borderRadius: '12px',
              gap: '0.75rem',
            }}>
              <RotateCw size={36} color="#60A5FA" style={{ animation: 'spin 1s linear infinite' }} />
              <p style={{ color: '#FFFFFF', fontWeight: 600, margin: 0 }}>Verifying with server...</p>
            </div>
          )}

          {/* Error */}
          {error && !verifyResult && (
            <div style={{
              margin: '1rem 0', background: 'rgba(239,68,68,0.15)',
              border: '1px solid rgba(239,68,68,0.3)',
              borderRadius: '10px', padding: '0.85rem 1rem',
              display: 'flex', alignItems: 'flex-start', gap: '0.65rem',
            }}>
              <AlertTriangle size={18} color="#FCA5A5" style={{ flexShrink: 0, marginTop: '1px' }} />
              <p style={{ color: '#FCA5A5', fontSize: '0.85rem', margin: 0, fontWeight: 500 }}>{error}</p>
            </div>
          )}
        </div>

        {/* Result card */}
        {verifyResult && (
          <div style={{ padding: '1.25rem', borderTop: '1px solid #E2E8F0' }}>
            <div style={{
              background: statusBg, border: `1px solid ${statusColor}30`,
              borderRadius: '14px', padding: '1.15rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.85rem' }}>
                {verifyResult.success
                  ? <CheckCircle2 size={22} color={statusColor} />
                  : <AlertTriangle size={22} color={statusColor} />
                }
                <div>
                  <p style={{ margin: 0, fontWeight: 800, color: statusColor, fontSize: '0.95rem' }}>
                    {verifyResult.success
                      ? verifyResult.isAlreadyMarked ? 'Already Marked' : '✓ Verified — Attendance Marked'
                      : 'Verification Failed'}
                  </p>
                  {lastScannedAt && (
                    <p style={{ margin: 0, fontSize: '0.72rem', color: '#64748B', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <Clock size={11} /> Scanned at {lastScannedAt}
                    </p>
                  )}
                </div>
              </div>

              {verifyResult.success && (() => {
                const studentPhoto = verifyResult.profilePicture || verifyResult.photoUrl;
                const initials = (verifyResult.studentName || 'ST')
                  .split(' ')
                  .filter(Boolean)
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase();
                const indentLabel =
                  verifyResult.indentStatus === 'MARKED'
                    ? 'Indented'
                    : verifyResult.indentStatus === 'SKIPPED'
                      ? 'Skipped'
                      : 'No Indent';
                const indentColors =
                  verifyResult.indentStatus === 'MARKED'
                    ? { bg: '#DCFCE7', text: '#166534', border: '#86EFAC' }
                    : verifyResult.indentStatus === 'SKIPPED'
                      ? { bg: '#FEF3C7', text: '#92400E', border: '#FDE68A' }
                      : { bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' };

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {/* Student Photo + Primary Identity */}
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: '0.9rem',
                      background: '#FFFFFF', padding: '0.75rem', borderRadius: '12px',
                      border: '1px solid rgba(15,23,42,0.08)',
                    }}>
                      {studentPhoto && !photoLoadError ? (
                        <img
                          src={studentPhoto}
                          alt={verifyResult.studentName || 'Student photo'}
                          onError={() => setPhotoLoadError(true)}
                          style={{
                            width: 72, height: 72, borderRadius: '12px',
                            objectFit: 'cover', flexShrink: 0,
                            border: `2px solid ${statusColor}`,
                            background: '#F8FAFC',
                          }}
                        />
                      ) : (
                        <div
                          aria-label="Student avatar"
                          style={{
                            width: 72, height: 72, borderRadius: '12px',
                            background: 'linear-gradient(135deg, #151B54 0%, #2563EB 100%)',
                            color: '#FFFFFF', fontWeight: 800, fontSize: '1.35rem',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            flexShrink: 0, letterSpacing: '0.04em',
                            border: `2px solid ${statusColor}`,
                          }}
                        >
                          {initials}
                        </div>
                      )}

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, color: '#0F172A', fontSize: '1rem' }}>
                            {verifyResult.studentName || 'Student'}
                          </span>
                          {verifyResult.indentStatus && (
                            <span style={{
                              fontSize: '0.7rem', fontWeight: 700, padding: '0.15rem 0.45rem',
                              borderRadius: '6px', background: indentColors.bg,
                              color: indentColors.text, border: `1px solid ${indentColors.border}`,
                            }}>
                              {indentLabel}
                            </span>
                          )}
                        </div>
                        {verifyResult.jntuNo && (
                          <div style={{
                            fontFamily: 'monospace', fontSize: '0.8rem', fontWeight: 700,
                            color: '#1E293B', marginTop: '0.15rem',
                          }}>
                            ID: {verifyResult.jntuNo}
                          </div>
                        )}
                        {verifyResult.email && (
                          <div style={{
                            display: 'flex', alignItems: 'center', gap: '0.35rem',
                            fontSize: '0.75rem', color: '#64748B', marginTop: '0.2rem',
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          }}>
                            <Mail size={12} color="#64748B" style={{ flexShrink: 0 }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{verifyResult.email}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Hostel, Room, Meal & Token Details */}
                    <div style={{
                      display: 'grid', gridTemplateColumns: '1fr', gap: '0.4rem',
                      fontSize: '0.84rem', color: '#334155',
                    }}>
                      {verifyResult.blockName && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <Building2 size={14} color="#475569" style={{ flexShrink: 0 }} />
                          <span>
                            <strong>{verifyResult.blockName}</strong>
                            {verifyResult.floorName ? ` • ${verifyResult.floorName}` : ''}
                            {verifyResult.roomNumber ? ` • Room ${verifyResult.roomNumber}` : ''}
                            {verifyResult.bedNumber ? ` (Bed ${verifyResult.bedNumber})` : ''}
                          </span>
                        </div>
                      )}
                      {verifyResult.roomType && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#475569' }}>
                          <BedDouble size={14} color="#475569" style={{ flexShrink: 0 }} />
                          <span>{verifyResult.roomType}</span>
                        </div>
                      )}
                      {verifyResult.mealType && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#475569' }}>
                          <UtensilsCrossed size={14} color="#475569" style={{ flexShrink: 0 }} />
                          <span>{verifyResult.mealType} • {verifyResult.date}</span>
                        </div>
                      )}
                      {verifyResult.tokenNumber && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#475569' }}>
                          <Ticket size={14} color="#475569" style={{ flexShrink: 0 }} />
                          <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                            Token: {verifyResult.tokenNumber}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {!verifyResult.success && verifyResult.message && (
                <p style={{ margin: 0, fontSize: '0.85rem', color: statusColor, fontWeight: 500 }}>
                  {verifyResult.message}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Footer actions */}
        <div style={{
          padding: '1rem 1.25rem', borderTop: '1px solid #E2E8F0',
          display: 'flex', gap: '0.75rem',
        }}>
          {!isCameraStarted && !isVerifying ? (
            <button
              type="button"
              onClick={verifyResult ? handleRescan : startScanner}
              disabled={isScanning && !isCameraStarted}
              style={{
                flex: 1, display: 'inline-flex', alignItems: 'center',
                justifyContent: 'center', gap: '0.5rem',
                background: '#151B54', color: '#FFFFFF',
                border: 'none', borderRadius: '10px',
                padding: '0.75rem 1.25rem', fontWeight: 700,
                fontSize: '0.9rem', cursor: 'pointer',
                transition: 'all 0.15s ease',
                opacity: isScanning && !isCameraStarted ? 0.6 : 1,
              }}
            >
              {isScanning && !isCameraStarted
                ? <><RotateCw size={16} style={{ animation: 'spin 1s linear infinite' }} /> Starting...</>
                : verifyResult
                  ? <><ScanLine size={16} /> Scan Next Student</>
                  : <><Camera size={16} /> Start Scanner</>
              }
            </button>
          ) : (
            <button
              type="button"
              onClick={stopScanner}
              style={{
                flex: 1, display: 'inline-flex', alignItems: 'center',
                justifyContent: 'center', gap: '0.5rem',
                background: '#F1F5F9', color: '#475569',
                border: '1px solid #CBD5E1', borderRadius: '10px',
                padding: '0.75rem 1.25rem', fontWeight: 700,
                fontSize: '0.9rem', cursor: 'pointer',
              }}
            >
              <X size={16} /> Stop Camera
            </button>
          )}
          <button
            type="button"
            onClick={() => { stopScanner(); onClose(); }}
            style={{
              padding: '0.75rem 1.25rem',
              background: 'transparent', color: '#64748B',
              border: '1px solid #E2E8F0', borderRadius: '10px',
              fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
