import React, { useEffect, useState } from 'react';
import { BookOpen, Plus, Check, AlertCircle, Scale } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { accessControlService } from '../../services/accessControlService';
import { leaveOpsService, LeaveTypeRecord, LeavePolicyRecord, LeaveLedgerEntry } from '../../services/leaveOpsService';
import { usersService } from '../../services/usersService';
import { Person } from '../../data/atlasData';

export const LeaveOpsPanel: React.FC = () => {
  const { user } = useAuth();
  const [types, setTypes] = useState<LeaveTypeRecord[]>([]);
  const [policies, setPolicies] = useState<LeavePolicyRecord[]>([]);
  const [ledger, setLedger] = useState<LeaveLedgerEntry[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [adjForm, setAdjForm] = useState({ userId: '', leaveTypeCode: 'annual', days: 1, reason: '' });
  const [newPolicy, setNewPolicy] = useState({ leave_type_id: '', name: '', annual_entitlement: 12, carry_forward_cap: 5, accrual_frequency: 'monthly' as const });

  const isHR = accessControlService.isHR(user);

  const load = async () => {
    try {
      const [t, p, l, dir] = await Promise.all([
        leaveOpsService.getLeaveTypes(),
        leaveOpsService.getLeavePolicies(),
        leaveOpsService.getLedger(isHR ? undefined : user?.id),
        isHR ? usersService.getPeopleDirectory().catch(() => []) : Promise.resolve([]),
      ]);
      setTypes(t);
      setPolicies(p);
      setLedger(l);
      setPeople(dir);
      if (!newPolicy.leave_type_id && t.length > 0) setNewPolicy((x) => ({ ...x, leave_type_id: t[0].id }));
    } catch (e: any) {
      setErr(e?.message || 'Failed to load leave policy & ledger');
    }
  };

  useEffect(() => {
    void load();
  }, [isHR, user?.id]);

  const act = async (fn: () => Promise<void>, ok: string) => {
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Operation failed');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 18 }}>
      {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
      {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

      <div className="panel-grid-2">
        <div className="atlas-card card-body stack">
          <h3><BookOpen size={15} /> Leave Types &amp; Policies ({types.length} types)</h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {types.map((t) => (
              <span key={t.id} className="badge badge-outline" style={{ borderColor: t.color }}>
                {t.name} {t.is_paid ? '· Paid' : '· Unpaid'}
              </span>
            ))}
          </div>
          {isHR && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <input className="atlas-input" placeholder="Policy name" value={newPolicy.name} onChange={(e) => setNewPolicy({ ...newPolicy, name: e.target.value })} />
              <select className="atlas-select" value={newPolicy.leave_type_id} onChange={(e) => setNewPolicy({ ...newPolicy, leave_type_id: e.target.value })}>
                {types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <input className="atlas-input" type="number" placeholder="Annual days" value={newPolicy.annual_entitlement} onChange={(e) => setNewPolicy({ ...newPolicy, annual_entitlement: Number(e.target.value) })} />
              <button type="button" className="btn btn-primary btn-sm" disabled={!newPolicy.name || !newPolicy.leave_type_id} onClick={() => act(async () => {
                await leaveOpsService.saveLeavePolicy({ ...newPolicy, carry_forward_cap: newPolicy.carry_forward_cap, encashment_allowed: false, allow_negative_balance: false, probation_allowed: true, exclude_holidays: true, exclude_weekends: true, sandwich_rule: false, active: true });
                setNewPolicy({ ...newPolicy, name: '' });
              }, 'Leave policy saved.')}><Plus size={13} /> Save Policy</button>
            </div>
          )}
          <div className="stack">
            {policies.map((p) => (
              <div key={p.id} className="list-row"><div className="list-row-main">{p.name} <div className="card-sub">{p.annual_entitlement} days/yr · {p.accrual_frequency} · CF cap: {p.carry_forward_cap}</div></div></div>
            ))}
          </div>
        </div>

        <div className="atlas-card card-body stack">
          <h3><Scale size={15} /> Leave Balance Ledger ({ledger.length})</h3>
          {isHR && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px 80px', gap: 8 }}>
              <select className="atlas-select" value={adjForm.userId} onChange={(e) => setAdjForm({ ...adjForm, userId: e.target.value })}>
                <option value="">Employee</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <select className="atlas-select" value={adjForm.leaveTypeCode} onChange={(e) => setAdjForm({ ...adjForm, leaveTypeCode: e.target.value })}>
                {types.map((t) => <option key={t.id} value={t.code}>{t.code}</option>)}
              </select>
              <input className="atlas-input" type="number" step="0.5" value={adjForm.days} onChange={(e) => setAdjForm({ ...adjForm, days: Number(e.target.value) })} />
              <input style={{ gridColumn: '1 / 3' }} className="atlas-input" placeholder="Audit reason" value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} />
              <button type="button" className="btn btn-primary btn-sm" disabled={!adjForm.userId || !adjForm.reason.trim()} onClick={() => act(async () => {
                await leaveOpsService.adjustBalance({ ...adjForm, entryType: 'hr_adjustment' });
                setAdjForm({ ...adjForm, reason: '' });
              }, 'Leave balance adjusted.')}>Adjust</button>
            </div>
          )}
          <div className="stack">
            {ledger.length === 0 ? <div className="empty-state">No ledger entries yet.</div> : ledger.slice(0, 10).map((e) => (
              <div key={e.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{e.leave_type_code} · {e.entry_type}</div>
                  <div className="card-sub">{e.reason || '—'} · balance after: {e.balance_after}</div>
                </div>
                <span className={`badge ${e.days >= 0 ? 'badge-success' : 'badge-danger'}`}>{e.days >= 0 ? `+${e.days}` : e.days}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
