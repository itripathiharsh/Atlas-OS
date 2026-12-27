import React, { useState, useEffect } from 'react';
import {
  CheckSquare,
  Clock,
  Calendar,
  Tag,
  MessageSquare,
  Link2,
  FolderKanban,
  Video,
  Handshake,
  User,
  ArrowLeft,
  CheckCircle2,
  Plus,
  Send,
  Loader2,
  Edit3,
  Save,
  X,
  AlertCircle,
  AlertTriangle,
  Trash2,
  UserPlus,
  GitCommit,
  ShieldAlert,
  History,
  CheckCircle,
  Unlink,
  ExternalLink,
  Paperclip,
  Upload,
  Download,
  Eye,
  Lock
} from 'lucide-react';
import { UserAvatar } from '../components/UserAvatar';
import { Task, TaskSubtask, TaskDependency, FileItem } from '../data/atlasData';
import { tasksService, TaskCommentItem, TaskActivityItem, TaskPerson } from '../services/tasksService';
import { filesService } from '../services/filesService';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { openSafeExternalUrl } from '../lib/urlSafety';
import { usePageLabel } from '../lib/pageLabel';
import { useAuth } from '../context/AuthContext';
import { formatShortDate, isTaskOverdue } from '../lib/dateUtils';
import { changeText, priorityName, taskStatus, tasksToWaitFor } from '../lib/taskLabels';
import { notificationsService } from '../services/notificationsService';
import { TaskPersonSelect, TaskPeopleHint } from '../components/TaskPersonSelect';
import { MentionInput, extractMentions, MentionText } from '../components/MentionInput';

interface TaskDetailScreenProps {
  taskId?: string;
  navigate: (path: string) => void;
}

export const TaskDetailScreen: React.FC<TaskDetailScreenProps> = ({
  taskId = '',
  navigate
}) => {
  const { user } = useAuth();
  const [currentTask, setCurrentTask] = useState<Task | null>(null);
  usePageLabel(currentTask?.title);
  const [projectTasks, setProjectTasks] = useState<Task[]>([]);
  const [rights, setRights] = useState({ edit: false, comment: false });
  const seesHistory = ['super_admin', 'admin', 'ceo'].includes(user?.role || '');
  const [comments, setComments] = useState<TaskCommentItem[]>([]);
  const [activities, setActivities] = useState<TaskActivityItem[]>([]);
  const [dependencies, setDependencies] = useState<{ blockers: TaskDependency[]; blockedTasks: TaskDependency[] }>({ blockers: [], blockedTasks: [] });
  const [people, setPeople] = useState<TaskPerson[]>([]);
  const [peopleFailed, setPeopleFailed] = useState(false);

  const [newComment, setNewComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sendingComment, setSendingComment] = useState(false);
  const [commentError, setCommentError] = useState<string | null>(null);

  // Edit task state
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPriority, setEditPriority] = useState<Task['priority']>('medium');
  const [editDueDate, setEditDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Assignment
  const [newOwner, setNewOwner] = useState('');
  const [assigning, setAssigning] = useState(false);
  const ownerId = currentTask?.assigneeId || '';
  useEffect(() => { setNewOwner(ownerId); }, [ownerId]);
  const [assignError, setAssignError] = useState<string | null>(null);

  // Subtask form state (§Feature 2)
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [subtaskAssigneeId, setSubtaskAssigneeId] = useState('');
  const [subtaskDueDate, setSubtaskDueDate] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);
  const [subtaskError, setSubtaskError] = useState<string | null>(null);
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [editSubtaskText, setEditSubtaskText] = useState('');

  // Dependency state (§Feature 3)
  const [selectedBlockerTaskId, setSelectedBlockerTaskId] = useState('');
  const [addingDependency, setAddingDependency] = useState(false);
  const [dependencyError, setDependencyError] = useState<string | null>(null);

  // Status state
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Task Attachments state (§Feature 6)
  const [taskFiles, setTaskFiles] = useState<FileItem[]>([]);
  const [uploadingTaskFile, setUploadingTaskFile] = useState(false);
  const [taskFileError, setTaskFileError] = useState<string | null>(null);
  const [previewTaskFile, setPreviewTaskFile] = useState<FileItem | null>(null);
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [uploadFilePermissions, setUploadFilePermissions] = useState<'Internal' | 'Confidential' | 'Public'>('Internal');

  const loadTaskData = async () => {
    if (!taskId) return;
    setLoading(true);
    setError(null);
    try {
      const [task, commentList, deps, activityList, filesList] = await Promise.all([
        tasksService.getTaskById(taskId),
        tasksService.getTaskComments(taskId),
        tasksService.getTaskDependencies(taskId).catch(() => ({ blockers: [], blockedTasks: [] })),
        tasksService.getTaskActivity(taskId).catch(() => []),
        filesService.getTaskFiles(taskId).catch(() => [] as FileItem[])
      ]);

      if (!task) {
        setCurrentTask(null);
      } else {
        if (user) setRights(await tasksService.getTaskRights(task, user).catch(() => ({ edit: false, comment: false })));
        const team = await tasksService.getPeopleForTask(task.projectId, task.id).catch(() => null);
        setPeopleFailed(!team);
        setPeople(team || []);
        setCurrentTask(task);
        setEditTitle(task.title);
        setEditDesc(task.description || '');
        setEditPriority(task.priority);
        setEditDueDate(task.dueDate && task.dueDate !== 'No deadline' ? task.dueDate : '');

        // Fetch sibling project tasks for dependency selector
        if (task.projectId) {
          tasksService.getTasksByProject(task.projectId)
            .then(list => setProjectTasks(list.filter(t => t.id !== taskId)))
            .catch(() => {});
        }
      }
      setComments(commentList || []);
      setDependencies(deps);
      setActivities(activityList || []);
      setTaskFiles(filesList || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load task');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTaskData();

    if (!taskId) return;

    // Realtime subscription for current task details
    const unsubTask = tasksService.subscribeToTasks((event) => {
      if (event.eventType === 'UPDATE' && event.new && event.new.id === taskId) {
        setCurrentTask(event.new);
      } else if (event.eventType === 'DELETE' && event.old?.id === taskId) {
        setError('This task has been deleted.');
      }
    }, { taskId });

    // Realtime subscription for task discussion comments
    const unsubComments = tasksService.subscribeToTaskComments(taskId, (event) => {
      if (event.eventType === 'INSERT' && event.new) {
        const comm = event.new;
        setComments((prev) => {
          if (prev.some((c) => c.id === comm.id)) return prev;
          return [...prev, comm];
        });
      } else if (event.eventType === 'UPDATE' && event.new) {
        const comm = event.new;
        setComments((prev) => prev.map((c) => (c.id === comm.id ? comm : c)));
      } else if (event.eventType === 'DELETE' && event.old?.id) {
        const delId = event.old.id;
        setComments((prev) => prev.filter((c) => c.id !== delId));
      }
    });

    const handler = () => loadTaskData();
    window.addEventListener('atlas:refresh-data', handler);

    return () => {
      unsubTask();
      unsubComments();
      window.removeEventListener('atlas:refresh-data', handler);
    };
  }, [taskId, user?.id, user?.role]);

  const handleSaveEdit = async () => {
    if (!currentTask) return;
    if (!editTitle.trim()) {
      setSaveError('Title is required');
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await tasksService.updateTask(currentTask.id, {
        title: editTitle.trim(),
        description: editDesc.trim(),
        priority: editPriority,
        dueDate: editDueDate
      });
      setCurrentTask(updated);
      setIsEditing(false);
      await loadTaskData();
    } catch (e: any) {
      setSaveError(e?.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (newStatus: Task['status']) => {
    if (!currentTask) return;
    setStatusUpdating(true);
    setStatusError(null);
    try {
      await tasksService.updateTaskStatus(currentTask.id, newStatus);
      await loadTaskData();
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (e: any) {
      setStatusError(e?.message || 'Failed to update status');
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleAssign = async (assigneeId: string | null) => {
    if (!currentTask) return;
    setAssigning(true);
    setAssignError(null);
    try {
      await tasksService.assignTask(currentTask.id, assigneeId);
      await loadTaskData();
    } catch (e: any) {
      setAssignError(e?.message || 'Failed to assign');
    } finally {
      setAssigning(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Subtasks Handlers (§Feature 2)
  // ---------------------------------------------------------------------------
  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTask || !subtaskTitle.trim()) return;
    setAddingSubtask(true);
    setSubtaskError(null);
    try {
      await tasksService.addSubtask(currentTask.id, {
        text: subtaskTitle.trim(),
        assigneeId: subtaskAssigneeId || undefined,
        dueDate: subtaskDueDate || undefined
      });
      setSubtaskTitle('');
      setSubtaskAssigneeId('');
      setSubtaskDueDate('');
      await loadTaskData();
    } catch (e: any) {
      setSubtaskError(e?.message || 'Failed to add subtask');
    } finally {
      setAddingSubtask(false);
    }
  };

  const handleToggleSubtask = async (subtaskId: string, completed: boolean) => {
    if (!currentTask) return;
    try {
      await tasksService.updateSubtask(subtaskId, { completed: !completed });
      await loadTaskData();
    } catch (e: any) {
      setSubtaskError(e?.message || 'Failed to update subtask');
    }
  };

  const handleSaveSubtaskEdit = async (subtaskId: string) => {
    if (!editSubtaskText.trim()) return;
    try {
      await tasksService.updateSubtask(subtaskId, { text: editSubtaskText.trim() });
      setEditingSubtaskId(null);
      setEditSubtaskText('');
      await loadTaskData();
    } catch (e: any) {
      setSubtaskError(e?.message || 'Failed to edit subtask');
    }
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    try {
      await tasksService.deleteSubtask(subtaskId);
      await loadTaskData();
    } catch (e: any) {
      setSubtaskError(e?.message || 'Failed to delete subtask');
    }
  };

  // ---------------------------------------------------------------------------
  // Dependencies Handlers (§Feature 3)
  // ---------------------------------------------------------------------------
  const handleAddDependency = async () => {
    if (!currentTask || !selectedBlockerTaskId) return;
    setAddingDependency(true);
    setDependencyError(null);
    try {
      await tasksService.addDependency(currentTask.id, selectedBlockerTaskId);
      setSelectedBlockerTaskId('');
      await loadTaskData();
    } catch (e: any) {
      setDependencyError(e?.message || 'Failed to add dependency');
    } finally {
      setAddingDependency(false);
    }
  };

  const handleRemoveDependency = async (depId: string) => {
    try {
      await tasksService.removeDependency(depId);
      await loadTaskData();
    } catch (e: any) {
      setDependencyError(e?.message || 'Failed to remove dependency');
    }
  };

  // ---------------------------------------------------------------------------
  // Comments Handlers
  // ---------------------------------------------------------------------------
  const handleAddComment = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const commentContent = newComment.trim();
    if (!commentContent || !currentTask) return;
    setSendingComment(true);
    setCommentError(null);
    try {
      const created = await tasksService.addTaskComment(currentTask.id, commentContent);
      setComments([...comments, created]);
      setNewComment('');

      // Mentions dispatch
      try {
        const mentionUsers = people.filter(p => !p.canAdd).map(p => ({ id: p.id, name: p.name, email: p.email }));
        const mentionedUserIds = extractMentions(commentContent, mentionUsers);
        const senderName = user?.name || 'A teammate';

        for (const targetId of mentionedUserIds) {
          if (targetId && targetId !== user?.id) {
            await notificationsService.createNotification({
              userId: targetId,
              title: `${senderName} mentioned you in a comment`,
              subtitle: `"${currentTask.title}": ${commentContent.slice(0, 100)}`,
              linkUrl: `/task/${currentTask.id}`,
              type: 'mention',
              contextType: 'task',
              contextId: currentTask.id,
              dedupeKey: `mention:task_comment:${currentTask.id}:${created.id}:${targetId}`
            }).catch(() => {});
          }
        }
      } catch {}
    } catch (err: any) {
      setCommentError(err?.message || 'Failed to add comment');
    } finally {
      setSendingComment(false);
    }
  };

  // Task Attachments CRUD (§Feature 6)
  const handleUploadTaskFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentTask) return;
    e.target.value = '';

    setUploadingTaskFile(true);
    setTaskFileError(null);
    const res = await filesService.uploadFile(
      file,
      'Tasks',
      uploadFilePermissions,
      currentTask.projectId || undefined,
      undefined,
      currentTask.id
    );
    setUploadingTaskFile(false);

    if (res.error) {
      setTaskFileError(res.error);
    } else {
      const refreshed = await filesService.getTaskFiles(currentTask.id);
      setTaskFiles(refreshed);
    }
  };

  const handleDownloadTaskFile = async (f: FileItem) => {
    setDownloadingFileId(f.id);
    const res = await filesService.downloadFile(f.id);
    setDownloadingFileId(null);
    if (res.error) {
      setTaskFileError(res.error);
    } else if (res.url) {
      if (!openSafeExternalUrl(res.downloadUrl)) {
        setTaskFileError('Blocked unsafe attachment URL protocol.');
      }
    }
  };

  const handleDeleteTaskFile = async (f: FileItem) => {
    if (!confirm(`Delete "${f.name}" from task attachments?`)) return;
    setDeletingFileId(f.id);
    const res = await filesService.deleteFile(f.id);
    setDeletingFileId(null);
    if (res.error) {
      setTaskFileError(res.error);
    } else if (currentTask) {
      const refreshed = await filesService.getTaskFiles(currentTask.id);
      setTaskFiles(refreshed);
    }
  };

  if (loading) {
    return (
      <div className="page-container" style={{ textAlign: 'center', padding: 60 }}>
        <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 12px', color: 'var(--atlas-navy)' }} />
        <p style={{ color: 'var(--atlas-text-secondary)' }}>Loading task details…</p>
      </div>
    );
  }

  if (error || !currentTask) {
    return (
      <div className="page-container">
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/my-work')} style={{ marginBottom: 16, gap: 6 }}>
          <ArrowLeft size={14} />
          <span>Back to My Work</span>
        </button>
        <div className="atlas-card" style={{ padding: 40, textAlign: 'center', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', background: 'color-mix(in oklab, var(--status-danger) 4%, transparent)' }}>
          <AlertCircle size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-danger-strong)' }} />
          <h3 style={{ fontSize: 16, color: 'var(--atlas-danger-strong)', marginBottom: 4 }}>{error || 'Task Not Found'}</h3>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>The requested task could not be loaded or was removed.</p>
          <button className="btn btn-primary btn-sm" onClick={loadTaskData}>Retry</button>
        </div>
      </div>
    );
  }

  const completedSubtasks = currentTask.checklist.filter(s => s.completed).length;
  const totalSubtasks = currentTask.checklist.length;
  // Someone who has left still shows as the owner until the task is given to someone else.
  const ownerChoices = !ownerId || people.some((p) => p.id === ownerId) ? people
    : [...people, { id: ownerId, name: currentTask.assigneeName, email: '', isGuest: false, onProject: false, canAdd: false }];
  const subtaskProgress = totalSubtasks > 0 ? Math.round((completedSubtasks / totalSubtasks) * 100) : 0;
  const overdue = isTaskOverdue(currentTask.dueDate, currentTask.status);
  const waitChoices = tasksToWaitFor(projectTasks, new Set([currentTask.id, ...dependencies.blockers.map((b) => b.dependsOnTaskId), ...dependencies.blockedTasks.map((b) => b.taskId)]), user?.id);
  const unresolvedBlockers = dependencies.blockers.filter(b => !b.isResolved);

  return (
    <div className="page-container">
      <button
        className="btn btn-ghost btn-sm"
        onClick={() => navigate(currentTask.projectId ? `/project/${currentTask.projectId}` : '/my-work')}
        style={{ marginBottom: 16, gap: 6 }}
      >
        <ArrowLeft size={14} />
        <span>{currentTask.projectId ? currentTask.projectName : 'My Work'}</span>
      </button>

      <div className="task-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Main Task Header Card */}
          <div className="atlas-card" style={{ padding: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
              <span className={`badge ${taskStatus(currentTask.status).badge}`}>{taskStatus(currentTask.status).label}</span>
              <span className={`badge ${['high', 'urgent'].includes(currentTask.priority) ? 'badge-danger' : 'badge-outline'}`}>{priorityName(currentTask.priority)} priority</span>
              {currentTask.dueDate && (
                <span className={overdue ? 'task-late' : 'task-due'}>{overdue ? 'Was due' : currentTask.dueDate === 'No deadline' ? '' : 'Due'} {formatShortDate(currentTask.dueDate)}</span>
              )}
              {unresolvedBlockers.length > 0 && (
                <span className="badge badge-danger" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <ShieldAlert size={11} /> Waiting for {unresolvedBlockers.length} {unresolvedBlockers.length === 1 ? 'task' : 'tasks'}
                </span>
              )}
              {!isEditing && rights.edit && (
                <button className="btn btn-ghost btn-sm" onClick={() => setIsEditing(true)} style={{ marginLeft: 'auto', gap: 4 }}>
                  <Edit3 size={14} />
                  <span>Edit</span>
                </button>
              )}
            </div>

            {isEditing ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 20, padding: 16, border: '1px solid var(--atlas-yellow)', borderRadius: 8, background: 'color-mix(in oklab, var(--accent-gold-bright) 4%, transparent)' }}>
                {saveError && (
                  <div style={{ padding: '8px 10px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12, display: 'flex', gap: 6 }}>
                    <AlertCircle size={14} />{saveError}
                  </div>
                )}
                <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Task title" style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 14, fontWeight: 600 }} />
                <textarea rows={3} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} placeholder="Description" style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical' }} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <select value={editPriority} onChange={(e) => setEditPriority(e.target.value as any)} style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                  <input type="date" value={editDueDate} onChange={(e) => setEditDueDate(e.target.value)} style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button className="btn btn-outline btn-sm" onClick={() => setIsEditing(false)} disabled={saving}>Cancel</button>
                  <button className="btn btn-primary btn-sm" onClick={handleSaveEdit} disabled={saving} style={{ gap: 6 }}>
                    {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                    <span>Save</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h1 style={{ fontSize: 22, marginBottom: 12, color: 'var(--atlas-navy)' }}>
                  {currentTask.title}
                </h1>
                <div style={{ fontSize: 14, color: 'var(--atlas-text-body)', lineHeight: 1.6, marginBottom: 20 }}>
                  {currentTask.description || 'No description.'}
                </div>
              </>
            )}

            {!rights.edit && <p className="task-note">{rights.comment ? 'You can read this task and comment on it. The project team changes it.' : 'You can read this task. Only people on this project, the task owner and admins can change it.'}</p>}
            {/* Status Selector */}
            {rights.edit && <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--atlas-text-secondary)' }}>Status:</span>
              {(['backlog', 'todo', 'in_progress', 'review', 'blocked', 'completed'] as Task['status'][]).map((s) => (
                <button
                  key={s}
                  onClick={() => handleStatusChange(s)}
                  disabled={statusUpdating}
                  className={`btn btn-sm ${currentTask.status === s ? 'btn-primary' : 'btn-outline'}`}
                  aria-pressed={currentTask.status === s}
                >
                  {taskStatus(s).label}
                </button>
              ))}
              {statusUpdating && <Loader2 size={14} className="animate-spin" />}
            </div>
            {statusError && (
              <div style={{ padding: '8px 12px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 30%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={14} />
                <span>{statusError}</span>
              </div>
            )}

            {/* Assignment Controls */}
            <div style={{ borderTop: '1px solid var(--atlas-grey)', paddingTop: 16, marginBottom: 20 }}>
              <h3 style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                <UserPlus size={14} />Owner
              </h3>
              {assignError && <div role="alert" style={{ color: 'var(--atlas-danger-strong)', fontSize: 12, marginBottom: 6 }}>{assignError}</div>}
              <div className="task-owner">
                <TaskPersonSelect label="Owner" none="No owner" value={newOwner} onChange={setNewOwner} disabled={assigning} people={ownerChoices} />
                <button className="btn btn-outline btn-sm" onClick={() => handleAssign(newOwner || null)} disabled={assigning || newOwner === ownerId}>{assigning ? 'Saving…' : 'Change owner'}</button>
              </div>
              <TaskPeopleHint projectId={currentTask.projectId} people={people} failed={peopleFailed} navigate={navigate} />
            </div>

            </>}
            {/* =========================================================================
                TRUE SUBTASKS SECTION (§Feature 2)
               ========================================================================= */}
            <div style={{ borderTop: '1px solid var(--atlas-grey)', paddingTop: 18, marginBottom: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CheckSquare size={16} color="var(--atlas-navy)" />
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                    Subtasks{totalSubtasks > 0 && ` · ${completedSubtasks} of ${totalSubtasks} done`}
                  </h3>
                </div>
              </div>

              {totalSubtasks > 0 && (
                <div className="progress-bar-container" style={{ marginBottom: 14 }}>
                  <div className="progress-fill" style={{ width: `${subtaskProgress}%` }} />
                </div>
              )}

              {subtaskError && (
                <div style={{ padding: '6px 10px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12, marginBottom: 10, display: 'flex', gap: 6 }}>
                  <AlertCircle size={14} />{subtaskError}
                </div>
              )}

              {totalSubtasks === 0 && <p className="task-note" style={{ margin: '0 0 12px' }}>No subtasks.</p>}
              {/* Subtask List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                {currentTask.checklist.map((st) => (
                  <div
                    key={st.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: st.isOverdue ? 'color-mix(in oklab, var(--status-danger) 4%, transparent)' : 'var(--atlas-bg)',
                      border: st.isOverdue ? '1px solid color-mix(in oklab, var(--status-danger) 30%, transparent)' : '1px solid var(--atlas-grey)',
                      transition: 'all 0.15s'
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={st.completed}
                      disabled={!rights.edit}
                      aria-label={`${st.text} done`}
                      onChange={() => handleToggleSubtask(st.id, st.completed)}
                      style={{ cursor: 'pointer', accentColor: 'var(--atlas-navy)', width: 16, height: 16 }}
                    />
                    {editingSubtaskId === st.id ? (
                      <input
                        type="text"
                        value={editSubtaskText}
                        onChange={(e) => setEditSubtaskText(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSaveSubtaskEdit(st.id)}
                        style={{ flex: 1, padding: '4px 8px', borderRadius: 4, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                        autoFocus
                      />
                    ) : (
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                        <span
                          onClick={() => { if (!rights.edit) return; setEditingSubtaskId(st.id); setEditSubtaskText(st.text); }}
                          style={{
                            fontSize: 13.5,
                            textDecoration: st.completed ? 'line-through' : 'none',
                            color: st.completed ? 'var(--atlas-text-muted)' : 'var(--atlas-navy)',
                            cursor: 'pointer'
                          }}
                        >
                          {st.text}
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                          {st.assigneeName && (
                            <span style={{ color: 'var(--atlas-text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                              <User size={11} /> {st.assigneeName}
                            </span>
                          )}
                          {st.dueDate && (
                            <span style={{ color: st.isOverdue ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-secondary)', fontWeight: st.isOverdue ? 700 : 400 }}>
                              {st.isOverdue ? 'Was due' : 'Due'} {formatShortDate(st.dueDate)}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {editingSubtaskId === st.id ? (
                      <>
                        <button onClick={() => handleSaveSubtaskEdit(st.id)} className="btn btn-primary btn-sm" style={{ padding: '2px 8px', fontSize: 11 }}>Save</button>
                        <button onClick={() => setEditingSubtaskId(null)} className="btn btn-ghost btn-sm" style={{ padding: '2px 6px' }}><X size={12} /></button>
                      </>
                    ) : rights.edit && (
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => { setEditingSubtaskId(st.id); setEditSubtaskText(st.text); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--atlas-text-secondary)' }} aria-label={`Edit ${st.text}`}><Edit3 size={13} /></button>
                        <button onClick={() => handleDeleteSubtask(st.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--status-danger)' }} aria-label={`Delete ${st.text}`}><Trash2 size={13} /></button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Add True Subtask Form */}
              {rights.edit && <form onSubmit={handleAddSubtask} className="task-subform">
                <input
                  type="text"
                  placeholder="Add a subtask"
                  value={subtaskTitle}
                  onChange={(e) => setSubtaskTitle(e.target.value)}
                  style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                />
                <TaskPersonSelect label="Subtask owner" none="Owner (optional)" value={subtaskAssigneeId} onChange={setSubtaskAssigneeId} people={people.filter((p) => p.onProject)} />
                <input
                  type="date"
                  value={subtaskDueDate}
                  aria-label="Due date"
                  onChange={(e) => setSubtaskDueDate(e.target.value)}
                  style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12 }}
                />
                <button type="submit" disabled={addingSubtask || !subtaskTitle.trim()} className="btn btn-primary btn-sm" style={{ gap: 4 }}>
                  {addingSubtask ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  <span>Add</span>
                </button>
              </form>}
            </div>

            {/* =========================================================================
                TASK DEPENDENCIES SECTION (§Feature 3)
               ========================================================================= */}
            <div style={{ borderTop: '1px solid var(--atlas-grey)', paddingTop: 18, marginBottom: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <GitCommit size={16} color="var(--atlas-navy)" />
                <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                  Waiting for other tasks
                </h3>
              </div>

              {dependencyError && (
                <div style={{ padding: '8px 12px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 30%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertCircle size={14} />
                  <span>{dependencyError}</span>
                </div>
              )}

              {/* Blocked By List */}
              <div style={{ marginBottom: 16 }}>
                {dependencies.blockers.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: 'var(--atlas-text-muted)', padding: '6px 0' }}>
                    Nothing. This task can go ahead now.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {dependencies.blockers.map((b) => (
                      <div
                        key={b.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          borderRadius: 6,
                          background: b.isResolved ? 'color-mix(in oklab, var(--status-active) 4%, transparent)' : 'color-mix(in oklab, var(--status-danger) 4%, transparent)',
                          border: b.isResolved ? '1px solid color-mix(in oklab, var(--status-active) 30%, transparent)' : '1px solid color-mix(in oklab, var(--status-danger) 30%, transparent)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className={`badge ${b.isResolved ? 'badge-green' : 'badge-danger'}`} style={{ fontSize: 10 }}>
                            {b.isResolved ? 'Finished' : 'Not finished'}
                          </span>
                          <span
                            onClick={() => navigate(`/task/${b.dependsOnTaskId}`)}
                            style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)', cursor: 'pointer', textDecoration: 'underline' }}
                          >
                            {b.dependsOnTaskTitle}
                          </span>
                          {b.dependsOnTaskAssigneeName && (
                            <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>({b.dependsOnTaskAssigneeName})</span>
                          )}
                        </div>
                        {rights.edit && <button
                          onClick={() => handleRemoveDependency(b.id)}
                          style={{ background: 'none', border: 'none', color: 'var(--status-danger)', cursor: 'pointer', padding: 2 }}
                          title="Stop waiting for this task"
                        >
                          <Unlink size={14} />
                        </button>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tasks Blocked By This */}
              {dependencies.blockedTasks.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                    These tasks wait for this one
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {dependencies.blockedTasks.map((b) => (
                      <div
                        key={b.id}
                        onClick={() => navigate(`/task/${b.taskId}`)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 12px',
                          borderRadius: 6,
                          background: 'var(--atlas-bg)',
                          border: '1px solid var(--atlas-grey)',
                          cursor: 'pointer'
                        }}
                      >
                        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>
                          {b.dependsOnTaskTitle}
                          {b.dependsOnTaskAssigneeName && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 400, color: 'var(--atlas-text-secondary)' }}>({b.dependsOnTaskAssigneeName})</span>}
                        </span>
                        <ExternalLink size={12} color="var(--atlas-text-secondary)" />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Add Dependency Control */}
              {rights.edit && waitChoices.length > 0 && <><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <select
                  aria-label="Task that must finish first"
                  value={selectedBlockerTaskId}
                  onChange={(e) => setSelectedBlockerTaskId(e.target.value)}
                  style={{ flex: 1, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                >
                  <option value="">Choose a task that must finish first</option>
                  {waitChoices.map((g) => (
                    <optgroup key={g.owner} label={g.owner}>
                      {g.tasks.map((t) => <option key={t.id} value={t.id}>{t.title} ({taskStatus(t.status).label})</option>)}
                    </optgroup>
                  ))}
                </select>
                <button
                  onClick={handleAddDependency}
                  disabled={addingDependency || !selectedBlockerTaskId}
                  className="btn btn-outline btn-sm"
                  style={{ gap: 4 }}
                >
                  {addingDependency ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  <span>Add</span>
                </button>
              </div>
              <p className="task-people-hint">Optional. Add a task only if this one cannot be finished before it. These are the unfinished tasks in {currentTask.projectName}.</p></>}
            </div>

            {/* =========================================================================
                TASK ATTACHMENTS SECTION (§Feature 6)
               ========================================================================= */}
            <div style={{ borderTop: '1px solid var(--atlas-grey)', paddingTop: 18, marginBottom: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Paperclip size={16} color="var(--atlas-navy)" />
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                    Files{taskFiles.length > 0 && ` · ${taskFiles.length}`}
                  </h3>
                </div>

                {rights.edit && <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <select
                    value={uploadFilePermissions}
                    onChange={(e) => setUploadFilePermissions(e.target.value as any)}
                    style={{ padding: '4px 6px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 11, background: 'var(--atlas-white)' }}
                    title="Who can open the file"
                  >
                    <option value="Internal">Whole team</option>
                    <option value="Confidential">Owner and leads only</option>
                    <option value="Public">Anyone</option>
                  </select>

                  <label className="btn btn-primary btn-sm" style={{ gap: 4, cursor: 'pointer', padding: '4px 8px', fontSize: 12 }}>
                    {uploadingTaskFile ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                    <span>{uploadingTaskFile ? 'Uploading…' : 'Add file'}</span>
                    <input
                      type="file"
                      onChange={handleUploadTaskFile}
                      disabled={uploadingTaskFile}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>}
              </div>

              {taskFileError && (
                <div style={{ padding: '8px 12px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12, marginBottom: 10 }}>
                  {taskFileError}
                </div>
              )}

              {taskFiles.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--atlas-text-muted)', padding: '6px 0' }}>
                  No files.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {taskFiles.map((f) => (
                    <div
                      key={f.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 12px',
                        border: '1px solid var(--atlas-grey)',
                        borderRadius: 6,
                        background: 'var(--atlas-bg)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span
                          onClick={() => setPreviewTaskFile(f)}
                          style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--atlas-navy)', cursor: 'pointer', textDecoration: 'underline' }}
                        >
                          {f.name}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>({f.size})</span>
                        <span className={`badge ${f.permissions === 'Confidential' ? 'badge-danger' : 'badge-navy'}`} style={{ fontSize: 10 }}>
                          {f.permissions === 'Confidential' && <Lock size={9} style={{ marginRight: 2 }} />}
                          {f.permissions}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                        <button
                          onClick={() => setPreviewTaskFile(f)}
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '3px 6px' }}
                          title="Preview"
                        >
                          <Eye size={12} />
                        </button>
                        <button
                          onClick={() => handleDownloadTaskFile(f)}
                          disabled={downloadingFileId === f.id}
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '3px 6px' }}
                          title="Download"
                        >
                          {downloadingFileId === f.id ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
                        </button>
                        {rights.edit && <button
                          onClick={() => handleDeleteTaskFile(f)}
                          disabled={deletingFileId === f.id}
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '3px 6px', color: 'var(--status-danger)' }}
                          title="Delete"
                        >
                          {deletingFileId === f.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                        </button>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Comments Feed */}
            <div style={{ borderTop: '1px solid var(--atlas-grey)', paddingTop: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <MessageSquare size={16} color="var(--atlas-navy)" />
                <h3 style={{ fontSize: 14, color: 'var(--atlas-navy)', fontWeight: 700 }}>
                  Comments{comments.length > 0 && ` · ${comments.length}`}
                </h3>
              </div>

              {commentError && <div style={{ color: 'var(--atlas-danger-strong)', fontSize: 12, marginBottom: 8 }}>{commentError}</div>}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
                {comments.length === 0 ? (
                  <div style={{ padding: '16px', background: 'var(--atlas-bg)', borderRadius: 6, fontSize: 12.5, color: 'var(--atlas-text-secondary)' }}>
                    No comments yet.
                  </div>
                ) : (
                  comments.map((comm) => (
                    <div
                      key={comm.id}
                      style={{
                        padding: '12px 14px',
                        borderRadius: 6,
                        background: 'var(--atlas-bg)',
                        border: '1px solid var(--atlas-grey)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                          {comm.authorName}
                        </span>
                        <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)' }}>
                          {new Date(comm.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--atlas-text-body)', lineHeight: 1.5 }}>
                        <MentionText text={comm.content} />
                      </div>
                    </div>
                  ))
                )}
              </div>

              {rights.comment && <form onSubmit={handleAddComment} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <MentionInput
                  value={newComment}
                  onChange={setNewComment}
                  onSubmit={() => handleAddComment()}
                  placeholder="Write a comment. Type @ to mention someone."
                  people={people.filter(p => !p.canAdd)}
                  disabled={sendingComment}
                  rows={2}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={sendingComment || !newComment.trim()} style={{ gap: 6 }}>
                    {sendingComment ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    <span>Comment</span>
                  </button>
                </div>
              </form>}
            </div>
          </div>
        </div>

        {/* Sidebar: Metadata & Real Activity History */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Metadata Card */}
          <div className="atlas-card" style={{ padding: 18 }}>
            <h3 style={{ fontSize: 12.5, color: 'var(--atlas-navy)', marginBottom: 12, fontWeight: 700 }}>
              Details
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13 }}>
              <div>
                <span style={{ color: 'var(--atlas-text-secondary)', display: 'block', fontSize: 11 }}>Owner</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  <UserAvatar name={currentTask.assigneeName} src={currentTask.assigneeAvatar} size={26} />
                  <span style={{ fontWeight: 600 }}>{currentTask.assigneeName}</span>
                </div>
              </div>

              <div>
                <span style={{ color: 'var(--atlas-text-secondary)', display: 'block', fontSize: 11 }}>Project</span>
                {currentTask.projectId ? <button type="button" className="project-link" onClick={() => navigate(`/project/${currentTask.projectId}`)}>{currentTask.projectName}</button> : <span style={{ fontWeight: 600 }}>None</span>}
              </div>

              <div>
                <span style={{ color: 'var(--atlas-text-secondary)', display: 'block', fontSize: 11 }}>Due</span>
                <span style={{ fontWeight: 600 }}>{formatShortDate(currentTask.dueDate)}</span>
              </div>

              <div>
                <span style={{ color: 'var(--atlas-text-secondary)', display: 'block', fontSize: 11 }}>Subtasks</span>
                <span style={{ fontWeight: 600 }}>{totalSubtasks ? `${completedSubtasks} of ${totalSubtasks} done` : 'None'}</span>
              </div>
            </div>
          </div>

          {/* Only the CEO and admins may read the history. */}
          {seesHistory && <div className="atlas-card" style={{ padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 14 }}>
              <History size={16} color="var(--atlas-navy)" />
              <h3 style={{ fontSize: 12.5, color: 'var(--atlas-navy)', fontWeight: 700 }}>
                History
              </h3>
            </div>

            {activities.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--atlas-text-muted)' }}>
                No changes yet.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: 380, overflowY: 'auto' }}>
                {activities.map((act) => (
                  <div key={act.id} style={{ borderLeft: '2px solid var(--atlas-yellow)', paddingLeft: 10, fontSize: 12 }}>
                    <div className="project-change"><strong>{act.actorName}</strong> {changeText({ action: act.action, details: act.details || {} })}</div>
                    <div style={{ fontSize: 10, color: 'var(--atlas-text-muted)', marginTop: 3 }}>
                      {new Date(act.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>}
        </div>
      </div>

      {/* File Preview Modal */}
      {previewTaskFile && (
        <FilePreviewModal
          file={previewTaskFile}
          onClose={() => setPreviewTaskFile(null)}
        />
      )}
    </div>
  );
};
