import React, { useState, useEffect, useCallback } from 'react';
import {
  Video,
  Calendar,
  Plus,
  ArrowLeft,
  Users,
  CheckCircle2,
  AlertCircle,
  Inbox,
  Loader2,
  Edit3,
  Save,
  X,
  Search,
  Trash2,
  CheckSquare,
  FileText,
  Check,
  Award,
  Paperclip,
  Upload,
  Download,
  Eye,
  Lock
} from 'lucide-react';
import { openSafeExternalUrl } from '../lib/urlSafety';
import { Meeting, Decision, Task, Project, FileItem } from '../data/atlasData';
import { formatDay, getLocalDateString, meetingTimeText } from '../lib/dateUtils';
import { meetingsService } from '../services/meetingsService';
import { filesService } from '../services/filesService';
import { FilePreviewModal } from '../components/FilePreviewModal';
import {
  googleIntegrationService
} from '../services/googleIntegrationService';
import { tasksService } from '../services/tasksService';
import { usePageLabel } from '../lib/pageLabel';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { projectsService } from '../services/projectsService';
import { MentionText } from '../components/MentionInput';
import { CountUp } from '../components/motion';
import { RecapPanel } from '../components/extensions/RecapPanel';

import {
  GoogleConnectionControl,
  GoogleUiState
} from './meetings/GoogleConnectionControl';

interface MeetingsScreenProps {
  meetingId?: string;
  subView?: 'calendar' | 'detail' | 'notes' | 'recording';
  subTab?: string;
  navigate: (path: string) => void;
  openCreate: () => void;
}

const GOOGLE_CALLBACK_MESSAGES: Record<string, { type: 'success' | 'error'; text: string }> = {
  connected: { type: 'success', text: 'Google Calendar connected successfully.' },
  denied: { type: 'error', text: 'Google authorization was cancelled.' },
  invalid_state: { type: 'error', text: 'Security validation failed. Please try connecting again.' },
  invalid_response: { type: 'error', text: 'Google returned an unexpected response. Please try again.' },
  no_refresh_token: { type: 'error', text: 'Google did not grant offline access. Remove “Atlas OS” from your Google Account permissions (myaccount.google.com/permissions), then reconnect.' },
  exchange_failed: { type: 'error', text: 'Could not complete sign-in with Google. Please try again.' },
  storage_error: { type: 'error', text: 'The connection was authorized but could not be saved. Please try again.' }
};

export const MeetingsScreen: React.FC<MeetingsScreenProps> = ({
  meetingId,
  navigate,
  openCreate
}) => {
  const { user } = useAuth();
  const [meetingsList, setMeetingsList] = useState<Meeting[]>([]);
  const [userProjects, setUserProjects] = useState<Project[]>([]);
  /** Meetings this person hosts or is invited to. The list can hold others they may only look at. */
  const [mineIds, setMineIds] = useState<Set<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const [activeTab, setActiveTab] = useState<'notes' | 'decisions' | 'actions' | 'participants' | 'attachments'>('notes');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Detail view state
  const [detailMeeting, setDetailMeeting] = useState<Meeting | null>(null);
  usePageLabel(detailMeeting?.title);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [participants, setParticipants] = useState<{ id: string; name: string; avatar: string }[]>([]);
  const [meetingDecisions, setMeetingDecisions] = useState<Decision[]>([]);
  const [meetingTasks, setMeetingTasks] = useState<Task[]>([]);
  const [partError, setPartError] = useState<string | null>(null);

  // Meeting edit header state
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editLink, setEditLink] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Notes state
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [editNotesSummary, setEditNotesSummary] = useState('');
  const [editNotesAgenda, setEditNotesAgenda] = useState<string[]>([]);
  const [newAgendaItem, setNewAgendaItem] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);

  // Decisions state
  const [showAddDecision, setShowAddDecision] = useState(false);
  const [decTitle, setDecTitle] = useState('');
  const [decContext, setDecContext] = useState('');
  const [decImpact, setDecImpact] = useState('');
  const [decNeedsYes, setDecNeedsYes] = useState(false);
  const [addingDecision, setAddingDecision] = useState(false);
  const [decError, setDecError] = useState<string | null>(null);
  const [editingDecisionId, setEditingDecisionId] = useState<string | null>(null);
  const [editDecTitle, setEditDecTitle] = useState('');
  const [editDecContext, setEditDecContext] = useState('');
  const [editDecImpact, setEditDecImpact] = useState('');
  const [savingDecision, setSavingDecision] = useState(false);

  // Action Items state
  const [showAddAction, setShowAddAction] = useState(false);
  const [newActionTitle, setNewActionTitle] = useState('');
  const [newActionAssignee, setNewActionAssignee] = useState('');
  const [newActionDue, setNewActionDue] = useState('');
  const [newActionProject, setNewActionProject] = useState('');
  const [newActionPriority, setNewActionPriority] = useState<Task['priority']>('medium');
  const [addingAction, setAddingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [togglingTaskId, setTogglingTaskId] = useState<string | null>(null);

  // Participant search & add
  const [participantQuery, setParticipantQuery] = useState('');
  const [participantResults, setParticipantResults] = useState<{ id: string; name: string; avatar: string; email: string }[]>([]);
  const [addingPart, setAddingPart] = useState(false);

  // Google Calendar connection state
  const [googleConn, setGoogleConn] = useState<GoogleUiState>({ kind: 'loading' });
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleNotice, setGoogleNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const googleResult = params.get('google');
    if (googleResult) {
      return GOOGLE_CALLBACK_MESSAGES[googleResult] ?? {
        type: 'error',
        text: 'Unknown Google connection result.'
      };
    }
    return null;
  });
  const [googleSyncing, setGoogleSyncing] = useState(false);
  const [googleSyncMsg, setGoogleSyncMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Meeting Attachments state
  const [meetingFiles, setMeetingFiles] = useState<FileItem[]>([]);
  const [uploadingMeetingFile, setUploadingMeetingFile] = useState(false);
  const [meetingFileError, setMeetingFileError] = useState<string | null>(null);
  const [previewMeetingFile, setPreviewMeetingFile] = useState<FileItem | null>(null);
  const [downloadingFileId, setDownloadingFileId] = useState<string | null>(null);
  const [deletingFileId, setDeletingFileId] = useState<string | null>(null);
  const [uploadFilePermissions, setUploadFilePermissions] = useState<'Internal' | 'Confidential' | 'Public'>('Internal');

  const canCreateMeeting = accessControlService.canCreateMeeting(user, userProjects.length);

  const refreshGoogleStatus = async () => {
    try {
      const s = await googleIntegrationService.getGoogleConnectionStatus();
      setGoogleConn({ kind: s.state, email: s.googleEmail });
    } catch {
      setGoogleConn({ kind: 'not_connected' });
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('google')) {
      params.delete('google');
      const qs = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    }
    void refreshGoogleStatus();
  }, []);

  const handleConnectGoogle = async () => {
    if (googleBusy) return;
    setGoogleBusy(true);
    try {
      const { authUrl } = await googleIntegrationService.connectGoogle();
      window.location.href = authUrl;
    } catch (e: any) {
      setGoogleNotice({
        type: 'error',
        text: e?.code === 'NOT_CONFIGURED'
          ? 'Google integration is not configured on the server yet.'
          : e?.message || 'Could not start Google connection.'
      });
      await refreshGoogleStatus();
      setGoogleBusy(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    if (googleBusy) return;
    if (!confirm('Disconnect your Google Calendar? Existing meetings will keep their current links.')) return;
    setGoogleBusy(true);
    try {
      await googleIntegrationService.disconnectGoogle();
      setGoogleNotice({ type: 'success', text: 'Google Calendar disconnected.' });
      setGoogleConn({ kind: 'not_connected' });
    } catch (e: any) {
      setGoogleNotice({ type: 'error', text: e?.message || 'Could not disconnect Google Calendar.' });
    } finally {
      setGoogleBusy(false);
    }
  };

  const loadListData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mList, pList] = await Promise.all([
        meetingsService.getMeetings(),
        projectsService.getUserProjects(user?.id, user?.role)
      ]);
      setMineIds(user?.id ? await meetingsService.getMyMeetingIds(user.id, mList || []) : new Set());
      setMeetingsList(mList || []);
      setUserProjects(pList || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load meetings');
    } finally {
      setLoading(false);
    }
  }, [user]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const [m, parts, decs, acts, files] = await Promise.all([
        meetingsService.getMeetingById(id),
        meetingsService.getParticipants(id).catch(() => []),
        meetingsService.getDecisionsByMeeting(id).catch(() => []),
        tasksService.getTasksByMeeting(id).catch(() => []),
        filesService.getMeetingFiles(id).catch(() => [] as FileItem[])
      ]);

      if (!m) {
        setDetailError('Meeting not found or not accessible');
        setDetailMeeting(null);
      } else {
        setDetailMeeting(m);
        setEditTitle(m.title);
        setEditDate(m.date);
        setEditTime(m.startsAt ? new Date(m.startsAt).toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) : '10:00');
        setEditLink(m.meetingLink || '');
        setEditNotesSummary(m.summary || '');
        setEditNotesAgenda(m.agenda || []);
        setParticipants(parts);
        setMeetingDecisions(decs);
        setMeetingTasks(acts);
        setMeetingFiles(files || []);
      }
    } catch (e: any) {
      setDetailError(e?.message || 'Failed to load meeting');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    loadListData();
    const handler = () => {
      loadListData();
      if (meetingId) loadDetail(meetingId);
    };
    window.addEventListener('atlas:refresh-data', handler);
    return () => window.removeEventListener('atlas:refresh-data', handler);
  }, [loadListData, loadDetail, meetingId]);

  useEffect(() => {
    if (meetingId) {
      loadDetail(meetingId);
    } else {
      setDetailMeeting(null);
      setDetailError(null);
    }
  }, [meetingId, loadDetail]);

  // Meeting Header Update
  const handleUpdate = async () => {
    if (!detailMeeting) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await meetingsService.updateMeeting(detailMeeting.id, {
        title: editTitle.trim() || detailMeeting.title,
        date: editDate || detailMeeting.date,
        time: editTime ? meetingTimeText(editTime) : detailMeeting.time,
        meetingLink: editLink || null
      });
      setDetailMeeting(updated);
      setIsEditing(false);
      await loadListData();
    } catch (e: any) {
      setSaveError(e?.message || 'Failed to update meeting');
    } finally {
      setSaving(false);
    }
  };

  // Notes & Agenda Save
  const handleSaveNotes = async () => {
    if (!detailMeeting) return;
    setSavingNotes(true);
    setNotesError(null);
    try {
      const updated = await meetingsService.updateMeeting(detailMeeting.id, {
        summary: editNotesSummary,
        agenda: editNotesAgenda
      });
      setDetailMeeting(updated);
      setIsEditingNotes(false);
    } catch (e: any) {
      setNotesError(e?.message || 'Failed to save notes.');
    } finally {
      setSavingNotes(false);
    }
  };

  // Decisions CRUD
  const handleAddDecision = async () => {
    if (!detailMeeting || !decTitle.trim() || addingDecision) return;
    setAddingDecision(true);
    setDecError(null);
    try {
      const created = await meetingsService.formalizeDecision({
        title: decTitle.trim(),
        context: decContext.trim(),
        impact: decImpact.trim(),
        status: decNeedsYes ? 'proposed' : 'formalized',
        meetingId: detailMeeting.id,
        projectId: detailMeeting.projectId || undefined
      });
      setMeetingDecisions(await meetingsService.getDecisionsByMeeting(detailMeeting.id).catch(() => [created]));
      setDecTitle('');
      setDecContext('');
      setDecImpact('');
      setDecNeedsYes(false);
      setShowAddDecision(false);
    } catch (e: any) {
      setDecError(e?.message || 'Failed to formalize decision.');
    } finally {
      setAddingDecision(false);
    }
  };

  const handleUpdateDecision = async (decisionId: string) => {
    if (!editDecTitle.trim() || savingDecision) return;
    setSavingDecision(true);
    try {
      await meetingsService.updateDecision(decisionId, {
        title: editDecTitle.trim(),
        context: editDecContext.trim(),
        impact: editDecImpact.trim()
      });
      setMeetingDecisions(prev => prev.map(d => d.id === decisionId ? {
        ...d,
        title: editDecTitle.trim(),
        context: editDecContext.trim(),
        impact: editDecImpact.trim()
      } : d));
      setEditingDecisionId(null);
    } catch (e: any) {
      alert(e?.message || 'Failed to update decision.');
    } finally {
      setSavingDecision(false);
    }
  };

  const handleDeleteDecision = async (decisionId: string) => {
    if (!confirm('Are you sure you want to remove this formalized decision?')) return;
    try {
      await meetingsService.deleteDecision(decisionId);
      setMeetingDecisions(prev => prev.filter(d => d.id !== decisionId));
    } catch (e: any) {
      alert(e?.message || 'Failed to delete decision.');
    }
  };

  // Action Items CRUD
  const handleAddActionItem = async () => {
    if (!detailMeeting || !newActionTitle.trim() || addingAction) return;
    setAddingAction(true);
    setActionError(null);
    try {
      const created = await tasksService.createTask({
        title: newActionTitle.trim(),
        projectId: detailMeeting.projectId || newActionProject || undefined,
        meetingId: detailMeeting.id,
        assigneeId: newActionAssignee || user?.id || undefined,
        dueDate: newActionDue || undefined,
        priority: newActionPriority,
        status: 'todo'
      });
      setMeetingTasks(prev => [created, ...prev]);
      setNewActionTitle('');
      setNewActionAssignee('');
      setNewActionDue('');
      setNewActionPriority('medium');
      setShowAddAction(false);
    } catch (e: any) {
      setActionError(e?.message || 'Failed to create action item.');
    } finally {
      setAddingAction(false);
    }
  };

  const handleToggleTaskStatus = async (task: Task) => {
    const nextStatus: Task['status'] = task.status === 'completed' ? 'todo' : 'completed';
    setTogglingTaskId(task.id);
    try {
      await tasksService.updateTaskStatus(task.id, nextStatus);
      setMeetingTasks(prev => prev.map(t => t.id === task.id ? { ...t, status: nextStatus } : t));
    } catch (e: any) {
      alert(e?.message || 'Failed to update action item status.');
    } finally {
      setTogglingTaskId(null);
    }
  };

  const handleDeleteActionItem = async (taskId: string) => {
    if (!confirm('Delete this action item?')) return;
    try {
      await tasksService.deleteTask(taskId);
      setMeetingTasks(prev => prev.filter(t => t.id !== taskId));
    } catch (e: any) {
      alert(e?.message || 'Failed to delete action item.');
    }
  };

  // Participants
  const handleAddParticipant = async (userId: string) => {
    if (!detailMeeting) return;
    setAddingPart(true);
    try {
      await meetingsService.addParticipant(detailMeeting.id, userId);
      setParticipantQuery('');
      setParticipantResults([]);
      const parts = await meetingsService.getParticipants(detailMeeting.id);
      setParticipants(parts);
    } catch (e: any) {
      setPartError(e?.message || 'Failed to add participant');
    } finally {
      setAddingPart(false);
    }
  };

  const handleRemoveParticipant = async (userId: string) => {
    if (!detailMeeting) return;
    if (!confirm('Remove this participant?')) return;
    try {
      await meetingsService.removeParticipant(detailMeeting.id, userId);
      const parts = await meetingsService.getParticipants(detailMeeting.id);
      setParticipants(parts);
    } catch (e: any) {
      setPartError(e?.message || 'Failed to remove participant');
    }
  };

  const handleParticipantSearch = async (q: string) => {
    setParticipantQuery(q);
    if (q.length < 2) { setParticipantResults([]); return; }
    try {
      const res = await projectsService.searchEmployees(q);
      setParticipantResults(res);
    } catch { setParticipantResults([]); }
  };

  // Meeting Attachments CRUD
  const handleUploadMeetingFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !detailMeeting) return;
    e.target.value = '';

    setUploadingMeetingFile(true);
    setMeetingFileError(null);
    const res = await filesService.uploadFile(
      file,
      'Meetings',
      uploadFilePermissions,
      detailMeeting.projectId || undefined,
      detailMeeting.id
    );
    setUploadingMeetingFile(false);

    if (res.error) {
      setMeetingFileError(res.error);
    } else {
      const refreshed = await filesService.getMeetingFiles(detailMeeting.id);
      setMeetingFiles(refreshed);
    }
  };

  const handleDownloadMeetingFile = async (f: FileItem) => {
    setDownloadingFileId(f.id);
    const res = await filesService.downloadFile(f.id);
    setDownloadingFileId(null);
    if (res.error) {
      setMeetingFileError(res.error);
    } else if (res.url) {
      if (!openSafeExternalUrl(res.downloadUrl)) {
        setMeetingFileError('Blocked unsafe attachment URL protocol.');
      }
    }
  };

  const handleDeleteMeetingFile = async (f: FileItem) => {
    if (!confirm(`Delete "${f.name}" from meeting attachments?`)) return;
    setDeletingFileId(f.id);
    const res = await filesService.deleteFile(f.id);
    setDeletingFileId(null);
    if (res.error) {
      setMeetingFileError(res.error);
    } else if (detailMeeting) {
      const refreshed = await filesService.getMeetingFiles(detailMeeting.id);
      setMeetingFiles(refreshed);
    }
  };

  // Google Calendar / Meet sync
  const handleGoogleSync = async () => {
    if (!detailMeeting || googleSyncing) return;
    setGoogleSyncing(true);
    setGoogleSyncMsg(null);
    try {
      const res = await googleIntegrationService.syncMeetingToGoogle(detailMeeting.id);
      setDetailMeeting((prev) => prev ? {
        ...prev,
        meetingLink: res.googleMeetLink || prev.meetingLink,
        integrationStatus: 'synced'
      } : prev);
      if (res.googleMeetLink) setEditLink(res.googleMeetLink);
      setGoogleSyncMsg({
        type: 'success',
        text: res.googleMeetLink
          ? 'Google Calendar event and Meet conference synchronized.'
          : 'Google Calendar event saved.'
      });
      await loadListData();
    } catch (e: any) {
      setDetailMeeting((prev) => prev ? { ...prev, integrationStatus: 'failed' } : prev);
      let text = e?.message || 'Google sync failed.';
      if (e?.code === 'NOT_CONFIGURED') text = 'Google integration is not configured on the server yet.';
      else if (e?.code === 'GOOGLE_CONNECTION_FAILED') text = 'Connect your Google Calendar first using the button at the top.';
      else if (e?.code === 'FORBIDDEN') text = 'Only the meeting host, managers, or admins can sync this meeting.';
      setGoogleSyncMsg({ type: 'error', text });
    } finally {
      setGoogleSyncing(false);
    }
  };

  // Directory view
  if (!meetingId) {
    const todayIso = getLocalDateString();
    const parseMeetingDate = (m: Meeting) => {
      const d = /^\d{4}-\d{2}-\d{2}$/.test(m.date) ? new Date(`${m.date}T00:00:00`) : new Date(m.date);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const others = meetingsList.filter((m) => !mineIds.has(m.id)).length;
    const sorted = meetingsList.filter((m) => showAll || mineIds.has(m.id)).sort((a, b) => (a.startsAt || a.date).localeCompare(b.startsAt || b.date));
    const upcoming = sorted.filter((m) => m.status !== 'completed');
    const past = sorted.filter((m) => m.status === 'completed').reverse();
    const todayCount = upcoming.filter((m) => m.date === todayIso).length;
    const nextMeeting = upcoming.find((m) => mineIds.has(m.id));
    const groups: { label: string; items: Meeting[] }[] = [];
    upcoming.forEach((m) => {
      const d = parseMeetingDate(m);
      const label = m.date === todayIso ? 'Today' : d ? d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }) : m.date;
      const g = groups.find((x) => x.label === label);
      if (g) g.items.push(m);
      else groups.push({ label, items: [m] });
    });

    const meetingRow = (m: Meeting) => {
      const d = parseMeetingDate(m);
      return (
        <div
          key={m.id}
          role="button"
          tabIndex={0}
          className="list-row"
          onClick={() => navigate(`/meeting/${m.id}`)}
          onKeyDown={(e) => {
            if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              navigate(`/meeting/${m.id}`);
            }
          }}
          aria-label={`Open ${m.title}`}
          style={{ padding: '0.8rem 0.9rem' }}
        >
          <span className="date-chip">
            <span className="date-chip-month" style={{ display: 'block' }}>{d ? d.toLocaleDateString('en-IN', { month: 'short' }) : '—'}</span>
            <span className="date-chip-day tabular-nums" style={{ display: 'block' }}>{d ? d.getDate() : '?'}</span>
          </span>
          <span className="list-row-main">
            <span className="list-row-title" style={{ display: 'block' }}>{m.title}</span>
            <span className="list-row-meta" style={{ display: 'block' }}>
              {m.time} · {m.duration}{m.projectName ? ` · ${m.projectName}` : ''}{m.leadName ? ` · ${m.leadName}` : ''}
            </span>
          </span>
          {m.meetingLink && m.status !== 'completed' && mineIds.has(m.id) ? (
            <a
              href={m.meetingLink}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="btn btn-primary btn-sm"
              style={{ textDecoration: 'none' }}
            >
              <Video size={13} /> Join
            </a>
          ) : (
            <span className={`badge ${m.status === 'completed' ? (m.summary ? 'badge-success' : 'badge-yellow') : 'badge-navy'}`}>
              {m.status === 'completed' ? (m.summary ? 'Notes in' : 'Notes due') : !mineIds.has(m.id) ? 'Not invited' : 'No link'}
            </span>
          )}
        </div>
      );
    };

    return (
      <div>
        <section className="hero-band">
          <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
            <div style={{ flex: '1 1 360px' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span className="badge badge-yellow">Meetings</span>
                <span className="badge">All times IST</span>
              </div>
              <h1 className="hero-title">Meetings that <em>matter</em></h1>
              <p className="hero-subtitle">Agenda, Google Meet link, notes, decisions and follow-ups — kept together for every meeting.</p>
              <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap', alignItems: 'center' }}>
                {canCreateMeeting && (
                  <button type="button" className="btn btn-primary" onClick={openCreate}><Plus size={15} /> Schedule meeting</button>
                )}
                <GoogleConnectionControl conn={googleConn} busy={googleBusy} onConnect={handleConnectGoogle} onDisconnect={handleDisconnectGoogle} />
              </div>
            </div>
            <div className="hero-stats">
              <div className="hero-stat" style={{ gridColumn: '1 / -1' }}>
                <div className="hero-stat-label"><Calendar size={12} /> Up next</div>
                {nextMeeting ? (
                  <>
                    <div style={{ fontSize: '1.05rem', fontWeight: 600, marginTop: 4, letterSpacing: '-0.01em' }}>{nextMeeting.title}</div>
                    <div className="hero-stat-meta">
                      {nextMeeting.date === todayIso ? 'Today' : parseMeetingDate(nextMeeting)?.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })} · {nextMeeting.time}
                    </div>
                  </>
                ) : (
                  <div className="hero-stat-meta" style={{ marginTop: 4 }}>Nothing scheduled</div>
                )}
              </div>
              <div className="hero-stat">
                <div className="hero-stat-label"><Video size={12} /> Today</div>
                <div className="hero-stat-value"><CountUp value={todayCount} /></div>
                <div className="hero-stat-meta">{upcoming.length} upcoming</div>
              </div>
              <div className="hero-stat">
                <div className="hero-stat-label"><FileText size={12} /> Held</div>
                <div className="hero-stat-value"><CountUp value={past.length} /></div>
                <div className="hero-stat-meta">{past.filter((m) => !m.summary).length} without notes</div>
              </div>
            </div>
          </div>
        </section>

        <div className="page-container">
          {googleNotice && (
            <div role="status" className={`list-row ${googleNotice.type === 'error' ? 'tone-danger' : ''}`} style={{ marginBottom: 14 }}>
              <span className={`tone-icon ${googleNotice.type === 'success' ? 'teal' : 'danger'}`}>
                {googleNotice.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              </span>
              <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{googleNotice.text}</span></span>
              <button type="button" className="icon-btn" onClick={() => setGoogleNotice(null)} aria-label="Dismiss"><X size={14} /></button>
            </div>
          )}

          {error && (
            <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
              <span className="tone-icon danger"><AlertCircle size={15} /></span>
              <span className="list-row-main"><span className="list-row-title">{error}</span></span>
              <button type="button" className="btn btn-outline btn-sm" onClick={loadListData}>Retry</button>
            </div>
          )}

          {loading ? (
            <div className="stack">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 66, borderRadius: 'var(--radius-md)' }} />)}</div>
          ) : meetingsList.length === 0 || (sorted.length === 0 && !others) ? (
            <div className="empty-state">
              <Inbox size={28} />
              <h3 style={{ fontSize: '1rem', margin: '10px 0 4px' }}>No meetings yet</h3>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginBottom: 14 }}>
                {canCreateMeeting ? 'Schedule your team’s first sync.' : 'Meetings you’re invited to will show up here.'}
              </p>
              {canCreateMeeting && <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><Plus size={14} /> Schedule meeting</button>}
            </div>
          ) : (
            <>
            {others > 0 && (
              <div className="seg" role="group" aria-label="Which meetings" style={{ marginBottom: 14 }}>
                <button type="button" aria-pressed={!showAll} onClick={() => setShowAll(false)}>My meetings ({mineIds.size})</button>
                <button type="button" aria-pressed={showAll} onClick={() => setShowAll(true)}>All I can see ({meetingsList.length})</button>
              </div>
            )}
            <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 460px), 1fr))' }}>
              <div>
                <div className="section-heading"><div><h2>Upcoming</h2><p>{upcoming.length} scheduled</p></div></div>
                {groups.length === 0 ? (
                  <div className="empty-state">Nothing coming up.</div>
                ) : (
                  groups.map((g) => (
                    <div key={g.label} style={{ marginBottom: 14 }}>
                      <div className="eyebrow" style={{ marginBottom: 8 }}>
                        {g.label === 'Today' && <span className="live-dot" />} {g.label}
                      </div>
                      <div className="stack">{g.items.map(meetingRow)}</div>
                    </div>
                  ))
                )}
              </div>
              <div>
                <div className="section-heading"><div><h2>Recently held</h2><p>Notes and decisions from past meetings</p></div></div>
                {past.length === 0 ? <div className="empty-state">No past meetings yet.</div> : <div className="stack">{past.slice(0, 8).map(meetingRow)}</div>}
              </div>
            </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // Detail view
  if (detailLoading) {
    return (
      <div className="page-container">
        <div className="skeleton" style={{ height: 200, borderRadius: 'var(--radius-xl)', marginBottom: 16 }} />
        <div className="skeleton" style={{ height: 300, borderRadius: 'var(--radius-xl)' }} />
      </div>
    );
  }

  if (detailError || !detailMeeting) {
    return (
      <div className="page-container">
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')} style={{ marginBottom: 16, gap: 6 }}>
          <ArrowLeft size={14} />
          <span>Back to Meetings</span>
        </button>
        <div className="atlas-card" style={{ padding: 40, textAlign: 'center', border: detailError ? '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)' : undefined, background: detailError ? 'color-mix(in oklab, var(--status-danger) 4%, transparent)' : undefined }}>
          <AlertCircle size={32} style={{ margin: '0 auto 12px', color: detailError ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-muted)' }} />
          <h3 style={{ fontSize: 16, color: detailError ? 'var(--atlas-danger-strong)' : 'var(--atlas-navy)', marginBottom: 4 }}>{detailError ? 'Failed to load meeting' : 'Meeting Not Found'}</h3>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>{detailError || 'This meeting does not exist or you do not have permission to view it.'}</p>
          <button className="btn btn-primary btn-sm" onClick={() => detailError ? loadDetail(meetingId!) : navigate('/meetings')}>{detailError ? 'Retry' : 'Back to Meetings'}</button>
        </div>
      </div>
    );
  }

  const currentMeeting = detailMeeting;

  // Permissions
  const canManageMeeting = !!user && (accessControlService.isAdminOrLead(user.role) || currentMeeting.leadId === user.id);
  const canManageDecisions = accessControlService.canManageDecisions(user);
  const canManageNotes = accessControlService.canManageNotes(user, currentMeeting.leadId);
  const canManageActionItems = accessControlService.canManageActionItems(user, currentMeeting.leadId);

  const isGoogleMeetSource = currentMeeting.integrationStatus === 'synced' &&
    !!currentMeeting.meetingLink && currentMeeting.meetingLink.includes('meet.google.com');

  const MEETING_TABS: { id: typeof activeTab; label: string; icon: React.ComponentType<{ size?: number }>; count?: number }[] = [
    { id: 'notes', label: 'Notes & agenda', icon: FileText },
    { id: 'decisions', label: 'Decisions', icon: Award, count: meetingDecisions.length },
    { id: 'actions', label: 'Action items', icon: CheckSquare, count: meetingTasks.length },
    { id: 'participants', label: 'People', icon: Users, count: participants.length },
    { id: 'attachments', label: 'Files', icon: Paperclip, count: meetingFiles.length },
  ];
  const detailDate = /^\d{4}-\d{2}-\d{2}$/.test(currentMeeting.date) ? new Date(`${currentMeeting.date}T00:00:00`) : null;
  const heroBtn: React.CSSProperties = {};

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')} style={{ marginLeft: -8, marginBottom: 8, color: 'rgba(255,255,255,0.7)' }}>
            <ArrowLeft size={14} /> All meetings
          </button>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 420px', minWidth: 0 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {currentMeeting.projectName && <span className="badge badge-yellow">{currentMeeting.projectName}</span>}
                <span className="badge">{currentMeeting.status === 'completed' ? 'Held' : currentMeeting.status === 'live' ? 'On now' : 'Coming up'}</span>
                {currentMeeting.integrationStatus === 'synced' && <span className="badge badge-success">Google synced</span>}
                {currentMeeting.integrationStatus === 'pending' && <span className="badge badge-yellow">Google sync pending</span>}
                {currentMeeting.integrationStatus === 'failed' && <span className="badge badge-danger">Google sync failed</span>}
              </div>

              {isEditing ? (
                <div style={{ display: 'grid', gap: 10, marginTop: 14, maxWidth: 560 }}>
                  {saveError && (
                    <div role="alert" className="list-row tone-danger"><span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{saveError}</span></span></div>
                  )}
                  <input type="text" className="atlas-input" aria-label="Meeting title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Title" />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <input type="date" className="atlas-input" aria-label="Meeting date" value={editDate} onChange={(e) => setEditDate(e.target.value)} />
                    <input type="time" className="atlas-input" aria-label="Meeting time, IST" value={editTime} onChange={(e) => setEditTime(e.target.value)} />
                  </div>
                  <input type="url" className="atlas-input" aria-label="Meeting link" value={editLink} onChange={(e) => setEditLink(e.target.value)} placeholder="https://meet.google.com/…" />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={handleUpdate} disabled={saving}>
                      {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setIsEditing(false)} disabled={saving}>Cancel</button>
                  </div>
                </div>
              ) : (
                <>
                  <h1 className="hero-title">{currentMeeting.title}</h1>
                  <div style={{ display: 'flex', gap: 18, marginTop: 12, flexWrap: 'wrap', fontSize: '0.84rem', color: 'rgba(255,255,255,0.72)' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Calendar size={14} /> {detailDate ? detailDate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }) : currentMeeting.date}
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Video size={14} /> {currentMeeting.time} · {currentMeeting.duration}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Users size={14} /> Hosted by {currentMeeting.leadName || 'no one yet'}</span>
                  </div>
                </>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {currentMeeting.status === 'completed' ? null : currentMeeting.meetingLink ? (
                <a href={currentMeeting.meetingLink} target="_blank" rel="noreferrer" className="btn btn-primary btn-lg" style={{ textDecoration: 'none' }}>
                  <Video size={16} /> {isGoogleMeetSource ? 'Join Google Meet' : 'Join call'}
                </a>
              ) : (
                <span className="badge">No call link yet</span>
              )}
              {canManageMeeting && currentMeeting.status !== 'completed' && (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={handleGoogleSync}
                  disabled={googleSyncing}
                  title={currentMeeting.integrationStatus === 'synced' ? 'Push title, time and attendee changes to Google Calendar' : 'Create a Google Calendar event with a Meet link'}
                  style={heroBtn}
                >
                  {googleSyncing ? <Loader2 size={14} className="animate-spin" /> : <Calendar size={14} />}
                  {googleSyncing
                    ? 'Syncing…'
                    : currentMeeting.integrationStatus === 'synced'
                      ? 'Re-sync'
                      : currentMeeting.integrationStatus === 'failed'
                        ? 'Retry sync'
                        : 'Add to Google'}
                </button>
              )}
              {canManageMeeting && (
                <>
                  <button type="button" className="btn btn-outline" onClick={() => setIsEditing(!isEditing)} aria-label={isEditing ? 'Cancel editing' : 'Edit meeting'}>
                    {isEditing ? <X size={14} /> : <Edit3 size={14} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    aria-label="Delete meeting"
                    title="Delete meeting"
                    disabled={deleting}
                    onClick={async () => {
                      if (!confirm('Delete this meeting? Linked action items and records will be detached.')) return;
                      setDeleting(true);
                      try {
                        await meetingsService.deleteMeeting(currentMeeting.id);
                        navigate('/meetings');
                      } catch (e: any) {
                        setGoogleSyncMsg({ type: 'error', text: e?.message || 'Failed to delete meeting.' });
                      } finally {
                        setDeleting(false);
                      }
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="page-container">
      {googleSyncMsg && (
        <div role="status" className={`list-row ${googleSyncMsg.type === 'error' ? 'tone-danger' : ''}`} style={{ marginBottom: 14 }}>
          <span className={`tone-icon ${googleSyncMsg.type === 'success' ? 'teal' : 'danger'}`}>
            {googleSyncMsg.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
          </span>
          <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{googleSyncMsg.text}</span></span>
          <button type="button" className="icon-btn" onClick={() => setGoogleSyncMsg(null)} aria-label="Dismiss"><X size={13} /></button>
        </div>
      )}

      <RecapPanel meetingLink={currentMeeting.meetingLink} status={currentMeeting.status} navigate={navigate} canManage={user?.role === 'super_admin' || user?.role === 'admin'} />

      <div className="seg" role="tablist" aria-label="Meeting sections" style={{ marginBottom: '1.1rem', flexWrap: 'wrap' }}>
        {MEETING_TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button key={tab.id} type="button" role="tab" aria-selected={activeTab === tab.id} onClick={() => setActiveTab(tab.id)}>
              <Icon size={14} />
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className="tabular-nums" style={{ fontSize: '0.68rem', padding: '0 6px', borderRadius: 99, background: 'var(--surface-sunken)', color: 'var(--text-muted)' }}>{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: NOTES & AGENDA */}
      {activeTab === 'notes' && (
        <div className="atlas-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileText size={18} />
                <span>Notes and agenda</span>
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: 0 }}>
                What will be discussed, and what was said.
              </p>
            </div>
            {canManageNotes && !isEditingNotes && (
              <button className="btn btn-outline btn-sm" onClick={() => setIsEditingNotes(true)} style={{ gap: 6 }}>
                <Edit3 size={14} />
                <span>Edit Notes</span>
              </button>
            )}
          </div>

          {notesError && (
            <div style={{ padding: '8px 12px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 16 }}>
              {notesError}
            </div>
          )}

          {isEditingNotes ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 6 }}>
                  Session Summary & Discussion Notes
                </label>
                <textarea
                  rows={6}
                  value={editNotesSummary}
                  onChange={(e) => setEditNotesSummary(e.target.value)}
                  placeholder="Record summary of discussion, decisions rationale, or session takeaways…"
                  style={{ width: '100%', padding: '10px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13.5, resize: 'vertical', lineHeight: 1.5 }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 6 }}>
                  Agenda & Topic Points
                </label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                  {editNotesAgenda.map((item, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <span style={{ fontSize: 12, color: 'var(--atlas-text-muted)', width: 20 }}>{idx + 1}.</span>
                      <input
                        type="text"
                        value={item}
                        onChange={(e) => {
                          const updated = [...editNotesAgenda];
                          updated[idx] = e.target.value;
                          setEditNotesAgenda(updated);
                        }}
                        placeholder="Agenda item…"
                        style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                      />
                      <button
                        type="button"
                        onClick={() => setEditNotesAgenda(editNotesAgenda.filter((_, i) => i !== idx))}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--status-danger)', padding: 4 }}
                        title="Remove agenda point"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    value={newAgendaItem}
                    onChange={(e) => setNewAgendaItem(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newAgendaItem.trim()) {
                        e.preventDefault();
                        setEditNotesAgenda([...editNotesAgenda, newAgendaItem.trim()]);
                        setNewAgendaItem('');
                      }
                    }}
                    placeholder="Add agenda topic… (Press Enter)"
                    style={{ flex: 1, padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                  />
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      if (newAgendaItem.trim()) {
                        setEditNotesAgenda([...editNotesAgenda, newAgendaItem.trim()]);
                        setNewAgendaItem('');
                      }
                    }}
                    disabled={!newAgendaItem.trim()}
                    style={{ gap: 4 }}
                  >
                    <Plus size={13} />
                    <span>Add Item</span>
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 12, borderTop: '1px solid var(--atlas-grey-light)' }}>
                <button className="btn btn-outline btn-sm" onClick={() => setIsEditingNotes(false)} disabled={savingNotes}>
                  Cancel
                </button>
                <button className="btn btn-primary btn-sm" onClick={handleSaveNotes} disabled={savingNotes} style={{ gap: 6 }}>
                  {savingNotes ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  <span>Save Notes</span>
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              <div>
                <h4 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--atlas-text-secondary)', marginBottom: 8 }}>
                  Summary Notes
                </h4>
                {currentMeeting.summary ? (
                  <div style={{ fontSize: 14, color: 'var(--atlas-text-body)', lineHeight: 1.65, whiteSpace: 'pre-wrap', background: 'var(--atlas-bg)', padding: '14px 16px', borderRadius: 8, border: '1px solid var(--atlas-grey)' }}>
                    <MentionText text={currentMeeting.summary} />
                  </div>
                ) : (
                  <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)', fontStyle: 'italic' }}>
                    No session notes recorded yet. {canManageNotes ? 'Click “Edit Notes” to add notes.' : ''}
                  </p>
                )}
              </div>

              <div>
                <h4 style={{ fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--atlas-text-secondary)', marginBottom: 8 }}>
                  Agenda Topics
                </h4>
                {currentMeeting.agenda && currentMeeting.agenda.length > 0 ? (
                  <ul style={{ paddingLeft: 20, margin: 0, fontSize: 13.5, color: 'var(--atlas-text-body)', lineHeight: 1.6 }}>
                    {currentMeeting.agenda.map((item, idx) => (
                      <li key={idx} style={{ marginBottom: 6 }}>
                        <MentionText text={item} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)', fontStyle: 'italic' }}>
                    No agenda topics recorded.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DECISIONS */}
      {activeTab === 'decisions' && (
        <div className="atlas-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Award size={18} />
                <span>Decisions</span>
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: 0 }}>
                What was agreed here, and what still needs a yes from leadership.
              </p>
            </div>
            {canManageDecisions && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setShowAddDecision(!showAddDecision)}
                style={{ gap: 6 }}
              >
                {showAddDecision ? <X size={14} /> : <Plus size={14} />}
                <span>{showAddDecision ? 'Cancel' : 'Add decision'}</span>
              </button>
            )}
          </div>

          {decError && (
            <div style={{ padding: '8px 12px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 16 }}>
              {decError}
            </div>
          )}

          {showAddDecision && (
            <div style={{ padding: 16, border: '1px solid var(--atlas-yellow)', borderRadius: 8, background: 'color-mix(in oklab, var(--accent-gold-bright) 4%, transparent)', marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)' }}>New decision</div>
              <input
                type="text"
                placeholder="What was decided? *"
                value={decTitle}
                onChange={(e) => setDecTitle(e.target.value)}
                style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, fontWeight: 600 }}
              />
              <textarea
                rows={2}
                placeholder="Why?"
                value={decContext}
                onChange={(e) => setDecContext(e.target.value)}
                style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical' }}
              />
              <textarea
                rows={2}
                placeholder="What changes because of it?"
                value={decImpact}
                onChange={(e) => setDecImpact(e.target.value)}
                style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical' }}
              />
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                <input type="checkbox" checked={decNeedsYes} onChange={(e) => setDecNeedsYes(e.target.checked)} /> Leadership still has to agree. It waits in their command centre.
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button className="btn btn-outline btn-sm" onClick={() => setShowAddDecision(false)} disabled={addingDecision}>
                  Cancel
                </button>
                <button className="btn btn-primary btn-sm" onClick={handleAddDecision} disabled={addingDecision || !decTitle.trim()} style={{ gap: 6 }}>
                  {addingDecision ? <Loader2 size={13} className="animate-spin" /> : <Award size={13} />}
                  <span>Save decision</span>
                </button>
              </div>
            </div>
          )}

          {meetingDecisions.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
              <Inbox size={28} style={{ margin: '0 auto 8px', color: 'var(--atlas-text-muted)' }} />
              <p style={{ fontSize: 13, margin: '0 0 4px', fontWeight: 600, color: 'var(--atlas-navy)' }}>No Decisions Logged</p>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-muted)', margin: 0 }}>
                {canManageDecisions ? 'Write down what this meeting decided.' : 'Decisions from this meeting will show here.'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {meetingDecisions.map((dec) => (
                <div key={dec.id} className="atlas-card" style={{ padding: 16, border: '1px solid var(--atlas-grey)' }}>
                  {editingDecisionId === dec.id ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <input
                        type="text"
                        value={editDecTitle}
                        onChange={(e) => setEditDecTitle(e.target.value)}
                        placeholder="Title"
                        style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, fontWeight: 600 }}
                      />
                      <textarea
                        rows={2}
                        value={editDecContext}
                        onChange={(e) => setEditDecContext(e.target.value)}
                        placeholder="Context"
                        style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                      />
                      <textarea
                        rows={2}
                        value={editDecImpact}
                        onChange={(e) => setEditDecImpact(e.target.value)}
                        placeholder="Impact"
                        style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12.5 }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                        <button className="btn btn-outline btn-sm" onClick={() => setEditingDecisionId(null)} disabled={savingDecision}>Cancel</button>
                        <button className="btn btn-primary btn-sm" onClick={() => handleUpdateDecision(dec.id)} disabled={savingDecision || !editDecTitle.trim()}>
                          {savingDecision ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                          <span style={{ marginLeft: 4 }}>Save</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="badge badge-navy" style={{ fontWeight: 700 }}>{dec.code}</span>
                          <h4 style={{ fontSize: 14.5, margin: 0, color: 'var(--atlas-navy)' }}>{dec.title}</h4>
                        </div>
                        {canManageDecisions && (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              onClick={() => {
                                setEditingDecisionId(dec.id);
                                setEditDecTitle(dec.title);
                                setEditDecContext(dec.context || '');
                                setEditDecImpact(dec.impact || '');
                              }}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--atlas-text-secondary)', padding: 4 }}
                              title="Edit decision"
                            >
                              <Edit3 size={14} />
                            </button>
                            <button
                              onClick={() => handleDeleteDecision(dec.id)}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--status-danger)', padding: 4 }}
                              title="Delete decision"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </div>

                      {dec.context && (
                        <div style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)', marginBottom: 6, lineHeight: 1.45 }}>
                          <strong>Context:</strong> {dec.context}
                        </div>
                      )}

                      {dec.impact && (
                        <div style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)', marginBottom: 8, lineHeight: 1.45 }}>
                          <strong>Impact:</strong> {dec.impact}
                        </div>
                      )}

                      <div style={{ fontSize: 11.5, color: 'var(--atlas-text-muted)', display: 'flex', gap: 12 }}>
                        <span>Logged by <strong>{dec.authorName}</strong></span>
                        <span>{dec.status === 'formalized' ? <>Agreed on <strong>{dec.date}</strong></> : <strong>Waiting for leadership</strong>}</span>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ACTION ITEMS */}
      {activeTab === 'actions' && (
        <div className="atlas-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <CheckSquare size={18} />
                <span>Meeting Action Items</span>
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: 0 }}>
                Tasks that came out of this meeting. They also show in each person’s work.
              </p>
            </div>
            {canManageActionItems && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setShowAddAction(!showAddAction)}
                style={{ gap: 6 }}
              >
                {showAddAction ? <X size={14} /> : <Plus size={14} />}
                <span>{showAddAction ? 'Cancel' : 'Add Action Item'}</span>
              </button>
            )}
          </div>

          {actionError && (
            <div style={{ padding: '8px 12px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 16 }}>
              {actionError}
            </div>
          )}

          {showAddAction && (
            <div style={{ padding: 16, border: '1px solid var(--atlas-yellow)', borderRadius: 8, background: 'color-mix(in oklab, var(--accent-gold-bright) 4%, transparent)', marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)' }}>New Action Item</div>
              <input
                type="text"
                placeholder="Action item description / task title *"
                value={newActionTitle}
                onChange={(e) => setNewActionTitle(e.target.value)}
                style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, fontWeight: 600 }}
              />
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: 10 }}>
                <select
                  value={newActionAssignee}
                  onChange={(e) => setNewActionAssignee(e.target.value)}
                  style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                >
                  <option value="">Assign to… (Default: Me)</option>
                  <option value={user?.id || ''}>Me ({user?.name})</option>
                  {participants.filter(p => p.id !== user?.id).map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <input
                  type="date"
                  value={newActionDue}
                  onChange={(e) => setNewActionDue(e.target.value)}
                  title="Due date (optional)"
                  style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                />
                <select
                  value={newActionPriority}
                  onChange={(e) => setNewActionPriority(e.target.value as any)}
                  style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
                >
                  <option value="low">Low Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="high">High Priority</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              {!currentMeeting.projectId && (
                <select aria-label="Project" className="atlas-select" value={newActionProject} onChange={(e) => setNewActionProject(e.target.value)}>
                  <option value="">Which project is it for? *</option>
                  {userProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button className="btn btn-outline btn-sm" onClick={() => setShowAddAction(false)} disabled={addingAction}>
                  Cancel
                </button>
                <button className="btn btn-primary btn-sm" onClick={handleAddActionItem} disabled={addingAction || !newActionTitle.trim() || !(currentMeeting.projectId || newActionProject)} style={{ gap: 6 }}>
                  {addingAction ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  <span>Create Action Item</span>
                </button>
              </div>
            </div>
          )}

          {meetingTasks.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
              <Inbox size={28} style={{ margin: '0 auto 8px', color: 'var(--atlas-text-muted)' }} />
              <p style={{ fontSize: 13, margin: '0 0 4px', fontWeight: 600, color: 'var(--atlas-navy)' }}>No Action Items</p>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-muted)', margin: 0 }}>
                {canManageActionItems ? 'Assign deliverables and action items resulting from this meeting.' : 'Action items assigned in this meeting will appear here.'}
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {meetingTasks.map((t) => {
                const isCompleted = t.status === 'completed';
                const canComplete = accessControlService.canCompleteActionItem(user, t.assigneeId, currentMeeting.leadId);

                return (
                  <div
                    key={t.id}
                    style={{
                      padding: '10px 14px',
                      border: '1px solid var(--atlas-grey)',
                      borderRadius: 8,
                      background: isCompleted ? 'color-mix(in oklab, var(--status-active) 7%, transparent)' : 'var(--atlas-white)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}>
                      <button
                        onClick={() => canComplete && handleToggleTaskStatus(t)}
                        disabled={!canComplete || togglingTaskId === t.id}
                        aria-label={isCompleted ? 'Mark incomplete' : 'Mark complete'}
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 4,
                          border: isCompleted ? '2px solid var(--status-active)' : '2px solid #CBD5E1',
                          background: isCompleted ? 'var(--status-active)' : 'var(--atlas-white)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: canComplete ? 'pointer' : 'not-allowed',
                          flexShrink: 0,
                          padding: 0,
                          opacity: canComplete ? 1 : 0.6
                        }}
                        title={canComplete ? (isCompleted ? 'Mark as todo' : 'Mark as complete') : 'Only the assignee or team lead can complete this item'}
                      >
                        {isCompleted && <Check size={13} color="#FFF" strokeWidth={3} />}
                      </button>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{
                          fontSize: 13.5,
                          fontWeight: 600,
                          color: isCompleted ? 'var(--atlas-text-muted)' : 'var(--atlas-navy)',
                          textDecoration: isCompleted ? 'line-through' : 'none',
                          wordBreak: 'break-word'
                        }}>
                          {t.title}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'flex', gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
                          <span>Assignee: <strong>{t.assigneeName}</strong></span>
                          {t.dueDate && t.dueDate !== 'No deadline' && <span>Due: <strong>{formatDay(t.dueDate)}</strong></span>}
                          <span style={{ textTransform: 'capitalize' }}>Priority: <strong>{t.priority}</strong></span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <span
                        className={`badge ${isCompleted ? '' : 'badge-navy'}`}
                        style={isCompleted ? { background: 'color-mix(in oklab, var(--status-active) 12%, transparent)', color: 'var(--atlas-success-strong)' } : undefined}
                      >
                        {isCompleted ? 'Completed' : t.status.replace('_', ' ')}
                      </span>

                      {canManageActionItems && (
                        <button
                          onClick={() => handleDeleteActionItem(t.id)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--status-danger)', padding: 4 }}
                          title="Delete action item"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: PARTICIPANTS */}
      {activeTab === 'participants' && (
        <div className="atlas-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={18} />
                <span>Session Participants</span>
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: 0 }}>
                Roster of invited team members and host.
              </p>
            </div>
          </div>

          {partError && <div style={{ color: 'var(--atlas-danger-strong)', fontSize: 12, marginBottom: 8 }}>{partError}</div>}

          {canManageMeeting && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <div style={{ flex: 1, position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--atlas-text-muted)' }} />
                <input
                  type="text"
                  placeholder="Search employee to add…"
                  value={participantQuery}
                  onChange={(e) => handleParticipantSearch(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px 8px 30px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                />
                {participantResults.length > 0 && (
                  <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--atlas-white)', border: '1px solid var(--atlas-grey)', borderRadius: 6, marginTop: 4, maxHeight: 160, overflowY: 'auto', zIndex: 10, boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }}>
                    {participantResults.map((r) => (
                      <div key={r.id} onClick={() => handleAddParticipant(r.id)} style={{ padding: '8px 12px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #F1F5F9' }}>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{r.name} ({r.email})</span>
                        <Plus size={13} color="var(--atlas-navy)" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {addingPart && <Loader2 size={16} className="animate-spin" style={{ alignSelf: 'center' }} />}
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {participants.length === 0 ? (
              <div style={{ padding: 16, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>No participants yet. Host is automatically added.</div>
            ) : (
              participants.map((p) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', border: '1px solid var(--atlas-grey)', borderRadius: 6, justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img
                      src={p.avatar || ''}
                      alt=""
                      style={{ width: 30, height: 30, borderRadius: '50%', objectFit: 'cover', backgroundColor: 'var(--atlas-surface-muted)' }}
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                    {!p.avatar && (
                      <span aria-hidden style={{
                        width: 30, height: 30, borderRadius: '50%', flexShrink: 0,
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                        background: 'var(--atlas-navy)', color: 'var(--atlas-white)', fontSize: 11, fontWeight: 700
                      }}>
                        {p.name.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase()}
                      </span>
                    )}
                    <div>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{p.name}</span>
                      {p.id === currentMeeting.leadId && (
                        <span className="badge badge-yellow" style={{ marginLeft: 8, fontSize: 10, padding: '2px 6px' }}>Host</span>
                      )}
                    </div>
                  </div>
                  {canManageMeeting && p.id !== currentMeeting.leadId && (
                    <button onClick={() => handleRemoveParticipant(p.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--status-danger)' }} title="Remove participant"><Trash2 size={14} /></button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: ATTACHMENTS (§Feature 4) */}
      {activeTab === 'attachments' && (
        <div className="atlas-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Paperclip size={18} />
                <span>Meeting Attachments & Documents</span>
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: 0 }}>
                Files, slide decks, diagrams, and transcripts attached to this session.
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select
                value={uploadFilePermissions}
                onChange={(e) => setUploadFilePermissions(e.target.value as any)}
                style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12, background: 'var(--atlas-white)' }}
                title="Access Policy for new attachment"
              >
                <option value="Internal">Internal (All Employees)</option>
                <option value="Confidential">Confidential (Meeting Participants & Leads)</option>
                <option value="Public">Public</option>
              </select>

              <label className="btn btn-primary btn-sm" style={{ gap: 6, cursor: 'pointer' }}>
                {uploadingMeetingFile ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                <span>{uploadingMeetingFile ? 'Uploading…' : 'Attach File'}</span>
                <input
                  type="file"
                  onChange={handleUploadMeetingFile}
                  disabled={uploadingMeetingFile}
                  style={{ display: 'none' }}
                />
              </label>
            </div>
          </div>

          {meetingFileError && (
            <div style={{ padding: '8px 12px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 16 }}>
              {meetingFileError}
            </div>
          )}

          {meetingFiles.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
              <Inbox size={28} style={{ margin: '0 auto 8px', color: 'var(--atlas-text-muted)' }} />
              <p style={{ fontSize: 13, margin: '0 0 4px', fontWeight: 600, color: 'var(--atlas-navy)' }}>No Attachments Uploaded</p>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-muted)', margin: 0 }}>
                Upload slide decks, architecture diagrams, or documents relevant to this meeting.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {meetingFiles.map((f) => (
                <div
                  key={f.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 14px',
                    border: '1px solid var(--atlas-grey)',
                    borderRadius: 8,
                    background: 'var(--atlas-bg)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <FileText size={16} color="var(--atlas-navy)" />
                    <div>
                      <span
                        onClick={() => setPreviewMeetingFile(f)}
                        style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)', cursor: 'pointer', textDecoration: 'underline' }}
                      >
                        {f.name}
                      </span>
                      <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', display: 'flex', gap: 8, marginTop: 2 }}>
                        <span>{f.size}</span>
                        <span>·</span>
                        <span>Owner: {f.ownerName}</span>
                        <span>·</span>
                        <span className={f.permissions === 'Confidential' ? 'text-danger' : ''}>
                          {f.permissions === 'Confidential' && <Lock size={10} style={{ marginRight: 2 }} />}
                          {f.permissions}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <button
                      onClick={() => setPreviewMeetingFile(f)}
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '4px 8px' }}
                      title="Preview Attachment"
                    >
                      <Eye size={13} />
                    </button>
                    <button
                      onClick={() => handleDownloadMeetingFile(f)}
                      disabled={downloadingFileId === f.id}
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '4px 8px' }}
                      title="Download via signed URL"
                    >
                      {downloadingFileId === f.id ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
                    </button>
                    <button
                      onClick={() => handleDeleteMeetingFile(f)}
                      disabled={deletingFileId === f.id}
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '4px 8px', color: 'var(--status-danger)' }}
                      title="Delete Attachment"
                    >
                      {deletingFileId === f.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* File Preview Modal */}
      {previewMeetingFile && (
        <FilePreviewModal
          file={previewMeetingFile}
          onClose={() => setPreviewMeetingFile(null)}
        />
      )}
      </div>
    </div>
  );
};
