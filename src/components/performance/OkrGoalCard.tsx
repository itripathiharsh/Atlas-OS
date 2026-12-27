import React from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { PerfKeyResult, PerfOkrsDashboard } from '../../services/perfOkrsService';
import { GOAL_LEVEL_LABEL, goalState, timeLeft } from '../../lib/goals';
import { UserAvatar } from '../UserAvatar';
import { GoalProgress } from './GoalProgress';

export type OkrGoal = PerfOkrsDashboard['goals'][number];
type KrPatch = Partial<{ current_value: number; milestones: PerfKeyResult['milestones']; binary_completed: boolean }>;

const trim = (n: number) => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** "2 of 3 steps done", "12 of 40 returns", "Not done yet". */
export function resultText(kr: PerfKeyResult): string {
  if (kr.measurement_type === 'milestone') return `${kr.milestones.filter((m) => m.done).length} of ${kr.milestones.length} steps done`;
  if (kr.measurement_type === 'binary') return kr.binary_completed ? 'Done' : 'Not done yet';
  if (kr.measurement_type === 'percentage') return `${trim(kr.current_value)}% done`;
  return `Now ${trim(kr.current_value)}, target ${trim(kr.target_value)}${kr.unit ? ` ${kr.unit}` : ''}`;
}

interface Props {
  goal: OkrGoal;
  mine: boolean;
  canEdit: boolean;
  canRemove: boolean;
  avatar?: string;
  onProgress: (value: number) => void;
  onAddResult: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onResult: (id: string, patch: KrPatch) => void;
  onRemoveResult: (kr: PerfKeyResult) => void;
}

export const OkrGoalCard: React.FC<Props> = ({ goal, mine, canEdit, canRemove, avatar, onProgress, onAddResult, onEdit, onRemove, onResult, onRemoveResult }) => {
  const measured = goal.krs.length > 0;
  const plain = (goal.key_results || []).filter(Boolean);
  return (
    <article className="atlas-card perf-goal">
      <GoalProgress title={goal.title} progress={goal.progress} editable={mine && canEdit && !measured} onSave={onProgress}>
        {(value) => {
          const state = goalState({ ...goal, progress: value });
          return (
            <div className="perf-goal-head">
              <div style={{ minWidth: 0 }}>
                <h3>{goal.title}</h3>
                <div className="perf-goal-meta">
                  <span className={`badge ${state.badge}`}>{state.text}</span>
                  {goal.goal_level !== 'individual' && <span className="badge badge-outline">{GOAL_LEVEL_LABEL[goal.goal_level]} goal</span>}
                  {!mine && <span className="perf-goal-owner"><UserAvatar name={goal.owner_name} src={avatar} size={20} /> {goal.owner_name}</span>}
                  <span>{timeLeft(goal.cycle)}</span>
                </div>
              </div>
              <span className="perf-goal-pct tabular-nums">{value}%</span>
            </div>
          );
        }}
      </GoalProgress>
      {goal.description && <p className="perf-goal-text">{goal.description}</p>}

      {goal.krs.map((kr) => (
        <div key={kr.id} className="perf-result">
          <div className="perf-result-head">
            <strong>{kr.title}</strong>
            <span className="card-sub">{resultText(kr)}</span>
            {canEdit && <button type="button" className="btn btn-ghost btn-sm perf-icon-btn" aria-label={`Remove the result ${kr.title}`} title="Remove this result" onClick={() => onRemoveResult(kr)}><Trash2 size={13} /></button>}
          </div>
          {kr.measurement_type === 'milestone' && (
            <div className="perf-steps">
              {kr.milestones.map((m, i) => (
                <label key={i} className={m.done ? 'is-done' : ''}>
                  <input type="checkbox" checked={m.done} disabled={!canEdit} onChange={() => onResult(kr.id, { milestones: kr.milestones.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })} /> {m.label}
                </label>
              ))}
            </div>
          )}
          {kr.measurement_type === 'binary' && canEdit && (
            <div className="perf-steps"><label className={kr.binary_completed ? 'is-done' : ''}><input type="checkbox" checked={kr.binary_completed} onChange={() => onResult(kr.id, { binary_completed: !kr.binary_completed })} /> Done</label></div>
          )}
          {(kr.measurement_type === 'numeric' || kr.measurement_type === 'percentage') && canEdit && (
            <label className="perf-now">Where is it now?
              <input className="atlas-input" type="number" step="any" min={kr.measurement_type === 'percentage' ? 0 : undefined} max={kr.measurement_type === 'percentage' ? 100 : undefined} defaultValue={kr.current_value} key={kr.current_value}
                onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
                onBlur={(e) => { const v = Number(e.target.value); if (e.target.value !== '' && v !== Number(kr.current_value)) onResult(kr.id, { current_value: v }); }} />
              {kr.measurement_type === 'percentage' ? '%' : kr.unit}
            </label>
          )}
        </div>
      ))}
      {!measured && plain.length > 0 && <ul className="perf-plain">{plain.map((line, i) => <li key={i}>{line}</li>)}</ul>}

      {canEdit && (
        <div className="perf-goal-foot">
          <span className="card-sub">{measured ? 'Progress is worked out from the results above.' : mine ? 'Move the bar yourself, or add a result and let it count for you.' : `${goal.owner_name.split(' ')[0]} moves this one by hand.`}</span>
          <span className="perf-goal-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={onAddResult}><Plus size={13} /> Add result</button>
            <button type="button" className="btn btn-ghost btn-sm perf-icon-btn" aria-label={`Edit ${goal.title}`} title="Edit goal" onClick={onEdit}><Pencil size={14} /></button>
            {canRemove && <button type="button" className="btn btn-ghost btn-sm perf-icon-btn" aria-label={`Remove ${goal.title}`} title="Remove goal" onClick={onRemove}><Trash2 size={14} /></button>}
          </span>
        </div>
      )}
    </article>
  );
};
