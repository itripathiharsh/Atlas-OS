import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Banknote, Briefcase, Hand, MapPin, Pencil, UserRound, UserPlus, Users } from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import { MarkdownViewer } from '../MarkdownViewer';
import { MY_STAGE_LABEL } from '../../lib/hiringPipeline';
import { hrms2026Service, type JobOpening, type MyHiringItem } from '../../services/hrms2026Service';
import { Field, useSubmit } from './HireForms';

interface JobDialogProps {
  job: JobOpening | null;
  userId?: string;
  isHR: boolean;
  /** Jobs are changed in Hirewise once it is connected. */
  connected: boolean;
  /** This person's own application for the job, if there is one. */
  mine?: MyHiringItem;
  /** Undefined for people who may not see candidates of this job. */
  candidateCount?: number;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
  onOpenInHirewise: (path: string) => void;
  onEdit: () => void;
}

const EMPTY = { name: '', email: '', url: '', note: '', agreed: false };

/** One job: what it is, and the ways to put someone (or yourself) forward for it. */
export const JobDialog: React.FC<JobDialogProps> = ({ job, userId, isHR, connected, mine, candidateCount, onClose, onSaved, onOpenInHirewise, onEdit }) => {
  const [view, setView] = useState<'job' | 'refer' | 'apply'>('job');
  const [f, setF] = useState(EMPTY);
  const { busy, err, setErr, submit } = useSubmit(onClose, onSaved);
  const jobId = job?.id;
  useEffect(() => { setView('job'); setF(EMPTY); setErr(null); }, [jobId, setErr]);
  if (!job) return null;

  const isOpen = job.status === 'open';
  const isMine = !!userId && job.hiring_manager_id === userId;
  const applied = mine && mine.stage !== 'withdrawn' ? mine : undefined;
  const go = (to: typeof view) => { setErr(null); setF(EMPTY); setView(to); };
  const alert = err && <div role="alert" className="list-row tone-danger"><span>{err}</span></div>;

  if (view !== 'job') {
    const refer = view === 'refer';
    return (
      <AtlasDialog isOpen onClose={onClose} title={refer ? 'Refer a friend' : 'I’m interested'} subtitle={job.title} titleId="job-dlg" maxWidth={480}>
        <form key={view} className="stack" onSubmit={(e) => {
          e.preventDefault();
          void submit(async () => {
            if (refer) {
              await hrms2026Service.referCandidate({ jobId: job.id, name: f.name.trim(), email: f.email.trim(), note: f.note.trim(), profileUrl: f.url.trim() });
              return `Thank you. ${f.name.trim()} is now with HR for ${job.title}. You can follow it below.`;
            }
            await hrms2026Service.applyForJob(job.id, f.note.trim());
            return `Your interest in ${job.title} is with HR. You can follow it below.`;
          });
        }}>
          {alert}
          {refer ? (
            <>
              <Field id="ref-name" label="Their full name"><input id="ref-name" className="atlas-input" autoFocus required minLength={2} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
              <Field id="ref-email" label="Their email"><input id="ref-email" className="atlas-input" type="email" required maxLength={200} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
              <Field id="ref-url" label="LinkedIn or CV link (optional)"><input id="ref-url" className="atlas-input" type="url" maxLength={500} placeholder="https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
            </>
          ) : (
            <p className="job-private">Only HR, the CEO and the hiring manager{job.hiring_manager ? `, ${job.hiring_manager},` : ''} will see this. Other managers won’t. Your name, email and current job are sent with it.</p>
          )}
          <Field id="job-note" label={refer ? 'Why are they a good fit? (optional)' : 'Why would you like this job? (optional)'}>
            <textarea id="job-note" className="atlas-textarea" rows={4} maxLength={1000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          </Field>
          {refer && (
            <label className="job-agree">
              <input type="checkbox" required checked={f.agreed} onChange={(e) => setF({ ...f, agreed: e.target.checked })} />
              <span>They know I’m sharing their details with HR.</span>
            </label>
          )}
          <div className="job-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => go('job')}><ArrowLeft size={13} /> Back</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Sending…' : 'Send to HR'}</button>
          </div>
        </form>
      </AtlasDialog>
    );
  }

  const facts: Array<[React.ComponentType<{ size?: number }>, string, string | null | undefined]> = [
    [MapPin, 'Where', job.location],
    [Briefcase, 'Type', job.type],
    [Banknote, 'Pay range', job.pay_range],
    [UserRound, 'Hiring manager', isMine ? 'You' : job.hiring_manager],
  ];

  return (
    <AtlasDialog isOpen onClose={onClose} title={job.title} subtitle={isOpen ? job.department : `${job.department} · Closed`} titleId="job-dlg" maxWidth={620}>
      <div className="stack">
        {alert}
        <dl className="job-facts">
          {facts.filter(([, , value]) => value).map(([Icon, label, value]) => (
            <div key={label}><dt><Icon size={13} /> {label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        {job.description?.trim()
          ? <div className="job-text"><MarkdownViewer content={job.description} /></div>
          : <p className="hire-note">{isHR ? `No description yet. ${connected ? 'Add one in Hirewise' : 'Press Edit'} to say what the work is.` : `HR has not written a description yet.${job.hiring_manager && !isMine ? ` Ask ${job.hiring_manager} about the work.` : ''}`}</p>}

        {applied && <p className="job-private">You applied for this job. <strong>{MY_STAGE_LABEL[applied.stage]}</strong></p>}

        <div className="job-actions">
          <div className="job-actions-side">
            {isHR && connected && job.hirewise_id && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenInHirewise(`/app/jobs/${job.hirewise_id}`)}><Pencil size={13} /> Edit in Hirewise</button>}
            {isHR && !connected && <button type="button" className="btn btn-ghost btn-sm" onClick={onEdit}><Pencil size={13} /> Edit</button>}
            {isHR && !connected && (
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void submit(async () => {
                await hrms2026Service.updateJobOpening(job.id, { status: isOpen ? 'closed' : 'open' });
                return isOpen ? `${job.title} is closed. Its candidates are still here.` : `${job.title} is open again.`;
              })}>{isOpen ? 'Close job' : 'Open again'}</button>
            )}
            {candidateCount !== undefined && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenInHirewise(`/app/pipeline${job.hirewise_id ? `?job=${job.hirewise_id}` : ''}`)}><Users size={13} /> Candidates ({candidateCount}) <ArrowUpRight size={12} /></button>}
          </div>
          {isOpen && (
            <div className="job-actions-main">
              {!isMine && !applied && <button type="button" className="btn btn-outline btn-sm" onClick={() => go('apply')}><Hand size={13} /> I’m interested</button>}
              <button type="button" className="btn btn-primary btn-sm" onClick={() => go('refer')}><UserPlus size={13} /> Refer a friend</button>
            </div>
          )}
        </div>
      </div>
    </AtlasDialog>
  );
};
