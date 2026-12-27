import React from 'react';
import { Check, X } from 'lucide-react';
import { isClosed, myStatus, mySteps } from '../../lib/hiringPipeline';
import type { MyHiringItem } from '../../services/hrms2026Service';

const day = (value: string) => new Date(value.length === 10 ? `${value}T00:00:00` : value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

/** One person you referred, or your own application, and how far it has got. */
export const MyReferral: React.FC<{ item: MyHiringItem; busy: boolean; onTakeBack: () => void }> = ({ item, busy, onTakeBack }) => {
  const own = item.kind === 'application';
  const steps = mySteps(item.stage, item.closed_from);
  const moved = item.stage !== 'applied' && item.stage_changed_at ? ` Updated ${day(item.stage_changed_at)}.` : '';
  return (
    <article className="ref-card">
      <header>
        <div>
          <h3>{own ? 'Your application' : item.name}</h3>
          <p>{item.job_title} · {own ? 'applied' : 'referred'} {day(item.applied_at)}</p>
        </div>
        {own && !isClosed(item.stage) && item.stage !== 'hired' && (
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onTakeBack}>Take back</button>
        )}
      </header>
      <ol className="ref-steps">
        {steps.map((s) => (
          <li key={s.label} className={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
            <span className="ref-dot" aria-hidden="true">{s.state === 'done' ? <Check size={11} strokeWidth={3} /> : s.state === 'stopped' ? <X size={11} strokeWidth={3} /> : null}</span>
            <span>{s.label}{s.state === 'done' && <span className="sr-only"> (done)</span>}</span>
          </li>
        ))}
      </ol>
      <p className="ref-status">{myStatus(item.stage, { own, name: item.name })}{moved}</p>
    </article>
  );
};
