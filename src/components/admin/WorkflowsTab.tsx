import React, { useEffect, useState } from 'react';
import { GitMerge, Plus, Check, AlertCircle, Loader2, Trash2 } from 'lucide-react';
import {
  workflowService,
  WorkflowDefinition,
  WorkflowDelegation,
  WorkflowEntityType,
  WorkflowStepConfig,
  ApproverType,
} from '../../services/workflowService';
import { UserManagementItem } from '../../services/usersService';

interface WorkflowsTabProps {
  usersList: UserManagementItem[];
}

const ENTITY_TYPES: WorkflowEntityType[] = [
  'leave_request', 'attendance_regularisation', 'expense_claim', 'profile_change',
  'salary_revision', 'employee_transfer', 'document_approval', 'payroll_run',
  'hr_request', 'overtime_request',
];
const APPROVER_TYPES: ApproverType[] = ['reporting_manager', 'department_head', 'role', 'hr', 'finance', 'specific_user'];

export const WorkflowsTab: React.FC<WorkflowsTabProps> = ({ usersList }) => {
  const [defs, setDefs] = useState<WorkflowDefinition[]>([]);
  const [delegations, setDelegations] = useState<WorkflowDelegation[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [newWfName, setNewWfName] = useState('');
  const [newWfEntity, setNewWfEntity] = useState<WorkflowEntityType>('expense_claim');
  const [newWfMinAmt, setNewWfMinAmt] = useState('');
  const [steps, setSteps] = useState<WorkflowStepConfig[]>([
    { step_order: 1, label: 'Manager Review', approver_type: 'reporting_manager', sla_hours: 48, require_comment_on_reject: true },
  ]);

  const [delForm, setDelForm] = useState({ delegator_id: '', delegate_id: '', starts_on: '', ends_on: '', reason: '' });

  const load = async () => {
    setLoading(true);
    setErr(null);
    try {
      const [d, dl] = await Promise.all([workflowService.getDefinitions(), workflowService.getDelegations()]);
      setDefs(d);
      setDelegations(dl);
    } catch (e: any) {
      setErr(e?.message || 'Failed to load workflows');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const act = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Workflow update failed');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading workflows…</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span className="list-row-main">{msg}</span></div>}
      {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span className="list-row-main">{err}</span></div>}

      <div className="atlas-card card-body stack">
        <h3>Create Approval Workflow Rule</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
          <input className="atlas-input" placeholder="Workflow name" value={newWfName} onChange={(e) => setNewWfName(e.target.value)} />
          <select className="atlas-select" value={newWfEntity} onChange={(e) => setNewWfEntity(e.target.value as WorkflowEntityType)}>
            {ENTITY_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
          </select>
          <input className="atlas-input" type="number" placeholder="Min amount condition (optional)" value={newWfMinAmt} onChange={(e) => setNewWfMinAmt(e.target.value)} />
        </div>
        <div className="stack">
          {steps.map((s, idx) => (
            <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 110px auto', gap: 8, alignItems: 'center' }}>
              <input className="atlas-input" placeholder="Step label" value={s.label} onChange={(e) => setSteps(steps.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))} />
              <select className="atlas-select" value={s.approver_type} onChange={(e) => setSteps(steps.map((x, i) => (i === idx ? { ...x, approver_type: e.target.value as ApproverType } : x)))}>
                {APPROVER_TYPES.map((a) => <option key={a} value={a}>{a.replace(/_/g, ' ')}</option>)}
              </select>
              <input className="atlas-input" type="number" min={1} title="SLA hours" value={s.sla_hours} onChange={(e) => setSteps(steps.map((x, i) => (i === idx ? { ...x, sla_hours: Number(e.target.value) } : x)))} />
              {steps.length > 1 && <button type="button" className="icon-btn" onClick={() => setSteps(steps.filter((_, i) => i !== idx))}><Trash2 size={13} /></button>}
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setSteps([...steps, { step_order: steps.length + 1, label: `Step ${steps.length + 1}`, approver_type: 'hr', sla_hours: 48, require_comment_on_reject: true }])}>
              <Plus size={13} /> Add Step
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !newWfName} onClick={() => act(async () => {
              const cond = newWfMinAmt ? { min_amount: Number(newWfMinAmt) } : {};
              await workflowService.saveDefinition({ entity_type: newWfEntity, name: newWfName, conditions: cond, priority: newWfMinAmt ? 50 : 100 }, steps);
              setNewWfName('');
              setNewWfMinAmt('');
            }, 'Approval workflow saved.')}><GitMerge size={13} /> Save Workflow</button>
          </div>
        </div>
      </div>

      <div className="atlas-card card-body stack">
        <h3>Active Workflow Definitions ({defs.length})</h3>
        {defs.map((d) => (
          <div key={d.id} className="list-row" style={{ alignItems: 'flex-start' }}>
            <span className="tone-icon"><GitMerge size={14} /></span>
            <div className="list-row-main">
              <div className="list-row-title">{d.name} {d.is_default && <span className="badge badge-yellow">Default</span>}</div>
              <div className="card-sub">{d.entity_type.replace(/_/g, ' ')} · Steps: {(d.steps || []).map((s) => `${s.step_order}. ${s.label} (${s.approver_type}, ${s.sla_hours}h)`).join(' → ')}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="atlas-card card-body stack">
        <h3>Approval Delegations ({delegations.length})</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
          <select className="atlas-select" value={delForm.delegator_id} onChange={(e) => setDelForm({ ...delForm, delegator_id: e.target.value })}>
            <option value="">Delegator</option>
            {usersList.filter((u) => u.account_status === 'active').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <select className="atlas-select" value={delForm.delegate_id} onChange={(e) => setDelForm({ ...delForm, delegate_id: e.target.value })}>
            <option value="">Delegate</option>
            {usersList.filter((u) => u.account_status === 'active').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
          <input className="atlas-input" type="date" value={delForm.starts_on} onChange={(e) => setDelForm({ ...delForm, starts_on: e.target.value })} />
          <input className="atlas-input" type="date" value={delForm.ends_on} onChange={(e) => setDelForm({ ...delForm, ends_on: e.target.value })} />
          <input className="atlas-input" placeholder="Reason" value={delForm.reason} onChange={(e) => setDelForm({ ...delForm, reason: e.target.value })} />
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || !delForm.delegator_id || !delForm.delegate_id || !delForm.starts_on || !delForm.ends_on} onClick={() => act(async () => {
            await workflowService.createDelegation({ ...delForm, entity_types: ['leave_request', 'expense_claim', 'attendance_regularisation'], active: true });
            setDelForm({ delegator_id: '', delegate_id: '', starts_on: '', ends_on: '', reason: '' });
          }, 'Delegation saved.')}><Plus size={13} /> Add Delegation</button>
        </div>
        {delegations.map((dl) => (
          <div key={dl.id} className="list-row">
            <div className="list-row-main">
              {usersList.find((u) => u.id === dl.delegator_id)?.name || dl.delegator_id} → {usersList.find((u) => u.id === dl.delegate_id)?.name || dl.delegate_id}
              <div className="card-sub">{dl.starts_on} to {dl.ends_on} {dl.reason ? `· ${dl.reason}` : ''}</div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(() => workflowService.toggleDelegation(dl.id, !dl.active), dl.active ? 'Delegation paused.' : 'Delegation resumed.')}>
              {dl.active ? 'Pause' : 'Resume'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
