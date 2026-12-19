import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowUpRight, Clock, Plug, RefreshCw } from 'lucide-react';
import { ExtensionError, LEADWISE_STAGES, LeadwisePipeline, extensionsService } from '../../services/extensionsService';
import { ExtensionLogo } from './ExtensionLogo';

interface Props {
  navigate: (path: string) => void;
  canManage: boolean;
}

type State =
  | { kind: 'loading' }
  | { kind: 'off' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; pipeline: LeadwisePipeline };

const PRIORITY_TONE: Record<string, string> = { HIGH: 'danger', MEDIUM: 'warn', LOW: '' };

/** Leadwise pipeline inside Atlas Partnerships. Renders nothing when the add-on is off for non-admins. */
export const LeadwisePanel: React.FC<Props> = ({ navigate, canManage }) => {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const status = await extensionsService.getStatus();
      if (!status.leadwise?.enabled) {
        setState({ kind: 'off' });
        return;
      }
      setState({ kind: 'ready', pipeline: await extensionsService.getLeadwisePipeline() });
    } catch (e) {
      const err = e as ExtensionError;
      if (err.code === 'NOT_CONNECTED') setState({ kind: 'off' });
      else if (err.code === 'FORBIDDEN') setState({ kind: 'off' });
      else setState({ kind: 'error', message: err.message || 'Could not load Leadwise.' });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (state.kind === 'loading') return <div className="skeleton" style={{ height: 150, borderRadius: 'var(--radius-xl)', marginBottom: 16 }} />;

  if (state.kind === 'off') {
    if (!canManage) return null;
    return (
      <div className="ext-upsell" style={{ marginBottom: 16 }}>
        <ExtensionLogo id="leadwise" size="sm" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600 }}>Run outreach in Leadwise? See the pipeline here.</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>Premium add-on · stages, follow-ups and decision-makers from your Leadwise workspace.</div>
        </div>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/add-ons')}><Plug size={13} /> Connect</button>
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <div role="alert" className="list-row tone-warn" style={{ marginBottom: 16 }}>
        <span className="tone-icon warn"><AlertCircle size={15} /></span>
        <span className="list-row-main">
          <span className="list-row-title" style={{ display: 'block' }}>Leadwise didn’t respond</span>
          <span className="list-row-meta" style={{ display: 'block' }}>{state.message}</span>
        </span>
        <button type="button" className="btn btn-outline btn-sm" onClick={refresh}>Retry</button>
      </div>
    );
  }

  const { pipeline } = state;
  const active = LEADWISE_STAGES.filter((s) => s.key !== 'REJECTED');
  const maxCount = Math.max(1, ...active.map((s) => pipeline.byStatus[s.key] || 0));
  const won = pipeline.byStatus.PARTNERSHIP || 0;
  const overdue = pipeline.followUps.filter((f) => f.overdue).length;

  return (
    <section className="atlas-card" style={{ marginBottom: 16 }} aria-labelledby="leadwise-panel-title">
      <div className="card-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <ExtensionLogo id="leadwise" size="sm" />
          <div>
            <h2 id="leadwise-panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              Leadwise pipeline <span className="badge badge-yellow" style={{ fontSize: '0.62rem' }}>Add-on</span>
            </h2>
            <div className="card-sub">
              {pipeline.total} accounts · {won} partnerships · synced {new Date(pipeline.syncedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="icon-btn" aria-label="Refresh Leadwise pipeline" onClick={refresh} disabled={refreshing}>
            <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          </button>
          <a className="btn btn-outline btn-sm" href={pipeline.workspaceUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
            Open Leadwise <ArrowUpRight size={13} />
          </a>
        </div>
      </div>
      <div className="card-body lw-grid">
        <div>
          <div className="eyebrow" style={{ marginBottom: 10 }}>By stage</div>
          <div className="lw-funnel">
            {active.map((s) => {
              const n = pipeline.byStatus[s.key] || 0;
              return (
                <div key={s.key} className="lw-funnel-row">
                  <span className="lw-funnel-label">{s.label}</span>
                  <span className={`meter ${s.key === 'PARTNERSHIP' ? '' : ''}`} style={{ flex: 1 }}>
                    <span style={{ width: `${(n / maxCount) * 100}%`, background: s.key === 'PARTNERSHIP' ? 'var(--status-active)' : undefined }} />
                  </span>
                  <span className="tabular-nums lw-funnel-n">{n}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div>
          <div className="eyebrow" style={{ marginBottom: 10, display: 'flex', justifyContent: 'space-between' }}>
            <span>Next follow-ups</span>
            {overdue > 0 && <span style={{ color: 'var(--atlas-danger-strong)' }}>{overdue} overdue</span>}
          </div>
          {pipeline.followUps.length === 0 ? (
            <div className="empty-state">No follow-ups scheduled.</div>
          ) : (
            <div className="stack" style={{ gap: 6 }}>
              {pipeline.followUps.slice(0, 5).map((f) => (
                <a key={f.id} className={`list-row ${f.overdue ? 'tone-danger' : ''}`} href={f.url} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <span className={`tone-icon ${PRIORITY_TONE[f.priority] || 'indigo'}`}><Clock size={14} /></span>
                  <span className="list-row-main">
                    <span className="list-row-title" style={{ display: 'block' }}>{f.name}</span>
                    <span className="list-row-meta" style={{ display: 'block' }}>
                      {f.contact || 'No contact yet'}{f.owner ? ` · ${f.owner}` : ''}
                    </span>
                  </span>
                  <span style={{ textAlign: 'right', flexShrink: 0 }}>
                    <span style={{ display: 'block', fontSize: '0.76rem', fontWeight: 600, color: f.overdue ? 'var(--atlas-danger-strong)' : 'var(--text-primary)' }}>
                      {new Date(f.nextFollowupAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}, {new Date(f.nextFollowupAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                    </span>
                    <span style={{ display: 'block', fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>{f.status.toLowerCase()}</span>
                  </span>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
