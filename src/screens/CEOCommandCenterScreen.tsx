import React, { useState, useEffect } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  FolderKanban,
  Gavel,
  Handshake,
  Link2Off,
  Loader2,
  RefreshCw,
  Shield,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';
import { CountUp, ProgressRing } from '../components/motion';
import { useAuth } from '../context/AuthContext';
import { ceoService, CEOCommandCenterData } from '../services/ceoService';
import { AtlasDialog } from '../components/AtlasDialog';
import { MarkdownViewer } from '../components/MarkdownViewer';

interface CEOCommandCenterScreenProps {
  navigate: (path: string) => void;
}

export const CEOCommandCenterScreen: React.FC<CEOCommandCenterScreenProps> = ({
  navigate
}) => {
  const { user } = useAuth();
  const [data, setData] = useState<CEOCommandCenterData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Time filter for "What Changed"
  const [auditTimeFilter, setAuditTimeFilter] = useState<'today' | '7d' | '30d'>('7d');

  // Ask Atlas Executive Brief Modal State
  const [showAskAtlasModal, setShowAskAtlasModal] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [aiSources, setAiSources] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);

  const loadData = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await ceoService.getCEOCommandCenterData();
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load executive command center data');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();

    // Listen to global data refresh events
    const handler = () => loadData(true);
    window.addEventListener('atlas:refresh-data', handler);

    return () => {
      window.removeEventListener('atlas:refresh-data', handler);
    };
  }, []);

  const handleAskAtlas = async (customPrompt?: string) => {
    const q = customPrompt || aiQuestion;
    if (!q.trim() || !data) return;
    setAiLoading(true);
    setAiAnswer(null);
    try {
      const res = await ceoService.askAtlasExecutiveBrief(q, data, user);
      setAiAnswer(res.answer);
      setAiSources(res.sources);
    } catch (err: any) {
      setAiAnswer(`Error generating executive brief: ${err?.message || err}`);
      setAiSources([]);
    } finally {
      setAiLoading(false);
    }
  };

  if (loading) {
    return (
      <div>
        <section className="hero-band" aria-busy="true">
          <div style={{ maxWidth: 1400, margin: '0 auto' }}>
            <div className="skeleton" style={{ width: 180, height: 20, borderRadius: 99, opacity: 0.4 }} />
            <div className="skeleton" style={{ width: 360, height: 44, marginTop: 14, opacity: 0.4 }} />
          </div>
        </section>
        <div className="page-container">
          <div className="kpi-grid">
            {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 112, borderRadius: 'var(--radius-lg)' }} />)}
          </div>
          <div className="skeleton" style={{ height: 280, borderRadius: 'var(--radius-xl)' }} />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="page-container" style={{ paddingTop: 40 }}>
        <div className="empty-state" style={{ maxWidth: 520, margin: '0 auto' }}>
          <AlertCircle size={28} color="var(--atlas-danger-strong)" />
          <h3 style={{ fontSize: '1rem', margin: '10px 0 4px' }}>Couldn’t load the command centre</h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: 14 }}>{error || 'Something went wrong fetching company data.'}</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => loadData(false)}>Try again</button>
        </div>
      </div>
    );
  }

  const { alerts, snapshot, projects, decisions, meetings, blockers, milestones, auditLogs, partnerships, peopleSignal, lastRefreshed } = data;

  const now = new Date().getTime();
  const filteredAuditLogs = auditLogs.filter((a) => {
    const diffDays = (now - new Date(a.createdAt).getTime()) / 86400000;
    if (auditTimeFilter === 'today') return diffDays <= 1;
    if (auditTimeFilter === '7d') return diffDays <= 7;
    return diffDays <= 30;
  });

  const totalProjects = Math.max(1, snapshot.activeProjectsTotal);
  const healthScore = Math.round(
    ((snapshot.projectsHealthy + snapshot.projectsNeedsAttention * 0.5) / totalProjects) * 100
  );
  const healthTone = (st: string) => (st === 'at_risk' ? 'danger' : st === 'needs_attention' ? 'warn' : 'ok');
  const firstName = user?.name?.split(' ')[0] || 'there';
  const fmtDate = (d?: string | null) =>
    d ? new Date(String(d).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'No date';

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 360px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">Command centre</span>
              <span className="badge badge-success"><span className="live-dot" /> Updated {lastRefreshed}</span>
            </div>
            <h1 className="hero-title">
              {alerts.length === 0 ? <>All clear, <em>{firstName}</em></> : <>{alerts.length} thing{alerts.length === 1 ? '' : 's'} need <em>you</em></>}
            </h1>
            <p className="hero-subtitle">
              {snapshot.projectsAtRisk > 0
                ? `${snapshot.projectsAtRisk} project${snapshot.projectsAtRisk === 1 ? ' is' : 's are'} at risk and ${snapshot.decisionsAwaiting} decision${snapshot.decisionsAwaiting === 1 ? ' is' : 's are'} waiting on leadership.`
                : `Delivery is on track across ${snapshot.activeProjectsTotal} projects. ${snapshot.decisionsAwaiting} decision${snapshot.decisionsAwaiting === 1 ? '' : 's'} waiting on leadership.`}
            </p>
            <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-primary" onClick={() => { setShowAskAtlasModal(true); setAiAnswer(null); }}>
                <Sparkles size={15} /> Brief me
              </button>
              <button type="button" className="btn btn-outline" onClick={() => loadData(true)} disabled={refreshing}>
                <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
            <ProgressRing value={healthScore} size={136} stroke={10} track="rgba(255,255,255,0.1)">
              <span className="tabular-nums" style={{ display: 'block', fontSize: '1.9rem', fontWeight: 600, letterSpacing: '-0.04em' }}>
                <CountUp value={healthScore} />
              </span>
              <span style={{ display: 'block', fontSize: '0.7rem', color: 'rgba(255,255,255,0.55)' }}>delivery health</span>
            </ProgressRing>
            <div className="hero-stats">
              <div className={`hero-stat ${snapshot.projectsAtRisk ? 'alert' : ''}`}>
                <div className="hero-stat-label"><FolderKanban size={12} /> Projects</div>
                <div className="hero-stat-value"><CountUp value={snapshot.activeProjectsTotal} /></div>
                <div className="hero-stat-meta">{snapshot.projectsAtRisk} at risk</div>
              </div>
              <div className="hero-stat">
                <div className="hero-stat-label"><Users size={12} /> People</div>
                <div className="hero-stat-value"><CountUp value={peopleSignal.activeCount} /></div>
                <div className="hero-stat-meta">{peopleSignal.onLeaveTodayCount} on leave today</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="page-container">
        {alerts.length > 0 && (
          <div className="panel-grid-3" style={{ marginBottom: '1rem' }}>
            {alerts.map((a) => (
              <button key={a.id} type="button" className={`list-row ${a.severity === 'urgent' ? 'tone-danger' : 'tone-warn'}`} onClick={() => navigate(a.linkPath)}>
                <span className={`tone-icon ${a.severity === 'urgent' ? 'danger' : 'warn'}`}><AlertTriangle size={16} /></span>
                <span className="list-row-main">
                  <span className="list-row-title" style={{ display: 'block' }}>{a.title}</span>
                  <span className="list-row-meta" style={{ display: 'block' }}>{a.subtitle}</span>
                </span>
                <ChevronRight size={15} color="var(--text-muted)" />
              </button>
            ))}
          </div>
        )}

        <div className="kpi-grid">
          <button type="button" className="kpi-card interactive-card-btn" onClick={() => navigate('/my-work')} style={{ textAlign: 'left' }}>
            <div className="kpi-label"><span>Overdue tasks</span><Clock size={15} /></div>
            <div className="kpi-value" style={{ color: snapshot.tasksOverdue ? 'var(--atlas-danger-strong)' : undefined }}><CountUp value={snapshot.tasksOverdue} /></div>
            <div className="kpi-meta">{snapshot.tasksDueThisWeek} due this week</div>
          </button>
          <button type="button" className="kpi-card interactive-card-btn" onClick={() => navigate('/meetings')} style={{ textAlign: 'left' }}>
            <div className="kpi-label"><span>Decisions waiting</span><Gavel size={15} /></div>
            <div className="kpi-value"><CountUp value={snapshot.decisionsAwaiting} /></div>
            <div className="kpi-meta">Need a leadership call</div>
          </button>
          <button type="button" className="kpi-card interactive-card-btn" onClick={() => navigate('/projects')} style={{ textAlign: 'left' }}>
            <div className="kpi-label"><span>Open blockers</span><Shield size={15} /></div>
            <div className="kpi-value"><CountUp value={blockers.length} /></div>
            <div className="kpi-meta">{milestones.filter((m) => m.isOverdue).length} milestone{milestones.filter((m) => m.isOverdue).length === 1 ? '' : 's'} overdue</div>
          </button>
          <button type="button" className="kpi-card interactive-card-btn" onClick={() => navigate('/meetings')} style={{ textAlign: 'left' }}>
            <div className="kpi-label"><span>Meetings today</span><CalendarDays size={15} /></div>
            <div className="kpi-value"><CountUp value={snapshot.meetingsToday} /></div>
            <div className="kpi-meta">{snapshot.meetingsThisWeek} this week</div>
          </button>
        </div>

        {/* Project health */}
        <div className="section-heading">
          <div>
            <h2>Project health</h2>
            <p className="card-sub">Sorted by risk — the reasons are computed from tasks, blockers and dates.</p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/projects')}>All projects <ArrowRight size={13} /></button>
        </div>
        {projects.length === 0 ? (
          <div className="empty-state" style={{ marginBottom: '1.25rem' }}>No active projects yet.</div>
        ) : (
          <div className="panel-grid-3">
            {projects.map((p) => {
              const tone = healthTone(p.health.status);
              return (
                <button key={p.id} type="button" className={`feature-card tone-${tone}`} onClick={() => navigate(`/project/${p.id}`)} style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.98rem', fontWeight: 600, letterSpacing: '-0.01em' }}>{p.name}</div>
                      <div className="card-sub">{p.leadName} · due {fmtDate(p.targetDate)}</div>
                    </div>
                    <span className={`health-pill ${tone}`}>{p.health.label}</span>
                  </div>
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                      <span>Progress</span>
                      <span className="tabular-nums" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{p.progressPct}%</span>
                    </div>
                    <div className={`meter ${tone === 'ok' ? '' : tone}`}><span style={{ width: `${p.progressPct}%` }} /></div>
                  </div>
                  <div style={{ display: 'flex', gap: 14, fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    <span style={{ color: p.overdueTasksCount ? 'var(--atlas-danger-strong)' : undefined }}><strong className="tabular-nums">{p.overdueTasksCount}</strong> overdue</span>
                    <span style={{ color: p.blockersCount ? 'var(--atlas-danger-strong)' : undefined }}><strong className="tabular-nums">{p.blockersCount}</strong> blocked</span>
                    <span><strong className="tabular-nums">{p.assignedTasksCount}</strong> tasks</span>
                  </div>
                  {p.health.reasons.length > 0 && (
                    <ul style={{ margin: 0, paddingLeft: 16, fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                      {p.health.reasons.slice(0, 3).map((r, i) => <li key={i}>{r}</li>)}
                    </ul>
                  )}
                </button>
              );
            })}
          </div>
        )}

        <div className="panel-grid">
          {/* Decisions */}
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>Decisions needing you</h2>
                <p className="card-sub">{decisions.length} open proposal{decisions.length === 1 ? '' : 's'}</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')}>All decisions</button>
            </div>
            <div className="card-body stack">
              {decisions.length === 0 ? (
                <div className="empty-state"><CheckCircle2 size={20} color="var(--status-active)" /> Nothing waiting on you.</div>
              ) : (
                decisions.slice(0, 5).map((d) => (
                  <button key={d.id} type="button" className={`list-row ${d.ageDays > 7 ? 'tone-warn' : ''}`} onClick={() => navigate('/meetings')}>
                    <span className="tone-icon kesar"><Gavel size={15} /></span>
                    <span className="list-row-main">
                      <span className="list-row-title" style={{ display: 'block' }}>{d.title}</span>
                      <span className="list-row-meta" style={{ display: 'block' }}>{d.code} · {d.authorName}{d.projectName ? ` · ${d.projectName}` : ''}</span>
                    </span>
                    <span className="badge badge-yellow tabular-nums">{d.ageDays}d</span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Milestones */}
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>Milestones</h2>
                <p className="card-sub">Next deadlines across projects</p>
              </div>
            </div>
            <div className="card-body stack">
              {milestones.length === 0 ? (
                <div className="empty-state">No upcoming milestones.</div>
              ) : (
                milestones.map((m) => {
                  const d = new Date(String(m.dueDate).slice(0, 10) + 'T00:00:00');
                  return (
                    <button key={m.id} type="button" className={`list-row ${m.isOverdue ? 'tone-danger' : ''}`} onClick={() => navigate(`/project/${m.projectId}`)}>
                      <span className="date-chip">
                        <span className="date-chip-month" style={{ display: 'block' }}>{d.toLocaleDateString('en-IN', { month: 'short' })}</span>
                        <span className="date-chip-day tabular-nums" style={{ display: 'block' }}>{d.getDate()}</span>
                      </span>
                      <span className="list-row-main">
                        <span className="list-row-title" style={{ display: 'block' }}>{m.title}</span>
                        <span className="list-row-meta" style={{ display: 'block' }}>{m.projectName}</span>
                      </span>
                      <span className={`badge ${m.isOverdue ? 'badge-danger' : m.daysRemaining <= 7 ? 'badge-yellow' : 'badge-navy'}`}>
                        {m.isOverdue ? 'Overdue' : `${m.daysRemaining}d left`}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        <div className="panel-grid">
          {/* Blockers */}
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>Blockers</h2>
                <p className="card-sub">Tasks waiting on other tasks</p>
              </div>
            </div>
            <div className="card-body stack">
              {blockers.length === 0 ? (
                <div className="empty-state"><CheckCircle2 size={20} color="var(--status-active)" /> No blocked work.</div>
              ) : (
                blockers.map((b) => (
                  <button key={b.id} type="button" className="list-row" onClick={() => navigate(`/project/${b.projectId}`)}>
                    <span className="tone-icon danger"><Link2Off size={15} /></span>
                    <span className="list-row-main">
                      <span className="list-row-title" style={{ display: 'block' }}>{b.blockedTaskTitle}</span>
                      <span className="list-row-meta" style={{ display: 'block' }}>Waiting on “{b.blockingTaskTitle}” · {b.assigneeName}</span>
                    </span>
                    <ChevronRight size={15} color="var(--text-muted)" />
                  </button>
                ))
              )}
            </div>
          </div>

          {/* What changed */}
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>What changed</h2>
                <p className="card-sub">Audit trail of key actions</p>
              </div>
              <div className="seg" role="group" aria-label="Time window">
                {(['today', '7d', '30d'] as const).map((tf) => (
                  <button key={tf} type="button" aria-pressed={auditTimeFilter === tf} onClick={() => setAuditTimeFilter(tf)}>
                    {tf === 'today' ? 'Today' : tf === '7d' ? '7 days' : '30 days'}
                  </button>
                ))}
              </div>
            </div>
            <div className="card-body">
              {filteredAuditLogs.length === 0 ? (
                <div className="empty-state">Nothing recorded in this window.</div>
              ) : (
                <div className="timeline">
                  {filteredAuditLogs.slice(0, 7).map((log) => (
                    <div key={log.id} className="timeline-item">
                      <span className="timeline-dot"><Activity size={13} /></span>
                      <div className="timeline-body">
                        <strong>{log.actorName}</strong> {log.action.replace(/_/g, ' ').toLowerCase()}
                        <div className="timeline-time">
                          {new Date(log.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="panel-grid">
          {/* Meetings */}
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>Leadership meetings</h2>
                <p className="card-sub">Minutes and outcomes</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')}>Meetings</button>
            </div>
            <div className="card-body stack">
              {meetings.length === 0 ? (
                <div className="empty-state">No leadership meetings scheduled.</div>
              ) : (
                meetings.slice(0, 4).map((m) => (
                  <button key={m.id} type="button" className="list-row" onClick={() => navigate('/meetings')}>
                    <span className="tone-icon indigo"><Video size={15} /></span>
                    <span className="list-row-main">
                      <span className="list-row-title" style={{ display: 'block' }}>{m.title}</span>
                      <span className="list-row-meta" style={{ display: 'block' }}>
                        {m.startDate}{m.projectName ? ` · ${m.projectName}` : ''}{m.actionItemsCount ? ` · ${m.actionItemsCount} actions` : ''}
                      </span>
                    </span>
                    <span className={`badge ${m.hasMom ? 'badge-success' : 'badge-yellow'}`}>{m.hasMom ? 'Minutes in' : 'Minutes due'}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Partnerships */}
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>Partner pipeline</h2>
                <p className="card-sub">Vendors and alliances by health</p>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/partnerships')}>Partners</button>
            </div>
            <div className="card-body stack">
              {partnerships.length === 0 ? (
                <div className="empty-state">No active partnerships.</div>
              ) : (
                partnerships.map((p) => (
                  <button key={p.id} type="button" className="list-row" onClick={() => navigate('/partnerships')}>
                    <span className="tone-icon teal"><Handshake size={15} /></span>
                    <span className="list-row-main">
                      <span className="list-row-title" style={{ display: 'block' }}>{p.partnerName}</span>
                      <span className="list-row-meta" style={{ display: 'block' }}>{p.leadName} · {p.stage}</span>
                    </span>
                    <div style={{ width: 70 }}>
                      <div className={`meter ${p.healthScore >= 70 ? 'ok' : p.healthScore >= 40 ? 'warn' : 'danger'}`}><span style={{ width: `${p.healthScore}%` }} /></div>
                      <div className="tabular-nums" style={{ fontSize: '0.68rem', color: 'var(--text-muted)', textAlign: 'right', marginTop: 3 }}>{p.healthScore}/100</div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

      {/* =====================================================================
          8. ASK ATLAS EXECUTIVE BRIEF MODAL
         ===================================================================== */}
      <AtlasDialog
        isOpen={showAskAtlasModal}
        onClose={() => setShowAskAtlasModal(false)}
        title="Executive brief"
        subtitle="Ask about risks, blockers, decisions and meetings — answered from live company data."
        maxWidth={620}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Predefined High-Signal Prompts */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              'What is at risk right now?',
              'Which decisions need my attention?',
              'What are the biggest blockers?',
              'Summarize today\'s meetings'
            ].map((prompt) => (
              <button
                type="button"
                key={prompt}
                className="btn btn-outline btn-sm"
                onClick={() => { setAiQuestion(prompt); handleAskAtlas(prompt); }}
                style={{ fontSize: 11.5 }}
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Search Input Bar */}
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              aria-label="Ask Atlas Executive query"
              className="atlas-input"
              value={aiQuestion}
              onChange={(e) => setAiQuestion(e.target.value)}
              placeholder="Ask about project risks, deliverables, decisions, blockers…"
              onKeyDown={(e) => e.key === 'Enter' && handleAskAtlas()}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => handleAskAtlas()}
              disabled={aiLoading || !aiQuestion.trim()}
              style={{ padding: '0 16px' }}
            >
              {aiLoading ? <Loader2 size={13} className="animate-spin" /> : 'Ask'}
            </button>
          </div>

          {/* Answer Display */}
          <div style={{ overflowY: 'auto', minHeight: 160, maxHeight: '45dvh', padding: 14, background: 'var(--surface-subtle)', borderRadius: 8, border: '1px solid var(--border-subtle)' }}>
            {aiLoading ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 130, gap: 8, color: 'var(--atlas-text-secondary)' }}>
                <Loader2 size={16} className="animate-spin" />
                <span style={{ fontSize: 13 }}>Reading company data…</span>
              </div>
            ) : aiAnswer ? (
              <div>
                <div style={{ fontSize: 13, color: 'var(--atlas-text-body)', lineHeight: 1.55 }}>
                  <MarkdownViewer content={aiAnswer} />
                </div>
                {aiSources.length > 0 && (
                  <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--border-subtle)', fontSize: 11, color: 'var(--atlas-text-secondary)' }}>
                    <span style={{ fontWeight: 600 }}>Sources:</span> {aiSources.join(' · ')}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ color: 'var(--atlas-text-muted)', fontSize: 12.5, textAlign: 'center', marginTop: 48 }}>
                Pick a prompt or ask your own question.
              </div>
            )}
          </div>
        </div>
      </AtlasDialog>
      </div>
    </div>
  );
};
