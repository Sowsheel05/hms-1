import React, { useState, useRef, useCallback } from 'react';
import { Camera, Trash2, CheckCircle, AlertCircle, Loader, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiService } from '../services/api';

interface ProfilePageProps {
  onNavigate: (path: string) => void;
}

const MAX_FILE_SIZE_MB = 5;
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

function compressProfileImage(dataUrl: string, maxDim = 512, quality = 0.85): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export const ProfilePage: React.FC<ProfilePageProps> = ({ onNavigate }) => {
  const { user, updateUser } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  const getInitials = (name?: string) => {
    if (!name) return 'ST';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      if (!file.type.startsWith('image/')) {
        showToast('error', 'Please select a valid image file (JPEG, PNG, WebP, etc.).');
        return;
      }

      if (file.size > MAX_FILE_SIZE_BYTES) {
        showToast('error', `Image is too large. Please choose a file under ${MAX_FILE_SIZE_MB} MB.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = async (ev) => {
        const rawDataUrl = ev.target?.result as string;
        const dataUrl = await compressProfileImage(rawDataUrl);
        setPreview(dataUrl);

        setUploading(true);
        try {
          await apiService.uploadProfilePicture(dataUrl);
          updateUser({ profilePicture: dataUrl });
          showToast('success', 'Profile picture updated successfully!');
        } catch (err: any) {
          showToast('error', err.message || 'Failed to upload profile picture.');
          setPreview(null);
        } finally {
          setUploading(false);
          if (fileInputRef.current) fileInputRef.current.value = '';
        }
      };
      reader.readAsDataURL(file);
    },
    [user, updateUser]
  );

  const handleDelete = async () => {
    if (!window.confirm('Remove your profile picture? Your initials avatar will be shown instead.')) return;
    setDeleting(true);
    try {
      await apiService.deleteProfilePicture();
      setPreview(null);
      updateUser({ profilePicture: null });
      showToast('success', 'Profile picture removed.');
    } catch (err: any) {
      showToast('error', err.message || 'Failed to remove profile picture.');
    } finally {
      setDeleting(false);
    }
  };

  const currentPicture = preview || user?.profilePicture;

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#F8FAFC',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '2rem 1rem',
      }}
    >
      {/* Toast */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            top: '1.25rem',
            right: '1.25rem',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.85rem 1.25rem',
            borderRadius: '10px',
            background: toast.type === 'success' ? '#ECFDF5' : '#FEF2F2',
            border: `1px solid ${toast.type === 'success' ? '#6EE7B7' : '#FECACA'}`,
            color: toast.type === 'success' ? '#065F46' : '#991B1B',
            fontWeight: 600,
            fontSize: '0.875rem',
            boxShadow: '0 4px 16px rgba(0,0,0,0.10)',
            maxWidth: '360px',
          }}
        >
          {toast.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
          <span>{toast.message}</span>
        </div>
      )}

      <div
        style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          boxShadow: '0 2px 24px rgba(0,0,0,0.08)',
          padding: '2.5rem 2rem',
          width: '100%',
          maxWidth: '480px',
        }}
      >
        {/* Back Button */}
        <button
          type="button"
          onClick={() => onNavigate('/dashboard')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            background: 'none',
            border: 'none',
            color: '#6B7280',
            cursor: 'pointer',
            fontSize: '0.875rem',
            fontWeight: 500,
            marginBottom: '1.5rem',
            padding: '0',
          }}
        >
          <ArrowLeft size={16} />
          Back to Dashboard
        </button>

        <h1 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0F172A', marginBottom: '0.25rem' }}>
          Profile Picture
        </h1>
        <p style={{ color: '#64748B', fontSize: '0.9rem', marginBottom: '2rem' }}>
          Upload a clear photo for your student account, Mess Pass, and Warden QR verification.
        </p>

        {/* Avatar Preview */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1.5rem', marginBottom: '2rem' }}>
          <div
            style={{
              width: '140px',
              height: '140px',
              borderRadius: '50%',
              background: currentPicture ? 'transparent' : 'linear-gradient(135deg, #1E3A5F 0%, #2563EB 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '3rem',
              fontWeight: 700,
              color: '#FFFFFF',
              overflow: 'hidden',
              border: '4px solid #E2E8F0',
              boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
              position: 'relative',
            }}
          >
            {currentPicture ? (
              <img
                src={currentPicture}
                alt="Profile"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              getInitials(user?.name)
            )}
            {uploading && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'rgba(0,0,0,0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: '50%',
                }}
              >
                <Loader size={32} color="#FFFFFF" style={{ animation: 'spin 1s linear infinite' }} />
              </div>
            )}
          </div>

          <div style={{ textAlign: 'center' }}>
            <p style={{ fontWeight: 600, color: '#0F172A', fontSize: '1.1rem' }}>{user?.name}</p>
            <p style={{ color: '#64748B', fontSize: '0.85rem' }}>{user?.jntuNo}</p>
            {user?.email && <p style={{ color: '#94A3B8', fontSize: '0.8rem' }}>{user.email}</p>}
          </div>
        </div>

        {/* Upload Button */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          style={{ display: 'none' }}
          onChange={handleFileChange}
          aria-label="Upload profile picture"
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading || deleting}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              padding: '0.85rem 1.5rem',
              background: uploading ? '#93C5FD' : '#2563EB',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '10px',
              fontWeight: 700,
              fontSize: '0.95rem',
              cursor: uploading || deleting ? 'not-allowed' : 'pointer',
              transition: 'background 0.2s',
            }}
          >
            {uploading ? <Loader size={18} /> : <Camera size={18} />}
            {uploading ? 'Uploading…' : currentPicture ? 'Change Profile Picture' : 'Upload Profile Picture'}
          </button>

          {currentPicture && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={uploading || deleting}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                padding: '0.75rem 1.5rem',
                background: '#FEF2F2',
                color: '#DC2626',
                border: '1px solid #FECACA',
                borderRadius: '10px',
                fontWeight: 600,
                fontSize: '0.9rem',
                cursor: uploading || deleting ? 'not-allowed' : 'pointer',
              }}
            >
              {deleting ? <Loader size={16} /> : <Trash2 size={16} />}
              {deleting ? 'Removing…' : 'Remove Picture'}
            </button>
          )}
        </div>

        <p style={{ marginTop: '1.5rem', fontSize: '0.78rem', color: '#94A3B8', textAlign: 'center' }}>
          Supported formats: JPEG, PNG, WebP · Max size: {MAX_FILE_SIZE_MB} MB
        </p>
      </div>

      <style>{`
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
};

export default ProfilePage;
