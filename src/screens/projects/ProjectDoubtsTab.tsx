import React, { useState, useEffect } from 'react';
import { CheckSquare, CornerDownRight, MessageCircleQuestion, Send } from 'lucide-react';
import { Task, ProjectDoubt } from '../../data/atlasData';
import { doubtsService } from '../../services/doubtsService';
import { MentionInput, extractMentions, MentionText } from '../../components/MentionInput';
import { tasksService } from '../../services/tasksService';
import { notificationsService } from '../../services/notificationsService';
import { useAuth } from '../../context/AuthContext';
import { UserAvatar } from '../../components/UserAvatar';
import { ProjectEmpty, ProjectError, ProjectPanel } from './ProjectPanel';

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
  const [problem, setProblem] = useState<string | null>(null);
  const [directory, setDirectory] = useState<{ id: string; name: string; email?: string }[]>([]);

  useEffect(() => {
    tasksService.getPeopleForTask(projectId)
      .then(p => setDirectory(p.filter(u => !u.canAdd).map(u => ({ id: u.id, name: u.name, email: u.email }))))
      .catch(() => {});
  }, [projectId]);

  const handleAsk = async () => {
    if (!question.trim()) return;
    setSubmitting(true);
    setProblem(null);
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
    } catch (e: any) {
      setProblem(e?.message || 'Your question was not sent. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAnswer = async (doubtId: string) => {
    if (!answerText.trim()) return;
    setAnswering(true);
    setProblem(null);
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
    } catch (e: any) {
      setProblem(e?.message || 'Your answer was not sent. Please try again.');
    } finally {
      setAnswering(false);
    }
  };

  const openDoubts = doubts.filter(d => d.status === 'open');
  const answeredDoubts = doubts.filter(d => d.status === 'answered');

  const day = (value: string) => new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

  const thread = (d: ProjectDoubt) => (
    <article key={d.id} className={`pj-thread ${d.status === 'open' ? 'is-open' : ''}`}>
      <UserAvatar name={d.askedByName} src={d.askedByAvatar} size={32} />
      <div className="pj-thread-body">
        <p className="pj-thread-by"><strong>{d.askedByName}</strong><span className="project-when">{day(d.createdAt)}</span>{d.taskTitle && <span className="pj-tag"><CheckSquare size={12} /> {d.taskTitle}</span>}</p>
        <p className="pj-thread-text"><MentionText text={d.question} /></p>
        {d.status === 'answered' && (
          <div className="pj-reply">
            <UserAvatar name={d.answeredByName || 'Project lead'} size={26} />
            <div>
              <p className="pj-thread-by"><strong>{d.answeredByName || 'Project lead'}</strong>{d.answeredAt && <span className="project-when">{day(d.answeredAt)}</span>}</p>
              <p className="pj-thread-text"><MentionText text={d.answer || ''} /></p>
            </div>
          </div>
        )}
        {d.status === 'open' && isLeadOrAdmin && (answeringId === d.id ? (
          <div style={{ marginTop: 10 }}>
            <MentionInput value={answerText} onChange={setAnswerText} onSubmit={() => handleAnswer(d.id)} placeholder="Write your answer" people={directory} rows={2} disabled={answering} />
            <div className="form-actions" style={{ marginTop: 8 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { setAnsweringId(null); setAnswerText(''); }}>Cancel</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => handleAnswer(d.id)} disabled={answering || !answerText.trim()}>{answering ? 'Sending…' : 'Send answer'}</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn btn-outline btn-sm" style={{ marginTop: 10 }} onClick={() => { setAnsweringId(d.id); setAnswerText(''); }}><CornerDownRight size={13} /> Answer</button>
        ))}
      </div>
    </article>
  );

  return (
    <ProjectPanel title="Questions" hint={doubts.length ? `${openDoubts.length} waiting for an answer, ${answeredDoubts.length} answered` : 'Ask here so everyone on the project can see the answer.'}>
      <ProjectError message={problem} />
      <div className="pj-split is-form-first">
        <div className="pj-threads">
          {doubts.length === 0 ? (
            <ProjectEmpty icon={<MessageCircleQuestion size={18} />} title="No questions yet">{isLeadOrAdmin ? 'When someone on the project asks something, you can answer it here.' : 'Ask the first one. The project lead can answer it here.'}</ProjectEmpty>
          ) : (
            <>
              {openDoubts.length > 0 && <h3 className="pj-label">Waiting for an answer</h3>}
              {openDoubts.map(thread)}
              {answeredDoubts.length > 0 && <h3 className="pj-label">Answered</h3>}
              {answeredDoubts.map(thread)}
            </>
          )}
        </div>
        <div className="pj-side pj-ask">
          <span className="pj-label">Ask a question</span>
          <MentionInput value={question} onChange={setQuestion} onSubmit={handleAsk} placeholder="What do you want to know?" people={directory} rows={4} disabled={submitting} />
          <label className="atlas-field"><span className="atlas-label">What is it about?</span>
            <select className="atlas-select" value={linkedTaskId} onChange={(e) => setLinkedTaskId(e.target.value)}>
              <option value="">The whole project</option>
              {projectTasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </label>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleAsk} disabled={submitting || !question.trim()}><Send size={14} /> {submitting ? 'Sending…' : 'Ask'}</button>
          <p className="project-note">Type @ to tag someone. They get a notification.</p>
        </div>
      </div>
    </ProjectPanel>
  );
};
