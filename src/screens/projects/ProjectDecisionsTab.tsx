import React, { useState } from 'react';
import { Gavel, Loader2 } from 'lucide-react';
import { Decision } from '../../data/atlasData';
import { meetingsService } from '../../services/meetingsService';

export interface ProjectDecisionsTabProps {
  projectId: string;
  projectDecisions: Decision[];
  isProjectOwner: boolean;
  isLeadOrAdmin: boolean;
  onRefresh: () => void;
}

export const ProjectDecisionsTab: React.FC<ProjectDecisionsTabProps> = ({
  projectId,
  projectDecisions,
  isProjectOwner,
  isLeadOrAdmin,
  onRefresh
}) => {
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [context, setContext] = useState('');
  const [impact, setImpact] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canWrite = isProjectOwner || isLeadOrAdmin;

  const handleCreate = async () => {
    if (!title.trim()) return;
    setSubmitting(true);
    await meetingsService.formalizeDecision({
      title: title.trim(),
      context: context.trim() || 'Decision rationale documented.',
      impact: impact.trim() || 'Project scope impact.',
      projectId
    });
    setTitle('');
    setContext('');
    setImpact('');
    setShowForm(false);
    setSubmitting(false);
    onRefresh();
    window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
  };

  return (
    <div className="atlas-card" style={{ padding: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <h3 style={{ fontSize: 15, color: 'var(--atlas-navy)' }}>Project Decisions</h3>
        {canWrite && !showForm && (
          <button className="btn btn-primary btn-sm" onClick={() => setShowForm(true)} style={{ gap: 6 }}>
            <Gavel size={14} />
            <span>Log Decision</span>
          </button>
        )}
      </div>

      {/* Inline Decision Form */}
      {showForm && (
        <div style={{
          padding: 16, borderRadius: 8, border: '1px solid var(--atlas-yellow)',
          background: 'rgba(252, 163, 17, 0.04)', marginBottom: 16
        }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 12 }}>New Decision Record</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input
              type="text"
              placeholder="Decision title — e.g. Migrate to PostgreSQL 16"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none' }}
              autoFocus
            />
            <textarea
              rows={2}
              placeholder="Context & rationale — why this decision was made…"
              value={context}
              onChange={(e) => setContext(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical', fontFamily: 'inherit' }}
            />
            <textarea
              rows={2}
              placeholder="Impact — what systems, teams, or timelines does this affect…"
              value={impact}
              onChange={(e) => setImpact(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical', fontFamily: 'inherit' }}
            />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn btn-outline btn-sm" onClick={() => setShowForm(false)}>Cancel</button>
              <button className="btn btn-primary btn-sm" onClick={handleCreate} disabled={submitting} style={{ gap: 6 }}>
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Gavel size={14} />}
                <span>{submitting ? 'Logging…' : 'Log Decision'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {projectDecisions.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>
          No decisions logged for this project yet.
          {canWrite && ' Click "Log Decision" to document key choices.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {projectDecisions.map((dec) => (
            <div key={dec.id} style={{
              padding: '14px 16px', borderRadius: 8, border: '1px solid var(--atlas-grey)',
              background: '#FAFAFA'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span style={{
                  padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700,
                  background: 'var(--atlas-navy)', color: 'var(--atlas-white)'
                }}>
                  {dec.code}
                </span>
                <span className="badge badge-success" style={{ fontSize: 10 }}>{dec.status}</span>
              </div>
              <h4 style={{ fontSize: 14.5, marginBottom: 4, color: 'var(--atlas-navy)' }}>{dec.title}</h4>
              <p style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)', marginBottom: 6, lineHeight: 1.5 }}>{dec.context}</p>
              <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>
                <strong>Impact:</strong> {dec.impact} · By <strong>{dec.authorName}</strong> · {dec.date}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
