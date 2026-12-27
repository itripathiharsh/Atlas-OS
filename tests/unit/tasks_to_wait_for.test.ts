import { describe, expect, it } from 'vitest';
import { tasksToWaitFor } from '../../src/lib/taskLabels';

const t = (id: string, assigneeId: string, assigneeName: string, status = 'todo') => ({ id, title: id, assigneeId, assigneeName, status: status as 'todo' });

describe('tasks another task can wait for', () => {
  it('groups by owner: yours, then others by name, then those without an owner', () => {
    const got = tasksToWaitFor([t('a', '', 'Unassigned'), t('b', 'r', 'Rohan'), t('c', 'd', 'Dev'), t('d', 'me', 'Ananya'), t('e', 'd', 'Dev', 'review')], new Set(), 'me');
    expect(got.map((g) => [g.owner, g.tasks.map((x) => x.id)])).toEqual([['Ananya (you)', ['d']], ['Dev', ['c', 'e']], ['Rohan', ['b']], ['No owner yet', ['a']]]);
  });

  it('leaves out finished tasks and those already linked', () => {
    expect(tasksToWaitFor([t('a', 'd', 'Dev', 'completed'), t('b', 'd', 'Dev')], new Set(['b']), 'me')).toEqual([]);
  });
});
