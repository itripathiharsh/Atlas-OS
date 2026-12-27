import React, { useState, useEffect } from 'react';
import {
  Clock,
  Plus,
  Users,
  ArrowLeft,
  ChevronRight,
  AlertCircle,
  AlertTriangle,
  Inbox,
  MessageCircleQuestion,
  Gavel,
  Target,
  CheckSquare,
  ShieldAlert,
  History,
  BarChart3
} from 'lucide-react';
import { Project, Decision, Task, ProjectDoubt } from '../data/atlasData';
import { projectsService } from '../services/projectsService';
import { meetingsService } from '../services/meetingsService';
import { tasksService, TaskRealtimeEvent } from '../services/tasksService';
import { doubtsService } from '../services/doubtsService';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { ProjectMilestonesTab } from './projects/ProjectMilestonesTab';
import { ProjectTasksTab, TaskFilter, TaskView } from './projects/ProjectTasksTab';
import { ProjectDecisionsTab } from './projects/ProjectDecisionsTab';
import { ProjectDoubtsTab } from './projects/ProjectDoubtsTab';
import { ProjectMembersTab } from './projects/ProjectMembersTab';
import { ProjectActivityTab } from './projects/ProjectActivityTab';
import { ProjectWorkloadTab } from './projects/ProjectWorkloadTab';
import { ProjectBlockersTab } from './projects/ProjectBlockersTab';
import { healthForProjectTasks, ProjectHealthResult, taskBasedProgress } from '../lib/projectHealth';
import { getLocalDateString, isTaskOverdue } from '../lib/dateUtils';
import { isTaskBlocked } from '../lib/taskLabels';
import { usePageLabel } from '../lib/pageLabel';
import { UserAvatar } from '../components/UserAvatar';
import { CountUp, ProgressRing } from '../components/motion';

const PROJECT_TABS = ['milestones', 'tasks', 'blockers', 'workload', 'decisions', 'doubts', 'members', 'activity'] as const;

interface ProjectsScreenProps {
  projectId?: string;
  subView?: 'active' | 'archived' | 'detail' | 'milestones';
  subTab?: string;
  navigate: (path: string) => void;
  openCreate: () => void;
}

export const ProjectsScreen: React.FC<ProjectsScreenProps> = ({
  projectId,
  subTab,
  navigate,
  openCreate
}) => {
  const { user } = useAuth();
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [projectsList, setProjectsList] = useState<Project[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [doubts, setDoubts] = useState<ProjectDoubt[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<typeof PROJECT_TABS[number]>('tasks');
  // A link can open one tab, for example /project/<id>/members.
  useEffect(() => {
    const tab = PROJECT_TABS.find((t) => t === subTab);
    if (tab) setActiveSubTab(tab);
  }, [projectId, subTab]);
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('open');
  const [taskView, setTaskView] = useState<TaskView>(() => { try { return localStorage.getItem('atlas-project-tasks') === 'list' ? 'list' : 'board'; } catch { return 'board'; } });
  const chooseTaskView = (view: TaskView) => { setTaskView(view); try { localStorage.setItem('atlas-project-tasks', view); } catch { /* the choice lasts until the page closes */ } };
  const [waitingTasks, setWaitingTasks] = useState<ReadonlySet<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [members, setMembers] = useState<{ id: string; name: string; avatar: string; role: string }[]>([]);
  const [membersError, setMembersError] = useState<string | null>(null);

  const canCreateProject = accessControlService.canCreateProject(user);
  const isLeadOrAdmin = accessControlService.isAdminOrLead(user?.role);
  const todayStr = getLocalDateString();

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [pList, dList, tList, waitingIds] = await Promise.all([
        projectsService.getActiveProjects(),
        meetingsService.getDecisions(),
        tasksService.getTasks(),
        tasksService.getWaitingTaskIds()
      ]);
      setProjectsList(pList || []);
      setDecisions(dList || []);
      setWaitingTasks(waitingIds);
      setTasks(tList || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load projects');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    const unsubTasks = tasksService.subscribeToTasks((event: TaskRealtimeEvent) => {
      if (event.eventType === 'INSERT' && event.new) {
        const task = event.new;
        setTasks((prev) => {
          if (prev.some((t) => t.id === task.id)) return prev.map((t) => (t.id === task.id ? task : t));
          return [task, ...prev];
        });
      } else if (event.eventType === 'UPDATE' && event.new) {
        const task = event.new;
        setTasks((prev) => prev.map((t) => (t.id === task.id ? task : t)));
      } else if (event.eventType === 'DELETE' && event.old?.id) {
        const delId = event.old.id;
        setTasks((prev) => prev.filter((t) => t.id !== delId));
      }
    });

    const handler = () => loadData();
    window.addEventListener('atlas:refresh-data', handler);
    return () => {
      unsubTasks();
      window.removeEventListener('atlas:refresh-data', handler);
    };
  }, []);

  // Load doubts and members when project detail is opened
  useEffect(() => {
    if (projectId) {
      doubtsService.getProjectDoubts(projectId).then(setDoubts).catch(() => {});
      setMembersError(null);
      projectsService.getProjectMembers(projectId)
        .then(setMembers)
        .catch((err: any) => setMembersError(err?.message || 'Failed to load members'));
    } else {
      setMembers([]);
      setMembersError(null);
    }
  }, [projectId]);

  const currentProject = projectId
    ? projectsList.find((p) => p.id === projectId) || null
    : null;
  usePageLabel(currentProject?.name);

  // Categories come from the data itself, so the filter never offers an option that matches nothing.
  const categories = ['all', ...Array.from(new Set(projectsList.map((p) => p.category).filter(Boolean))).sort()];
  const filteredProjects = projectsList.filter((p) => activeCategory === 'all' || p.category === activeCategory);
  const categoryName = (c?: string) => (c ? c.charAt(0).toUpperCase() + c.slice(1).replace(/_/g, ' ') : 'General');
  const daysLeftText = (days: number) => (days < 0 ? `${-days} day${days === -1 ? '' : 's'} late` : days === 0 ? 'today' : days === 1 ? 'tomorrow' : `${days} days left`);

  // Helper to compute health for any project
  const getHealthForProject = (proj: Project): ProjectHealthResult =>
    healthForProjectTasks(proj, tasks, {
      todayStr,
      waiting: waitingTasks,
      openDoubtsCount: doubts.filter((d) => d.projectId === proj.id && d.status === 'open').length,
    });

  const healthTone = (h: ProjectHealthResult) => (h.status === 'at_risk' ? 'danger' : h.status === 'needs_attention' ? 'warn' : 'ok');
  const fmtDeadline = (d?: string) => {
    if (!d || d === 'No deadline') return 'No deadline';
    const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T00:00:00` : d);
    return Number.isNaN(parsed.getTime()) ? d : parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  };

  // =========================================================================
  // VIEW 1: PROJECTS DIRECTORY VIEW
  // =========================================================================
  if (projectId && !currentProject && loading) {
    return (
      <div className="page-container">
        <div className="skeleton" style={{ height: 220, borderRadius: 'var(--radius-xl)', marginBottom: 16 }} />
        <div className="skeleton" style={{ height: 320, borderRadius: 'var(--radius-xl)' }} />
      </div>
    );
  }

  if (projectId && !currentProject && !loading && !error) {
    return (
      <div className="page-container" style={{ paddingTop: 40 }}>
        <div className="empty-state" style={{ maxWidth: 480, margin: '0 auto' }}>
          <Inbox size={28} />
          <h3 style={{ fontSize: '1rem', margin: '10px 0 4px' }}>Project not found</h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: 14 }}>It may have been archived, or you may not be a member.</p>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/projects')}><ArrowLeft size={14} /> All projects</button>
        </div>
      </div>
    );
  }

  if (!currentProject) {
    const healthList = projectsList.map((p) => getHealthForProject(p));
    const atRisk = healthList.filter((h) => h.status === 'at_risk').length;
    const needsAttention = healthList.filter((h) => h.status === 'needs_attention').length;
    const openTasks = tasks.filter((t) => t.projectId && t.status !== 'completed').length;
    const overdueAll = tasks.filter((t) => t.projectId && isTaskOverdue(t.dueDate, t.status, todayStr)).length;
    // Most urgent first: at risk, then needs attention, then on track; the nearer deadline wins a tie.
    const urgency = { at_risk: 0, needs_attention: 1, healthy: 2 };
    const sortedProjects = filteredProjects
      .map((p) => ({ p, h: getHealthForProject(p) }))
      .sort((a, b) => urgency[a.h.status] - urgency[b.h.status] || (a.h.metrics.daysRemaining ?? Infinity) - (b.h.metrics.daysRemaining ?? Infinity) || a.p.name.localeCompare(b.p.name))
      .map((x) => x.p);
    const avgProgress = healthList.length ? Math.round(healthList.reduce((s, h) => s + h.metrics.progress, 0) / healthList.length) : 0;

    return (
      <div>
        <section className="hero-band">
          <div className="projects-hero">
            <div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span className="badge badge-yellow">Projects</span>
                <span className="badge">{projectsList.length} active</span>
              </div>
              <h1 className="hero-title">Projects in <em>motion</em></h1>
              <p className="hero-subtitle">
                {atRisk + needsAttention > 0
                  ? `${atRisk + needsAttention} project${atRisk + needsAttention === 1 ? ' needs' : 's need'} attention. The most urgent ones come first.`
                  : 'Every project is on track.'}
              </p>
              {canCreateProject && (
                <button type="button" className="btn btn-primary" style={{ marginTop: 16 }} onClick={openCreate}><Plus size={15} /> New project</button>
              )}
            </div>
            <div className="projects-hero-numbers">
              <ProgressRing value={avgProgress} size={112} stroke={8} track="rgba(255,255,255,0.1)">
                <span className="tabular-nums" style={{ display: 'block', fontSize: '1.55rem', fontWeight: 600, letterSpacing: '-0.04em' }}><CountUp value={avgProgress} />%</span>
                <span style={{ display: 'block', fontSize: '0.68rem', color: 'rgba(255,255,255,0.62)' }}>avg. progress</span>
              </ProgressRing>
              <div className="projects-hero-stats">
                <div className={`hero-stat ${atRisk ? 'alert' : ''}`}>
                  <div className="hero-stat-label"><ShieldAlert size={12} /> Need attention</div>
                  <div className="hero-stat-value"><CountUp value={atRisk + needsAttention} /></div>
                  <div className="hero-stat-meta">{atRisk} at risk</div>
                </div>
                <div className="hero-stat">
                  <div className="hero-stat-label"><CheckSquare size={12} /> Open tasks</div>
                  <div className="hero-stat-value"><CountUp value={openTasks} /></div>
                  <div className="hero-stat-meta">in all projects</div>
                </div>
                <div className={`hero-stat ${overdueAll ? 'alert' : ''}`}>
                  <div className="hero-stat-label"><AlertTriangle size={12} /> Overdue</div>
                  <div className="hero-stat-value"><CountUp value={overdueAll} /></div>
                  <div className="hero-stat-meta">past the due date</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="page-container">
          <div className="projects-toolbar">
            <div className="seg" role="group" aria-label="Filter projects by category">
              {categories.map((cat) => (
                <button key={cat} type="button" aria-pressed={activeCategory === cat} onClick={() => setActiveCategory(cat)}>
                  {cat === 'all' ? 'All' : categoryName(cat)}
                  <span className="projects-count tabular-nums">{cat === 'all' ? projectsList.length : projectsList.filter((p) => p.category === cat).length}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
              <span className="tone-icon danger"><AlertCircle size={15} /></span>
              <span className="list-row-main"><span className="list-row-title">{error}</span></span>
              <button type="button" className="btn btn-outline btn-sm" onClick={loadData}>Retry</button>
            </div>
          )}

          {loading ? (
            <div className="projects-grid">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 290, borderRadius: 'var(--radius-xl)' }} />)}</div>
          ) : filteredProjects.length === 0 ? (
            <div className="empty-state">
              <Inbox size={28} />
              <h3 style={{ fontSize: '1rem', margin: '10px 0 4px' }}>No projects yet</h3>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: 14 }}>
                {canCreateProject ? 'Start your team’s first initiative.' : 'Projects you’re part of will show up here.'}
              </p>
              {canCreateProject && <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><Plus size={14} /> New project</button>}
            </div>
          ) : (
            <div className="projects-grid">
              {sortedProjects.map((p) => {
                const health = getHealthForProject(p);
                const tone = healthTone(health);
                const { totalTasks, completedTasks, progress, overdueTasksCount, blockersCount, daysRemaining } = health.metrics;
                const facts = [
                  { label: 'Open', value: totalTasks - completedTasks, tone: '' },
                  { label: 'Overdue', value: overdueTasksCount, tone: overdueTasksCount ? 'danger' : '' },
                  { label: 'Blocked', value: blockersCount, tone: blockersCount ? 'warn' : '' },
                ];
                return (
                  <button key={p.id} type="button" className={`feature-card project-card tone-${tone}`} onClick={() => navigate(`/project/${p.id}`)}>
                    <span className="project-card-row">
                      <span className="badge badge-outline">{categoryName(p.category)}</span>
                      <span className={`health-pill ${tone}`}>{health.label}</span>
                    </span>
                    <span className="project-card-text">
                      <span className="project-card-name">{p.name}</span>
                      <span className="project-card-about">{p.description}</span>
                    </span>
                    <span>
                      <span className="project-card-row project-card-progress">
                        <span className="tabular-nums">{totalTasks ? `${completedTasks} of ${totalTasks} tasks done` : 'No tasks yet'}</span>
                        <strong className="tabular-nums">{progress}%</strong>
                      </span>
                      <span className={`meter ${tone === 'ok' ? '' : tone}`} style={{ display: 'block' }}><span style={{ width: `${progress}%` }} /></span>
                    </span>
                    <span className="project-card-facts">
                      {facts.map((f) => (
                        <span key={f.label} className={f.tone}><strong className="tabular-nums">{f.value}</strong>{f.label}</span>
                      ))}
                    </span>
                    <span className="project-card-row project-card-foot">
                      <span className="project-card-owner"><UserAvatar name={p.ownerName} size={24} /><span>{p.ownerName}</span></span>
                      <span className="project-card-due">
                        <Clock size={12} />
                        <span>{fmtDeadline(p.deadline)}</span>
                        {daysRemaining !== null && <span className={daysRemaining < 0 ? 'late' : ''}>· {daysLeftText(daysRemaining)}</span>}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: PROJECT DETAIL VIEW
  // =========================================================================
  const projectTasks = tasks.filter(t => t.projectId === currentProject.id);
  const projectDecisions = decisions.filter(d => d.projectId === currentProject.id);
  const completedTasks = projectTasks.filter(t => t.status === 'completed');
  const dynamicProgress = taskBasedProgress(projectTasks, currentProject.progress);
  const isProjectOwner = currentProject.ownerId === user?.id;

  const projectOverdueTasks = projectTasks.filter(t => isTaskOverdue(t.dueDate, t.status, todayStr));
  const healthResult = getHealthForProject(currentProject);
  const detailTone = healthTone(healthResult);
  const openDoubts = doubts.filter((d) => d.status === 'open').length;

  const blockedCount = projectTasks.filter((t) => isTaskBlocked(t, waitingTasks)).length;
  const daysLeft = healthResult.metrics.daysRemaining;
  const SUB_TABS: { id: typeof activeSubTab; label: string; icon: React.ComponentType<{ size?: number }>; count?: number; show?: boolean }[] = [
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: projectTasks.length },
    { id: 'milestones', label: 'Milestones', icon: Target, count: currentProject.milestones.length },
    { id: 'blockers', label: 'Blocked', icon: ShieldAlert, count: blockedCount },
    { id: 'doubts', label: 'Questions', icon: MessageCircleQuestion, count: openDoubts },
    { id: 'decisions', label: 'Decisions', icon: Gavel, count: projectDecisions.length },
    { id: 'members', label: 'Members', icon: Users, count: members.length },
    // An outside guest does not need to see how loaded your staff are.
    { id: 'workload', label: 'Workload', icon: BarChart3, show: user?.role !== 'guest' },
    // The change history is readable by the CEO and admins only.
    { id: 'activity', label: 'Activity', icon: History, show: ['super_admin', 'admin', 'ceo'].includes(user?.role || '') },
  ];

  return (
    <div>
      <section className="hero-band">
        <button type="button" className="project-back" onClick={() => navigate('/projects')}><ArrowLeft size={14} /> All projects</button>
        <div className="projects-hero">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="badge badge-yellow">{categoryName(currentProject.category)}</span>
              <span className={`health-pill ${detailTone}`} style={{ background: 'rgba(255,255,255,0.08)' }}>{healthResult.label}</span>
            </div>
            <h1 className="hero-title">{currentProject.name}</h1>
            {currentProject.description && <p className="hero-subtitle">{currentProject.description}</p>}
            <div className="project-hero-meta">
              <span><UserAvatar name={currentProject.ownerName} size={22} /> {currentProject.ownerName}</span>
              <span><Clock size={13} /> {fmtDeadline(currentProject.deadline)}{daysLeft !== null && ` · ${daysLeftText(daysLeft)}`}</span>
            </div>
          </div>
          <div className="projects-hero-numbers">
            <ProgressRing value={dynamicProgress} size={112} stroke={8} track="rgba(255,255,255,0.1)">
              <span className="tabular-nums" style={{ display: 'block', fontSize: '1.55rem', fontWeight: 600, letterSpacing: '-0.04em' }}><CountUp value={dynamicProgress} />%</span>
              <span style={{ display: 'block', fontSize: '0.68rem', color: 'rgba(255,255,255,0.62)' }}>{completedTasks.length} of {projectTasks.length} done</span>
            </ProgressRing>
            <div className="projects-hero-stats">
              <div className={`hero-stat ${projectOverdueTasks.length ? 'alert' : ''}`}>
                <div className="hero-stat-label"><AlertTriangle size={12} /> Overdue</div>
                <div className="hero-stat-value"><CountUp value={projectOverdueTasks.length} /></div>
                <div className="hero-stat-meta">past the due date</div>
              </div>
              <div className={`hero-stat ${blockedCount ? 'alert' : ''}`}>
                <div className="hero-stat-label"><ShieldAlert size={12} /> Blocked</div>
                <div className="hero-stat-value"><CountUp value={blockedCount} /></div>
                <div className="hero-stat-meta">cannot move yet</div>
              </div>
              <div className="hero-stat">
                <div className="hero-stat-label"><MessageCircleQuestion size={12} /> Questions</div>
                <div className="hero-stat-value"><CountUp value={openDoubts} /></div>
                <div className="hero-stat-meta">waiting for an answer</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="page-container">
        {healthResult.status !== 'healthy' && (
          <div className={`list-row ${detailTone === 'danger' ? 'tone-danger' : 'tone-warn'}`} style={{ marginBottom: 16, flexWrap: 'wrap' }}>
            <span className={`tone-icon ${detailTone}`}><AlertTriangle size={15} /></span>
            <span className="list-row-main" style={{ minWidth: 200 }}>
              <span className="list-row-title" style={{ display: 'block' }}>{healthResult.status === 'at_risk' ? 'Why this project is at risk' : 'Why this project needs attention'}</span>
              <span className="project-note" style={{ display: 'block' }}>{healthResult.reasons.join(' ')}</span>
            </span>
            {projectOverdueTasks.length > 0 && (
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { setTaskFilter('overdue'); setTaskView('list'); setActiveSubTab('tasks'); }}>See overdue <ChevronRight size={13} /></button>
            )}
          </div>
        )}

        <div className="seg project-tabs" role="tablist" aria-label="Project sections">
          {SUB_TABS.filter((t) => t.show !== false).map((tab) => {
            const Icon = tab.icon;
            return (
              <button key={tab.id} type="button" role="tab" aria-selected={activeSubTab === tab.id} onClick={() => setActiveSubTab(tab.id)}>
                <Icon size={14} />
                {tab.label}
                {Boolean(tab.count) && <span className="projects-count tabular-nums">{tab.count}</span>}
              </button>
            );
          })}
        </div>

        {activeSubTab === 'tasks' && (
          <ProjectTasksTab
            projectId={currentProject.id}
            projectTasks={projectTasks}
            waiting={waitingTasks}
            filter={taskFilter}
            setFilter={setTaskFilter}
            view={taskView}
            setView={chooseTaskView}
            me={user ? { id: user.id, role: user.role || '', onProject: isProjectOwner || members.some((m) => m.id === user.id) } : null}
            isLeadOrAdmin={isLeadOrAdmin}
            navigate={navigate}
            onRefresh={async () => { projectsService.recalculateProgress(currentProject.id).catch(() => {}); await tasksService.getTasks().then(setTasks).catch(() => {}); }}
          />
        )}
        {activeSubTab === 'milestones' && <ProjectMilestonesTab projectId={currentProject.id} deadline={currentProject.deadline} isLeadOrAdmin={isLeadOrAdmin} />}
        {activeSubTab === 'blockers' && <ProjectBlockersTab projectTasks={projectTasks} waiting={waitingTasks} navigate={navigate} />}
        {activeSubTab === 'doubts' && (
          <ProjectDoubtsTab
            projectId={currentProject.id}
            projectTasks={projectTasks}
            doubts={doubts}
            isLeadOrAdmin={isLeadOrAdmin}
            onRefresh={() => doubtsService.getProjectDoubts(currentProject.id).then(setDoubts).catch(() => {})}
          />
        )}
        {activeSubTab === 'decisions' && (
          <ProjectDecisionsTab
            projectId={currentProject.id}
            projectDecisions={projectDecisions}
            canWrite={isProjectOwner || isLeadOrAdmin}
            onRefresh={() => meetingsService.getDecisions().then(setDecisions).catch(() => {})}
          />
        )}
        {activeSubTab === 'members' && (
          <ProjectMembersTab
            projectId={currentProject.id}
            ownerId={currentProject.ownerId}
            members={members}
            // Same rule as Workload: an outside guest does not see how busy your staff are.
            projectTasks={user?.role === 'guest' ? null : projectTasks}
            error={membersError}
            isLeadOrAdmin={isLeadOrAdmin}
            onRefresh={async () => {
              try {
                setMembers(await projectsService.getProjectMembers(currentProject.id));
                setMembersError(null);
              } catch (e: any) {
                setMembersError(e?.message || 'Members could not be loaded.');
              }
            }}
          />
        )}
        {activeSubTab === 'workload' && <ProjectWorkloadTab projectTasks={projectTasks} members={members} navigate={navigate} />}
        {activeSubTab === 'activity' && <ProjectActivityTab projectId={currentProject.id} />}
      </div>
    </div>
  );
};
