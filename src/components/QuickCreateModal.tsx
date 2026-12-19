import React, { useState, useEffect, useId } from 'react';
import {
  CheckSquare,
  FolderKanban,
  Video,
  BookOpen,
  Radio,
  Plus,
  Loader2,
  Lock,
  AlertCircle,
} from 'lucide-react';
import { tasksService } from '../services/tasksService';
import { projectsService } from '../services/projectsService';
import { meetingsService } from '../services/meetingsService';
import { googleIntegrationService } from '../services/googleIntegrationService';
import { knowledgeService } from '../services/knowledgeService';
import { announcementsService } from '../services/announcementsService';
import { Project } from '../data/atlasData';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { AtlasDialog } from './AtlasDialog';

interface QuickCreateModalProps {
  isOpen: boolean;
  initialType?: 'task' | 'project' | 'meeting' | 'doc' | 'announcement';
  onClose: () => void;
  navigate: (path: string) => void;
}

export const QuickCreateModal: React.FC<QuickCreateModalProps> = ({
  isOpen,
  initialType = 'task',
  onClose,
  navigate,
}) => {
  const { user } = useAuth();
  const baseId = useId();
  const [createType, setCreateType] = useState<'task' | 'project' | 'meeting' | 'doc' | 'announcement'>(initialType);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [category, setCategory] = useState('Engineering & Architecture');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [time, setTime] = useState('10:00 AM IST');
  const [dueDate, setDueDate] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [withGoogle, setWithGoogle] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isAdminOrLead = accessControlService.isAdminOrLead(user?.role);
  const canCreateProjects = accessControlService.canCreateProject(user);
  const canCreateAnnouncements = accessControlService.canCreateAnnouncement(user);

  useEffect(() => {
    if (isOpen) {
      if (initialType) setCreateType(initialType);
      setLoadError(null);
      setSubmitError(null);
      setLoadingProjects(true);
      projectsService
        .getUserProjects(user?.id, user?.role)
        .then((pList) => {
          setProjects(pList || []);
          setSelectedProjectId(pList && pList.length > 0 ? pList[0].id : '');
          setLoadingProjects(false);
        })
        .catch((err: any) => {
          setLoadError(err?.message || 'Failed to load projects');
          setLoadingProjects(false);
          setProjects([]);
        });
    } else {
      setLoadError(null);
      setSubmitError(null);
      setWithGoogle(false);
    }
  }, [isOpen, initialType, user?.id, user?.role]);

  const hasAssignedProjects = projects.length > 0;
  const isCreationBlocked = !isAdminOrLead && !hasAssignedProjects;

  const availableTypes = [
    { id: 'task', label: 'Task', icon: CheckSquare, allowed: isAdminOrLead || hasAssignedProjects },
    { id: 'project', label: 'Project', icon: FolderKanban, allowed: canCreateProjects },
    { id: 'meeting', label: 'Meeting', icon: Video, allowed: isAdminOrLead || hasAssignedProjects },
    { id: 'doc', label: 'Doc / SOP', icon: BookOpen, allowed: isAdminOrLead || hasAssignedProjects },
    { id: 'announcement', label: 'Broadcast', icon: Radio, allowed: canCreateAnnouncements },
  ].filter((t) => t.allowed);

  const resetAndClose = (dest?: string) => {
    setTitle('');
    setDescription('');
    setDueDate('');
    setMeetingLink('');
    setWithGoogle(false);
    setSubmitting(false);
    onClose();
    if (dest) navigate(dest);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreationBlocked) return;

    const itemTitle = title.trim() || `New ${createType.toUpperCase()}`;
    setSubmitting(true);
    setSubmitError(null);

    try {
      if (createType === 'task') {
        const proj = projects.find((p) => p.id === selectedProjectId);
        await tasksService.createTask({
          title: itemTitle,
          description: description.trim(),
          projectId: selectedProjectId || projects[0]?.id || undefined,
          projectName: proj?.name || 'General',
          priority,
          dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
          status: 'todo',
        });
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
        resetAndClose('/my-work');
        return;
      }
      if (createType === 'project') {
        await projectsService.createProject({
          name: itemTitle,
          category,
          description: description.trim() || 'Strategic organizational initiative.',
          deadline: dueDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
        });
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
        resetAndClose('/projects');
        return;
      }
      if (createType === 'meeting') {
        const created = await meetingsService.createMeeting({
          title: itemTitle,
          date,
          time,
          meetingLink: meetingLink.trim() || undefined,
          summary: description.trim() || undefined,
          projectId: selectedProjectId || undefined,
        });
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
        if (withGoogle) {
          try {
            await googleIntegrationService.syncMeetingToGoogle(created.id);
          } catch (gErr: any) {
            setSubmitting(false);
            setSubmitError(
              `Session created, but Google sync failed: ${gErr?.message || 'unknown error'}. You can retry via “Retry Google Sync” on the meeting page.`
            );
            return;
          }
        }
        resetAndClose('/meetings');
        return;
      }
      if (createType === 'announcement') {
        const res = await announcementsService.publishAnnouncement({
          title: itemTitle,
          content: description.trim() || `Executive communication regarding ${itemTitle}.`,
          category: category || 'Company Update',
          priority: priority === 'urgent' ? 'urgent' : priority === 'high' ? 'high' : 'normal',
        });
        if (res.error) throw new Error(res.error);
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
        resetAndClose('/announcements');
        return;
      }
      if (createType === 'doc') {
        const res = await knowledgeService.createDoc({
          title: itemTitle,
          content: description.trim() ? `# ${itemTitle}\n\n${description}` : undefined,
          projectId: selectedProjectId || undefined,
        });
        if (res.error) throw new Error(res.error);
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
        resetAndClose('/knowledge');
        return;
      }
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to create item. Please try again.');
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
  };

  const handleClose = () => {
    if (submitting) return;
    setSubmitError(null);
    setLoadError(null);
    onClose();
  };

  return (
    <AtlasDialog
      isOpen={isOpen}
      onClose={handleClose}
      title="Quick Create Action"
      subtitle="Create tasks, initiatives, sessions, SOPs, or org broadcasts"
      maxWidth={560}
    >
      {isCreationBlocked ? (
        <div style={{ textAlign: 'center', padding: '1rem 0.5rem' }}>
          <div
            style={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              background: 'var(--accent-gold-soft)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1rem',
            }}
          >
            <Lock size={22} color="var(--accent-gold-bright)" />
          </div>
          <h2 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: 6 }}>Project Membership Required</h2>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', maxWidth: 360, margin: '0 auto 1.25rem' }}>
            You&apos;ll be able to create tasks, meetings, and documents once you&apos;re added to a project.
          </p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleClose}>
            Got it
          </button>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, marginBottom: '1.1rem', overflowX: 'auto', paddingBottom: 4 }} role="tablist" aria-label="Item type">
            {availableTypes.map((t) => {
              const Icon = t.icon;
              const active = createType === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setCreateType(t.id as any);
                    setSubmitError(null);
                  }}
                  className={`btn btn-sm ${active ? 'btn-secondary' : 'btn-outline'}`}
                >
                  <Icon size={14} color={active ? 'var(--accent-gold-bright)' : 'currentColor'} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {(loadError || submitError) && (
            <div
              role="alert"
              style={{
                padding: '0.65rem 0.85rem',
                background: 'var(--status-danger-bg)',
                border: '1px solid color-mix(in oklab, var(--status-danger) 30%, transparent)',
                borderRadius: 8,
                color: 'var(--atlas-danger-strong)',
                fontSize: '0.8rem',
                marginBottom: '1rem',
                display: 'flex',
                gap: 8,
                alignItems: 'flex-start',
              }}
            >
              <AlertCircle size={15} style={{ marginTop: 2, flexShrink: 0 }} />
              <span>{submitError || loadError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div>
              <label htmlFor={`${baseId}-title`} className="atlas-label">
                {createType === 'task'
                  ? 'Task Name'
                  : createType === 'project'
                  ? 'Project Name'
                  : createType === 'meeting'
                  ? 'Meeting Title / Reason'
                  : createType === 'announcement'
                  ? 'Broadcast Headline'
                  : 'Document Title'}{' '}
                <span style={{ color: 'var(--status-danger)' }}>*</span>
              </label>
              <input
                id={`${baseId}-title`}
                type="text"
                required
                className="atlas-input"
                placeholder={`e.g. ${
                  createType === 'task'
                    ? 'Deploy CI/CD Automation'
                    : createType === 'project'
                    ? 'Core Sync Engine v2.6'
                    : createType === 'meeting'
                    ? 'Weekly Architecture Review & Sync'
                    : createType === 'announcement'
                    ? 'Mandatory Security Update'
                    : 'SOP-105 Disaster Recovery Runbook'
                }`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            {createType === 'task' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                  <div>
                    <label htmlFor={`${baseId}-task-proj`} className="atlas-label">
                      Assigned Project <span style={{ color: 'var(--status-danger)' }}>*</span>
                    </label>
                    {loadingProjects ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Loading projects…</div>
                    ) : (
                      <select
                        id={`${baseId}-task-proj`}
                        className="atlas-select"
                        value={selectedProjectId}
                        onChange={(e) => setSelectedProjectId(e.target.value)}
                      >
                        {projects.length === 0 ? (
                          <option value="">General Project</option>
                        ) : (
                          projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))
                        )}
                      </select>
                    )}
                  </div>
                  <div>
                    <label htmlFor={`${baseId}-task-prio`} className="atlas-label">
                      Priority
                    </label>
                    <select
                      id={`${baseId}-task-prio`}
                      className="atlas-select"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as any)}
                    >
                      <option value="low">Low Priority</option>
                      <option value="medium">Medium Priority</option>
                      <option value="high">High Priority</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor={`${baseId}-task-due`} className="atlas-label">
                    Expected End Date (Optional)
                  </label>
                  <input
                    id={`${baseId}-task-due`}
                    type="date"
                    className="atlas-input"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor={`${baseId}-task-desc`} className="atlas-label">
                    Details / Notes
                  </label>
                  <textarea
                    id={`${baseId}-task-desc`}
                    rows={3}
                    className="atlas-textarea"
                    placeholder="Add implementation requirements or acceptance criteria…"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              </>
            )}

            {createType === 'project' && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                  <div>
                    <label htmlFor={`${baseId}-proj-cat`} className="atlas-label">
                      Category
                    </label>
                    <select
                      id={`${baseId}-proj-cat`}
                      className="atlas-select"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    >
                      <option value="engineering">Engineering &amp; Architecture</option>
                      <option value="operations">Operations &amp; People</option>
                      <option value="security">Security &amp; Compliance</option>
                      <option value="product">Product Strategy</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`${baseId}-proj-due`} className="atlas-label">
                      Target Deadline
                    </label>
                    <input
                      id={`${baseId}-proj-due`}
                      type="date"
                      className="atlas-input"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor={`${baseId}-proj-desc`} className="atlas-label">
                    Strategic Scope
                  </label>
                  <textarea
                    id={`${baseId}-proj-desc`}
                    rows={3}
                    className="atlas-textarea"
                    placeholder="Outline key deliverables and outcomes…"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              </>
            )}

            {createType === 'meeting' && (
              <>
                <div>
                  <label htmlFor={`${baseId}-meet-link`} className="atlas-label">
                    Meeting Link (optional)
                  </label>
                  <input
                    id={`${baseId}-meet-link`}
                    type="url"
                    className="atlas-input"
                    placeholder="https://meet.google.com/..."
                    value={meetingLink}
                    onChange={(e) => setMeetingLink(e.target.value)}
                  />
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, cursor: 'pointer', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    <input type="checkbox" checked={withGoogle} onChange={(e) => setWithGoogle(e.target.checked)} />
                    <span>Sync with Google Calendar &amp; generate Google Meet link</span>
                  </label>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                  <div>
                    <label htmlFor={`${baseId}-meet-date`} className="atlas-label">
                      Date <span style={{ color: 'var(--status-danger)' }}>*</span>
                    </label>
                    <input
                      id={`${baseId}-meet-date`}
                      type="date"
                      required
                      className="atlas-input"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor={`${baseId}-meet-time`} className="atlas-label">
                      Time <span style={{ color: 'var(--status-danger)' }}>*</span>
                    </label>
                    <input
                      id={`${baseId}-meet-time`}
                      type="text"
                      required
                      className="atlas-input"
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      placeholder="10:00 AM UTC"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor={`${baseId}-meet-desc`} className="atlas-label">
                    Agenda &amp; Notes
                  </label>
                  <textarea
                    id={`${baseId}-meet-desc`}
                    rows={3}
                    className="atlas-textarea"
                    placeholder="Agenda topics and objectives…"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              </>
            )}

            {(createType === 'doc' || createType === 'announcement') && (
              <div>
                <label htmlFor={`${baseId}-doc-body`} className="atlas-label">
                  {createType === 'doc' ? 'Content Outline / Specification' : 'Broadcast Message Body'}
                </label>
                <textarea
                  id={`${baseId}-doc-body`}
                  rows={4}
                  className="atlas-textarea"
                  placeholder={createType === 'doc' ? 'Document body and guidelines…' : 'Broadcast message for the organization…'}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={handleClose} disabled={submitting}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                <span>{submitting ? 'Creating…' : `Create ${createType}`}</span>
              </button>
            </div>
          </form>
        </>
      )}
    </AtlasDialog>
  );
};
