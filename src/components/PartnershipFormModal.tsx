import React, { useState, useId } from 'react';
import { Loader2, AlertCircle, Building2, Globe, Tag, Users } from 'lucide-react';
import { partnershipsService } from '../services/partnershipsService';
import { AtlasDialog } from './AtlasDialog';

const DOMAIN_OPTIONS = [
  'Technology & Software',
  'Research & AI',
  'Cloud & Infrastructure',
  'Security & Compliance',
  'Data & Analytics',
  'Consulting & Services',
];

const STAGE_OPTIONS = ['Prospect', 'Contacted', 'Negotiation', 'Active', 'Closed'];
const PRIORITY_OPTIONS = ['High', 'Medium', 'Low'];

interface PartnershipFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export const PartnershipFormModal: React.FC<PartnershipFormModalProps> = ({ isOpen, onClose, onCreated }) => {
  const baseId = useId();
  const [name, setName] = useState('');
  const [domain, setDomain] = useState(DOMAIN_OPTIONS[0]);
  const [website, setWebsite] = useState('');
  const [stage, setStage] = useState('Prospect');
  const [priority, setPriority] = useState('');
  const [profCount, setProfCount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setName('');
    setDomain(DOMAIN_OPTIONS[0]);
    setWebsite('');
    setStage('Prospect');
    setPriority('');
    setProfCount('');
    setError(null);
  };

  const handleClose = () => {
    if (submitting) return;
    reset();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Organization name is required.');
      return;
    }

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
        professionalsCount: profVal,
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

  return (
    <AtlasDialog
      isOpen={isOpen}
      onClose={handleClose}
      title="New Partner"
      subtitle="Add a strategic alliance or vendor to the pipeline"
      maxWidth={480}
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {error && (
          <div
            role="alert"
            style={{
              padding: '0.65rem 0.85rem',
              background: 'var(--status-danger-bg)',
              border: '1px solid color-mix(in oklab, var(--status-danger) 30%, transparent)',
              borderRadius: 8,
              color: 'var(--atlas-danger-strong)',
              fontSize: '0.82rem',
              display: 'flex',
              gap: 8,
              alignItems: 'flex-start',
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor={`${baseId}-org`} className="atlas-label">
            <Building2 size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />
            Organization Name <span style={{ color: 'var(--status-danger)' }}>*</span>
          </label>
          <input
            id={`${baseId}-org`}
            type="text"
            required
            className="atlas-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Sentio Systems Inc."
            maxLength={160}
            autoFocus
          />
        </div>

        <div>
          <label htmlFor={`${baseId}-domain`} className="atlas-label">
            <Tag size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />
            Domain <span style={{ color: 'var(--status-danger)' }}>*</span>
          </label>
          <select id={`${baseId}-domain`} className="atlas-select" value={domain} onChange={(e) => setDomain(e.target.value)} required>
            {DOMAIN_OPTIONS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${baseId}-site`} className="atlas-label">
            <Globe size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />
            Website
          </label>
          <input
            id={`${baseId}-site`}
            type="url"
            className="atlas-input"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            placeholder="https://partner-website.com"
          />
        </div>

        <div>
          <label htmlFor={`${baseId}-stage`} className="atlas-label">
            Status / Stage <span style={{ color: 'var(--status-danger)' }}>*</span>
          </label>
          <select id={`${baseId}-stage`} className="atlas-select" value={stage} onChange={(e) => setStage(e.target.value)} required>
            {STAGE_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <label htmlFor={`${baseId}-prio`} className="atlas-label">
              Priority
            </label>
            <select id={`${baseId}-prio`} className="atlas-select" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="">— None —</option>
              {PRIORITY_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={`${baseId}-pros`} className="atlas-label">
              <Users size={11} style={{ display: 'inline', marginRight: 4, verticalAlign: '-1px' }} />
              Professionals
            </label>
            <input
              id={`${baseId}-pros`}
              type="number"
              min={0}
              className="atlas-input"
              value={profCount}
              onChange={(e) => setProfCount(e.target.value)}
              placeholder="e.g. 50"
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 6 }}>
          <button type="button" className="btn btn-outline btn-sm" onClick={handleClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
            {submitting && <Loader2 size={14} className="animate-spin" />}
            <span>{submitting ? 'Creating…' : 'Create Partner'}</span>
          </button>
        </div>
      </form>
    </AtlasDialog>
  );
};
