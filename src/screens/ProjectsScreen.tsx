import React, { useState, useEffect } from 'react';
import {
  FolderKanban,
  CheckCircle2,
  Clock,
  Plus,
  ArrowRight,
  Filter,
  Users,
  BookOpen,
  Sparkles,
  ArrowLeft,
  ChevronRight,
  AlertCircle,
  AlertTriangle,
  FileText,
  Inbox,
  Loader2,
  MessageCircleQuestion,
  Gavel,
  Target,
  Search,
  Send,
  CircleDot,
  CheckSquare,
  ShieldAlert,
  History,
  Activity
} from 'lucide-react';
import { Project, Decision, KnowledgeDoc, Task, ProjectDoubt, ProjectMilestone } from '../data/atlasData';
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
import { calculateProjectHealth, ProjectHealthResult } from '../lib/projectHealth';
import { getLocalDateString, isTaskOverdue } from '../lib/dateUtils';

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

  const filteredProjects = projectsList.filter(
    (p) => activeCategory === 'all' || p.category.toLowerCase().includes(activeCategory.toLowerCase())
  );

  // Helper to compute health for any project
  const getHealthForProject = (proj: Project): ProjectHealthResult => {
    const projTasks = tasks.filter(t => t.projectId === proj.id);
    const completedCount = projTasks.filter(t => t.status === 'completed').length;
    const overdueCount = projTasks.filter(t => isTaskOverdue(t.dueDate, t.status, todayStr)).length;
    const projDoubts = doubts.filter(d => d.projectId === proj.id && d.status === 'open').length;

    return calculateProjectHealth({
      progress: projTasks.length > 0 ? Math.round((completedCount / projTasks.length) * 100) : proj.progress,
      totalTasks: projTasks.length,
      completedTasks: completedCount,
      overdueTasksCount: overdueCount,
      blockersCount: proj.blockersCount || 0,
      deadline: proj.deadline,
      openDoubtsCount: projDoubts,
      todayStr
    });
  };

  // =========================================================================
  // VIEW 1: PROJECTS DIRECTORY VIEW
  // =========================================================================
  if (!currentProject) {
    return (
      <div className="page-container">
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
          <div>
            <h1 style={{ fontSize: 24, marginBottom: 4 }}>Active Strategic Projects</h1>
            <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>
              Multi-quarter initiatives, cross-functional milestone roadmaps, live health telemetry, and team workloads.
            </p>
          </div>
          {canCreateProject && (
            <button className="btn btn-primary btn-sm" onClick={openCreate} style={{ gap: 6 }}>
              <Plus size={14} />
              <span>New Project</span>
            </button>
          )}
        </div>

        {/* Category Filters */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
          {['all', 'engineering', 'protocol', 'developer', 'intelligence'].map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`btn btn-sm ${activeCategory === cat ? 'btn-secondary' : 'btn-outline'}`}
              style={{ textTransform: 'capitalize', fontSize: 12 }}
            >
              {cat === 'all' ? 'All Initiatives' : cat}
            </button>
          ))}
        </div>

        {error && (
          <div style={{ padding: '12px 16px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><AlertCircle size={16} />{error}</span>
            <button className="btn btn-outline btn-sm" onClick={loadData} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'rgba(239,68,68,0.3)' }}>Retry</button>
          </div>
        )}

        {/* Project Cards Grid */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
            <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading active projects…</p>
          </div>
        ) : filteredProjects.length === 0 ? (
          <div className="atlas-card" style={{ padding: 48, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
            <Inbox size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>No Projects Found</h3>
            <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)', maxWidth: 420, margin: '0 auto 16px' }}>
              {canCreateProject
                ? "Create your team's first strategic initiative."
                : 'Projects created across your organization will appear here.'}
            </p>
            {canCreateProject && (
              <button className="btn btn-primary btn-sm" onClick={openCreate} style={{ gap: 6, margin: '0 auto' }}>
                <Plus size={14} />
                <span>Create Project</span>
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
            {filteredProjects.map((p) => {
              const health = getHealthForProject(p);
              const pTasks = tasks.filter(t => t.projectId === p.id);
              const overdueCount = pTasks.filter(t => isTaskOverdue(t.dueDate, t.status, todayStr)).length;

              return (
                <div
                  key={p.id}
                  onClick={() => navigate(`/project/${p.id}`)}
                  className="atlas-card"
                  style={{
                    padding: 20,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 14,
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--atlas-navy)')}
                  onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--atlas-grey)')}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 6 }}>
                      <span className="badge badge-navy">{p.category}</span>
                      {/* Real Project Health Badge (§Feature 1) */}
                      <span className={`badge ${health.badgeClass}`} style={{ fontSize: 11, fontWeight: 700 }}>
                        {health.label} ({health.score}%)
                      </span>
                    </div>

                    <h3 style={{ fontSize: 16, marginBottom: 8, color: 'var(--atlas-navy)', fontWeight: 700 }}>
                      {p.name}
                    </h3>
                    <p style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)', lineHeight: 1.5, marginBottom: 14 }}>
                      {p.description}
                    </p>
                  </div>

                  <div>
                    {/* Alerts / Indicators (§Feature 4 & 6) */}
                    {overdueCount > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--atlas-danger-strong)', fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <AlertTriangle size={12} /> {overdueCount} overdue task{overdueCount === 1 ? '' : 's'}
                      </div>
                    )}

                    <div className="progress-bar-container" style={{ marginBottom: 10 }}>
                      <div className="progress-fill" style={{ width: `${health.metrics.progress}%`, background: health.colorHex }} />
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--atlas-text-secondary)', paddingTop: 8, borderTop: '1px solid var(--atlas-grey-light)' }}>
                      <span>Lead: <strong>{p.ownerName}</strong></span>
                      <span>Target: {p.deadline}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: PROJECT DETAIL VIEW
  // =========================================================================
  const projectTasks = tasks.filter(t => t.projectId === currentProject.id);
  const projectDecisions = decisions.filter(d => d.projectId === currentProject.id);
  const completedTasks = projectTasks.filter(t => t.status === 'completed');
  const dynamicProgress = projectTasks.length > 0 ? Math.round((completedTasks.length / projectTasks.length) * 100) : currentProject.progress;
  const isProjectOwner = currentProject.ownerId === user?.id;

  const projectOverdueTasks = projectTasks.filter(t => isTaskOverdue(t.dueDate, t.status, todayStr));
  const healthResult = getHealthForProject(currentProject);

  return (
    <div className="page-container">
      <button
        className="btn btn-ghost btn-sm"
        onClick={() => navigate('/projects')}
        style={{ marginBottom: 16, gap: 6 }}
      >
        <ArrowLeft size={14} />
        <span>Back to Projects</span>
      </button>

      {/* Project Overview & Health Header Card (§Feature 1) */}
      <div className="atlas-card" style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="badge badge-navy">{currentProject.category}</span>
            {/* Real Project Health Indicator */}
            <span className={`badge ${healthResult.badgeClass}`} style={{ fontSize: 12, fontWeight: 700, padding: '4px 10px' }}>
              Project Health: {healthResult.label} ({healthResult.score}/100)
            </span>
            <span style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>Target Deadline: {currentProject.deadline}</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--atlas-text-secondary)' }}>
            Lead: <strong>{currentProject.ownerName}</strong>
          </div>
        </div>

        <h1 style={{ fontSize: 24, marginBottom: 8, color: 'var(--atlas-navy)' }}>
          {currentProject.name}
        </h1>
        <p style={{ fontSize: 14, color: 'var(--atlas-text-body)', lineHeight: 1.6, marginBottom: 16 }}>
          {currentProject.description}
        </p>

        {/* Health Reasons Breakdown Banner (§Feature 1) */}
        <div
          style={{
            padding: '12px 16px',
            borderRadius: 6,
            background: 'var(--atlas-bg)',
            border: `1px solid ${healthResult.colorHex}40`,
            marginBottom: 16
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: healthResult.colorHex, marginBottom: 4 }}>
            Health Assessment & Telemetry:
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--atlas-text-body-muted)', lineHeight: 1.5 }}>
            {healthResult.reasons.map((r: string, i: number) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
              <span>Progress ({completedTasks.length}/{projectTasks.length} tasks completed)</span>
              <span>{dynamicProgress}%</span>
            </div>
            <div className="progress-bar-container">
              <div className="progress-fill" style={{ width: `${dynamicProgress}%`, background: healthResult.colorHex, transition: 'width 0.4s ease' }} />
            </div>
          </div>
        </div>
      </div>

      {/* Project Overdue Alert Banner if any (§Feature 6) */}
      {projectOverdueTasks.length > 0 && (
        <div
          className="atlas-card"
          style={{
            padding: '12px 16px',
            marginBottom: 20,
            background: 'rgba(239, 68, 68, 0.05)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={18} color="var(--status-danger)" />
            <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--atlas-danger-strong)' }}>
              {projectOverdueTasks.length} task{projectOverdueTasks.length === 1 ? ' is' : 's are'} past deadline in this project.
            </span>
          </div>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => setActiveSubTab('tasks')}
            style={{ fontSize: 12, color: 'var(--atlas-danger-strong)', borderColor: 'rgba(239,68,68,0.4)' }}
          >
            View in Tasks Tab →
          </button>
        </div>
      )}

      {/* Sub-tabs (§8 Comprehensive Tabs) */}
      <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--atlas-grey)', marginBottom: 20, overflowX: 'auto', paddingBottom: 2 }}>
        {[
          { id: 'milestones', label: 'Milestones', icon: Target },
          { id: 'tasks', label: `Tasks (${projectTasks.length})`, icon: CheckSquare },
          { id: 'blockers', label: 'Blockers', icon: ShieldAlert },
          { id: 'workload', label: 'Team Workload', icon: Users },
          { id: 'decisions', label: `Decisions (${projectDecisions.length})`, icon: Gavel },
          { id: 'doubts', label: `Doubts (${doubts.filter(d => d.status === 'open').length})`, icon: MessageCircleQuestion },
          { id: 'members', label: `Members (${members.length})`, icon: Users },
          { id: 'activity', label: 'Activity Log', icon: History }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id as any)}
              style={{
                padding: '8px 14px',
                border: 'none',
                background: 'transparent',
                fontSize: 13,
                fontWeight: 700,
                color: isActive ? 'var(--atlas-navy)' : 'var(--atlas-text-secondary)',
                borderBottom: isActive ? '3px solid var(--atlas-yellow)' : '3px solid transparent',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap'
              }}
            >
              <Icon size={14} />
              {tab.label}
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
  );
};
