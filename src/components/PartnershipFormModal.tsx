import React, { useState } from 'react';
import { Loader2, AlertCircle, X, Building2, Globe, Tag, Users } from 'lucide-react';
import { partnershipsService } from '../services/partnershipsService';

const DOMAIN_OPTIONS = [
  'Technology & Software',
  'Research & AI',
  'Cloud & Infrastructure',
  'Security & Compliance',
  'Data & Analytics',
  'Consulting & Services'
];

const STAGE_OPTIONS = ['Prospect', 'Contacted', 'Negotiation', 'Active', 'Closed'];
const PRIORITY_OPTIONS = ['High', 'Medium', 'Low'];

interface PartnershipFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export const PartnershipFormModal: React.FC<PartnershipFormModalProps> = ({ isOpen, onClose, onCreated }) => {
  const [name, setName] = useState('');
  const [domain, setDomain] = useState(DOMAIN_OPTIONS[0]);
  const [website, setWebsite] = useState('');
  const [stage, setStage] = useState('Prospect');
  const [priority, setPriority] = useState('');
  const [profCount, setProfCount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const reset = () => {
    setName(''); setDomain(DOMAIN_OPTIONS[0]); setWebsite('');
    setStage('Prospect'); setPriority(''); setProfCount(''); setError(null);
  };

  const handleClose = () => {
    if (submitting) return;
    reset();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) { setError('Organization name is required.'); return; }
    if (!domain) { setError('Domain is required.'); return; }
    if (!stage) { setError('Status / Stage is required.'); return; }

    let profVal: number | null = null;
    if (profCount.trim() !== '') {
      const parsed = parseInt(profCount, 10);
      if (isNaN(parsed) || parsed < 0) {
        setError('Number of professionals must be a valid non-negative number.');
        return;
      }
      profVal = parsed;
    }

    setSubmitting(true);
    try {
      const res = await partnershipsService.createPartner({
        name: name.trim(),
        stage: stage as any,
        scope: '',
        statusText: 'New partnership',
        domain,
        website: website.trim(),
        partnershipPriority: priority || undefined,
        professionalsCount: profVal
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      reset();
      onCreated();
    } catch (err: any) {
      setError(err?.message || 'Failed to create partner. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%', padding: '9px 12px', borderRadius: 8,
    border: '1px solid var(--atlas-grey)', fontSize: 13.5, outline: 'none',
    background: 'var(--atlas-white)', transition: 'border-color 0.15s'
  };
  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase',
    color: 'var(--atlas-text-secondary)', marginBottom: 5
  };

  return (
    <div onClick={handleClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <form onSubmit={handleSubmit} onClick={(e) => e.stopPropagation()}
        style={{ background: 'var(--atlas-white)', borderRadius: 14, padding: 28, maxWidth: 480, width: '92%', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 24px 48px rgba(20,33,61,0.18)' }}>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 9, background: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Building2 size={17} color="#FCA311" />
            </div>
            <h2 style={{ fontSize: 18, color: 'var(--atlas-navy)', fontWeight: 700 }}>New Partner</h2>
          </div>
          <button type="button" onClick={handleClose} disabled={submitting}
            style={{ background: 'none', border: 'none', cursor: submitting ? 'not-allowed' : 'pointer', color: 'var(--atlas-text-muted)', padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        {/* Error */}
        {error && (
          <div style={{ padding: '10px 12px', background: 'rgba(239,68,68,0.06)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 16, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{error}</span>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Organization Name */}
          <div>
            <label style={labelStyle}>Organization Name <span style={{ color: 'var(--status-danger)' }}>*</span></label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Sentio Systems Inc."
              maxLength={160} style={inputStyle} autoFocus />
          </div>

          {/* Domain */}
          <div>
            <label style={labelStyle}><Tag size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />Domain <span style={{ color: 'var(--status-danger)' }}>*</span></label>
            <select value={domain} onChange={(e) => setDomain(e.target.value)} required style={inputStyle}>
              {DOMAIN_OPTIONS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>

          {/* Website */}
          <div>
            <label style={labelStyle}><Globe size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />Website</label>
            <input type="url" value={website} onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://partner-website.com" style={inputStyle} />
          </div>

          {/* Status / Stage */}
          <div>
            <label style={labelStyle}>Status / Stage <span style={{ color: 'var(--status-danger)' }}>*</span></label>
            <select value={stage} onChange={(e) => setStage(e.target.value)} required style={inputStyle}>
              {STAGE_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {/* Priority + Professionals side by side */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={labelStyle}>Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value)} style={inputStyle}>
                <option value="">— None —</option>
                {PRIORITY_OPTIONS.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label style={labelStyle}><Users size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />Professionals</label>
              <input type="number" min={0} value={profCount} onChange={(e) => setProfCount(e.target.value)}
                placeholder="e.g. 50" style={inputStyle} />
            </div>
          </div>
        </div>

        {/* Footer Buttons */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 24 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={handleClose} disabled={submitting}
            style={{ padding: '8px 18px', fontSize: 13 }}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}
            style={{ gap: 6, padding: '8px 20px', fontSize: 13 }}>
            {submitting ? <Loader2 size={14} className="animate-spin" /> : null}
            <span>{submitting ? 'Creating…' : 'Create Partner'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
