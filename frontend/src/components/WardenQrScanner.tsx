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
  Upload,
} from 'lucide-react';
import { managementApiService } from '../services/api';

interface WardenQrScannerProps {
  onClose: () => void;
  onVerified?: () => void;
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
  onVerified,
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
  const [rapidMode, setRapidMode] = useState<boolean>(false);
  const [scanCount, setScanCount] = useState<number>(0);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const rapidTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isVerifyingRef = useRef<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    if (isVerifyingRef.current) return;

    // Debounce: ignore duplicate frames within 2.5s of last scan
    if (debounceRef.current) return;
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
    }, 2500);

    isVerifyingRef.current = true;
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
      if (res.success) {
        setScanCount((c) => c + 1);
        onVerified?.();
      }
    } catch (err: any) {
      setVerifyResult({
        success: false,
        message: err.message || 'Verification failed. Please try again.',
      });
    } finally {
      isVerifyingRef.current = false;
      setIsVerifying(false);
    }
  }, [scannerMeal, scannerDate, stopScanner, onVerified]);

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

  // Auto-start camera on modal open and clean up on unmount
  useEffect(() => {
    startScanner();
    return () => {
      stopScanner();
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (rapidTimerRef.current) clearTimeout(rapidTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rapid continuous scan mode: auto-reopen camera 2.2s after a successful scan
  useEffect(() => {
    if (rapidTimerRef.current) {
      clearTimeout(rapidTimerRef.current);
      rapidTimerRef.current = null;
    }
    if (rapidMode && verifyResult?.success && !isCameraStarted && !isVerifying) {
      rapidTimerRef.current = setTimeout(() => {
        handleRescan();
      }, 2200);
    }
    return () => {
      if (rapidTimerRef.current) clearTimeout(rapidTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rapidMode, verifyResult, isCameraStarted, isVerifying]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { stopScanner(); onClose(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [stopScanner, onClose]);

  const handleRescan = async () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setVerifyResult(null);
    setError(null);
    await startScanner();
  };

  const handleQrImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    setError(null);
    try {
      const fileScanner = new Html5Qrcode('warden-qr-file-reader', { verbose: false });
      const decodedText = await fileScanner.scanFile(file, false);
      fileScanner.clear();
      await handleScannedCode(decodedText);
    } catch {
      setError('Could not detect a valid QR code in the selected image.');
    }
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
        width: '100%', maxWidth: '520px',
        maxHeight: '92vh', overflowY: 'auto',
        boxShadow: '0 25px 60px -10px rgba(0,0,0,0.35)',
      }}>
        {/* Header */}
        <div style={{
          background: 'linear-gradient(135deg, #151B54 0%, #2563EB 100%)',
          padding: '1.1rem 1.35rem',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          gap: '0.75rem',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
            <div style={{
              width: 40, height: 40, borderRadius: '10px',
              background: 'rgba(255,255,255,0.18)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexShrink: 0,
            }}>
              <ScanLine size={20} color="#FFFFFF" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h2 id="warden-scanner-title" style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: '#FFFFFF', lineHeight: 1.25 }}>
                  Mess QR Scanner
                </h2>
                {scanCount > 0 && (
                  <span style={{
                    fontSize: '0.7rem', fontWeight: 700, padding: '0.12rem 0.5rem',
                    borderRadius: '999px', background: 'rgba(16, 185, 129, 0.25)',
                    color: '#A7F3D0', border: '1px solid rgba(167, 243, 208, 0.4)',
                  }}>
                    {scanCount} Verified
                  </span>
                )}
              </div>
              <p style={{ margin: '0.1rem 0 0', fontSize: '0.75rem', color: 'rgba(255,255,255,0.78)' }}>
                Warden attendance verification
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { stopScanner(); onClose(); }}
            style={{
              background: 'rgba(255,255,255,0.15)', border: 'none',
              borderRadius: '8px', width: 34, height: 34, cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#FFFFFF', flexShrink: 0,
            }}
            aria-label="Close scanner"
          >
            <X size={18} />
          </button>
        </div>

        {/* Filters — equal 2-column grid + Rapid Mode toggle */}
        <div style={{
          padding: '0.9rem 1.35rem', background: '#F8FAFC',
          borderBottom: '1px solid #E2E8F0',
          display: 'flex', flexDirection: 'column', gap: '0.65rem',
        }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.75rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Meal Slot
              </label>
              <select
                value={scannerMeal}
                onChange={e => setScannerMeal(e.target.value)}
                style={{
                  width: '100%', height: '38px',
                  border: '1px solid #CBD5E1', borderRadius: '8px',
                  padding: '0 0.65rem', fontSize: '0.84rem',
                  fontWeight: 600, color: '#0F172A', background: '#FFFFFF',
                  cursor: 'pointer', boxSizing: 'border-box',
                }}
              >
                <option value="BREAKFAST">Breakfast</option>
                <option value="LUNCH">Lunch</option>
                <option value="SNACKS">Evening Snacks</option>
                <option value="DINNER">Dinner</option>
              </select>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <label style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Date
              </label>
              <input
                type="date"
                value={scannerDate}
                onChange={e => setScannerDate(e.target.value)}
                style={{
                  width: '100%', height: '38px',
                  border: '1px solid #CBD5E1', borderRadius: '8px',
                  padding: '0 0.65rem', fontSize: '0.84rem',
                  fontWeight: 600, color: '#0F172A', background: '#FFFFFF',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          <label style={{
            display: 'inline-flex', alignItems: 'center', gap: '0.5rem',
            fontSize: '0.78rem', fontWeight: 600, color: '#334155', cursor: 'pointer',
            userSelect: 'none',
          }}>
            <input
              type="checkbox"
              checked={rapidMode}
              onChange={(e) => setRapidMode(e.target.checked)}
              style={{ accentColor: '#151B54', width: 15, height: 15, cursor: 'pointer' }}
            />
            <span>Rapid Queue Mode (auto-reopen camera 2s after each verified scan)</span>
          </label>
        </div>

        {/* Camera viewport — collapsed when showing scan result */}
        {(!verifyResult || isCameraStarted || isVerifying) && (
          <div style={{ padding: '1.25rem 1.35rem', background: '#0F172A', minHeight: '250px', position: 'relative', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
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
                justifyContent: 'center', minHeight: '210px', gap: '0.85rem',
              }}>
                <div style={{
                  width: 72, height: 72, borderRadius: '18px',
                  background: 'rgba(255,255,255,0.08)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <QrCode size={36} color="rgba(255,255,255,0.55)" />
                </div>
                <p style={{ color: 'rgba(255,255,255,0.65)', fontSize: '0.86rem', textAlign: 'center', margin: 0, lineHeight: 1.5 }}>
                  Press <strong style={{ color: '#FFFFFF' }}>Start Scanner</strong> and point<br />
                  your camera at the student&apos;s Mess Pass QR
                </p>
              </div>
            )}

            {/* Verifying overlay */}
            {isVerifying && (
              <div style={{
                position: 'absolute', inset: 0,
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                background: 'rgba(15,23,42,0.92)',
                gap: '0.75rem',
              }}>
                <RotateCw size={34} color="#60A5FA" style={{ animation: 'spin 1s linear infinite' }} />
                <p style={{ color: '#FFFFFF', fontWeight: 600, fontSize: '0.9rem', margin: 0 }}>Authenticating QR pass...</p>
              </div>
            )}

            {/* Error */}
            {error && !verifyResult && (
              <div style={{
                marginTop: '0.75rem', background: 'rgba(239,68,68,0.16)',
                border: '1px solid rgba(239,68,68,0.35)',
                borderRadius: '10px', padding: '0.75rem 0.9rem',
                display: 'flex', alignItems: 'center', gap: '0.6rem',
              }}>
                <AlertTriangle size={18} color="#FCA5A5" style={{ flexShrink: 0 }} />
                <p style={{ color: '#FCA5A5', fontSize: '0.83rem', margin: 0, fontWeight: 500, lineHeight: 1.4 }}>{error}</p>
              </div>
            )}
          </div>
        )}

        {/* Result card */}
        {verifyResult && (
          <div style={{ padding: '1.15rem 1.35rem', background: '#FFFFFF' }}>
            <div style={{
              background: statusBg, border: `1px solid ${statusColor}35`,
              borderRadius: '14px', padding: '1rem',
              display: 'flex', flexDirection: 'column', gap: '0.85rem',
            }}>
              {/* Top Status Row */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.6rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {verifyResult.success
                    ? <CheckCircle2 size={20} color={statusColor} style={{ flexShrink: 0 }} />
                    : <AlertTriangle size={20} color={statusColor} style={{ flexShrink: 0 }} />
                  }
                  <p style={{ margin: 0, fontWeight: 800, color: statusColor, fontSize: '0.94rem' }}>
                    {verifyResult.success
                      ? verifyResult.isAlreadyMarked ? 'Already Marked' : 'Verified — Attendance Marked'
                      : 'Verification Failed'}
                  </p>
                </div>
                {lastScannedAt && (
                  <span style={{
                    fontSize: '0.72rem', fontWeight: 600, color: '#475569',
                    background: 'rgba(255,255,255,0.75)', padding: '0.2rem 0.5rem',
                    borderRadius: '6px', display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
                  }}>
                    <Clock size={11} /> {lastScannedAt}
                  </span>
                )}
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
                  <>
                    {/* Student Photo + Primary Identity */}
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: '0.9rem',
                      background: '#FFFFFF', padding: '0.8rem', borderRadius: '12px',
                      border: '1px solid rgba(15,23,42,0.08)',
                    }}>
                      {studentPhoto && !photoLoadError ? (
                        <img
                          src={studentPhoto}
                          alt={verifyResult.studentName || 'Student photo'}
                          onError={() => setPhotoLoadError(true)}
                          style={{
                            width: 76, height: 76, borderRadius: '12px',
                            objectFit: 'cover', flexShrink: 0,
                            border: `2px solid ${statusColor}`,
                            background: '#F8FAFC',
                          }}
                        />
                      ) : (
                        <div
                          aria-label="Student avatar"
                          style={{
                            width: 76, height: 76, borderRadius: '12px',
                            background: 'linear-gradient(135deg, #151B54 0%, #2563EB 100%)',
                            color: '#FFFFFF', fontWeight: 800, fontSize: '1.4rem',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            flexShrink: 0, letterSpacing: '0.04em',
                            border: `2px solid ${statusColor}`,
                          }}
                        >
                          {initials}
                        </div>
                      )}

                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, color: '#0F172A', fontSize: '1rem', lineHeight: 1.25 }}>
                            {verifyResult.studentName || 'Student'}
                          </span>
                          {verifyResult.indentStatus && (
                            <span style={{
                              fontSize: '0.68rem', fontWeight: 700, padding: '0.15rem 0.5rem',
                              borderRadius: '999px', background: indentColors.bg,
                              color: indentColors.text, border: `1px solid ${indentColors.border}`,
                              whiteSpace: 'nowrap',
                            }}>
                              {indentLabel}
                            </span>
                          )}
                        </div>
                        {verifyResult.jntuNo && (
                          <div style={{
                            fontFamily: 'monospace', fontSize: '0.8rem', fontWeight: 700,
                            color: '#334155',
                          }}>
                            ID: {verifyResult.jntuNo}
                          </div>
                        )}
                        {verifyResult.email && (
                          <div style={{
                            display: 'flex', alignItems: 'center', gap: '0.35rem',
                            fontSize: '0.75rem', color: '#64748B',
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          }}>
                            <Mail size={12} color="#64748B" style={{ flexShrink: 0 }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{verifyResult.email}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Structured 2-Column Hostel, Meal & Token Details */}
                    <div style={{
                      background: 'rgba(255,255,255,0.85)', borderRadius: '10px',
                      padding: '0.75rem 0.85rem', border: '1px solid rgba(15,23,42,0.06)',
                      display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
                      gap: '0.6rem 0.9rem', fontSize: '0.8rem', color: '#334155',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem' }}>
                        <Building2 size={14} color="#475569" style={{ flexShrink: 0, marginTop: '2px' }} />
                        <div>
                          <div style={{ fontSize: '0.67rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Hostel & Room</div>
                          <div style={{ fontWeight: 700, color: '#0F172A' }}>
                            {verifyResult.blockName || 'Hostel'}{verifyResult.roomNumber ? ` • Rm ${verifyResult.roomNumber}` : ''}
                          </div>
                          {verifyResult.floorName && (
                            <div style={{ fontSize: '0.72rem', color: '#64748B' }}>{verifyResult.floorName}</div>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem' }}>
                        <BedDouble size={14} color="#475569" style={{ flexShrink: 0, marginTop: '2px' }} />
                        <div>
                          <div style={{ fontSize: '0.67rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Bed & Type</div>
                          <div style={{ fontWeight: 700, color: '#0F172A' }}>
                            {verifyResult.bedNumber ? `Bed ${verifyResult.bedNumber}` : 'Assigned'}
                          </div>
                          {verifyResult.roomType && (
                            <div style={{ fontSize: '0.72rem', color: '#64748B' }}>{verifyResult.roomType}</div>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem' }}>
                        <UtensilsCrossed size={14} color="#475569" style={{ flexShrink: 0, marginTop: '2px' }} />
                        <div>
                          <div style={{ fontSize: '0.67rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Meal Slot</div>
                          <div style={{ fontWeight: 700, color: '#0F172A' }}>
                            {verifyResult.mealType || scannerMeal}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#64748B' }}>{verifyResult.date || scannerDate}</div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.45rem' }}>
                        <Ticket size={14} color="#475569" style={{ flexShrink: 0, marginTop: '2px' }} />
                        <div>
                          <div style={{ fontSize: '0.67rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>Mess Token</div>
                          <div style={{ fontWeight: 700, color: '#0F172A', fontFamily: verifyResult.tokenNumber ? 'monospace' : 'inherit' }}>
                            {verifyResult.tokenNumber || 'Walk-in (No Token)'}
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()}

              {!verifyResult.success && verifyResult.message && (
                <p style={{ margin: 0, fontSize: '0.84rem', color: statusColor, fontWeight: 600, lineHeight: 1.45 }}>
                  {verifyResult.message}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Footer actions */}
        <div id="warden-qr-file-reader" style={{ display: 'none' }} />
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleQrImageUpload}
          style={{ display: 'none' }}
          aria-label="Upload QR image"
        />
        <div style={{
          padding: '0.95rem 1.35rem', borderTop: '1px solid #E2E8F0',
          background: '#F8FAFC',
          display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap',
        }}>
          {!isCameraStarted && !isVerifying ? (
            <>
              <button
                type="button"
                onClick={verifyResult ? handleRescan : startScanner}
                disabled={isScanning && !isCameraStarted}
                style={{
                  flex: 1, minWidth: '160px', height: '42px', display: 'inline-flex', alignItems: 'center',
                  justifyContent: 'center', gap: '0.5rem',
                  background: '#151B54', color: '#FFFFFF',
                  border: 'none', borderRadius: '10px',
                  padding: '0 1.15rem', fontWeight: 700,
                  fontSize: '0.88rem', cursor: 'pointer',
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
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  height: '42px', padding: '0 0.9rem', display: 'inline-flex', alignItems: 'center',
                  justifyContent: 'center', gap: '0.4rem',
                  background: '#FFFFFF', color: '#151B54',
                  border: '1px solid #CBD5E1', borderRadius: '10px',
                  fontWeight: 700, fontSize: '0.82rem', cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
                title="Verify a student QR code from an uploaded image"
              >
                <Upload size={15} /> QR Image
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={stopScanner}
              style={{
                flex: 1, height: '42px', display: 'inline-flex', alignItems: 'center',
                justifyContent: 'center', gap: '0.5rem',
                background: '#FFFFFF', color: '#334155',
                border: '1px solid #CBD5E1', borderRadius: '10px',
                padding: '0 1.25rem', fontWeight: 700,
                fontSize: '0.88rem', cursor: 'pointer',
              }}
            >
              <X size={16} /> Stop Camera
            </button>
          )}
          <button
            type="button"
            onClick={() => { stopScanner(); onClose(); }}
            style={{
              height: '42px', minWidth: '92px',
              padding: '0 1.15rem',
              background: '#FFFFFF', color: '#64748B',
              border: '1px solid #CBD5E1', borderRadius: '10px',
              fontWeight: 600, fontSize: '0.86rem', cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
