import React, { useState } from 'react';
import { Check, ExternalLink, Plus } from 'lucide-react';
import { LmsCourse, lmsService } from '../../services/lmsService';
import { isSafeExternalUrl, openSafeExternalUrl } from '../../lib/urlSafety';

type LessonType = 'video' | 'pdf' | 'presentation' | 'text' | 'external_link';
const TYPE_LABEL: Record<string, string> = { text: 'Text', video: 'Video link', pdf: 'PDF link', presentation: 'Slides link', external_link: 'Web link' };
const EMPTY = { title: '', type: 'text' as LessonType, url: '', body: '', mins: '10' };

interface Props {
  course: LmsCourse;
  canEdit: boolean;
  done: Set<string>;
  onChanged: (notice: string, finished?: boolean) => Promise<void>;
  onError: (message: string) => void;
}

/** The lessons of one course: read or open each one, mark it done, and add more if it is yours to edit. */
export const LessonList: React.FC<Props> = ({ course, canEdit, done, onChanged, onError }) => {
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const isText = f.type === 'text';
    if (!isText && !(/^https?:\/\//i.test(f.url.trim()) && isSafeExternalUrl(f.url.trim()))) { setErr('Enter a full link starting with https://'); return; }
    setBusy(true);
    setErr(null);
    try {
      await lmsService.addLesson({
        courseId: course.id,
        title: f.title.trim(),
        contentType: f.type,
        contentUrl: isText ? undefined : f.url.trim(),
        contentBody: isText ? f.body.trim() : undefined,
        durationMins: Number(f.mins) || 10,
        position: Math.max(0, ...course.lessons.map((l) => l.position)) + 1,
      });
      setF(EMPTY);
      setAdding(false);
      await onChanged('Lesson added.');
    } catch (e2: any) {
      setErr(e2?.message || 'Could not add the lesson.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h4 style={{ margin: 0 }}>Lessons</h4>
        {canEdit && !adding && <button type="button" className="btn btn-outline btn-sm" onClick={() => setAdding(true)}><Plus size={13} /> Add lesson</button>}
      </div>
      {course.lessons.length === 0 && !adding && <div className="card-sub">No lessons yet.</div>}
      {course.lessons.map((l) => (
        <div key={l.id} className="list-row" style={{ flexWrap: 'wrap' }}>
          <div className="list-row-main">
            <div className="list-row-title">{l.title}</div>
            <div className="card-sub">{TYPE_LABEL[l.content_type] || l.content_type} · {l.duration_mins} min</div>
          </div>
          {l.content_url && (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => { if (!openSafeExternalUrl(l.content_url)) onError('This lesson’s link is not valid.'); }}>
              Open <ExternalLink size={12} />
            </button>
          )}
          {l.content_body && (
            <button type="button" className="btn btn-outline btn-sm" aria-expanded={openId === l.id} onClick={() => setOpenId(openId === l.id ? null : l.id)}>{openId === l.id ? 'Hide' : 'Read'}</button>
          )}
          {done.has(l.id) ? <span className="badge badge-success"><Check size={11} /> Done</span> : <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              const r = await lmsService.completeLesson(l.id);
              await onChanged(r.completed ? 'Course finished. Your certificate is ready.' : `Lesson done. ${Math.round(r.progress_pct)}% of the course finished.`, r.completed);
            } catch (e: any) { onError(e?.message || 'Could not save your progress.'); } finally { setBusy(false); }
          }}>Mark done</button>}
          {openId === l.id && <div style={{ flexBasis: '100%', whiteSpace: 'pre-wrap', fontSize: '0.86rem', lineHeight: 1.6, paddingTop: 8 }}>{l.content_body}</div>}
        </div>
      ))}
      {adding && (
        <form className="stack" onSubmit={add} aria-label="Add lesson">
          {err && <div role="alert" className="list-row tone-danger"><span>{err}</span></div>}
          <div><label className="atlas-label" htmlFor="les-title">Lesson title</label><input id="les-title" className="atlas-input" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 10 }}>
            <div><label className="atlas-label" htmlFor="les-type">What is it?</label>
              <select id="les-type" className="atlas-select" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as LessonType })}>
                {Object.entries(TYPE_LABEL).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select></div>
            <div><label className="atlas-label" htmlFor="les-mins">Minutes</label><input id="les-mins" className="atlas-input" type="number" min={1} required value={f.mins} onChange={(e) => setF({ ...f, mins: e.target.value })} /></div>
          </div>
          {f.type === 'text'
            ? <div><label className="atlas-label" htmlFor="les-body">Lesson text</label><textarea id="les-body" className="atlas-input" rows={5} required value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></div>
            : <div><label className="atlas-label" htmlFor="les-url">Link</label><input id="les-url" className="atlas-input" type="url" required placeholder="https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAdding(false); setErr(null); }}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Adding…' : 'Add lesson'}</button>
          </div>
        </form>
      )}
    </div>
  );
};
