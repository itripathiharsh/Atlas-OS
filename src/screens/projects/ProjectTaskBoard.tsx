import React, { useState } from 'react';
import { AlertTriangle, CalendarDays, ListChecks, ShieldAlert, UserRound } from 'lucide-react';
import { Task } from '../../data/atlasData';
import { UserAvatar } from '../../components/UserAvatar';
import { formatDay, getLocalDateString, isTaskOverdue } from '../../lib/dateUtils';
import { BOARD_COLUMNS, BoardColumn, boardColumns, columnOf, dueDay } from '../../lib/projectBoard';
import { isTaskBlocked, priorityName } from '../../lib/taskLabels';

const DONE_SHOWN = 5;

interface ProjectTaskBoardProps {
  tasks: Task[];
  waiting: ReadonlySet<string>;
  canMove: (task: Task) => boolean;
  onMove: (task: Task, to: BoardColumn) => void;
  navigate: (path: string) => void;
}

export const ProjectTaskBoard: React.FC<ProjectTaskBoardProps> = ({ tasks, waiting, canMove, onMove, navigate }) => {
  const [dragging, setDragging] = useState<Task | null>(null);
  const [over, setOver] = useState<BoardColumn | null>(null);
  const [allDone, setAllDone] = useState(false);
  const today = getLocalDateString();
  const columns = boardColumns(tasks);
  const target = (c: BoardColumn) => Boolean(dragging && columnOf(dragging.status) !== c);

  return (
    <div className="pj-board">
      {BOARD_COLUMNS.map(({ id, label }) => {
        const list = columns[id];
        const shown = id === 'completed' && !allDone ? list.slice(0, DONE_SHOWN) : list;
        return (
          <section
            key={id}
            aria-label={label}
            className={`pj-col is-${id} ${target(id) ? 'can-drop' : ''} ${over === id && target(id) ? 'is-over' : ''}`}
            onDragOver={(e) => { if (target(id)) { e.preventDefault(); if (over !== id) setOver(id); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((c) => (c === id ? null : c)); }}
            onDrop={(e) => { e.preventDefault(); if (dragging && target(id)) onMove(dragging, id); setDragging(null); setOver(null); }}
          >
            <header><i aria-hidden="true" /><h3>{label}</h3><span className="tabular-nums">{list.length}</span></header>
            {shown.map((t) => {
              const done = t.status === 'completed';
              const late = isTaskOverdue(t.dueDate, t.status, today);
              const movable = canMove(t);
              const steps = t.checklist?.length || 0;
              return (
                <article
                  key={t.id}
                  className={`pj-task ${late ? 'is-late' : ''} ${done ? 'is-done' : ''} ${dragging?.id === t.id ? 'is-dragging' : ''} ${movable ? 'is-movable' : ''}`}
                  draggable={movable}
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', t.title); setDragging(t); }}
                  onDragEnd={() => { setDragging(null); setOver(null); }}
                >
                  <button type="button" className="pj-task-title" onClick={() => navigate(`/task/${t.id}`)}>{t.title}</button>
                  <div className="pj-tags">
                    {isTaskBlocked(t, waiting) && <span className="badge badge-danger"><ShieldAlert size={11} /> Blocked</span>}
                    {!done && (t.priority === 'urgent' || t.priority === 'high') && <span className="badge badge-yellow">{priorityName(t.priority)}</span>}
                    {steps > 0 && <span className="pj-tag"><ListChecks size={12} /> {t.checklist.filter((c) => c.completed).length}/{steps}</span>}
                    {!done && dueDay(t) && <span className={`pj-tag ${late ? 'late' : ''}`}>{late ? <AlertTriangle size={12} /> : <CalendarDays size={12} />} {late ? 'Was due ' : ''}{formatDay(t.dueDate)}</span>}
                  </div>
                  <footer>
                    <span className="project-person">
                      {t.assigneeId ? <UserAvatar name={t.assigneeName} src={t.assigneeAvatar} size={22} /> : <span className="pj-nobody"><UserRound size={12} /></span>}
                      <span>{t.assigneeId ? t.assigneeName : 'No owner yet'}</span>
                    </span>
                    {movable && (
                      <select className="pj-move" aria-label={`Move ${t.title} to`} title="Move to" value={id} onChange={(e) => onMove(t, e.target.value as BoardColumn)}>
                        {BOARD_COLUMNS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                      </select>
                    )}
                  </footer>
                </article>
              );
            })}
            {list.length === 0 && <p className="pj-col-empty">{id === 'completed' ? 'Nothing finished yet' : 'Nothing here'}</p>}
            {list.length > DONE_SHOWN && id === 'completed' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAllDone(!allDone)}>{allDone ? 'Show fewer' : `Show all ${list.length}`}</button>}
          </section>
        );
      })}
    </div>
  );
};
