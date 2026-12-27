import React from 'react';
import { TaskPerson } from '../services/tasksService';
import { accessControlService } from '../services/accessControlService';
import { useAuth } from '../context/AuthContext';

interface TaskPersonSelectProps {
  people: TaskPerson[];
  value: string;
  onChange: (id: string) => void;
  /** What the empty choice says. */
  none: string;
  label?: string;
  id?: string;
  disabled?: boolean;
}

/** A short list of the people who can do this task. You come first, outside guests are marked. */
export const TaskPersonSelect: React.FC<TaskPersonSelectProps> = ({ people, value, onChange, none, label, id, disabled }) => {
  const { user } = useAuth();
  const rows = [...people].sort((a, b) => Number(b.id === user?.id) - Number(a.id === user?.id) || a.name.localeCompare(b.name));
  const option = (p: TaskPerson) => <option key={p.id} value={p.id}>{p.name}{p.id === user?.id ? ' (you)' : p.isGuest ? ' (guest)' : ''}</option>;
  const extra = rows.filter((p) => p.canAdd);
  return (
    <select id={id} aria-label={label} className="atlas-select" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="">{none}</option>
      {extra.length === 0 ? rows.map(option) : (
        <>
          <optgroup label="On this project">{rows.filter((p) => !p.canAdd).map(option)}</optgroup>
          <optgroup label="Not on this project yet">{extra.map(option)}</optgroup>
        </>
      )}
    </select>
  );
};

/** Says why somebody is not in the list and what to do about it. */
export const TaskPeopleHint: React.FC<{ projectId?: string; people?: TaskPerson[]; failed?: boolean; navigate: (path: string) => void }> = ({ projectId, people, failed, navigate }) => {
  const { user } = useAuth();
  if (failed) return <p className="task-people-hint">The list of people did not load. Refresh the page to try again.</p>;
  if (!projectId) return <p className="task-people-hint">You see the people you work with.</p>;
  if (people?.some((p) => p.canAdd)) return <p className="task-people-hint">Someone who is not on this project yet joins it when you give them the task.</p>;
  return (
    <p className="task-people-hint">
      Only people on this project are listed. Someone missing?{' '}
      {accessControlService.isAdminOrLead(user?.role)
        ? <button type="button" onClick={() => navigate(`/project/${projectId}/members`)}>Add them to the project</button>
        : 'Ask the project lead to add them.'}
    </p>
  );
};
