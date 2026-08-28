import React, { useState, useEffect } from 'react';
import {
  X,
  CheckSquare,
  FolderKanban,
  Video,
  BookOpen,
  Radio,
  Plus,
  Loader2,
  Lock,
  Calendar,
  Flag,
  FileText,
  AlertCircle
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
  navigate
}) => {
  const { user } = useAuth();
  const [createType, setCreateType] = useState<'task' | 'project' | 'meeting' | 'doc' | 'announcement'>(initialType);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [category, setCategory] = useState('Engineering & Architecture');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [time, setTime] = useState('10:00 AM UTC');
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
      if (initialType) {
        setCreateType(initialType);
      }
      setLoadError(null);
      setSubmitError(null);
      setLoadingProjects(true);
      projectsService.getUserProjects(user?.id, user?.role)
        .then((pList) => {
          setProjects(pList || []);
          if (pList && pList.length > 0) {
            setSelectedProjectId(pList[0].id);
          } else {
            setSelectedProjectId('');
          }
          setLoadingProjects(false);
        })
        .catch((err: any) => {
          setLoadError(err?.message || 'Failed to load projects');
          setLoadingProjects(false);
          setProjects([]);
        });
    } else {
      // Reset error when closed
      setLoadError(null);
      setSubmitError(null);
      setWithGoogle(false);
    }
  }, [isOpen, initialType, user?.id, user?.role]);

  if (!isOpen) return null;

  const hasAssignedProjects = projects.length > 0;
  const isCreationBlocked = !isAdminOrLead && !hasAssignedProjects;

  // Determine allowed create types
  const availableTypes = [
    { id: 'task', label: 'Task', icon: CheckSquare, allowed: isAdminOrLead || hasAssignedProjects },
    { id: 'project', label: 'Project', icon: FolderKanban, allowed: canCreateProjects },
    { id: 'meeting', label: 'Meeting', icon: Video, allowed: isAdminOrLead || hasAssignedProjects },
    { id: 'doc', label: 'Doc / SOP', icon: BookOpen, allowed: isAdminOrLead || hasAssignedProjects },
    { id: 'announcement', label: 'Broadcast', icon: Radio, allowed: canCreateAnnouncements }
  ].filter(t => t.allowed);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreationBlocked) return;

    const itemTitle = title.trim() || `New ${createType.toUpperCase()}`;
    setSubmitting(true);
    setSubmitError(null);

    try {
      if (createType === 'task') {
        const proj = projects.find(p => p.id === selectedProjectId);
        await tasksService.createTask({
          title: itemTitle,
          description: description.trim(),
          projectId: selectedProjectId || (projects[0]?.id || undefined),
          projectName: proj?.name || 'General',
          priority,
          dueDate: dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
          status: 'todo'
        });
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
        // Success only after persistence confirmed
        setTitle('');
        setDescription('');
        setDueDate('');
        setMeetingLink('');
        setSubmitting(false);
        onClose();
        navigate('/my-work');
        return;
      } else if (createType === 'project') {
        await projectsService.createProject({
          name: itemTitle,
          category,
          description: description.trim() || 'Strategic organizational initiative.',
          deadline: dueDate || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0]
        });
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
        setTitle('');
        setDescription('');
        setDueDate('');
        setMeetingLink('');
        setSubmitting(false);
        onClose();
        navigate('/projects');
        return;
      } else if (createType === 'meeting') {
        const created = await meetingsService.createMeeting({
          title: itemTitle,
          date,
          time,
          meetingLink: meetingLink.trim() || undefined,
          summary: description.trim() || undefined,
          projectId: selectedProjectId || undefined
        });
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
        if (withGoogle) {
          try {
            await googleIntegrationService.syncMeetingToGoogle(created.id);
          } catch (gErr: any) {
            // The session exists — keep it, surface the sync failure, let the
            // user retry from the meeting detail page.
            setSubmitting(false);
            setSubmitError(
              `Session created, but Google sync failed: ${gErr?.message || 'unknown error'} ` +
              `You can retry via “Retry Google Sync” on the meeting page.`
            );
            return;
          }
        }
        setTitle('');
        setDescription('');
        setDueDate('');
        setMeetingLink('');
        setWithGoogle(false);
        setSubmitting(false);
        onClose();
        navigate('/meetings');
        return;
      } else if (createType === 'announcement') {
        const res = await announcementsService.publishAnnouncement({
          title: itemTitle,
          content: description.trim() || `Executive communication regarding ${itemTitle}.`,
          category: category || 'Company Update',
          priority: priority === 'urgent' ? 'urgent' : priority === 'high' ? 'high' : 'normal'
        });
        if (res.error) throw new Error(res.error);
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
        setTitle('');
        setDescription('');
        setDueDate('');
        setMeetingLink('');
        setSubmitting(false);
        onClose();
        navigate('/announcements');
        return;
      } else if (createType === 'doc') {
        const res = await knowledgeService.createDoc({
          title: itemTitle,
          content: description.trim() ? `# ${itemTitle}\n\n${description}` : undefined,
          projectId: selectedProjectId || undefined
        });
        if (res.error) throw new Error(res.error);
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
        setTitle('');
        setDescription('');
        setDueDate('');
        setMeetingLink('');
        setSubmitting(false);
        onClose();
        navigate('/knowledge');
        return;
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to create item. Please try again.';
      setSubmitError(msg);
      setSubmitting(false);
      // Keep modal open — do not clear fields, do not navigate, do not show success
      return;
    }
    // Fallback: ensure submitting cleared if no branch taken
    setSubmitting(false);
  };

  const handleClose = () => {
    if (submitting) return;
    setSubmitError(null);
    setLoadError(null);
    onClose();
  };

  return (
    <div className="glass-overlay" onClick={handleClose}>
      <div
        className="glass-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ padding: 24, maxWidth: 540, width: '100%', animation: 'fadeIn 120ms ease-out' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <h2 style={{ fontSize: 18, color: 'var(--atlas-navy)', fontWeight: 700 }}>Quick Create Action</h2>
          <button onClick={handleClose} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--atlas-text-secondary)' }}>
            <X size={18} />
          </button>
        </div>

        {/* Unassigned Clean State */}
        {isCreationBlocked ? (
          <div style={{ textAlign: 'center', padding: '24px 8px 12px' }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: '50%',
                background: 'rgba(252, 163, 17, 0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 16px'
              }}
            >
              <Lock size={22} color="#FCA311" />
            </div>
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', fontWeight: 700, marginBottom: 6 }}>
              Project Membership Required
            </h3>
            <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', maxWidth: 360, margin: '0 auto 20px', lineHeight: 1.5 }}>
              You'll be able to create tasks, meetings, and documents once you're added to a project.
            </p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleClose} style={{ padding: '6px 20px' }}>
              Got it
            </button>
          </div>
        ) : (
          <>
            {/* Type Selector Tabs */}
            <div style={{ display: 'flex', gap: 6, marginBottom: 20, overflowX: 'auto', paddingBottom: 4 }}>
              {availableTypes.map((t) => {
                const Icon = t.icon;
                const active = createType === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setCreateType(t.id as any);
                      setSubmitError(null);
                    }}
                    className={`btn btn-sm ${active ? 'btn-secondary' : 'btn-outline'}`}
                    style={{ gap: 6, textTransform: 'capitalize', fontSize: 12 }}
                  >
                    <Icon size={14} color={active ? '#FCA311' : 'currentColor'} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {loadError && (
              <div style={{ padding: '10px 12px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 14, display: 'flex', gap: 8, alignItems: 'center' }}>
                <AlertCircle size={14} />
                <span>{loadError}</span>
              </div>
            )}

            {submitError && (
              <div style={{ padding: '10px 12px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 14, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <AlertCircle size={14} style={{ marginTop: 1, flexShrink: 0 }} />
                <span>{submitError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Main Title / Name Input */}
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  {createType === 'task' ? 'Task Name' : createType === 'project' ? 'Project Name' : createType === 'meeting' ? 'Meeting Title / Reason' : createType === 'announcement' ? 'Broadcast Headline' : 'Document Title'} <span style={{ color: 'var(--status-danger)' }}>*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder={`e.g. ${createType === 'task' ? 'Deploy CI/CD Automation' : createType === 'project' ? 'Core Sync Engine v2.5' : createType === 'meeting' ? 'Weekly Architecture Review & Sync' : createType === 'announcement' ? 'Mandatory Security Update' : 'SOP-105 Disaster Recovery Runbook'}`}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 14, outline: 'none' }}
                  autoFocus
                />
              </div>

              {/* Task Fields */}
              {createType === 'task' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                        Assigned Project <span style={{ color: 'var(--status-danger)' }}>*</span>
                      </label>
                      {loadingProjects ? (
                        <div style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>Loading projects…</div>
                      ) : (
                        <select
                          value={selectedProjectId}
                          onChange={(e) => setSelectedProjectId(e.target.value)}
                          style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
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
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                        Priority
                      </label>
                      <select
                        value={priority}
                        onChange={(e) => setPriority(e.target.value as any)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                      >
                        <option value="low">Low Priority</option>
                        <option value="medium">Medium Priority</option>
                        <option value="high">High Priority</option>
                        <option value="urgent">Urgent</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                      Expected End Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                    />
                    <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 4, display: 'block' }}>
                      Start date is automatically logged as today.
                    </span>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                      Detail / Comment / Notes (Optional)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Add implementation requirements, dependencies, or acceptance criteria…"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical', fontFamily: 'inherit' }}
                    />
                  </div>
                </>
              )}

              {/* Project Fields */}
              {createType === 'project' && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                        Category
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                      >
                        <option value="Engineering & Architecture">Engineering & Architecture</option>
                        <option value="Product Strategy">Product Strategy</option>
                        <option value="SecOps & Cloud">SecOps & Cloud</option>
                        <option value="Operations & Partnerships">Operations & Partnerships</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                        Target Deadline (Optional)
                      </label>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                      Strategic Scope & Objective (Optional)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Outline key deliverables, team scope, and target outcomes…"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical', fontFamily: 'inherit' }}
                    />
                  </div>
                </>
              )}

              {/* Meeting Fields */}
              {createType === 'meeting' && (
                <>
                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                      Meeting Link <span style={{ color: 'var(--atlas-text-muted)', fontWeight: 600, textTransform: 'none' }}>(optional)</span>
                    </label>
                    <input
                      type="url"
                      placeholder="Paste a real meeting link you own/control"
                      value={meetingLink}
                      onChange={(e) => setMeetingLink(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none' }}
                    />
                    <p style={{ fontSize: 11, color: 'var(--atlas-text-muted)', margin: '5px 0 0', lineHeight: 1.45 }}>
                      Leave empty and the session will show as “Not connected to Google Meet” until Google Calendar sync is enabled.
                    </p>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={withGoogle}
                        onChange={(e) => setWithGoogle(e.target.checked)}
                        style={{ marginTop: 2 }}
                      />
                      <span style={{ fontSize: 12, color: 'var(--atlas-text-body)', lineHeight: 1.45 }}>
                        Create a real Google Calendar event with a Google Meet link for this session.
                      </span>
                    </label>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                        Date <span style={{ color: 'var(--status-danger)' }}>*</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                        Time Defined <span style={{ color: 'var(--status-danger)' }}>*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                        placeholder="10:00 AM UTC"
                        style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                      />
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                      Agenda & Topics / Notes (Optional)
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Summary of session agenda, architecture focus items, or objectives…"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical', fontFamily: 'inherit' }}
                    />
                  </div>
                </>
              )}

              {/* Doc / Broadcast Fields */}
              {(createType === 'doc' || createType === 'announcement') && (
                <div>
                  <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                    {createType === 'doc' ? 'Content Outline / Specification' : 'Broadcast Message Body'}
                  </label>
                  <textarea
                    rows={4}
                    placeholder={createType === 'doc' ? 'Document body, key guidelines, and specifications…' : 'Enter the complete broadcast announcement for the organization…'}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical', fontFamily: 'inherit' }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={handleClose} disabled={submitting}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={submitting}
                  style={{ gap: 6 }}
                >
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  <span>{submitting ? 'Creating…' : 'Create Item'}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
