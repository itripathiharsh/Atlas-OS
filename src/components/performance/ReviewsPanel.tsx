import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import { UserAvatar } from '../UserAvatar';
import { perfOkrsService } from '../../services/perfOkrsService';
import { formatDay } from '../../lib/dateUtils';
import { Problem, Run, Section } from './shared';

export interface ReviewItem {
  id: string;
  employee_id: string;
  reviewer_id: string;
  cycle: string;
  self_status: string;
  manager_status: string;
  self_assessment?: string | null;
  manager_assessment?: string | null;
  rating?: string | null;
  due_date?: string | null;
}

export const RATINGS = ['Outstanding', 'Exceeds expectations', 'Meets expectations', 'Needs improvement'];
export const selfDone = (r: ReviewItem) => ['submitted', 'completed'].includes(r.self_status);
export const managerDone = (r: ReviewItem) => ['submitted', 'completed', 'finalised'].includes(r.manager_status);

/** Reviews where this person still has to write their own part, soonest first. */
export const myPartWaiting = (reviews: ReviewItem[], me?: string) =>
  reviews.filter((r) => r.employee_id === me && !selfDone(r) && !managerDone(r)).sort((a, b) => (a.due_date || '9').localeCompare(b.due_date || '9'));

/** What the person has to know about their own review, in a few words. */
export function reviewSummary(reviews: ReviewItem[], me?: string): { value: string; meta: string } {
  const mine = reviews.filter((r) => r.employee_id === me);
  const now = myPartWaiting(reviews, me)[0] || mine.find((r) => !managerDone(r)) || mine[0];
  if (!now) return { value: 'None planned', meta: 'HR starts the reviews' };
  const value = managerDone(now) ? 'Finished' : selfDone(now) ? 'With your manager' : 'Write your part';
  return { value, meta: `${now.cycle}${now.due_date && !managerDone(now) ? `, due ${formatDay(now.due_date)}` : ''}` };
}

interface Props {
  reviews: ReviewItem[];
  me?: string;
  seesAll: boolean;
  nameOf: (id: string) => string;
  avatarOf: (id: string) => string | undefined;
  run: Run;
  busy: boolean;
  err: string | null;
}

export const ReviewsPanel: React.FC<Props> = ({ reviews, me, seesAll, nameOf, avatarOf, run, busy, err }) => {
  const [open, setOpen] = useState<{ review: ReviewItem; side: 'self' | 'manager' } | null>(null);
  const [text, setText] = useState('');
  const [rating, setRating] = useState('');

  const mine = reviews.filter((r) => r.employee_id === me);
  const toWrite = reviews.filter((r) => r.reviewer_id === me && r.employee_id !== me);
  const others = reviews.filter((r) => r.employee_id !== me && r.reviewer_id !== me);

  const start = (review: ReviewItem, side: 'self' | 'manager') => {
    setText((side === 'manager' && review.manager_assessment) || '');
    setRating('');
    setOpen({ review, side });
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!open) return;
    const { review, side } = open;
    const ok = await run(
      () => (side === 'self' ? perfOkrsService.submitSelfReview(review.id, text.trim()) : perfOkrsService.submitManagerReview(review.id, text.trim(), rating)),
      side === 'self' ? `Sent. ${nameOf(review.reviewer_id)} writes their part next.` : `Review of ${nameOf(review.employee_id)} saved.`
    );
    if (ok) setOpen(null);
  };

  const row = (r: ReviewItem, title: string, action?: React.ReactNode) => (
    <article key={r.id} className="atlas-card request-card">
      <UserAvatar name={nameOf(r.employee_id)} src={avatarOf(r.employee_id)} size={40} />
      <div style={{ flex: '1 1 260px', minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{title}</div>
        <div className="card-sub">{r.cycle}{r.due_date ? ` · due ${formatDay(r.due_date)}` : ''}</div>
        <div className="approval-trail">
          <span className={`trail-step ${selfDone(r) ? 'approved' : 'waiting'}`}>{selfDone(r) && <Check size={11} />}{r.employee_id === me ? 'Your part' : `${nameOf(r.employee_id)}’s part`} {selfDone(r) ? 'done' : 'not written yet'}</span>
          <span className={`trail-step ${managerDone(r) ? 'approved' : selfDone(r) ? 'waiting' : 'next'}`}>{managerDone(r) && <Check size={11} />}{r.reviewer_id === me ? 'Your part' : `${nameOf(r.reviewer_id)}’s part`} {managerDone(r) ? 'done' : 'not written yet'}</span>
        </div>
        {(r.self_assessment || (r.manager_assessment && managerDone(r))) && (
          <details style={{ marginTop: 8, fontSize: '0.84rem' }}>
            <summary style={{ cursor: 'pointer', color: 'var(--text-secondary)' }}>Read what was written</summary>
            {r.self_assessment && <p style={{ margin: '8px 0 0' }}><strong>{nameOf(r.employee_id)}:</strong> {r.self_assessment}</p>}
            {r.manager_assessment && managerDone(r) && <p style={{ margin: '8px 0 0' }}><strong>{nameOf(r.reviewer_id)}:</strong> {r.manager_assessment}</p>}
          </details>
        )}
      </div>
      <div style={{ display: 'grid', gap: 6, justifyItems: 'end' }}>
        <span className={`badge ${managerDone(r) ? 'badge-success' : 'badge-outline'}`}>{managerDone(r) ? r.rating : 'No rating yet'}</span>
        {action}
      </div>
    </article>
  );

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      <Section title="My review" note="You write your part first, then your manager writes theirs and gives a rating.">
        {mine.length === 0 ? <div className="empty-state">You have no review planned. HR starts them, and you will get a notification.</div> : mine.map((r) => row(r, `Reviewed by ${nameOf(r.reviewer_id)}`, !selfDone(r) && !managerDone(r) ? <button type="button" className="btn btn-primary btn-sm" onClick={() => start(r, 'self')}>Write my part</button> : undefined))}
      </Section>
      {toWrite.length > 0 && (
        <Section title="Reviews I write" note="Best written after they have sent their part.">
          {toWrite.map((r) => row(r, nameOf(r.employee_id), managerDone(r) ? undefined : <button type="button" className={`btn ${selfDone(r) ? 'btn-primary' : 'btn-outline'} btn-sm`} onClick={() => start(r, 'manager')}>Write review</button>))}
        </Section>
      )}
      {others.length > 0 && (
        <Section title={seesAll ? 'Everyone else' : 'Further down my team'}>{others.map((r) => row(r, nameOf(r.employee_id)))}</Section>
      )}

      <AtlasDialog isOpen={Boolean(open)} onClose={() => setOpen(null)} title={open?.side === 'self' ? 'My part of the review' : `Review of ${open ? nameOf(open.review.employee_id) : ''}`} subtitle={open?.review.cycle} maxWidth={520} titleId="review-dialog">
        {open && (
          <form onSubmit={save} className="stack" style={{ gap: 14 }}>
            <Problem text={err} />
            {open.side === 'manager' && open.review.self_assessment && <div className="list-row" style={{ fontSize: '0.86rem' }}><span><strong>They wrote:</strong> {open.review.self_assessment}</span></div>}
            <label className="atlas-field"><span className="atlas-label">{open.side === 'self' ? 'What went well, and what would you do differently?' : 'How did they do?'}</span><textarea className="atlas-textarea" required rows={6} value={text} onChange={(e) => setText(e.target.value)} /></label>
            {open.side === 'manager' && (
              <label className="atlas-field"><span className="atlas-label">Rating</span>
                <select className="atlas-select" required value={rating} onChange={(e) => setRating(e.target.value)}><option value="">Choose one</option>{RATINGS.map((x) => <option key={x}>{x}</option>)}</select>
              </label>
            )}
            <span className="card-sub">{open.side === 'self' ? 'You cannot change it after sending.' : 'They will see your review and the rating.'}</span>
            <div className="form-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(null)}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{open.side === 'self' ? 'Send' : 'Save review'}</button>
            </div>
          </form>
        )}
      </AtlasDialog>
    </div>
  );
};
