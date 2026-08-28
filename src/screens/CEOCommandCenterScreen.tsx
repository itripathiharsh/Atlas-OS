import React, { useState, useEffect } from 'react';
import {
  Shield,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  RefreshCw,
  Sparkles,
  X,
  Loader2,
  AlertCircle,
  ArrowRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ceoService, CEOCommandCenterData } from '../services/ceoService';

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
      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '65vh', gap: 12 }}>
        <Loader2 size={32} className="animate-spin" style={{ color: 'var(--atlas-navy)' }} />
        <span style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>Establishing executive telemetry…</span>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="page-container" style={{ padding: 40 }}>
        <div className="atlas-card" style={{ padding: 32, textAlign: 'center', border: '1px solid rgba(239,68,68,0.2)' }}>
          <AlertCircle size={32} color="var(--atlas-danger-strong)" style={{ margin: '0 auto 12px' }} />
          <h3 style={{ fontSize: 16, color: 'var(--atlas-danger-strong)', marginBottom: 6 }}>Executive Telemetry Interrupted</h3>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>{error || 'Unable to retrieve executive operational state.'}</p>
          <button className="btn btn-primary btn-sm" onClick={() => loadData(false)}>Retry Connection</button>
        </div>
      </div>
    );
  }

  const { alerts, snapshot, projects, decisions, meetings, blockers, milestones, auditLogs, partnerships, peopleSignal, lastRefreshed } = data;

  // Filter audit logs by time
  const now = new Date().getTime();
  const filteredAuditLogs = auditLogs.filter(a => {
    const aTime = new Date(a.createdAt).getTime();
    const diffDays = (now - aTime) / (1000 * 60 * 60 * 24);
    if (auditTimeFilter === 'today') return diffDays <= 1;
    if (auditTimeFilter === '7d') return diffDays <= 7;
    return diffDays <= 30;
  });

  return (
    <div className="page-container" style={{ maxWidth: 1400, margin: '0 auto' }}>
      {/* =====================================================================
          1. HEADER
         ===================================================================== */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <Shield size={18} color="var(--atlas-navy)" />
            <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
              CEO Command Center
            </h1>
            <span className="badge badge-navy" style={{ fontSize: 10 }}>EXECUTIVE CONSOLE</span>
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: 0 }}>
            Good morning, {user?.name || 'Alex'}. Realtime operational health, critical risks, and pending decisions.
          </p>
        </div>

        {/* Right Action Bar */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--atlas-text-secondary)', marginRight: 4 }}>
            <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--status-active)' }} />
            <span>Telemetry Live ({lastRefreshed})</span>
          </div>

          <button
            className="btn btn-outline btn-sm"
            onClick={() => loadData(true)}
            disabled={refreshing}
            style={{ gap: 4, fontSize: 12 }}
            title="Refresh executive data"
          >
            <RefreshCw size={12} className={refreshing ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          <button
            className="btn btn-primary btn-sm"
            onClick={() => { setShowAskAtlasModal(true); setAiAnswer(null); }}
            style={{ gap: 4, fontSize: 12 }}
          >
            <Sparkles size={13} />
            <span>Ask Atlas</span>
          </button>
        </div>
      </div>

      {/* =====================================================================
          2. EXECUTIVE ALERT STRIP
         ===================================================================== */}
      <div style={{ marginBottom: 18 }}>
        {alerts.length === 0 ? (
          <div style={{
            padding: '10px 16px',
            borderRadius: 6,
            background: 'rgba(16,185,129,0.06)',
            border: '1px solid rgba(16,185,129,0.2)',
            display: 'flex',
            alignItems: 'center',
            gap: 10
          }}>
            <CheckCircle2 size={16} color="var(--status-active)" />
            <span style={{ fontSize: 13, fontWeight: 600, color: '#047857' }}>
              All strategic projects and key operational milestones are performing within healthy tolerances.
            </span>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {alerts.map((a) => (
              <div
                key={a.id}
                onClick={() => navigate(a.linkPath)}
                style={{
                  flex: 1,
                  minWidth: 260,
                  padding: '10px 14px',
                  borderRadius: 6,
                  background: a.severity === 'urgent' ? 'rgba(239,68,68,0.06)' : 'rgba(245,158,11,0.06)',
                  border: a.severity === 'urgent' ? '1px solid rgba(239,68,68,0.25)' : '1px solid rgba(245,158,11,0.25)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <AlertTriangle size={16} color={a.severity === 'urgent' ? 'var(--atlas-danger-strong)' : '#D97706'} />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: a.severity === 'urgent' ? 'var(--atlas-danger-strong)' : 'var(--atlas-warning-strong)' }}>
                      {a.title}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 1 }}>{a.subtitle}</div>
                  </div>
                </div>
                <ChevronRight size={14} color="var(--atlas-text-muted)" />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* =====================================================================
          3. EXECUTIVE SNAPSHOT (KPI ROW)
         ===================================================================== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12, marginBottom: 20 }}>
        {/* Active Projects */}
        <div
          className="atlas-card"
          onClick={() => navigate('/projects')}
          style={{ padding: '14px 16px', cursor: 'pointer', borderLeft: snapshot.projectsAtRisk > 0 ? '4px solid #DC2626' : '4px solid var(--atlas-navy)' }}
        >
          <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Active Projects</span>
          <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--atlas-navy)', marginTop: 2 }}>
            {snapshot.activeProjectsTotal}
          </div>
          <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2, display: 'flex', gap: 6 }}>
            <span style={{ color: snapshot.projectsAtRisk > 0 ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-secondary)', fontWeight: snapshot.projectsAtRisk > 0 ? 700 : 400 }}>
              {snapshot.projectsAtRisk} at risk
            </span>
            <span>·</span>
            <span>{snapshot.projectsHealthy} healthy</span>
          </div>
        </div>

        {/* Tasks & Deliverables */}
        <div
          className="atlas-card"
          onClick={() => navigate('/my-work')}
          style={{ padding: '14px 16px', cursor: 'pointer', borderLeft: snapshot.tasksOverdue > 0 ? '4px solid #DC2626' : '4px solid #3B82F6' }}
        >
          <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Overdue Tasks</span>
          <div style={{ fontSize: 22, fontWeight: 700, color: snapshot.tasksOverdue > 0 ? 'var(--atlas-danger-strong)' : 'var(--atlas-navy)', marginTop: 2 }}>
            {snapshot.tasksOverdue}
          </div>
          <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
            {snapshot.tasksDueThisWeek} due this week
          </div>
        </div>

        {/* Decision Queue */}
        <div
          className="atlas-card"
          onClick={() => navigate('/meetings')}
          style={{ padding: '14px 16px', cursor: 'pointer', borderLeft: snapshot.decisionsAwaiting > 0 ? '4px solid #F59E0B' : '4px solid var(--atlas-grey)' }}
        >
          <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Pending Decisions</span>
          <div style={{ fontSize: 22, fontWeight: 700, color: snapshot.decisionsAwaiting > 0 ? 'var(--atlas-warning-strong)' : 'var(--atlas-navy)', marginTop: 2 }}>
            {snapshot.decisionsAwaiting}
          </div>
          <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
            Awaiting executive decision
          </div>
        </div>

        {/* People Signal */}
        <div
          className="atlas-card"
          onClick={() => navigate('/people')}
          style={{ padding: '14px 16px', cursor: 'pointer', borderLeft: '4px solid #10B981' }}
        >
          <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>People Headcount</span>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#047857', marginTop: 2 }}>
            {peopleSignal.activeCount}
          </div>
          <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
            {peopleSignal.onLeaveTodayCount} on leave today
          </div>
        </div>

        {/* Leadership Meetings */}
        <div
          className="atlas-card"
          onClick={() => navigate('/meetings')}
          style={{ padding: '14px 16px', cursor: 'pointer', borderLeft: '4px solid #6366F1' }}
        >
          <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Meetings Today</span>
          <div style={{ fontSize: 22, fontWeight: 700, color: '#4338CA', marginTop: 2 }}>
            {snapshot.meetingsToday}
          </div>
          <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
            {snapshot.meetingsThisWeek} scheduled this week
          </div>
        </div>
      </div>

      {/* =====================================================================
          4. STRATEGIC PROJECT HEALTH (HIGHEST PRIORITY)
         ===================================================================== */}
      <div className="atlas-card" style={{ padding: 20, marginBottom: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
              Strategic Project Health
            </h3>
            <p style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', margin: '2px 0 0' }}>
              Where executive attention and blocker clearance may be required (Sorted by risk level)
            </p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => navigate('/projects')} style={{ fontSize: 11.5, gap: 4 }}>
            <span>View All Projects</span>
            <ArrowRight size={12} />
          </button>
        </div>

        {projects.length === 0 ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>
            No active strategic projects found.
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: 14 }}>
            {projects.map((p) => {
              const isAtRisk = p.health.status === 'at_risk';
              const isNeedsAttn = p.health.status === 'needs_attention';
              return (
                <div
                  key={p.id}
                  style={{
                    padding: 16,
                    borderRadius: 6,
                    border: isAtRisk ? '1px solid rgba(239,68,68,0.3)' : isNeedsAttn ? '1px solid rgba(245,158,11,0.3)' : '1px solid var(--atlas-grey)',
                    background: isAtRisk ? 'rgba(239,68,68,0.02)' : isNeedsAttn ? 'rgba(245,158,11,0.02)' : 'var(--atlas-bg)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 12
                  }}
                >
                  <div>
                    {/* Project Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                      <div>
                        <h4 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>{p.name}</h4>
                        <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
                          Lead: {p.leadName} · Target: {p.targetDate || 'TBD'}
                        </div>
                      </div>
                      <span className={`badge ${p.health.badgeClass}`} style={{ fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        {p.health.label}
                      </span>
                    </div>

                    {/* Progress Bar */}
                    <div style={{ marginTop: 10 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--atlas-text-secondary)', marginBottom: 3 }}>
                        <span>Progress</span>
                        <span style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{p.progressPct}%</span>
                      </div>
                      <div style={{ height: 6, background: 'var(--atlas-grey)', borderRadius: 3, overflow: 'hidden' }}>
                        <div style={{ width: `${p.progressPct}%`, height: '100%', background: isAtRisk ? 'var(--atlas-danger-strong)' : isNeedsAttn ? '#F59E0B' : 'var(--status-active)' }} />
                      </div>
                    </div>

                    {/* Quick Metric Badges */}
                    <div style={{ display: 'flex', gap: 10, marginTop: 10, fontSize: 11.5 }}>
                      <span style={{ color: p.overdueTasksCount > 0 ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-secondary)', fontWeight: p.overdueTasksCount > 0 ? 600 : 400 }}>
                        {p.overdueTasksCount} overdue
                      </span>
                      <span>·</span>
                      <span style={{ color: p.blockersCount > 0 ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-secondary)', fontWeight: p.blockersCount > 0 ? 600 : 400 }}>
                        {p.blockersCount} blocker{p.blockersCount !== 1 ? 's' : ''}
                      </span>
                      <span>·</span>
                      <span style={{ color: 'var(--atlas-text-secondary)' }}>
                        {p.assignedTasksCount} total tasks
                      </span>
                    </div>

                    {/* "Why is this status" Deterministic Reasons */}
                    {p.health.reasons.length > 0 && (
                      <div style={{ marginTop: 10, padding: '8px 10px', background: 'var(--atlas-card-bg)', borderRadius: 4, border: '1px solid var(--atlas-grey)', fontSize: 11.5 }}>
                        <span style={{ fontWeight: 600, color: isAtRisk ? 'var(--atlas-danger-strong)' : isNeedsAttn ? 'var(--atlas-warning-strong)' : '#047857', display: 'block', marginBottom: 2 }}>
                          {isAtRisk ? 'Risk Drivers:' : isNeedsAttn ? 'Attention Needed:' : 'Healthy Trajectory:'}
                        </span>
                        <ul style={{ margin: 0, paddingLeft: 16, color: 'var(--atlas-text-body-muted)' }}>
                          {p.health.reasons.map((r, i) => <li key={i}>{r}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>

                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => navigate(`/project/${p.id}`)}
                    style={{ alignSelf: 'flex-start', fontSize: 11.5, padding: '4px 10px', marginTop: 4 }}
                  >
                    View Project Telemetry
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* =====================================================================
          5. DECISIONS QUEUE & MILESTONES ROW
         ===================================================================== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 0.9fr)', gap: 20, marginBottom: 20, alignItems: 'flex-start' }}>
        {/* Executive Decisions Queue */}
        <div className="atlas-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
              Decisions Needing You ({decisions.length})
            </h3>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')} style={{ fontSize: 11.5 }}>
              All Decisions
            </button>
          </div>

          {decisions.length === 0 ? (
            <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--atlas-text-secondary)', fontSize: 12.5 }}>
              <CheckCircle2 size={20} color="var(--status-active)" style={{ margin: '0 auto 6px' }} />
              No open proposals currently awaiting executive decision.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {decisions.slice(0, 5).map((d) => (
                <div
                  key={d.id}
                  onClick={() => navigate('/meetings')}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: '1px solid var(--atlas-grey)',
                    background: 'var(--atlas-bg)',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>
                      {d.code}: {d.title}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
                      {d.projectName ? `${d.projectName} · ` : ''}Proposed by {d.authorName} ({d.ageDays}d waiting)
                    </div>
                  </div>
                  <span className="badge badge-yellow" style={{ fontSize: 10, textTransform: 'capitalize' }}>
                    {d.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Milestones to Watch */}
        <div className="atlas-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
              Milestones to Watch
            </h3>
          </div>

          {milestones.length === 0 ? (
            <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 12.5 }}>
              No critical upcoming deadlines scheduled.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {milestones.map((m) => (
                <div
                  key={m.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: '1px solid var(--atlas-grey)',
                    background: m.isOverdue ? 'rgba(239,68,68,0.05)' : 'var(--atlas-white)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--atlas-navy)' }}>{m.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>{m.projectName} · Due: {m.dueDate}</div>
                  </div>
                  <span className={`badge ${m.isOverdue ? 'badge-danger' : 'badge-navy'}`} style={{ fontSize: 10 }}>
                    {m.isOverdue ? 'Overdue' : `${m.daysRemaining}d left`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* =====================================================================
          6. EXECUTIVE BLOCKERS & WHAT CHANGED ROW
         ===================================================================== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 20, marginBottom: 20, alignItems: 'flex-start' }}>
        {/* Executive Blockers */}
        <div className="atlas-card" style={{ padding: 20 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 14 }}>
            Active Executive Blockers ({blockers.length})
          </h3>

          {blockers.length === 0 ? (
            <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--atlas-text-secondary)', fontSize: 12.5 }}>
              <CheckCircle2 size={20} color="var(--status-active)" style={{ margin: '0 auto 6px' }} />
              Zero active task bottlenecks across strategic projects.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {blockers.map((b) => (
                <div
                  key={b.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: '1px solid var(--atlas-grey)',
                    background: 'var(--atlas-bg)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--atlas-navy)' }}>
                      "{b.blockedTaskTitle}"
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--atlas-danger-strong)', marginTop: 2 }}>
                      Blocked by: "{b.blockingTaskTitle}"
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--atlas-text-secondary)', marginTop: 1 }}>
                      {b.projectName} · Assignee: {b.assigneeName}
                    </div>
                  </div>
                  <button className="btn btn-ghost btn-sm" onClick={() => navigate('/projects')} style={{ fontSize: 11 }}>
                    Inspect
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* What Changed Audit Stream */}
        <div className="atlas-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
              What Changed
            </h3>
            <div style={{ display: 'flex', gap: 4 }}>
              {(['today', '7d', '30d'] as const).map((tf) => (
                <button
                  key={tf}
                  onClick={() => setAuditTimeFilter(tf)}
                  style={{
                    padding: '3px 8px',
                    fontSize: 11,
                    borderRadius: 4,
                    border: '1px solid var(--atlas-grey)',
                    background: auditTimeFilter === tf ? 'var(--atlas-navy)' : 'transparent',
                    color: auditTimeFilter === tf ? 'var(--atlas-white)' : 'var(--atlas-text-secondary)',
                    cursor: 'pointer'
                  }}
                >
                  {tf === 'today' ? 'Today' : tf === '7d' ? '7 Days' : '30 Days'}
                </button>
              ))}
            </div>
          </div>

          {filteredAuditLogs.length === 0 ? (
            <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 12.5 }}>
              No strategic changes recorded in this time window.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredAuditLogs.slice(0, 6).map((log) => (
                <div
                  key={log.id}
                  style={{
                    padding: '8px 10px',
                    borderBottom: '1px solid var(--atlas-grey)',
                    fontSize: 12
                  }}
                >
                  <span style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{log.actorName}</span>
                  <span style={{ color: 'var(--atlas-text-secondary)', marginLeft: 4 }}>
                    {log.action.replace(/_/g, ' ').toLowerCase()}
                  </span>
                  <div style={{ fontSize: 10.5, color: 'var(--atlas-text-muted)', marginTop: 2 }}>
                    {new Date(log.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* =====================================================================
          7. LEADERSHIP MEETINGS & BUSINESS PULSE ROW
         ===================================================================== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 20, marginBottom: 20, alignItems: 'flex-start' }}>
        {/* Leadership Meetings with MOM */}
        <div className="atlas-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
              Leadership Meetings & Outcomes
            </h3>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')} style={{ fontSize: 11.5 }}>
              Open Calendar
            </button>
          </div>

          {meetings.length === 0 ? (
            <div style={{ padding: '20px 0', textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 12.5 }}>
              No upcoming leadership meetings scheduled.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {meetings.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: '1px solid var(--atlas-grey)',
                    background: 'var(--atlas-bg)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{m.title}</div>
                    <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
                      {m.startDate} {m.projectName ? `· ${m.projectName}` : ''}
                    </div>
                  </div>
                  <span className={`badge ${m.hasMom ? 'badge-navy' : 'badge-yellow'}`} style={{ fontSize: 10 }}>
                    {m.hasMom ? 'MOM Recorded' : 'MOM Pending'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Business Pulse (Partnerships) */}
        <div className="atlas-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
              Business & Partnership Pulse
            </h3>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate('/partnerships')} style={{ fontSize: 11.5 }}>
              Partnerships CRM
            </button>
          </div>

          {partnerships.length === 0 ? (
            <div style={{ padding: '20px 0', textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 12.5 }}>
              No active strategic partnerships currently registered.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {partnerships.map((p) => (
                <div
                  key={p.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 6,
                    border: '1px solid var(--atlas-grey)',
                    background: 'var(--atlas-card-bg)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{p.partnerName}</div>
                    <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
                      Lead: {p.leadName} · Stage: {p.stage}
                    </div>
                  </div>
                  <span className="badge badge-navy" style={{ fontSize: 10 }}>
                    {p.tier}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* =====================================================================
          8. ASK ATLAS EXECUTIVE BRIEF MODAL
         ===================================================================== */}
      {showAskAtlasModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1100,
          padding: 20
        }}>
          <div className="atlas-card" style={{ width: 620, maxHeight: '85vh', display: 'flex', flexDirection: 'column', background: 'var(--atlas-card-bg)', padding: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={18} color="var(--atlas-navy)" />
                <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                  Ask Atlas Executive Brief
                </h3>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowAskAtlasModal(false)}>
                <X size={16} />
              </button>
            </div>

            {/* Predefined High-Signal Prompts */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
              {[
                'What is at risk right now?',
                'Which decisions need my attention?',
                'What are the biggest blockers?',
                'Summarize today\'s meetings'
              ].map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => { setAiQuestion(prompt); handleAskAtlas(prompt); }}
                  style={{
                    padding: '4px 10px',
                    fontSize: 11.5,
                    borderRadius: 4,
                    border: '1px solid var(--atlas-grey)',
                    background: 'var(--atlas-bg)',
                    cursor: 'pointer',
                    color: 'var(--atlas-navy)'
                  }}
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Search Input Bar */}
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <input
                type="text"
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="Ask about project risks, deliverables, decisions, blockers…"
                onKeyDown={(e) => e.key === 'Enter' && handleAskAtlas()}
                style={{ flex: 1, padding: '8px 12px', fontSize: 13, borderRadius: 6, border: '1px solid var(--atlas-grey)' }}
              />
              <button
                className="btn btn-primary btn-sm"
                onClick={() => handleAskAtlas()}
                disabled={aiLoading || !aiQuestion.trim()}
                style={{ padding: '0 16px' }}
              >
                {aiLoading ? <Loader2 size={13} className="animate-spin" /> : 'Ask'}
              </button>
            </div>

            {/* Answer Display */}
            <div style={{ flex: 1, overflowY: 'auto', minHeight: 180, padding: 14, background: 'var(--atlas-bg)', borderRadius: 6, border: '1px solid var(--atlas-grey)' }}>
              {aiLoading ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', gap: 8, color: 'var(--atlas-text-secondary)' }}>
                  <Loader2 size={16} className="animate-spin" />
                  <span style={{ fontSize: 13 }}>Analyzing live organizational telemetry…</span>
                </div>
              ) : aiAnswer ? (
                <div>
                  <div style={{ fontSize: 13, color: '#1E293B', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
                    {aiAnswer}
                  </div>
                  {aiSources.length > 0 && (
                    <div style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid var(--atlas-grey)', fontSize: 11, color: 'var(--atlas-text-secondary)' }}>
                      <span style={{ fontWeight: 600 }}>Sources:</span> {aiSources.join(' · ')}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ color: 'var(--atlas-text-muted)', fontSize: 12.5, textAlign: 'center', marginTop: 50 }}>
                  Select a prompt above or type an executive query to inspect live company health.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
