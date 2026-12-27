import React, { useState } from 'react';
import { ArrowRightLeft, MessageSquare, Send, Trash2 } from 'lucide-react';
import type { Partner } from '../../data/atlasData';
import { useAuth } from '../../context/AuthContext';
import { formatDay } from '../../lib/dateUtils';
import { partnershipsService } from '../../services/partnershipsService';
import { ProjectEmpty, ProjectError, ProjectPanel } from '../../screens/projects/ProjectPanel';
import { UserAvatar } from '../UserAvatar';

const at = (iso: string) => `${formatDay(iso)}, ${new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}`;

/** Notes between colleagues, with a line for every move to another stage. */
export const PartnerComments: React.FC<{ partner: Partner; onChanged: () => Promise<void> }> = ({ partner, onChanged }) => {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const mayRemove = (author: string | null) => author === user?.id || user?.role === 'admin' || user?.role === 'super_admin';
  const run = async (work: Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try { await work; await onChanged(); return true; } catch (e) { setProblem((e as Error)?.message || 'That was not saved. Please try again.'); return false; } finally { setBusy(false); }
  };
  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (text.trim() && !busy && await run(partnershipsService.addComment(partner.id, text))) setText('');
  };
  return (
    <ProjectPanel title="Comments" hint="Only your colleagues see these, never the partner">
      <ProjectError message={problem} />
      <form className="pt-say" onSubmit={send}>
        <textarea className="atlas-input" rows={2} maxLength={2000} aria-label="Write a comment" placeholder="How did the last call go?" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void send(); }} />
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !text.trim()}><Send size={13} /> Send</button>
      </form>
      {partner.comments.length === 0 ? <ProjectEmpty icon={<MessageSquare size={16} />} title="No comments yet">Moves between stages also show up here.</ProjectEmpty> : (
        <ul className="pt-talk">
          {partner.comments.map((c) => (c.kind === 'stage' ? (
            <li key={c.id} className="is-stage"><span><ArrowRightLeft size={13} /></span><p>{c.body}<small>{c.authorName}, {at(c.createdAt)}</small></p></li>
          ) : (
            <li key={c.id}>
              <UserAvatar name={c.authorName} size={30} />
              <div><p className="pj-thread-by"><strong>{c.authorName}</strong><span className="project-when">{at(c.createdAt)}</span></p><p className="pj-thread-text">{c.body}</p></div>
              {mayRemove(c.authorId) && <button type="button" className="icon-btn" aria-label="Delete this comment" disabled={busy} onClick={() => { if (window.confirm('Delete this comment?')) void run(partnershipsService.removeComment(c.id)); }}><Trash2 size={13} /></button>}
            </li>
          )))}
        </ul>
      )}
    </ProjectPanel>
  );
};
