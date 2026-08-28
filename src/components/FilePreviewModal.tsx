import React, { useState, useEffect } from 'react';
import { X, Download, Loader2, FileText, Image as ImageIcon, Code, AlertCircle, ExternalLink } from 'lucide-react';
import { FileItem } from '../data/atlasData';
import { filesService } from '../services/filesService';

interface FilePreviewModalProps {
  file: FileItem | null;
  onClose: () => void;
}

export const FilePreviewModal: React.FC<FilePreviewModalProps> = ({ file, onClose }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);

  useEffect(() => {
    if (!file) {
      setSignedUrl(null);
      setTextContent(null);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);
    setSignedUrl(null);
    setTextContent(null);

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const isText = ['txt', 'md', 'json', 'js', 'ts', 'tsx', 'html', 'css', 'sql', 'py', 'log', 'yaml', 'yml'].includes(ext);

    filesService.downloadFile(file.id)
      .then(async (res) => {
        if (!isMounted) return;
        if (res.error || !res.url) {
          setError(res.error || 'Failed to generate secure preview URL');
          setLoading(false);
          return;
        }

        setSignedUrl(res.url);

        if (isText) {
          try {
            const resp = await fetch(res.url);
            if (resp.ok) {
              const text = await resp.text();
              if (isMounted) setTextContent(text.slice(0, 100000));
            }
          } catch (e: any) {
            console.warn('[FilePreview] text fetch failed:', e);
          }
        }
        if (isMounted) setLoading(false);
      })
      .catch((e: any) => {
        if (isMounted) {
          setError(e?.message || 'Failed to load preview');
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [file]);

  if (!file) return null;

  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext);
  const isPdf = ext === 'pdf';
  const isText = ['txt', 'md', 'json', 'js', 'ts', 'tsx', 'html', 'css', 'sql', 'py', 'log', 'yaml', 'yml'].includes(ext);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20
      }}
      onClick={onClose}
    >
      <div
        className="atlas-card"
        style={{
          width: '100%',
          maxWidth: 880,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--atlas-white)',
          borderRadius: 12,
          overflow: 'hidden',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--atlas-grey)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--atlas-bg)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {isImage ? <ImageIcon size={20} color="#2563EB" /> : isText ? <Code size={20} color="var(--atlas-success-strong)" /> : <FileText size={20} color="var(--atlas-navy)" />}
            <div>
              <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 500 }}>
                {file.name}
              </h3>
              <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'flex', gap: 10, marginTop: 2 }}>
                <span>Size: <strong>{file.size}</strong></span>
                <span>Permissions: <strong className={file.permissions === 'Confidential' ? 'text-danger' : ''}>{file.permissions}</strong></span>
                <span>Owner: <strong>{file.ownerName}</strong></span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {signedUrl && (
              <a
                href={signedUrl}
                download={file.name}
                target="_blank"
                rel="noreferrer"
                className="btn btn-outline btn-sm"
                style={{ gap: 6, fontSize: 12 }}
              >
                <Download size={13} />
                <span>Download</span>
              </a>
            )}
            <button className="btn btn-ghost btn-sm" onClick={onClose} style={{ padding: 6 }}>
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div
          style={{
            flex: 1,
            minHeight: 360,
            maxHeight: 'calc(90vh - 120px)',
            overflowY: 'auto',
            padding: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--atlas-text-primary)'
          }}
        >
          {loading ? (
            <div style={{ textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
              <Loader2 size={32} className="animate-spin" style={{ margin: '0 auto 10px', color: 'var(--atlas-yellow)' }} />
              <p style={{ fontSize: 13 }}>Generating secure preview…</p>
            </div>
          ) : error ? (
            <div style={{ padding: 24, background: 'rgba(239, 68, 68, 0.1)', borderRadius: 8, color: 'var(--status-danger)', textAlign: 'center', maxWidth: 400 }}>
              <AlertCircle size={28} style={{ margin: '0 auto 8px' }} />
              <p style={{ fontSize: 13.5, fontWeight: 600 }}>{error}</p>
            </div>
          ) : isImage && signedUrl ? (
            <img
              src={signedUrl}
              alt={file.name}
              style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: 6, boxShadow: '0 10px 25px rgba(0,0,0,0.5)' }}
            />
          ) : isPdf && signedUrl ? (
            <iframe
              src={signedUrl}
              title={file.name}
              style={{ width: '100%', height: '70vh', border: 'none', borderRadius: 6, background: 'var(--atlas-white)' }}
            />
          ) : isText && textContent !== null ? (
            <pre
              style={{
                width: '100%',
                maxHeight: '70vh',
                overflow: 'auto',
                padding: 16,
                background: '#1E293B',
                color: 'var(--atlas-border)',
                borderRadius: 6,
                fontSize: 12.5,
                fontFamily: 'monospace',
                lineHeight: 1.5,
                margin: 0
              }}
            >
              <code>{textContent}</code>
            </pre>
          ) : (
            <div style={{ textAlign: 'center', color: 'var(--atlas-text-muted)', padding: 40 }}>
              <FileText size={48} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-secondary)' }} />
              <h4 style={{ fontSize: 16, color: 'var(--atlas-grey-light)', marginBottom: 6 }}>Preview Unavailable</h4>
              <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)', maxWidth: 360, margin: '0 auto 16px' }}>
                Preview is not supported for <code>.{ext}</code> files. You can download the file to view it locally.
              </p>
              {signedUrl && (
                <a href={signedUrl} download={file.name} className="btn btn-primary btn-sm" style={{ gap: 6, margin: '0 auto' }}>
                  <Download size={14} />
                  <span>Download File</span>
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
