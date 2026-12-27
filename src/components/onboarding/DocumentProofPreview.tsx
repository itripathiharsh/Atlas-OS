import React, { useEffect, useState } from 'react';
import { Download, ExternalLink, FileText, Loader2, ShieldAlert, X } from 'lucide-react';
import { onboardingAddonService } from '../../services/onboardingAddonService';

export interface ProofPreviewTarget {
  title: string;
  docType?: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSizeBytes?: number | null;
  storagePath?: string | null;
  /** Optional direct preview URL (e.g. candidate token-gated proof endpoint). */
  directUrl?: string | null;
  referenceMasked?: string | null;
  issuingAuthority?: string | null;
  issueDate?: string | null;
  expiryDate?: string | null;
  proofNotes?: string | null;
  status?: string;
  reviewComment?: string | null;
}

/** What a document's state means to the person reading it. */
export const DOC_STATUS_TEXT: Record<string, string> = {
  pending: 'Needed',
  submitted: 'HR is checking',
  verified: 'Checked',
  rejected: 'Not accepted',
  resubmission_requested: 'Send again',
};

interface DocumentProofPreviewProps {
  proof: ProofPreviewTarget;
  onClose?: () => void;
  footer?: React.ReactNode;
}

export const DocumentProofPreview: React.FC<DocumentProofPreviewProps> = ({ proof, onClose, footer }) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let created: string | null = null;

    if (!proof.storagePath && !proof.directUrl) {
      setBlobUrl(null);
      setError(null);
      return;
    }

    if (proof.directUrl) {
      setBlobUrl(proof.directUrl);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    onboardingAddonService
      .fetchProofBlobUrl(proof.storagePath!)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        created = url;
        setBlobUrl(url);
      })
      .catch((e: any) => {
        if (active) setError(e?.message || 'Could not load proof preview.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [proof.storagePath, proof.directUrl]);

  const mime = (proof.mimeType || '').toLowerCase();
  const isImage = mime.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(proof.fileName || '');
  const isPdf = mime === 'application/pdf' || /\.pdf$/i.test(proof.fileName || '');
  const sizeLabel = proof.fileSizeBytes ? `${Math.max(1, Math.round(proof.fileSizeBytes / 1024))} KB` : null;

  return (
    <div className="atlas-card" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 14, border: '1px solid var(--border-subtle)', background: 'var(--surface-card)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <FileText size={15} color="var(--kesar-500)" />
            <strong style={{ fontSize: '0.92rem' }}>{proof.title}</strong>
            {proof.status && (
              <span className={`badge ${proof.status === 'verified' ? 'badge-success' : proof.status === 'rejected' ? 'badge-danger' : 'badge-yellow'}`} style={{ fontSize: '0.62rem' }}>
                {DOC_STATUS_TEXT[proof.status] || proof.status.replace(/_/g, ' ')}
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 3 }}>
            {proof.fileName || 'No file attached yet'}
            {sizeLabel ? ` · ${sizeLabel}` : ''}
            {proof.referenceMasked ? ` · Ref: ${proof.referenceMasked}` : ''}
            {proof.issuingAuthority ? ` · Issuer: ${proof.issuingAuthority}` : ''}
            {proof.issueDate ? ` · Issued: ${proof.issueDate}` : ''}
            {proof.expiryDate ? ` · Expires: ${proof.expiryDate}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {blobUrl && (
            <>
              <a className="btn btn-outline btn-sm" href={blobUrl} target="_blank" rel="noreferrer">
                <ExternalLink size={12} /> Open
              </a>
              <a className="btn btn-outline btn-sm" href={blobUrl} download={proof.fileName || 'proof'}>
                <Download size={12} /> Download
              </a>
            </>
          )}
          {onClose && (
            <button type="button" className="icon-btn" aria-label="Close proof preview" onClick={onClose}>
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {proof.proofNotes && (
        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', padding: '6px 9px', borderRadius: 7, background: 'var(--surface-subtle)' }}>
          <strong>Note:</strong> {proof.proofNotes}
        </div>
      )}

      {loading ? (
        <div style={{ minHeight: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--text-muted)', fontSize: '0.82rem' }}>
          <Loader2 size={16} className="animate-spin" /> Opening the file…
        </div>
      ) : error ? (
        <div className="list-row tone-danger">
          <span className="tone-icon danger"><ShieldAlert size={14} /></span>
          <span className="list-row-main">{error}</span>
        </div>
      ) : !blobUrl ? (
        <div style={{ minHeight: 150, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 10, border: '1px dashed var(--border-subtle)', color: 'var(--text-muted)', fontSize: '0.8rem', padding: 16, textAlign: 'center' }}>
          <ShieldAlert size={20} />
          <strong>No file yet</strong>
          <span>Nothing has been uploaded for this document.</span>
        </div>
      ) : isImage ? (
        <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border-subtle)', background: '#0e0d12', display: 'flex', justifyContent: 'center', maxHeight: 420 }}>
          <img src={blobUrl} alt={proof.title} style={{ maxWidth: '100%', maxHeight: 420, objectFit: 'contain' }} />
        </div>
      ) : isPdf ? (
        <iframe title={proof.title} src={blobUrl} style={{ width: '100%', height: 420, borderRadius: 10, border: '1px solid var(--border-subtle)', background: '#fff' }} />
      ) : (
        <div style={{ padding: 14, borderRadius: 10, background: 'var(--surface-subtle)', fontSize: '0.8rem' }}>
          Inline preview unavailable for this file type. Use <strong>Download</strong> above to inspect safely.
        </div>
      )}

      {proof.reviewComment && (
        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
          <strong>HR note:</strong> {proof.reviewComment}
        </div>
      )}
      {footer}
    </div>
  );
};
