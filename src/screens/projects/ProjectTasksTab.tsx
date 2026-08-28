import React, { useState, useRef } from 'react';
import { Plus, Search, Loader2 } from 'lucide-react';
import { Task } from '../../data/atlasData';
import { tasksService } from '../../services/tasksService';
import { projectsService } from '../../services/projectsService';

export interface ProjectTasksTabProps {
  projectId: string;
  projectTasks: Task[];
  isLeadOrAdmin: boolean;
  navigate: (path: string) => void;
  onRefresh: () => void;
}

export const ProjectTasksTab: React.FC<ProjectTasksTabProps> = ({
  projectId,
  projectTasks,
  isLeadOrAdmin,
  navigate,
  onRefresh
}) => {
  const [showForm, setShowForm] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [employeeQuery, setEmployeeQuery] = useState('');
  const [employeeResults, setEmployeeResults] = useState<{ id: string; name: string; avatar: string; email: string }[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleEmployeeSearch = (query: string) => {
    setEmployeeQuery(query);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    if (query.length < 2) { setEmployeeResults([]); setShowDropdown(false); return; }

    searchTimeout.current = setTimeout(() => {
      projectsService.searchEmployees(query).then((results) => {
        setEmployeeResults(results);
        setShowDropdown(results.length > 0);
      });
    }, 300);
  };

  const selectEmployee = (emp: { id: string; name: string }) => {
    setAssigneeId(emp.id);
    setEmployeeQuery(emp.name);
    setShowDropdown(false);
  };

  const handleCreateTask = async () => {
    if (!taskTitle.trim()) return;
    setSubmitting(true);
    await tasksService.createTask({
      title: taskTitle.trim(),
      projectId,
      assigneeId: assigneeId || undefined,
      dueDate: taskDueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
      priority: 'medium',
      status: 'todo'
    });
    setTaskTitle('');
    setTaskDueDate('');
    setAssigneeId('');
    setEmployeeQuery('');
    setShowForm(false);
    setSubmitting(false);
    onRefresh();
    window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
  };

  return (
    <div className="atlas-card" style={{ padding: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <h3 style={{ fontSize: 15, color: 'var(--atlas-navy)' }}>Project Tasks</h3>
        {isLeadOrAdmin && !showForm && (
          <button className="btn btn-primary btn-sm" onClick={() => setShowForm(true)} style={{ gap: 6 }}>
            <Plus size={14} />
            <span>Add Task</span>
          </button>
        )}
      </div>

      {/* Inline Task Creation Form */}
      {showForm && (
        <div style={{
          padding: 16, borderRadius: 8, border: '1px solid var(--atlas-yellow)',
          background: 'rgba(252, 163, 17, 0.04)', marginBottom: 16
        }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 12 }}>New Task</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <input
              type="text"
              placeholder="Task title — e.g. Implement auth middleware"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, outline: 'none' }}
              autoFocus
            />

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--atlas-text-secondary)', marginBottom: 4, textTransform: 'uppercase' }}>
                  Expected Completion
                </label>
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                />
              </div>

              <div style={{ position: 'relative' }}>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: 'var(--atlas-text-secondary)', marginBottom: 4, textTransform: 'uppercase' }}>
                  Assign To (Search Employee)
                </label>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--atlas-text-muted)' }} />
                  <input
                    type="text"
                    placeholder="Search by name…"
                    value={employeeQuery}
                    onChange={(e) => handleEmployeeSearch(e.target.value)}
                    onFocus={() => employeeResults.length > 0 && setShowDropdown(true)}
                    style={{ width: '100%', padding: '8px 10px 8px 30px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                  />
                </div>

                {/* Employee search dropdown */}
                {showDropdown && (
                  <div style={{
                    position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 50,
                    background: 'var(--atlas-white)', border: '1px solid var(--atlas-grey)', borderRadius: 8,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.12)', maxHeight: 200, overflowY: 'auto', marginTop: 4
                  }}>
                    {employeeResults.map((emp) => (
                      <div
                        key={emp.id}
                        onClick={() => selectEmployee(emp)}
                        style={{
                          padding: '8px 12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 10,
                          borderBottom: '1px solid #F1F5F9', fontSize: 13
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--atlas-bg)')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = '#FFF')}
                      >
                        <div style={{
                          width: 28, height: 28, borderRadius: '50%', background: 'var(--atlas-border)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 11, fontWeight: 700, color: 'var(--atlas-text-secondary)',
                          overflow: 'hidden'
                        }}>
                          {emp.avatar ? (
                            <img src={emp.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            emp.name.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--atlas-navy)' }}>{emp.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--atlas-text-muted)' }}>{emp.email}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn btn-outline btn-sm" onClick={() => setShowForm(false)}>Cancel</button>
              <button className="btn btn-primary btn-sm" onClick={handleCreateTask} disabled={submitting} style={{ gap: 6 }}>
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                <span>{submitting ? 'Adding…' : 'Add Task'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Task list */}
      {projectTasks.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>
          No tasks created for this project yet.{isLeadOrAdmin && ' Click "+ Add Task" to get started.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {projectTasks.map((task) => {
            const isDone = (task.status as string) === 'done' || task.status === 'completed';
            return (
              <div
                key={task.id}
                onClick={() => navigate(`/task/${task.id}`)}
                style={{
                  padding: '12px 14px', borderRadius: 8,
                  border: `1px solid ${isDone ? '#A7F3D0' : 'var(--atlas-grey)'}`,
                  background: isDone ? '#F0FDF4' : 'var(--atlas-bg)',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  cursor: 'pointer', transition: 'all 0.15s ease'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%', background: 'var(--atlas-border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 11, fontWeight: 700, color: 'var(--atlas-text-secondary)', overflow: 'hidden', flexShrink: 0
                  }}>
                    {task.assigneeAvatar ? (
                      <img src={task.assigneeAvatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      (task.assigneeName || 'U').charAt(0).toUpperCase()
                    )}
                  </div>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--atlas-navy)', textDecoration: isDone ? 'line-through' : 'none' }}>
                      {task.title}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--atlas-text-secondary)' }}>
                      {task.assigneeName} · Due: {task.dueDate}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={`badge ${task.priority === 'urgent' ? 'badge-danger' : task.priority === 'high' ? 'badge-danger' : 'badge-yellow'}`} style={{ fontSize: 10 }}>
                    {task.priority}
                  </span>
                  <span className={`badge ${isDone ? 'badge-success' : task.status === 'in_progress' ? 'badge-navy' : 'badge-yellow'}`} style={{ fontSize: 10 }}>
                    {task.status.replace('_', ' ')}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
