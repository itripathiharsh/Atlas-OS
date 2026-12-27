import React, { useState } from 'react';
import { ArrowUpRight, Globe, UserPlus } from 'lucide-react';
import { OPEN_STAGES, STAGE_LABEL, stageCounts } from '../../lib/hiringPipeline';
import type { CandidateItem, JobOpening } from '../../services/hrms2026Service';
import type { HirewiseState } from '../../services/hirewiseService';

interface Props {
  state: HirewiseState;
  jobs: JobOpening[];
  candidates: CandidateItem[];
  userId?: string;
  busy: boolean;
  onOpen: (path?: string) => void;
}

const ago = (iso: string) => {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

/** Where hiring stands. To read only: the work itself is done in Hirewise. */
export const HiringSummary: React.FC<Props> = ({ state, jobs, candidates, userId, busy, onOpen }) => {
  const [all, setAll] = useState(false);
  const total = stageCounts(candidates);
  // Closed jobs only while someone is still in the running for them.
  const rows = jobs
    .map((job) => ({ job, count: stageCounts(candidates.filter((c) => c.job_id === job.id)) }))
    .filter(({ job, count }) => job.status === 'open' || count.applied + count.screening + count.technical + count.offer > 0)
    .sort((a, b) => a.job.title.localeCompare(b.job.title));
  const shown = all ? rows : rows.slice(0, 8);
  const extra = [
    state.interviews_ahead ? `${state.interviews_ahead} ${state.interviews_ahead === 1 ? 'interview' : 'interviews'} coming up` : null,
    state.offers_waiting ? `${state.offers_waiting} ${state.offers_waiting === 1 ? 'offer' : 'offers'} not answered yet` : null,
  ].filter(Boolean).join(' · ');

  return (
    <section className="addons-section" id="hire-summary" aria-labelledby="hire-stand" style={{ marginTop: 8 }}>
      <header className="hs-head">
        <div>
          <h2 id="hire-stand">Where hiring stands</h2>
          <p>{state.can_open ? 'Interviews, offers and decisions happen in Hirewise. This page follows along.' : 'HR and the hiring managers do this in Hirewise. This page follows along.'}</p>
        </div>
        <div className="hire-tools">
          {state.careers_url && state.all_jobs && <a className="btn btn-ghost btn-sm" href={state.careers_url} target="_blank" rel="noopener noreferrer"><Globe size={13} /> Careers page</a>}
          {state.can_open && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => onOpen()}>{busy ? 'Opening…' : 'Open in Hirewise'} <ArrowUpRight size={13} /></button>}
        </div>
      </header>

      <div className="hs-card">
        <table className="hs-jobs">
          <thead>
            <tr>
              <th scope="col">{rows.length === 1 ? 'Job' : 'All jobs'}</th>
              {OPEN_STAGES.map((s) => <th key={s} scope="col" className={total[s] ? '' : 'none'}><span>{STAGE_LABEL[s]}</span>{rows.length !== 1 && <b className="tabular-nums">{total[s]}</b>}</th>)}
              {state.can_open && <th className="go"><span className="sr-only">Open</span></th>}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ job, count }) => {
              const mine = !!userId && job.hiring_manager_id === userId;
              return (
                <tr key={job.id}>
                  <th scope="row">
                    <strong>{job.title}</strong>
                    <span>{job.status === 'open' ? (mine ? 'You are the hiring manager' : job.hiring_manager || 'No hiring manager yet') : 'Closed to new people'}</span>
                  </th>
                  {OPEN_STAGES.map((s) => <td key={s} data-label={STAGE_LABEL[s]} className={`tabular-nums${count[s] ? '' : ' none'}`}>{count[s]}</td>)}
                  {state.can_open && <td className="go">{(state.all_jobs || mine) && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} aria-label={`Open ${job.title} in Hirewise`} onClick={() => onOpen(`/app/pipeline${job.hirewise_id ? `?job=${job.hirewise_id}` : ''}`)}>Open <ArrowUpRight size={12} /></button>}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length > 8 && <button type="button" className="btn btn-ghost btn-sm" style={{ margin: '6px 10px' }} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rows.length} jobs`}</button>}
        <p className="hs-foot">
          <span>{extra}</span>
          {state.last_sync_at && <span>Updated {ago(state.last_sync_at)}</span>}
        </p>
      </div>
      {state.sync_error && <p role="status" className="hs-warn">{state.sync_error} The numbers above are from the last update.</p>}
    </section>
  );
};

/** People who said yes. HR sends the joining form from here. */
export const ReadyToJoin: React.FC<{ people: CandidateItem[]; onStart: (id: string) => void }> = ({ people, onStart }) => people.length === 0 ? null : (
  <section className="hs-ready" aria-labelledby="hs-ready-title">
    <h2 id="hs-ready-title">Said yes, waiting for a joining form ({people.length})</h2>
    {people.map((c) => (
      <div key={c.id} className="list-row">
        <span className="list-row-main">
          <span className="list-row-title" style={{ display: 'block' }}>{c.name}</span>
          <span className="list-row-meta" style={{ display: 'block', marginTop: 2 }}>{c.role_title}{c.joining_date ? ` · joins ${new Date(`${c.joining_date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</span>
        </span>
        <button type="button" className="btn btn-primary btn-sm" aria-label={`Start onboarding for ${c.name}`} onClick={() => onStart(c.id)}><UserPlus size={13} /> Start onboarding</button>
      </div>
    ))}
  </section>
);
