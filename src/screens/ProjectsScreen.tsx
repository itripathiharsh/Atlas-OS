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
  Activity
} from 'lucide-react';
import { Project, Decision, KnowledgeDoc, Task, ProjectDoubt } from '../data/atlasData';
import { projectsService } from '../services/projectsService';
import { meetingsService } from '../services/meetingsService';
import { knowledgeService } from '../services/knowledgeService';
import { tasksService, TaskRealtimeEvent } from '../services/tasksService';
import { doubtsService } from '../services/doubtsService';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { ProjectMilestonesTab } from './projects/ProjectMilestonesTab';
import { ProjectTasksTab } from './projects/ProjectTasksTab';
import { ProjectDecisionsTab } from './projects/ProjectDecisionsTab';
import { ProjectDoubtsTab } from './projects/ProjectDoubtsTab';
import { ProjectMembersTab } from './projects/ProjectMembersTab';
import { ProjectActivityTab } from './projects/ProjectActivityTab';
import { ProjectWorkloadTab } from './projects/ProjectWorkloadTab';
import { ProjectBlockersTab } from './projects/ProjectBlockersTab';
import { healthForProjectTasks, ProjectHealthResult, taskBasedProgress } from '../lib/projectHealth';
import { getLocalDateString, isTaskOverdue } from '../lib/dateUtils';
import { UserAvatar } from '../components/UserAvatar';
import { CountUp, ProgressRing } from '../components/motion';

interface ProjectsScreenProps {
  projectId?: string;
  subView?: 'active' | 'archived' | 'detail' | 'milestones';
  subTab?: string;
  navigate: (path: string) => void;
  openCreate: () => void;
}

export const ProjectsScreen: React.FC<ProjectsScreenProps> = ({
  projectId,
  navigate,
  openCreate
}) => {
  const { user } = useAuth();
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [projectsList, setProjectsList] = useState<Project[]>([]);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [docs, setDocs] = useState<KnowledgeDoc[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [doubts, setDoubts] = useState<ProjectDoubt[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<
    'milestones' | 'tasks' | 'blockers' | 'workload' | 'decisions' | 'doubts' | 'members' | 'activity'
  >('milestones');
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
      const [pList, dList, docList, tList] = await Promise.all([
        projectsService.getActiveProjects(),
        meetingsService.getDecisions(),
        knowledgeService.getDocs(),
        tasksService.getTasks()
      ]);
      setProjectsList(pList || []);
      setDecisions(dList || []);
      setDocs(docList || []);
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

  // Categories come from the data itself, so the filter never offers an option that matches nothing.
  const categories = ['all', ...Array.from(new Set(projectsList.map((p) => p.category).filter(Boolean))).sort()];
  const filteredProjects = projectsList.filter((p) => activeCategory === 'all' || p.category === activeCategory);

  // Helper to compute health for any project
  const getHealthForProject = (proj: Project): ProjectHealthResult =>
    healthForProjectTasks(proj, tasks, {
      todayStr,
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
    const avgProgress = healthList.length ? Math.round(healthList.reduce((s, h) => s + h.metrics.progress, 0) / healthList.length) : 0;

    return (
      <div>
        <section className="hero-band">
          <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
            <div style={{ flex: '1 1 360px' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span className="badge badge-yellow">Projects</span>
                <span className="badge">{projectsList.length} active</span>
              </div>
              <h1 className="hero-title">Projects in <em>motion</em></h1>
              <p className="hero-subtitle">
                {atRisk + needsAttention > 0
                  ? `${atRisk + needsAttention} project${atRisk + needsAttention === 1 ? ' needs' : 's need'} attention. Health is worked out from tasks, blockers, doubts and deadlines.`
                  : 'Every project is on track. Health is worked out from tasks, blockers, doubts and deadlines.'}
              </p>
              {canCreateProject && (
                <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
                  <button type="button" className="btn btn-primary" onClick={openCreate}><Plus size={15} /> New project</button>
                </div>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
              <ProgressRing value={avgProgress} size={128} stroke={9} track="rgba(255,255,255,0.1)">
                <span className="tabular-nums" style={{ display: 'block', fontSize: '1.8rem', fontWeight: 600, letterSpacing: '-0.04em' }}><CountUp value={avgProgress} />%</span>
                <span style={{ display: 'block', fontSize: '0.7rem', color: 'rgba(255,255,255,0.55)' }}>avg. progress</span>
              </ProgressRing>
              <div className="hero-stats">
                <div className={`hero-stat ${atRisk ? 'alert' : ''}`}>
                  <div className="hero-stat-label"><AlertTriangle size={12} /> At risk</div>
                  <div className="hero-stat-value"><CountUp value={atRisk} /></div>
                  <div className="hero-stat-meta">{needsAttention} need attention</div>
                </div>
                <div className={`hero-stat ${overdueAll ? 'alert' : ''}`}>
                  <div className="hero-stat-label"><CheckSquare size={12} /> Open tasks</div>
                  <div className="hero-stat-value"><CountUp value={openTasks} /></div>
                  <div className="hero-stat-meta">{overdueAll} overdue</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="page-container">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 14 }}>
            <div className="seg" role="group" aria-label="Filter projects by category">
              {categories.map((cat) => (
                <button key={cat} type="button" aria-pressed={activeCategory === cat} onClick={() => setActiveCategory(cat)} style={{ textTransform: 'capitalize' }}>
                  {cat === 'all' ? 'All' : cat}
                </button>
              ))}
            </div>
            <span style={{ marginLeft: 'auto', fontSize: '0.78rem', color: 'var(--text-muted)' }}>{filteredProjects.length} project{filteredProjects.length === 1 ? '' : 's'}</span>
          </div>

          {error && (
            <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
              <span className="tone-icon danger"><AlertCircle size={15} /></span>
              <span className="list-row-main"><span className="list-row-title">{error}</span></span>
              <button type="button" className="btn btn-outline btn-sm" onClick={loadData}>Retry</button>
            </div>
          )}

          {loading ? (
            <div className="panel-grid-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 230, borderRadius: 'var(--radius-xl)' }} />)}</div>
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
            <div className="panel-grid-3">
              {filteredProjects.map((p) => {
                const health = getHealthForProject(p);
                const tone = healthTone(health);
                const pTasks = tasks.filter((t) => t.projectId === p.id);
                const done = pTasks.filter((t) => t.status === 'completed').length;
                const overdueCount = pTasks.filter((t) => isTaskOverdue(t.dueDate, t.status, todayStr)).length;
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`feature-card tone-${tone}`}
                    onClick={() => navigate(`/project/${p.id}`)}
                    style={{ textAlign: 'left', font: 'inherit', color: 'inherit', cursor: 'pointer', minHeight: 230 }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      <span className="badge badge-outline">{p.category}</span>
                      <span className={`health-pill ${tone}`}>{health.label}</span>
                    </div>
                    <div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 600, letterSpacing: '-0.015em' }}>{p.name}</div>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginTop: 4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {p.description}
                      </p>
                    </div>
                    <div style={{ marginTop: 'auto' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                        <span className="tabular-nums">{done}/{pTasks.length} tasks done</span>
                        <span className="tabular-nums" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{health.metrics.progress}%</span>
                      </div>
                      <div className={`meter ${tone === 'ok' ? '' : tone}`}><span style={{ width: `${health.metrics.progress}%` }} /></div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 10, borderTop: '1px solid var(--border-subtle)', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                        <UserAvatar name={p.ownerName} size={22} />
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.ownerName}</span>
                      </span>
                      {overdueCount > 0 ? (
                        <span style={{ color: 'var(--atlas-danger-strong)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}><AlertTriangle size={12} /> {overdueCount} overdue</span>
                      ) : (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Clock size={12} /> {fmtDeadline(p.deadline)}</span>
                      )}
                    </div>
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

  const SUB_TABS: { id: typeof activeSubTab; label: string; icon: React.ComponentType<{ size?: number }>; count?: number }[] = [
    { id: 'milestones', label: 'Milestones', icon: Target },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: projectTasks.length },
    { id: 'blockers', label: 'Blockers', icon: ShieldAlert },
    { id: 'workload', label: 'Workload', icon: Users },
    { id: 'decisions', label: 'Decisions', icon: Gavel, count: projectDecisions.length },
    { id: 'doubts', label: 'Doubts', icon: MessageCircleQuestion, count: openDoubts },
    { id: 'members', label: 'Members', icon: Users, count: members.length },
    { id: 'activity', label: 'Activity', icon: History },
  ];

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 420px', minWidth: 0 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/projects')} style={{ marginLeft: -8, marginBottom: 8, color: 'rgba(255,255,255,0.7)' }}>
              <ArrowLeft size={14} /> All projects
            </button>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">{currentProject.category}</span>
              <span className={`health-pill ${detailTone}`} style={{ background: 'rgba(255,255,255,0.08)' }}>{healthResult.label} · {healthResult.score}/100</span>
            </div>
            <h1 className="hero-title">{currentProject.name}</h1>
            <p className="hero-subtitle">{currentProject.description}</p>
            <div style={{ display: 'flex', gap: 18, marginTop: 14, flexWrap: 'wrap', fontSize: '0.82rem', color: 'rgba(255,255,255,0.7)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><UserAvatar name={currentProject.ownerName} size={22} /> {currentProject.ownerName}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Clock size={13} /> Due {fmtDeadline(currentProject.deadline)}</span>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
            <ProgressRing value={dynamicProgress} size={132} stroke={10} track="rgba(255,255,255,0.1)">
              <span className="tabular-nums" style={{ display: 'block', fontSize: '1.8rem', fontWeight: 600, letterSpacing: '-0.04em' }}><CountUp value={dynamicProgress} />%</span>
              <span style={{ display: 'block', fontSize: '0.7rem', color: 'rgba(255,255,255,0.55)' }}>{completedTasks.length}/{projectTasks.length} tasks</span>
            </ProgressRing>
            <div className="hero-stats">
              <div className={`hero-stat ${projectOverdueTasks.length ? 'alert' : ''}`}>
                <div className="hero-stat-label"><AlertTriangle size={12} /> Overdue</div>
                <div className="hero-stat-value"><CountUp value={projectOverdueTasks.length} /></div>
                <div className="hero-stat-meta">tasks past due</div>
              </div>
              <div className="hero-stat">
                <div className="hero-stat-label"><MessageCircleQuestion size={12} /> Open doubts</div>
                <div className="hero-stat-value"><CountUp value={openDoubts} /></div>
                <div className="hero-stat-meta">{projectDecisions.length} decisions logged</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="page-container">
      {healthResult.reasons.length > 0 && (
        <div className={`list-row ${detailTone === 'danger' ? 'tone-danger' : detailTone === 'warn' ? 'tone-warn' : ''}`} style={{ marginBottom: 14, alignItems: 'flex-start' }}>
          <span className={`tone-icon ${detailTone === 'danger' ? 'danger' : detailTone === 'warn' ? 'warn' : 'teal'}`}><Activity size={15} /></span>
          <span className="list-row-main">
            <span className="list-row-title" style={{ display: 'block' }}>Why it’s {healthResult.label.toLowerCase()}</span>
            <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.55 }}>{healthResult.reasons.join(' · ')}</span>
          </span>
          {projectOverdueTasks.length > 0 && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setActiveSubTab('tasks')}>See overdue <ChevronRight size={13} /></button>
          )}
        </div>
      )}

      <div className="seg" role="tablist" aria-label="Project sections" style={{ marginBottom: '1.1rem', flexWrap: 'wrap' }}>
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button key={tab.id} type="button" role="tab" aria-selected={activeSubTab === tab.id} onClick={() => setActiveSubTab(tab.id)}>
              <Icon size={14} />
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className="tabular-nums" style={{ fontSize: '0.68rem', padding: '0 6px', borderRadius: 99, background: 'var(--surface-sunken)', color: 'var(--text-muted)' }}>{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* ==================== 1. MILESTONES TAB (§Feature 2) ==================== */}
      {activeSubTab === 'milestones' && (
        <ProjectMilestonesTab
          projectId={currentProject.id}
          projectTasks={projectTasks}
          completedTasks={completedTasks}
          dynamicProgress={dynamicProgress}
          deadline={currentProject.deadline}
          isLeadOrAdmin={isLeadOrAdmin}
        />
      )}

      {/* ==================== 2. TASKS TAB ==================== */}
      {activeSubTab === 'tasks' && (
        <ProjectTasksTab
          projectId={currentProject.id}
          projectTasks={projectTasks}
          isLeadOrAdmin={isLeadOrAdmin}
          navigate={navigate}
          onRefresh={() => {
            tasksService.getTasks().then(setTasks);
            projectsService.recalculateProgress(currentProject.id);
          }}
        />
      )}

      {/* ==================== 3. BLOCKERS TAB (§Feature 4) ==================== */}
      {activeSubTab === 'blockers' && (
        <ProjectBlockersTab
          projectTasks={projectTasks}
          navigate={navigate}
        />
      )}

      {/* ==================== 4. WORKLOAD TAB (§Feature 5) ==================== */}
      {activeSubTab === 'workload' && (
        <ProjectWorkloadTab
          projectTasks={projectTasks}
          members={members}
          navigate={navigate}
        />
      )}

      {/* ==================== 5. DECISIONS TAB ==================== */}
      {activeSubTab === 'decisions' && (
        <ProjectDecisionsTab
          projectId={currentProject.id}
          projectDecisions={projectDecisions}
          isProjectOwner={isProjectOwner}
          isLeadOrAdmin={isLeadOrAdmin}
          onRefresh={() => meetingsService.getDecisions().then(setDecisions)}
        />
      )}

      {/* ==================== 6. DOUBTS TAB ==================== */}
      {activeSubTab === 'doubts' && (
        <ProjectDoubtsTab
          projectId={currentProject.id}
          projectTasks={projectTasks}
          doubts={doubts}
          isLeadOrAdmin={isLeadOrAdmin}
          onRefresh={() => doubtsService.getProjectDoubts(currentProject.id).then(setDoubts)}
        />
      )}

      {/* ==================== 7. MEMBERS TAB ==================== */}
      {activeSubTab === 'members' && (
        <ProjectMembersTab
          projectId={currentProject.id}
          members={members}
          error={membersError}
          isLeadOrAdmin={isLeadOrAdmin}
          onRefresh={async () => {
            try {
              const m = await projectsService.getProjectMembers(currentProject.id);
              setMembers(m);
              setMembersError(null);
            } catch (e: any) {
              setMembersError(e?.message || 'Failed to load members');
            }
          }}
        />
      )}

      {/* ==================== 8. ACTIVITY TAB (§Feature 3) ==================== */}
      {activeSubTab === 'activity' && (
        <ProjectActivityTab
          projectId={currentProject.id}
        />
      )}
      </div>
    </div>
  );
};
