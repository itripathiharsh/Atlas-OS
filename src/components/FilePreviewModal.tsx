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
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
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
    setDownloadUrl(null);
    setSignedUrl(null);
    setTextContent(null);

    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const isText = ['txt', 'md', 'json', 'js', 'ts', 'tsx', 'html', 'css', 'sql', 'py', 'log', 'yaml', 'yml'].includes(ext);

    filesService
      .downloadFile(file.id)
      .then(async (res) => {
        if (!isMounted) return;
        if (res.error || !res.url) {
          setError(res.error || 'The file could not be opened.');
          setLoading(false);
          return;
        }

        setSignedUrl(res.url);
        setDownloadUrl(res.downloadUrl || res.url);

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
        {downloadUrl && !error && (
          <a
            href={downloadUrl}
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
          background: 'var(--surface-sunken)',
          color: 'var(--text-secondary)',
        }}
      >
        {loading ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
            <Loader2 size={30} className="animate-spin" style={{ margin: '0 auto 10px', color: 'var(--kesar-500)' }} />
            <p style={{ fontSize: '0.85rem' }}>Opening the file…</p>
          </div>
        ) : error ? (
          <div style={{ padding: 24, borderRadius: 10, color: 'var(--status-danger)', textAlign: 'center', maxWidth: 420 }}>
            <AlertCircle size={28} style={{ margin: '0 auto 8px' }} />
            <p style={{ fontSize: '0.88rem', fontWeight: 600 }}>{error}</p>
          </div>
        ) : isImage && signedUrl && !isLocalMock ? (
          <img
            src={signedUrl}
            alt={file.name}
            onError={() => setError('This picture could not be shown. Try downloading it.')}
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
              background: 'var(--surface-card)',
              color: 'var(--text-primary)',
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
            <FileText size={44} style={{ margin: '0 auto 12px', color: 'var(--text-muted)' }} />
            <h2 style={{ fontSize: '1rem', color: 'var(--text-primary)', marginBottom: 6 }}>
              {isLocalMock ? 'Local Dev File Record' : 'No preview for this type'}
            </h2>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', maxWidth: 380, margin: '0 auto 16px' }}>
              {isLocalMock
                ? `File metadata (${file.name}, ${file.size}) is active in local dev mode. Connect Supabase Storage for live binary streaming.`
                : `A .${ext} file cannot be shown here. Download it to open it.`}
            </p>
          </div>
        )}
      </div>
    </AtlasDialog>
  );
};
