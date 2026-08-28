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
import { Meeting, Decision, Task, Project, FileItem } from '../data/atlasData';
import { meetingsService } from '../services/meetingsService';
import { filesService } from '../services/filesService';
import { FilePreviewModal } from '../components/FilePreviewModal';
import {
  googleIntegrationService
} from '../services/googleIntegrationService';
import { tasksService } from '../services/tasksService';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { projectsService } from '../services/projectsService';
import { MentionText } from '../components/MentionInput';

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
  no_refresh_token: { type: 'error', text: 'Google did not grant offline access. Remove “Sentio Mind” from your Google Account permissions (myaccount.google.com/permissions), then reconnect.' },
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
  const [activeTab, setActiveTab] = useState<'notes' | 'decisions' | 'actions' | 'participants' | 'attachments'>('notes');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Detail view state
  const [detailMeeting, setDetailMeeting] = useState<Meeting | null>(null);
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
  const [decCode, setDecCode] = useState('');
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
        setEditTime(m.time);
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
        time: editTime || detailMeeting.time,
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
        context: decContext.trim() || 'Architecture decision reached during session.',
        impact: decImpact.trim() || 'Workspace & System Impact.',
        code: decCode.trim() || `DEC-${Math.floor(100 + Math.random() * 900)}`,
        meetingId: detailMeeting.id,
        projectId: detailMeeting.projectId || undefined
      });
      setMeetingDecisions(prev => [created, ...prev]);
      setDecTitle('');
      setDecContext('');
      setDecImpact('');
      setDecCode('');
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
        projectId: detailMeeting.projectId || undefined,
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
      window.open(res.url, '_blank');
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
    return (
      <div className="page-container">
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24, gap: 16, flexWrap: 'wrap' }}>
          <div>
            <h1 style={{ fontSize: 24, marginBottom: 4 }}>Synchronous Sessions & Architecture Syncs</h1>
            <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>
              Collaborative workspaces, Google Calendar/Meet sync, session notes, formal decisions, and linked action items.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <GoogleConnectionControl
              conn={googleConn}
              busy={googleBusy}
              onConnect={handleConnectGoogle}
              onDisconnect={handleDisconnectGoogle}
            />
            {canCreateMeeting && (
              <button className="btn btn-primary btn-sm" onClick={openCreate} style={{ gap: 6 }}>
                <Plus size={14} />
                <span>Schedule Session</span>
              </button>
            )}
          </div>
        </div>

        {googleNotice && (
          <div
            role="status"
            style={{
              padding: '10px 14px',
              marginBottom: 16,
              borderRadius: 8,
              fontSize: 13,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              background: googleNotice.type === 'success' ? 'rgba(16,185,129,0.08)' : 'rgba(239,68,68,0.08)',
              border: `1px solid ${googleNotice.type === 'success' ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.2)'}`,
              color: googleNotice.type === 'success' ? 'var(--atlas-success-strong)' : 'var(--atlas-danger-strong)'
            }}
          >
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {googleNotice.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
              {googleNotice.text}
            </span>
            <button
              onClick={() => setGoogleNotice(null)}
              aria-label="Dismiss"
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 2 }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {error && (
          <div style={{ padding: '12px 16px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><AlertCircle size={16} />{error}</span>
            <button className="btn btn-outline btn-sm" onClick={loadListData} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'rgba(239,68,68,0.3)' }}>Retry</button>
          </div>
        )}

        {loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
            <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading meetings…</p>
          </div>
        ) : meetingsList.length === 0 ? (
          <div className="atlas-card" style={{ padding: 48, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
            <Inbox size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>No Scheduled Sessions</h3>
            <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)', maxWidth: 420, margin: '0 auto 16px' }}>
              {canCreateMeeting ? 'Schedule your team’s first sync or architecture review.' : 'Upcoming meetings and session recordings will appear here.'}
            </p>
            {canCreateMeeting && (
              <button className="btn btn-primary btn-sm" onClick={openCreate} style={{ gap: 6, margin: '0 auto' }}>
                <Plus size={14} />
                <span>Schedule First Session</span>
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
            {meetingsList.map((m) => (
              <div
                key={m.id}
                onClick={() => navigate(`/meeting/${m.id}`)}
                className="atlas-card"
                style={{ padding: 20, cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                    <span className="badge badge-navy">{m.projectName}</span>
                    <span className={`badge ${m.status === 'upcoming' ? 'badge-yellow' : 'badge-navy'}`}>{m.status}</span>
                  </div>
                  <h3 style={{ fontSize: 16, marginBottom: 8, color: 'var(--atlas-navy)' }}>{m.title}</h3>
                  <div style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <span>📅 {m.date}</span>
                    <span>🕒 {m.time} ({m.duration})</span>
                  </div>
                  {m.meetingLink && (
                    <div style={{ marginBottom: 12 }}>
                      <a href={m.meetingLink} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="btn btn-sm btn-outline" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, padding: '4px 10px', color: '#0284C7', borderColor: '#BAE6FD', background: '#F0F9FF' }}>
                        <Video size={13} />
                        <span>{m.integrationStatus === 'synced' && m.meetingLink.includes('meet.google.com') ? 'Join Google Meet' : 'Join Call'}</span>
                      </a>
                    </div>
                  )}
                  {m.summary && <p style={{ fontSize: 12.5, color: 'var(--atlas-text-body-muted)', lineHeight: 1.4, marginBottom: 12 }}>{m.summary}</p>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--atlas-text-secondary)', paddingTop: 8, borderTop: '1px solid var(--atlas-grey-light)' }}>
                  <span>{m.leadName ? <>Host: <strong>{m.leadName}</strong></> : 'Host not set'}</span>
                  <span>Open Workspace →</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Detail view
  if (detailLoading) {
    return (
      <div className="page-container" style={{ textAlign: 'center', padding: 60 }}>
        <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 12px', color: 'var(--atlas-navy)' }} />
        <p style={{ color: 'var(--atlas-text-secondary)' }}>Loading meeting workspace…</p>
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
        <div className="atlas-card" style={{ padding: 40, textAlign: 'center', border: detailError ? '1px solid rgba(239,68,68,0.2)' : undefined, background: detailError ? 'rgba(239,68,68,0.04)' : undefined }}>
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

  return (
    <div className="page-container">
      <button className="btn btn-ghost btn-sm" onClick={() => navigate('/meetings')} style={{ marginBottom: 16, gap: 6 }}>
        <ArrowLeft size={14} />
        <span>Back to Meetings</span>
      </button>

      {/* Meeting Header */}
      <div className="atlas-card" style={{ padding: 24, marginBottom: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="badge badge-navy">{currentMeeting.projectName}</span>
            <span className={`badge ${currentMeeting.status === 'upcoming' ? 'badge-yellow' : 'badge-navy'}`}>{currentMeeting.status}</span>
            {currentMeeting.integrationStatus === 'synced' && (
              <span className="badge" style={{ background: 'rgba(16,185,129,0.12)', color: 'var(--atlas-success-strong)' }}>Google Synced</span>
            )}
            {currentMeeting.integrationStatus === 'pending' && (
              <span className="badge badge-yellow">Google Sync Pending</span>
            )}
            {currentMeeting.integrationStatus === 'failed' && (
              <span className="badge" style={{ background: 'rgba(239,68,68,0.10)', color: 'var(--atlas-danger-strong)' }}>Google Sync Failed</span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            {currentMeeting.meetingLink ? (
              <a href={currentMeeting.meetingLink} target="_blank" rel="noreferrer" className="btn btn-primary btn-sm" style={{ gap: 6, textDecoration: 'none' }}>
                <Video size={14} />
                <span>{isGoogleMeetSource ? 'Join Google Meet' : 'Join Call'}</span>
              </a>
            ) : (
              <span style={{ fontSize: 12, color: 'var(--atlas-text-muted)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Video size={13} />
                <span>No link set</span>
              </span>
            )}

            {canManageMeeting && currentMeeting.status !== 'completed' && currentMeeting.integrationStatus !== 'synced' && (
              <button
                className="btn btn-outline btn-sm"
                onClick={handleGoogleSync}
                disabled={googleSyncing}
                style={{ gap: 6 }}
                title="Creates a real Google Calendar event with a real Google Meet link"
              >
                {googleSyncing ? <Loader2 size={14} className="animate-spin" /> : <Calendar size={14} />}
                <span>
                  {googleSyncing
                    ? 'Syncing…'
                    : currentMeeting.integrationStatus === 'failed'
                      ? 'Retry Google Sync'
                      : currentMeeting.integrationStatus === 'pending'
                        ? 'Resume Google Sync'
                        : 'Sync Google Meet'}
                </span>
              </button>
            )}

            {canManageMeeting && currentMeeting.integrationStatus === 'synced' && (
              <button className="btn btn-ghost btn-sm" onClick={handleGoogleSync} disabled={googleSyncing} style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }} title="Push title/time/attendee changes to Google Calendar">
                {googleSyncing ? <Loader2 size={13} className="animate-spin" /> : <Calendar size={13} />}
                <span>{googleSyncing ? 'Syncing…' : 'Re-sync Google'}</span>
              </button>
            )}

            {canManageMeeting && (
              <>
                <button className="btn btn-outline btn-sm" onClick={() => setIsEditing(!isEditing)} style={{ gap: 4 }}>
                  {isEditing ? <X size={14} /> : <Edit3 size={14} />}
                  <span>{isEditing ? 'Cancel' : 'Edit'}</span>
                </button>
                <button
                  className="btn btn-ghost btn-sm"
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
                  disabled={deleting}
                  style={{ fontSize: 12, color: 'var(--atlas-danger-strong)' }}
                  title="Delete this meeting"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        </div>

        {isEditing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12, padding: 16, border: '1px solid var(--atlas-yellow)', borderRadius: 8, background: 'rgba(252,163,17,0.04)' }}>
            {saveError && <div style={{ padding: '8px 10px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12, display: 'flex', gap: 6 }}><AlertCircle size={14} />{saveError}</div>}
            <input type="text" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Title" style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 14, fontWeight: 600 }} />
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
              <input type="text" value={editTime} onChange={(e) => setEditTime(e.target.value)} placeholder="10:00 AM UTC" style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
            </div>
            <input type="url" value={editLink} onChange={(e) => setEditLink(e.target.value)} placeholder="Meeting link https://..." style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn btn-outline btn-sm" onClick={() => setIsEditing(false)} disabled={saving}>Cancel</button>
              <button className="btn btn-primary btn-sm" onClick={handleUpdate} disabled={saving} style={{ gap: 6 }}>
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                <span>Save Header</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <h1 style={{ fontSize: 24, marginBottom: 8, color: 'var(--atlas-navy)' }}>{currentMeeting.title}</h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 13, color: 'var(--atlas-text-secondary)', flexWrap: 'wrap' }}>
              <span>📅 {currentMeeting.date}</span>
              <span>🕒 {currentMeeting.time} ({currentMeeting.duration})</span>
              <span>Host: <strong>{currentMeeting.leadName || 'Unassigned'}</strong></span>
              <span>Project: <strong>{currentMeeting.projectName}</strong></span>
              <span>Participants: <strong>{participants.length}</strong></span>
            </div>
            {googleSyncMsg && (
              <div
                role="status"
                style={{
                  marginTop: 12,
                  padding: '8px 12px',
                  borderRadius: 6,
                  fontSize: 12.5,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  background: googleSyncMsg.type === 'success' ? 'rgba(16,185,129,0.08)' : 'rgba(239,68,68,0.08)',
                  border: `1px solid ${googleSyncMsg.type === 'success' ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.2)'}`,
                  color: googleSyncMsg.type === 'success' ? 'var(--atlas-success-strong)' : 'var(--atlas-danger-strong)'
                }}
              >
                <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
                  {googleSyncMsg.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                  {googleSyncMsg.text}
                </span>
                <button onClick={() => setGoogleSyncMsg(null)} aria-label="Dismiss" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: 2 }}>
                  <X size={13} />
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Workspace Tabs */}
      <div style={{ display: 'flex', gap: 6, borderBottom: '1px solid var(--atlas-grey)', marginBottom: 20, flexWrap: 'wrap' }}>
        {[
          { id: 'notes', label: 'Notes & Agenda' },
          { id: 'decisions', label: `Decisions (${meetingDecisions.length})` },
          { id: 'actions', label: `Action Items (${meetingTasks.length})` },
          { id: 'participants', label: `Participants (${participants.length})` },
          { id: 'attachments', label: `Attachments (${meetingFiles.length})` }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            style={{
              padding: '8px 16px',
              border: 'none',
              background: 'transparent',
              fontSize: 13,
              fontWeight: 700,
              color: activeTab === tab.id ? 'var(--atlas-navy)' : 'var(--atlas-text-secondary)',
              borderBottom: activeTab === tab.id ? '3px solid var(--atlas-yellow)' : '3px solid transparent',
              cursor: 'pointer'
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: NOTES & AGENDA */}
      {activeTab === 'notes' && (
        <div className="atlas-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileText size={18} />
                <span>Session Notes & Agenda</span>
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: 0 }}>
                Discussion context, architecture notes, and meeting takeaways.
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
            <div style={{ padding: '8px 12px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 16 }}>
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
                <span>Formalized Decisions</span>
              </h3>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: 0 }}>
                Formal architectural consensus, governance sign-offs, and logged outcomes.
              </p>
            </div>
            {canManageDecisions && (
              <button
                className="btn btn-primary btn-sm"
                onClick={() => setShowAddDecision(!showAddDecision)}
                style={{ gap: 6 }}
              >
                {showAddDecision ? <X size={14} /> : <Plus size={14} />}
                <span>{showAddDecision ? 'Cancel' : 'Formalize Decision'}</span>
              </button>
            )}
          </div>

          {decError && (
            <div style={{ padding: '8px 12px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 16 }}>
              {decError}
            </div>
          )}

          {showAddDecision && (
            <div style={{ padding: 16, border: '1px solid var(--atlas-yellow)', borderRadius: 8, background: 'rgba(252,163,17,0.04)', marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)' }}>New Architecture / Governance Decision</div>
              <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: 10 }}>
                <input
                  type="text"
                  placeholder="Code (e.g. DEC-105)"
                  value={decCode}
                  onChange={(e) => setDecCode(e.target.value)}
                  style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                />
                <input
                  type="text"
                  placeholder="Decision Title *"
                  value={decTitle}
                  onChange={(e) => setDecTitle(e.target.value)}
                  style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, fontWeight: 600 }}
                />
              </div>
              <textarea
                rows={2}
                placeholder="Context & Rationale (Why was this decided?)"
                value={decContext}
                onChange={(e) => setDecContext(e.target.value)}
                style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical' }}
              />
              <textarea
                rows={2}
                placeholder="System & Workflow Impact (What changes as a result?)"
                value={decImpact}
                onChange={(e) => setDecImpact(e.target.value)}
                style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, resize: 'vertical' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button className="btn btn-outline btn-sm" onClick={() => setShowAddDecision(false)} disabled={addingDecision}>
                  Cancel
                </button>
                <button className="btn btn-primary btn-sm" onClick={handleAddDecision} disabled={addingDecision || !decTitle.trim()} style={{ gap: 6 }}>
                  {addingDecision ? <Loader2 size={13} className="animate-spin" /> : <Award size={13} />}
                  <span>Formalize Decision</span>
                </button>
              </div>
            </div>
          )}

          {meetingDecisions.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
              <Inbox size={28} style={{ margin: '0 auto 8px', color: 'var(--atlas-text-muted)' }} />
              <p style={{ fontSize: 13, margin: '0 0 4px', fontWeight: 600, color: 'var(--atlas-navy)' }}>No Decisions Logged</p>
              <p style={{ fontSize: 12.5, color: 'var(--atlas-text-muted)', margin: 0 }}>
                {canManageDecisions ? 'Formalize technical or operational decisions reached in this session.' : 'Decisions formalized during this meeting will appear here.'}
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
                        <span>Date: <strong>{dec.date}</strong></span>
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
                Directly linked tasks assigned during this session (strictly scoped to this meeting).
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
            <div style={{ padding: '8px 12px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 16 }}>
              {actionError}
            </div>
          )}

          {showAddAction && (
            <div style={{ padding: 16, border: '1px solid var(--atlas-yellow)', borderRadius: 8, background: 'rgba(252,163,17,0.04)', marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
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
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button className="btn btn-outline btn-sm" onClick={() => setShowAddAction(false)} disabled={addingAction}>
                  Cancel
                </button>
                <button className="btn btn-primary btn-sm" onClick={handleAddActionItem} disabled={addingAction || !newActionTitle.trim()} style={{ gap: 6 }}>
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
                      background: isCompleted ? 'rgba(16,185,129,0.07)' : 'var(--atlas-white)',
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
                          border: isCompleted ? '2px solid #10B981' : '2px solid #CBD5E1',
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
                          {t.dueDate && <span>Due: <strong>{t.dueDate}</strong></span>}
                          <span style={{ textTransform: 'capitalize' }}>Priority: <strong>{t.priority}</strong></span>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <span
                        className={`badge ${isCompleted ? '' : 'badge-navy'}`}
                        style={isCompleted ? { background: 'rgba(16,185,129,0.12)', color: 'var(--atlas-success-strong)' } : undefined}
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
            <div style={{ padding: '8px 12px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 16 }}>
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
  );
};
