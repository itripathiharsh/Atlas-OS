import React, { useState, useEffect } from 'react';
import { CircleDot, CheckCircle2, MessageCircleQuestion, Send, Loader2 } from 'lucide-react';
import { Task, ProjectDoubt } from '../../data/atlasData';
import { doubtsService } from '../../services/doubtsService';
import { MentionInput, extractMentions, MentionText } from '../../components/MentionInput';
import { usersService } from '../../services/usersService';
import { notificationsService } from '../../services/notificationsService';
import { useAuth } from '../../context/AuthContext';

export interface ProjectDoubtsTabProps {
  projectId: string;
  projectTasks: Task[];
  doubts: ProjectDoubt[];
  isLeadOrAdmin: boolean;
  onRefresh: () => void;
}

export const ProjectDoubtsTab: React.FC<ProjectDoubtsTabProps> = ({
  projectId,
  projectTasks,
  doubts,
  isLeadOrAdmin,
  onRefresh
}) => {
  const { user } = useAuth();
  const [question, setQuestion] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [answering, setAnswering] = useState(false);
  const [directory, setDirectory] = useState<{ id: string; name: string; email?: string }[]>([]);

  useEffect(() => {
    usersService.getPeopleDirectory()
      .then(p => setDirectory(p.map(u => ({ id: u.id, name: u.name, email: u.email }))))
      .catch(() => {});
  }, []);

  const handleAsk = async () => {
    if (!question.trim()) return;
    setSubmitting(true);
    try {
      const created = await doubtsService.askDoubt({
        projectId,
        taskId: linkedTaskId || undefined,
        question: question.trim()
      });

      // Dispatch mention notifications
      const mentionUsers = directory.map(p => ({ id: p.id, name: p.name, email: p.email }));
      const mentionedUserIds = extractMentions(question, mentionUsers, { callerId: user?.id });
      const senderName = user?.name || 'A teammate';

      for (const targetId of mentionedUserIds) {
        await notificationsService.createNotification({
          userId: targetId,
          title: `${senderName} mentioned you in a project question`,
          subtitle: question.length > 80 ? question.slice(0, 80) + '…' : question,
          linkUrl: `/project/${projectId}`,
          type: 'mention',
          dedupeKey: `mention:project_doubt:${projectId}:${created?.id || Date.now()}:${targetId}`
        }).catch(e => console.warn('[Doubts] mention notify warning:', e?.message));
      }

      setQuestion('');
      setLinkedTaskId('');
      onRefresh();
    } finally {
      setSubmitting(false);
    }
  };

  const handleAnswer = async (doubtId: string, askedById?: string) => {
    if (!answerText.trim()) return;
    setAnswering(true);
    try {
      await doubtsService.answerDoubt(doubtId, answerText.trim());

      // Dispatch mention notifications
      const mentionUsers = directory.map(p => ({ id: p.id, name: p.name, email: p.email }));
      const mentionedUserIds = extractMentions(answerText, mentionUsers, { callerId: user?.id });
      const senderName = user?.name || 'Project Lead';

      for (const targetId of mentionedUserIds) {
        await notificationsService.createNotification({
          userId: targetId,
          title: `${senderName} mentioned you in a question answer`,
          subtitle: answerText.length > 80 ? answerText.slice(0, 80) + '…' : answerText,
          linkUrl: `/project/${projectId}`,
          type: 'mention',
          dedupeKey: `mention:project_answer:${doubtId}:${Date.now()}:${targetId}`
        }).catch(e => console.warn('[Doubts] mention notify warning:', e?.message));
      }

      setAnswerText('');
      setAnsweringId(null);
      onRefresh();
    } finally {
      setAnswering(false);
    }
  };

  const openDoubts = doubts.filter(d => d.status === 'open');
  const answeredDoubts = doubts.filter(d => d.status === 'answered');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Ask a Doubt Form */}
      <div className="atlas-card" style={{ padding: 20 }}>
        <h3 style={{ fontSize: 15, marginBottom: 12, color: 'var(--atlas-navy)' }}>Ask a Doubt or Tag Teammates</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <MentionInput
            value={question}
            onChange={setQuestion}
            onSubmit={handleAsk}
            placeholder="Type your question… type @ to tag colleagues (Ctrl+Enter to submit)"
            rows={2}
            disabled={submitting}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <select
              value={linkedTaskId}
              onChange={(e) => setLinkedTaskId(e.target.value)}
              style={{ flex: 1, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 12, background: 'var(--atlas-white)' }}
            >
              <option value="">Link to task (optional)</option>
              {projectTasks.map(t => (
                <option key={t.id} value={t.id}>{t.title}</option>
              ))}
            </select>
            <button className="btn btn-primary btn-sm" onClick={handleAsk} disabled={submitting || !question.trim()} style={{ gap: 6 }}>
              {submitting ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              <span>Ask</span>
            </button>
          </div>
        </div>
      </div>

      {/* Open Doubts */}
      {openDoubts.length > 0 && (
        <div className="atlas-card" style={{ padding: 20 }}>
          <h3 style={{ fontSize: 15, marginBottom: 12, color: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <CircleDot size={16} color="var(--status-danger)" />
            Open Questions ({openDoubts.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {openDoubts.map((d) => (
              <div key={d.id} style={{
                padding: '14px 16px', borderRadius: 8, border: '1px solid color-mix(in oklab, var(--status-warning) 35%, transparent)',
                background: 'var(--status-warning-bg)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <div style={{
                    width: 24, height: 24, borderRadius: '50%', background: 'var(--accent-gold-bright)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 11, fontWeight: 800, color: 'var(--on-accent-text)'
                  }}>
                    {d.askedByName.charAt(0).toUpperCase()}
                  </div>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{d.askedByName}</span>
                  <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginLeft: 'auto' }}>
                    {new Date(d.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--atlas-text-body)', lineHeight: 1.5, marginBottom: 6 }}>
                  <MentionText text={d.question} />
                </div>
                {d.taskTitle && (
                  <span style={{ fontSize: 11, color: 'var(--atlas-text-secondary)', background: 'var(--atlas-grey-light)', padding: '2px 8px', borderRadius: 4 }}>
                    🔗 {d.taskTitle}
                  </span>
                )}

                {/* Answer button (leads only) */}
                {isLeadOrAdmin && (
                  <div style={{ marginTop: 10 }}>
                    {answeringId === d.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <MentionInput
                          value={answerText}
                          onChange={setAnswerText}
                          onSubmit={() => handleAnswer(d.id, d.askedById)}
                          placeholder="Write your answer… type @ to tag colleagues"
                          rows={2}
                          disabled={answering}
                        />
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button className="btn btn-outline btn-sm" onClick={() => { setAnsweringId(null); setAnswerText(''); }}>Cancel</button>
                          <button className="btn btn-primary btn-sm" onClick={() => handleAnswer(d.id, d.askedById)} disabled={answering || !answerText.trim()} style={{ gap: 6 }}>
                            {answering ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                            <span>Submit Answer</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        className="btn btn-outline btn-sm"
                        onClick={() => { setAnsweringId(d.id); setAnswerText(''); }}
                        style={{ gap: 6, fontSize: 12 }}
                      >
                        <MessageCircleQuestion size={13} />
                        <span>Answer This</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Answered Doubts */}
      {answeredDoubts.length > 0 && (
        <div className="atlas-card" style={{ padding: 20 }}>
          <h3 style={{ fontSize: 15, marginBottom: 12, color: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={16} color="var(--status-active)" />
            Resolved ({answeredDoubts.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {answeredDoubts.map((d) => (
              <div key={d.id} style={{
                padding: '14px 16px', borderRadius: 8, border: '1px solid #A7F3D0',
                background: '#F0FDF4'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{d.askedByName}</span>
                  {d.taskTitle && (
                    <span style={{ fontSize: 10, color: 'var(--atlas-text-secondary)', background: 'var(--atlas-border)', padding: '1px 6px', borderRadius: 3 }}>
                      🔗 {d.taskTitle}
                    </span>
                  )}
                  <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginLeft: 'auto' }}>
                    {new Date(d.createdAt).toLocaleDateString()}
                  </span>
                </div>
                <div style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)', marginBottom: 8, lineHeight: 1.5 }}>
                  <strong>Q:</strong> <MentionText text={d.question} />
                </div>
                <div style={{
                  padding: '10px 12px', borderRadius: 6, background: 'var(--status-active-bg)',
                  border: '1px solid color-mix(in oklab, var(--status-active) 30%, transparent)'
                }}>
                  <div style={{ fontSize: 11, color: 'var(--atlas-success-strong)', fontWeight: 700, marginBottom: 4 }}>
                    ✅ Answered by {d.answeredByName || 'Lead'}
                    {d.answeredAt && ` · ${new Date(d.answeredAt).toLocaleDateString()}`}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--atlas-text-body)', lineHeight: 1.5 }}>
                    <MentionText text={d.answer || ''} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty state */}
      {doubts.length === 0 && (
        <div className="atlas-card" style={{ padding: 32, textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
          <MessageCircleQuestion size={28} style={{ margin: '0 auto 8px', color: '#CBD5E1' }} />
          <p style={{ fontSize: 13 }}>No doubts raised yet. Ask a question above to get clarity from your lead.</p>
        </div>
      )}
    </div>
  );
};
