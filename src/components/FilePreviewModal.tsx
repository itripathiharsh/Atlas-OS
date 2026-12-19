import React, { useState, useEffect } from 'react';
import { Download, Loader2, FileText, AlertCircle } from 'lucide-react';
import { FileItem } from '../data/atlasData';
import { filesService } from '../services/filesService';
import { AtlasDialog } from './AtlasDialog';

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

    filesService
      .downloadFile(file.id)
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
          } catch {
            /* fallback to download card */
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
  const isLocalMock = signedUrl?.startsWith('https://localhost/');

  return (
    <AtlasDialog
      isOpen={Boolean(file)}
      onClose={onClose}
      title={file.name}
      subtitle={`Size: ${file.size} · Permissions: ${file.permissions} · Owner: ${file.ownerName}`}
      maxWidth={860}
    >
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
        {signedUrl && (
          <a
            href={signedUrl}
            download={file.name}
            target="_blank"
            rel="noreferrer"
            className="btn btn-outline btn-sm"
          >
            <Download size={14} />
            <span>Download</span>
          </a>
        )}
      </div>

      <div
        style={{
          minHeight: 320,
          maxHeight: '65dvh',
          overflowY: 'auto',
          padding: 20,
          borderRadius: 12,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#0A101E',
          color: '#E2E8F0',
        }}
      >
        {loading ? (
          <div style={{ textAlign: 'center', color: '#94A3B8' }}>
            <Loader2 size={30} className="animate-spin" style={{ margin: '0 auto 10px', color: 'var(--accent-gold-bright)' }} />
            <p style={{ fontSize: '0.85rem' }}>Generating secure preview…</p>
          </div>
        ) : error ? (
          <div style={{ padding: 24, borderRadius: 10, color: '#FCA5A5', textAlign: 'center', maxWidth: 420 }}>
            <AlertCircle size={28} style={{ margin: '0 auto 8px' }} />
            <p style={{ fontSize: '0.88rem', fontWeight: 600 }}>{error}</p>
          </div>
        ) : isImage && signedUrl && !isLocalMock ? (
          <img
            src={signedUrl}
            alt={file.name}
            style={{ maxWidth: '100%', maxHeight: '60dvh', objectFit: 'contain', borderRadius: 8 }}
          />
        ) : isPdf && signedUrl && !isLocalMock ? (
          <iframe
            src={signedUrl}
            title={file.name}
            style={{ width: '100%', height: '60dvh', border: 'none', borderRadius: 8, background: '#FFFFFF' }}
          />
        ) : isText && textContent !== null ? (
          <pre
            style={{
              width: '100%',
              maxHeight: '60dvh',
              overflow: 'auto',
              padding: 16,
              background: '#111827',
              color: '#E2E8F0',
              borderRadius: 8,
              fontSize: '0.8rem',
              fontFamily: 'var(--font-mono)',
              lineHeight: 1.5,
              margin: 0,
            }}
          >
            <code>{textContent}</code>
          </pre>
        ) : (
          <div style={{ textAlign: 'center', padding: '2rem 1rem' }}>
            <FileText size={44} style={{ margin: '0 auto 12px', color: 'var(--accent-gold-bright)' }} />
            <h2 style={{ fontSize: '1rem', color: '#FFFFFF', marginBottom: 6 }}>
              {isLocalMock ? 'Local Dev File Record' : 'Preview Unavailable'}
            </h2>
            <p style={{ fontSize: '0.84rem', color: '#94A3B8', maxWidth: 380, margin: '0 auto 16px' }}>
              {isLocalMock
                ? `File metadata (${file.name}, ${file.size}) is active in local dev mode. Connect Supabase Storage for live binary streaming.`
                : `Inline preview is not supported for .${ext} files.`}
            </p>
          </div>
        )}
      </div>
    </AtlasDialog>
  );
};
