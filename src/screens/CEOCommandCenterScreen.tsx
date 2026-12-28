import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertCircle, ArrowRight, CalendarDays, CheckCircle2, Clock, FileText, Flag, FolderKanban, Gavel, Handshake,
  Inbox, Link2Off, Loader2, RefreshCw, Users, Video, type LucideIcon,
} from 'lucide-react';
import { CountUp } from '../components/motion';
import { ChartCard, DataTable, Donut, SliceTable } from '../components/charts/Charts';
import { CHART_COLORS } from '../components/charts/chartMath';
import { WorkOverTime } from '../components/insights/InsightsPanels';
import { useAuth } from '../context/AuthContext';
import { ceoService, CEOCommandCenterData, CEODecisionItem, CEOProjectSummary } from '../services/ceoService';
import { meetingsService } from '../services/meetingsService';
import { workflowService, type WorkflowInstance } from '../services/workflowService';
import { waitsFor } from '../lib/approvalText';
import { changes, comingUp, inDays, needsYou, partnersByStage, situation, type Coming, type NeedsYou } from '../lib/commandCentre';
import { daysUntil, formatDay, getLocalDateString } from '../lib/dateUtils';
import { LATE, NO_SERIES, openByDue, timeUsed, trends } from '../lib/workInsights';
import { AtlasDialog } from '../components/AtlasDialog';
import { MarkdownViewer } from '../components/MarkdownViewer';
import { UserAvatar } from '../components/UserAvatar';
import { PeopleGroupsCard } from '../components/PeopleGroupsCard';
import { usersService } from '../services/usersService';
import { groupCounts } from '../lib/peopleGroups';

const NEED: Record<NeedsYou['kind'], [LucideIcon, string]> = {
  decision: [Gavel, 'kesar'], approvals: [Inbox, 'kesar'], stuck: [Link2Off, 'danger'], notes: [FileText, 'indigo'], partner: [Handshake, 'warn'],
};
const COMING: Record<Coming['kind'], LucideIcon> = { meeting: Video, milestone: Flag, deadline: FolderKanban };
const HEALTH = {
  at_risk: { label: 'At risk', badge: 'badge-danger', bar: LATE },
  needs_attention: { label: 'Needs attention', badge: 'badge-yellow', bar: CHART_COLORS[0] },
  healthy: { label: 'On track', badge: 'badge-success', bar: CHART_COLORS[2] },
} as const;

/** A card's own "Show all" button, once there is more than fits. */
const More: React.FC<{ total: number; fits: number; all: boolean; onToggle: () => void }> = ({ total, fits, all, onToggle }) =>
  (total > fits ? <button type="button" className="btn btn-ghost btn-sm" aria-expanded={all} onClick={onToggle}>{all ? 'Show fewer' : `Show all ${total}`}</button> : null);

const Calm: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="ins-calm"><span className="tone-icon teal"><CheckCircle2 size={18} /></span><strong>{children}</strong></div>
);

const NeedsYouCard: React.FC<{ items: NeedsYou[]; onOpen: (item: NeedsYou) => void }> = ({ items, onOpen }) => {
  const [all, setAll] = useState(false);
  return (
    <section className="atlas-card chart-card" id="decisions" aria-label="Waiting for you">
      <div className="chart-titles"><h2>Waiting for you</h2><p>{items.length ? 'Your answers first, then what is stuck' : 'Decisions, requests and stuck work show up here'}</p></div>
      {items.length === 0 ? <Calm>Nothing is waiting for you</Calm> : (
        <ul className="ins-attention">
          {(all ? items : items.slice(0, 5)).map((n) => {
            const [Icon, tone] = NEED[n.kind];
            return (
              <li key={n.key}>
                <button type="button" onClick={() => onOpen(n)}>
                  <span className={`tone-icon ${tone}`}><Icon size={15} /></span>
                  <span className="ins-text"><strong>{n.title}</strong><small>{n.detail}</small></span>
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="cc-end"><More total={items.length} fits={5} all={all} onToggle={() => setAll(!all)} /></div>
    </section>
  );
};

const ProjectsPanel: React.FC<{ projects: CEOProjectSummary[]; today: string; navigate: (path: string) => void }> = ({ projects, today, navigate }) => {
  const [all, setAll] = useState(false);
  const shown = all ? projects : projects.slice(0, 5);
  const count = (st: keyof typeof HEALTH) => projects.filter((p) => p.health.status === st).length;
  const used = (p: CEOProjectSummary) => timeUsed({ deadline: p.targetDate || '', createdAt: p.createdAt }, today);
  const due = (p: CEOProjectSummary) => (!p.targetDate ? 'No deadline' : daysUntil(p.targetDate, today) < 0 ? `Was due ${formatDay(p.targetDate)}` : `Due ${formatDay(p.targetDate)}`);
  const sub = [[count('at_risk'), 'at risk'], [count('needs_attention'), count('needs_attention') === 1 ? 'needs attention' : 'need attention'], [count('healthy'), 'on track']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(', ');
  const bars = () => (
    <>
      <ul className="cc-projects">
        {shown.map((p) => {
          const h = HEALTH[p.health.status];
          const t = used(p);
          return (
            <li key={p.id}>
              <button type="button" onClick={() => navigate(`/project/${p.id}`)} title={p.health.reasons.join(' ')}>
                <span className="cc-name"><strong>{p.name}</strong><small>{p.leadName}</small></span>
                <span className="cc-bar">
                  <span className="ins-progress" role="img" aria-label={`${p.progressPct}% done${t === null ? '' : `, ${t}% of the time used`}`}>
                    <span style={{ width: `${p.progressPct}%`, background: h.bar }} />
                    {t !== null && <i style={{ left: `${t}%` }} />}
                  </span>
                  <small><span>{p.progressPct}% done</span><span>{due(p)}</span></small>
                </span>
                <span className="cc-state">
                  <span className={`badge ${h.badge}`}>{h.label}</span>
                  <small>{p.overdueTasksCount || p.blockersCount ? [p.overdueTasksCount && `${p.overdueTasksCount} late`, p.blockersCount && `${p.blockersCount} stuck`].filter(Boolean).join(', ') : 'Nothing late'}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="ins-foot">
        <span className="ins-legend"><span><i className="mark" />Where the time is today</span></span>
        <span className="cc-links">
          <More total={projects.length} fits={5} all={all} onToggle={() => setAll(!all)} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/projects')}>All projects <ArrowRight size={13} /></button>
        </span>
      </div>
    </>
  );
  const table = () => (
    <DataTable
      head={['Project', 'Lead', 'Status', 'Done', 'Time used', 'Late', 'Stuck', 'Due']}
      rows={projects.map((p) => ({ key: p.id, cells: [p.name, p.leadName, HEALTH[p.health.status].label, `${p.progressPct}%`, used(p) === null ? '–' : `${used(p)}%`, p.overdueTasksCount, p.blockersCount, p.targetDate ? formatDay(p.targetDate) : '–'] }))}
    />
  );
  return <ChartCard title="Projects" sub={sub || 'Work done against time used'} asTable={false} empty={!projects.length && 'No projects are running yet.'} views={{ bars, table }} />;
};

const ComingUpCard: React.FC<{ items: Coming[]; today: string; navigate: (path: string) => void }> = ({ items, today, navigate }) => {
  const [all, setAll] = useState(false);
  return (
    <section className="atlas-card chart-card" aria-label="Coming up">
      <div className="chart-titles"><h2>Coming up</h2><p>Meetings, milestones and deadlines in the next 30 days</p></div>
      {items.length === 0 ? <Calm>Nothing is planned</Calm> : (
        <ul className="ins-attention cc-dates">
          {(all ? items : items.slice(0, 5)).map((c) => {
            const Icon = COMING[c.kind];
            const d = new Date(`${c.day}T00:00:00`);
            return (
              <li key={c.key}>
                <button type="button" onClick={() => navigate(c.path)}>
                  <span className="date-chip"><span className="date-chip-month">{d.toLocaleDateString('en-IN', { month: 'short' })}</span><span className="date-chip-day">{d.getDate()}</span></span>
                  <span className="ins-text"><strong>{c.title}</strong><small><Icon size={12} aria-hidden="true" /> {c.detail}</small></span>
                  <em className={c.late ? 'late' : ''}>{inDays(c.day, today)}</em>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="cc-end">
        <More total={items.length} fits={5} all={all} onToggle={() => setAll(!all)} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/calendar')}>Calendar <ArrowRight size={13} /></button>
      </div>
    </section>
  );
};

const PartnersCard: React.FC<{ partners: CEOCommandCenterData['partnerships']; today: string; navigate: (path: string) => void }> = ({ partners, today, navigate }) => {
  const [all, setAll] = useState(false);
  return (
    <section className="atlas-card chart-card" aria-label="Partners">
      <div className="chart-titles"><h2>Partners</h2><p>How far each one is, and the next step</p></div>
      {partners.length === 0 ? <p className="chart-empty">No partners yet.</p> : (
        <>
          <ol className="cc-stages">
            {partnersByStage(partners).map(({ stage, count }) => <li key={stage} className={count ? 'on' : ''}><strong>{count}</strong><span>{stage}</span></li>)}
          </ol>
          <ul className="ins-attention">
            {(all ? partners : partners.slice(0, 4)).map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => navigate(`/partner/${p.id}`)}>
                  <span className="ins-text">
                    <strong>{p.partnerName}</strong>
                    <small>{p.nextAction ? <>{p.nextAction}{p.nextActionDate && <span className={daysUntil(p.nextActionDate, today) < 0 ? 'late' : ''}>, by {formatDay(p.nextActionDate)}</span>}</> : 'No next step written down'}</small>
                  </span>
                  <span className={`badge ${p.stage === 'Active' ? 'badge-success' : 'badge-navy'}`}>{p.stage}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="cc-end">
        <More total={partners.length} fits={4} all={all} onToggle={() => setAll(!all)} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/partnerships')}>All partners <ArrowRight size={13} /></button>
      </div>
    </section>
  );
};

const PERIODS = [['today', 'Today'], ['7d', '7 days'], ['30d', '30 days']] as const;
const ChangesCard: React.FC<{ logs: CEOCommandCenterData['auditLogs'] }> = ({ logs }) => {
  const [period, setPeriod] = useState<'today' | '7d' | '30d'>('7d');
  const [all, setAll] = useState(false);
  const rows = changes(logs, period);
  const today = getLocalDateString();
  const when = (iso: string) => {
    const d = new Date(iso);
    const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    return getLocalDateString(d) === today ? `Today, ${time}` : `${formatDay(iso)}, ${time}`;
  };
  return (
    <section className="atlas-card chart-card" aria-label="What changed">
      <header className="chart-head">
        <div className="chart-titles"><h2>What changed</h2><p>Newest first</p></div>
        <div className="seg cc-seg" role="group" aria-label="Period">
          {PERIODS.map(([k, name]) => <button key={k} type="button" aria-pressed={period === k} onClick={() => { setPeriod(k); setAll(false); }}>{name}</button>)}
        </div>
      </header>
      {rows.length === 0 ? <p className="chart-empty">Nothing changed in this period.</p> : (
        <ul className="cc-changes">
          {(all ? rows : rows.slice(0, 5)).map((c) => (
            <li key={c.id}>
              <UserAvatar name={c.who} size={30} />
              <span className="ins-text"><span><b>{c.who}</b> {c.text}</span><small>{when(c.at)}{c.times > 1 && `, ${c.times} times`}</small></span>
            </li>
          ))}
        </ul>
      )}
      <div className="cc-end"><More total={rows.length} fits={5} all={all} onToggle={() => setAll(!all)} /></div>
    </section>
  );
};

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

  const [requests, setRequests] = useState<WorkflowInstance[]>([]);

  // Ask Atlas Executive Brief Modal State
  const [showAskAtlasModal, setShowAskAtlasModal] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [aiSources, setAiSources] = useState<string[]>([]);
  const [aiLoading, setAiLoading] = useState(false);

  const [openDecision, setOpenDecision] = useState<CEODecisionItem | null>(null);
  const [agreeing, setAgreeing] = useState(false);
  const [agreeError, setAgreeError] = useState<string | null>(null);

  const agree = async () => {
    if (!openDecision || agreeing) return;
    setAgreeing(true);
    setAgreeError(null);
    try {
      await meetingsService.agreeDecision(openDecision);
      setOpenDecision(null);
      await loadData(true);
    } catch (e: any) {
      setAgreeError(e?.message || 'That was not saved.');
    } finally {
      setAgreeing(false);
    }
  };

  const [staff, setStaff] = useState<string[]>([]);
  const departments = useMemo(() => groupCounts(staff), [staff]);

  const loadData = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [res, asked, people] = await Promise.all([ceoService.getCEOCommandCenterData(), workflowService.getInstances().catch(() => []), usersService.getStaffDirectory().catch(() => [])]);
      setStaff(people.map((p) => p.department || 'No department'));
      setData(res);
      setRequests(asked);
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
          <div className="chart-stack">
            {[340, 330].map((height) => <div key={height} className="chart-grid-main">{[0, 1].map((i) => <div key={i} className="skeleton" style={{ height, borderRadius: 'var(--radius-xl)' }} />)}</div>)}
          </div>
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

  const { snapshot, projects, decisions, partnerships, peopleSignal, lastRefreshed } = data;
  const today = getLocalDateString();
  const firstName = user?.name?.split(' ')[0] || 'there';
  // Only the ones this person has to answer now.
  const approvals = requests.filter((r) => waitsFor(r, user));
  const waiting = needsYou(data, approvals, today);
  const mine = decisions.length + approvals.length;
  const calm = !mine && !snapshot.projectsAtRisk && !snapshot.tasksOverdue;
  const byDue = openByDue(data.openTasks ?? [], today);
  const openCount = data.openTasks?.length ?? 0;
  const people = [peopleSignal.newJoinersCount && `${peopleSignal.newJoinersCount} new`, peopleSignal.upcomingExitsCount && `${peopleSignal.upcomingExitsCount} leaving`, peopleSignal.onLeaveTodayCount ? `${peopleSignal.onLeaveTodayCount} away` : 'nobody away'].filter(Boolean).join(', ');
  const stats: Array<{ label: string; Icon: LucideIcon; value: number; meta: string; alert?: boolean; path: string }> = [
    { label: 'Projects at risk', Icon: FolderKanban, value: snapshot.projectsAtRisk, meta: `of ${snapshot.activeProjectsTotal} running`, alert: snapshot.projectsAtRisk > 0, path: '/projects' },
    { label: 'Late tasks', Icon: Clock, value: snapshot.tasksOverdue, meta: `${snapshot.tasksDueThisWeek} more due in 7 days`, alert: snapshot.tasksOverdue > 0, path: '/insights' },
    { label: 'Meetings today', Icon: CalendarDays, value: snapshot.meetingsToday, meta: `${snapshot.meetingsThisWeek || 'None'} in the next 7 days`, path: '/meetings' },
    { label: 'People', Icon: Users, value: peopleSignal.activeCount, meta: people.charAt(0).toUpperCase() + people.slice(1), path: '/people' },
  ];
  const open = (n: NeedsYou) => {
    const decision = n.decisionId && decisions.find((d) => d.id === n.decisionId);
    if (decision) { setAgreeError(null); setOpenDecision(decision); } else if (n.path) navigate(n.path);
  };

  return (
    <div>
      <section className="hero-band cc-band">
        <div className="cc-hero">
          <div>
            <div className="cc-tags">
              <span className="badge">Updated {lastRefreshed}</span>
            </div>
            <h1 className="hero-title">
              {mine ? <>{mine} thing{mine === 1 ? ' needs' : 's need'} you</> : calm ? `All clear, ${firstName}` : 'Nothing waits for you'}
            </h1>
            <p className="hero-subtitle">{situation(snapshot)}</p>
            <div className="ins-actions">
              <button type="button" className="btn btn-primary" onClick={() => { setShowAskAtlasModal(true); setAiAnswer(null); }}>
                Brief me
              </button>
              <button type="button" className="btn btn-outline" onClick={() => loadData(true)} disabled={refreshing}>
                <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} /> {refreshing ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
          </div>
          <div className="hero-stats">
            {stats.map(({ label, Icon, value, meta, alert, path }) => (
              <button key={label} type="button" className={`hero-stat ${alert ? 'alert' : ''}`} onClick={() => navigate(path)}>
                <span className="hero-stat-label"><Icon size={12} /> {label}</span>
                <span className="hero-stat-value"><CountUp value={value} /></span>
                <span className="hero-stat-meta">{meta}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="page-container">
        <div className="chart-stack cc-page">
          <div className="chart-grid-main"><ProjectsPanel projects={projects} today={today} navigate={navigate} /><NeedsYouCard items={waiting} onOpen={open} /></div>
          <div className="chart-grid-main">
            <WorkOverTime t={trends(data.workSeries ?? NO_SERIES, today, 8)} asTable={false} />
            <ChartCard
              title="Open tasks" sub={`${openCount} not finished yet, by when they are due`} asTable={false} empty={!openCount && 'Nothing is open. All caught up.'}
              views={{ donut: () => <Donut label="Open tasks" slices={byDue.filter((x) => x.value > 0)} center="open tasks" format={String} />, table: () => <SliceTable head="Due" slices={byDue} format={String} unit="Tasks" /> }}
            />
          </div>
          <PeopleGroupsCard title="Everyone, by department" sub={`${staff.length} ${staff.length === 1 ? 'person works' : 'people work'} here today`} groups={departments} action={<button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/people')}>Open the directory</button>} />
          <div className="chart-grid-3">
            <ComingUpCard items={comingUp(data, today)} today={today} navigate={navigate} />
            <PartnersCard partners={partnerships} today={today} navigate={navigate} />
            <ChangesCard logs={data.auditLogs} />
          </div>
        </div>

      <AtlasDialog isOpen={Boolean(openDecision)} onClose={() => setOpenDecision(null)} title={openDecision?.title || ''} subtitle={openDecision ? `${openDecision.code}, from ${openDecision.authorName}` : ''} maxWidth={520} titleId="decision-dialog">
        {openDecision && (
          <div className="stack" style={{ gap: 14 }}>
            {agreeError && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{agreeError}</span></div>}
            {openDecision.context && <div><div className="atlas-label">Why</div><p style={{ margin: 0 }}>{openDecision.context}</p></div>}
            {openDecision.impact && <div><div className="atlas-label">What changes</div><p style={{ margin: 0 }}>{openDecision.impact}</p></div>}
            <div className="form-actions">
              {openDecision.meetingId && <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate(`/meeting/${openDecision.meetingId}`)}>Open the meeting</button>}
              <button type="button" className="btn btn-primary btn-sm" disabled={agreeing} onClick={agree}><CheckCircle2 size={14} /> {agreeing ? 'Saving…' : 'Agree'}</button>
            </div>
          </div>
        )}
      </AtlasDialog>

      <AtlasDialog
        isOpen={showAskAtlasModal}
        onClose={() => setShowAskAtlasModal(false)}
        title="Executive brief"
        subtitle="Ask about risks, stuck work, decisions and meetings. Answers come from your live company data."
        maxWidth={620}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Predefined High-Signal Prompts */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[
              'What is at risk right now?',
              'Which decisions need my attention?',
              'What are the biggest blockers?',
              'What meetings are today?'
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
