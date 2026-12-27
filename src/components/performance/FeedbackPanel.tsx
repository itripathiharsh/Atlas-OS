import React, { useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import { UserAvatar } from '../UserAvatar';
import { Feedback360, FeedbackNote, PerfOkrsDashboard, perfOkrsService, ReviewerRole } from '../../services/perfOkrsService';
import { formatDay } from '../../lib/dateUtils';
import { PersonOption, Problem, Run, Section } from './shared';

const KIND: Record<string, string> = { appreciation: 'Thank you', recognition: 'Great work', suggestion: 'Suggestion', development: 'Something to improve' };
const SEEN_BY: Record<string, string> = { private: 'Only the two of you', manager_and_employee: 'Their managers and HR can see it', public: 'Everyone can see it' };
const FROM: Record<string, string> = { manager: 'their manager', peer: 'colleagues', direct_report: 'people they manage', cross_functional: 'people in other teams' };
const FROM_YOU: Record<string, string> = { ...FROM, manager: 'your manager', direct_report: 'people you manage' };
const STARS = ['1, needs a lot of work', '2, could be better', '3, good', '4, very good', '5, excellent'];

interface Props {
  me: string;
  dash: PerfOkrsDashboard;
  about: Feedback360[];
  notes: FeedbackNote[];
  people: PersonOption[];
  /** People this person may ask about or read about. */
  team: PersonOption[];
  nameOf: (id: string) => string;
  avatarOf: (id: string) => string | undefined;
  run: Run;
  busy: boolean;
  err: string | null;
}

const Replies: React.FC<{ item: Feedback360; names: Record<string, string> }> = ({ item, names }) => (
  <div className="atlas-card perf-goal">
    <div className="perf-result-head">
      <strong>From {names[item.reviewer_role] || 'colleagues'}</strong>
      <span className="card-sub">{item.responses_count} of {item.asked_count} replied{item.avg_rating != null ? `, ${item.avg_rating} out of 5 on average` : ''}</span>
    </div>
    {item.waiting_for_more ? (
      <p className="card-sub" style={{ margin: 0 }}>Names are hidden, so replies open once three people have answered. Until then it would be easy to guess who wrote what.</p>
    ) : item.items.length === 0 ? (
      <p className="card-sub" style={{ margin: 0 }}>Nobody has replied yet.</p>
    ) : item.items.map((it, i) => (
      <div key={i} className="perf-reply">
        <strong>{item.is_anonymous ? 'A colleague' : it.respondent_name}, {it.rating} out of 5</strong>
        {it.strengths && <p><span>Does well:</span> {it.strengths}</p>}
        {it.improvements && <p><span>Could improve:</span> {it.improvements}</p>}
      </div>
    ))}
  </div>
);

export const FeedbackPanel: React.FC<Props> = ({ me, dash, about, notes, people, team, nameOf, avatarOf, run, busy, err }) => {
  const [note, setNote] = useState({ to: '', kind: 'appreciation' as 'appreciation' | 'recognition' | 'development' | 'suggestion', seenBy: 'manager_and_employee' as 'private' | 'manager_and_employee' | 'public', text: '' });
  const [reply, setReply] = useState<{ id: string; subject: string; nameless: boolean; rating: string; strengths: string; improvements: string } | null>(null);
  const [ask, setAsk] = useState<{ about: string; role: ReviewerRole; nameless: boolean; who: string[]; find: string } | null>(null);
  const [reading, setReading] = useState<{ name: string; items: Feedback360[] | null } | null>(null);

  const toMe = notes.filter((n) => n.to_user_id === me);
  const rest = notes.filter((n) => n.to_user_id !== me);
  const pending = dash.my_360_pending;
  const short = ask ? (ask.nameless ? 3 : 1) - ask.who.length : 0;

  const noteRow = (n: FeedbackNote) => (
    <div key={n.id} className="atlas-card request-card">
      <UserAvatar name={nameOf(n.from_user_id)} src={avatarOf(n.from_user_id)} size={36} />
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <div style={{ fontSize: '0.86rem' }}><strong>{n.from_user_id === me ? 'You' : nameOf(n.from_user_id)}</strong> to {n.to_user_id === me ? 'you' : nameOf(n.to_user_id)}</div>
        <p style={{ fontSize: '0.88rem', margin: '4px 0' }}>{n.message}</p>
        <div className="card-sub">{formatDay(n.created_at)} · {SEEN_BY[n.visibility] || ''}</div>
      </div>
      <span className="badge badge-outline">{KIND[n.kind] || n.kind}</span>
    </div>
  );

  const openReplies = (id: string, name: string) => {
    setReading({ name, items: null });
    perfOkrsService.get360Aggregated(id).then((items) => setReading({ name, items })).catch(() => setReading({ name, items: [] }));
  };

  return (
    <div style={{ display: 'grid', gap: 24 }}>
      {pending.length > 0 && (
        <Section title="Waiting for you" note="Someone asked for your view.">
          {pending.map((p) => (
            <div key={p.request_id} className="list-row">
              <span className="tone-icon kesar"><MessageSquarePlus size={15} /></span>
              <div className="list-row-main">
                <div className="list-row-title">Feedback on {p.subject_name}</div>
                <div className="card-sub">{p.is_anonymous ? 'Your name will not be saved' : 'They will see your name'}{p.due_date ? ` · by ${formatDay(p.due_date)}` : ''}</div>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setReply({ id: p.request_id, subject: p.subject_name, nameless: p.is_anonymous, rating: '', strengths: '', improvements: '' })}>Write it</button>
            </div>
          ))}
        </Section>
      )}

      <Section title="Feedback about you" note="Only you, your managers and HR can read what was asked for." action={<button type="button" className="btn btn-outline btn-sm" onClick={() => setAsk({ about: me, role: 'peer', nameless: false, who: [], find: '' })}><MessageSquarePlus size={14} /> Ask for feedback</button>}>
        {about.length === 0 && toMe.length === 0 && <div className="empty-state">Nothing yet. Ask a few colleagues what you do well and what you could do better.</div>}
        {about.map((a) => <Replies key={a.request_id} item={a} names={FROM_YOU} />)}
        {toMe.map(noteRow)}
      </Section>

      <Section title="Tell a colleague something" note="A quick note, any time. They get a notification.">
        <form className="atlas-card card-body stack" style={{ gap: 14 }} onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run(() => perfOkrsService.submitContinuousFeedback({ fromUserId: me, toUserId: note.to, kind: note.kind, visibility: note.seenBy, message: note.text.trim() }), `Sent to ${nameOf(note.to)}.`);
          if (ok) setNote({ ...note, to: '', text: '' });
        }}>
          <div className="form-grid">
            <label className="atlas-field"><span className="atlas-label">Who</span>
              <select className="atlas-select" required value={note.to} onChange={(e) => setNote({ ...note, to: e.target.value })}><option value="">Choose someone</option>{people.filter((p) => p.id !== me).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className="atlas-field"><span className="atlas-label">What kind</span>
              <select className="atlas-select" value={note.kind} onChange={(e) => setNote({ ...note, kind: e.target.value as typeof note.kind })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <label className="atlas-field"><span className="atlas-label">Who can read it</span>
              <select className="atlas-select" value={note.seenBy} onChange={(e) => setNote({ ...note, seenBy: e.target.value as typeof note.seenBy })}><option value="private">Only them</option><option value="manager_and_employee">Them, their managers and HR</option><option value="public">Everyone</option></select></label>
          </div>
          <label className="atlas-field"><span className="atlas-label">Your message</span><textarea className="atlas-textarea" required rows={3} placeholder="Say what they did and what difference it made" value={note.text} onChange={(e) => setNote({ ...note, text: e.target.value })} /></label>
          <div className="form-actions"><button type="submit" className="btn btn-primary btn-sm" disabled={busy || !note.to || !note.text.trim()}>Send</button></div>
        </form>
      </Section>

      {(team.length > 0 || dash.team_360.length > 0) && (
        <Section title="People you look after" note="Ask others about someone, for example before their review." action={<button type="button" className="btn btn-outline btn-sm" onClick={() => setAsk({ about: '', role: 'peer', nameless: true, who: [], find: '' })}><MessageSquarePlus size={14} /> Ask about someone</button>}>
          {dash.team_360.length === 0 ? <div className="empty-state">You have not asked for feedback on anyone yet.</div> : dash.team_360.map((t) => (
            <div key={t.request_id} className="list-row">
              <UserAvatar name={t.subject_name} src={avatarOf(t.subject_user_id)} size={34} />
              <div className="list-row-main">
                <div className="list-row-title">{t.subject_name}</div>
                <div className="card-sub">Asked {FROM[t.reviewer_role] || 'colleagues'} · {t.replied_count} of {t.asked_count} replied{t.is_anonymous ? ' · names hidden' : ''}</div>
              </div>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => openReplies(t.subject_user_id, t.subject_name)}>Read</button>
            </div>
          ))}
        </Section>
      )}

      {rest.length > 0 && <Section title="Other notes you can see" note="Ones you sent, ones shared with everyone, and ones about people you look after.">{rest.map(noteRow)}</Section>}

      <AtlasDialog isOpen={Boolean(reply)} onClose={() => setReply(null)} title={`Feedback on ${reply?.subject || ''}`} subtitle={reply?.nameless ? 'Your name will not be saved. Nobody can look it up later, including HR.' : 'They will see your name.'} titleId="fb360-dlg" maxWidth={480}>
        {reply && (
          <form className="stack" style={{ gap: 14 }} onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => perfOkrsService.submit360(reply.id, Number(reply.rating), reply.strengths.trim(), reply.improvements.trim()), 'Feedback sent.')) setReply(null);
          }}>
            <Problem text={err} />
            <label className="atlas-field"><span className="atlas-label">Overall</span><select className="atlas-select" required value={reply.rating} onChange={(e) => setReply({ ...reply, rating: e.target.value })}><option value="">Choose one</option>{STARS.map((s, i) => <option key={s} value={i + 1}>{s}</option>)}</select></label>
            <label className="atlas-field"><span className="atlas-label">What do they do well?</span><textarea className="atlas-textarea" required rows={3} value={reply.strengths} onChange={(e) => setReply({ ...reply, strengths: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">What could they do better? (optional)</span><textarea className="atlas-textarea" rows={3} value={reply.improvements} onChange={(e) => setReply({ ...reply, improvements: e.target.value })} /></label>
            <span className="card-sub">You cannot change it after sending.</span>
            <div className="form-actions"><button type="button" className="btn btn-outline btn-sm" onClick={() => setReply(null)}>Cancel</button><button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Send feedback</button></div>
          </form>
        )}
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(ask)} onClose={() => setAsk(null)} title="Ask for feedback" subtitle={ask?.about === me ? 'About you' : 'About someone you look after'} titleId="ask360-dlg" maxWidth={520}>
        {ask && (
          <form className="stack" style={{ gap: 14 }} onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => perfOkrsService.askForFeedback({ subjectId: ask.about, reviewerIds: ask.who, role: ask.role, anonymous: ask.nameless }), `Asked ${ask.who.length} ${ask.who.length === 1 ? 'person' : 'people'}.`)) setAsk(null);
          }}>
            <Problem text={err} />
            {ask.about !== me && (
              <label className="atlas-field"><span className="atlas-label">About</span><select className="atlas-select" required value={ask.about} onChange={(e) => setAsk({ ...ask, about: e.target.value, who: ask.who.filter((x) => x !== e.target.value) })}><option value="">Choose someone</option>{team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            )}
            <label className="atlas-field"><span className="atlas-label">Who are you asking?</span>
              <select className="atlas-select" value={ask.role} onChange={(e) => setAsk({ ...ask, role: e.target.value as ReviewerRole })}><option value="peer">Colleagues</option><option value="direct_report">{ask.about === me ? 'People you manage' : 'People they manage'}</option><option value="cross_functional">People in other teams</option><option value="manager">{ask.about === me ? 'Your manager' : 'Their manager'}</option></select></label>
            <div className="atlas-field">
              <input className="atlas-input" aria-label="Find people to ask" placeholder="Find people" value={ask.find} onChange={(e) => setAsk({ ...ask, find: e.target.value })} />
              <div className="perf-pick" role="group" aria-label="People to ask">
                {people.filter((p) => p.id !== ask.about && (ask.who.includes(p.id) || p.name.toLowerCase().includes(ask.find.trim().toLowerCase()))).map((p) => (
                  <label key={p.id}><input type="checkbox" checked={ask.who.includes(p.id)} onChange={() => setAsk({ ...ask, who: ask.who.includes(p.id) ? ask.who.filter((x) => x !== p.id) : [...ask.who, p.id] })} /> <span>{p.name}{p.id === me ? ' (you)' : ''}</span><small>{p.title}</small></label>
                ))}
              </div>
            </div>
            <label className="perf-check"><input type="checkbox" checked={ask.nameless} onChange={(e) => setAsk({ ...ask, nameless: e.target.checked })} /><span>Hide the names of the people who answer<small>Needs at least three people. Replies open once three have answered.</small></span></label>
            <div className="form-actions" style={{ alignItems: 'center' }}>
              <span className="card-sub" style={{ marginRight: 'auto' }}>{short > 0 ? `Choose ${short} more` : `${ask.who.length} chosen`}</span>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setAsk(null)}>Cancel</button><button type="submit" className="btn btn-primary btn-sm" disabled={busy || short > 0 || !ask.about}>Ask</button>
            </div>
          </form>
        )}
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(reading)} onClose={() => setReading(null)} title={`Feedback on ${reading?.name || ''}`} titleId="read360-dlg" maxWidth={560}>
        {reading && (reading.items === null ? <div className="skeleton" style={{ height: 120, borderRadius: 'var(--radius-lg)' }} /> : reading.items.length === 0 ? <div className="empty-state">Nothing to read yet.</div> : <div className="stack" style={{ gap: 12 }}>{reading.items.map((i) => <Replies key={i.request_id} item={i} names={FROM} />)}</div>)}
      </AtlasDialog>
    </div>
  );
};
