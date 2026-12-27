import React, { useEffect, useState } from 'react';
import { AlertCircle, BookOpen, Check, Scale } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { accessControlService } from '../../services/accessControlService';
import { leaveOpsService, LeaveTypeRecord, LeavePolicyRecord, LeaveLedgerEntry } from '../../services/leaveOpsService';
import { usersService } from '../../services/usersService';
import { daysText, leaveName, YEARLY_LEAVE } from '../../lib/leaveTypes';
import { formatDay } from '../../lib/dateUtils';
import { Person } from '../../data/atlasData';

const ENTRY_WORD: Record<string, string> = {
  accrual: 'Yearly days', opening: 'Starting days', leave_debit: 'Leave taken', leave_reversal: 'Leave cancelled',
  encashment: 'Paid out', carry_forward: 'Carried forward', hr_adjustment: 'Changed by HR', lapse: 'Expired',
};

/** How many days each kind of leave has, and every change to a balance. */
export const LeaveOpsPanel: React.FC<{ onChanged?: () => void }> = ({ onChanged }) => {
  const { user } = useAuth();
  const [types, setTypes] = useState<LeaveTypeRecord[]>([]);
  const [policies, setPolicies] = useState<LeavePolicyRecord[]>([]);
  const [ledger, setLedger] = useState<LeaveLedgerEntry[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [yearly, setYearly] = useState<Record<string, string>>({});
  const [change, setChange] = useState({ userId: '', leaveTypeCode: 'annual', days: '1', reason: '' });

  const isHR = accessControlService.isHR(user);

  const load = async () => {
    try {
      const [t, p, l, dir] = await Promise.all([
        leaveOpsService.getLeaveTypes(),
        leaveOpsService.getLeavePolicies(),
        leaveOpsService.getLedger(isHR ? undefined : user?.id),
        isHR ? usersService.getStaffDirectory().catch(() => []) : Promise.resolve([]),
      ]);
      setTypes(t);
      setPolicies(p);
      setLedger(l);
      setPeople(dir);
    } catch (e: any) {
      setErr(e?.message || 'Could not load the leave settings.');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHR, user?.id]);

  const act = async (fn: () => Promise<string>) => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      setMsg(await fn());
      await load();
      onChanged?.();
    } catch (e: any) {
      setErr(e?.message || 'That was not saved.');
    } finally {
      setBusy(false);
    }
  };

  const daysOf = (code: string) => {
    const type = types.find((t) => t.code === code);
    const policy = policies.find((p) => p.leave_type_id === type?.id);
    return policy ? Number(policy.annual_entitlement) : null;
  };
  const others = types.filter((t) => !(YEARLY_LEAVE as string[]).includes(t.code) && t.code !== 'unpaid');
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name;

  return (
    <div className="stack" style={{ gap: 14, marginTop: 18 }}>
      {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
      {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

      <div className="panel-grid-2">
        <div className="atlas-card card-body stack">
          <h3><BookOpen size={15} /> Days in a year</h3>
          <p className="card-sub">{isHR ? 'Everybody’s balance changes when you save. People who joined this year get a share for the months that are left.' : 'If you joined this year, you get a share for the months that are left.'}</p>
          {YEARLY_LEAVE.map((code) => {
            const now = daysOf(code);
            const typed = yearly[code] ?? (now === null ? '' : String(now));
            return (
              <div key={code} className="list-row">
                <div className="list-row-main"><div className="list-row-title">{leaveName(code)}</div></div>
                {isHR ? (
                  <form style={{ display: 'flex', gap: 6, alignItems: 'center' }} onSubmit={(e) => {
                    e.preventDefault();
                    void act(async () => {
                      const n = await leaveOpsService.setYearlyDays(code, Number(typed));
                      return `${leaveName(code)} is now ${daysText(Number(typed))} a year. ${n} ${n === 1 ? 'balance' : 'balances'} changed.`;
                    });
                  }}>
                    <input className="atlas-input" style={{ width: 84 }} type="number" min={0} max={366} step={0.5} required aria-label={`${leaveName(code)}, days in a year`} value={typed} onChange={(e) => setYearly({ ...yearly, [code]: e.target.value })} />
                    <button type="submit" className="btn btn-outline btn-sm" disabled={busy || typed === '' || Number(typed) === now}>Save</button>
                  </form>
                ) : <span className="badge badge-outline">{now === null ? 'Not set' : daysText(now)}</span>}
              </div>
            );
          })}
          {others.length > 0 && <p className="card-sub">Agreed with HR when needed: {others.map((t) => leaveName(t.code)).join(', ')}.</p>}
        </div>

        <div className="atlas-card card-body stack">
          <h3><Scale size={15} /> {isHR ? 'Balance changes' : 'Changes to my balance'}</h3>
          {isHR && (
            <form style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, alignItems: 'end' }} onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                const left = await leaveOpsService.adjustBalance({ userId: change.userId, leaveTypeCode: change.leaveTypeCode, days: Number(change.days), reason: change.reason.trim(), entryType: 'hr_adjustment' });
                setChange({ ...change, reason: '' });
                return `${nameOf(change.userId) || 'They'} now has ${daysText(left)} of ${leaveName(change.leaveTypeCode).toLowerCase()}.`;
              });
            }}>
              <label className="atlas-field"><span className="atlas-label">Person</span>
                <select className="atlas-select" required value={change.userId} onChange={(e) => setChange({ ...change, userId: e.target.value })}>
                  <option value="">Choose</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select></label>
              <label className="atlas-field"><span className="atlas-label">Leave</span>
                <select className="atlas-select" value={change.leaveTypeCode} onChange={(e) => setChange({ ...change, leaveTypeCode: e.target.value })}>
                  {types.filter((t) => t.code !== 'unpaid').map((t) => <option key={t.id} value={t.code}>{leaveName(t.code)}</option>)}
                </select></label>
              <label className="atlas-field"><span className="atlas-label">Days (minus to take away)</span>
                <input className="atlas-input" type="number" step="0.5" required value={change.days} onChange={(e) => setChange({ ...change, days: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Why</span>
                <input className="atlas-input" required placeholder="Worked on a Sunday" value={change.reason} onChange={(e) => setChange({ ...change, reason: e.target.value })} /></label>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !Number(change.days)}>Change balance</button>
            </form>
          )}
          {ledger.length === 0 ? <div className="empty-state">No changes yet.</div> : ledger.slice(0, 10).map((e) => (
            <div key={e.id} className="list-row">
              <div className="list-row-main">
                <div className="list-row-title">{isHR && nameOf(e.user_id) ? `${nameOf(e.user_id)}: ` : ''}{ENTRY_WORD[e.entry_type] || 'Change'}, {leaveName(e.leave_type_code).toLowerCase()}</div>
                <div className="card-sub">{[formatDay(e.created_at), e.entry_type === 'leave_debit' ? null : e.reason, e.leave_type_code === 'unpaid' || Number(e.balance_after) < 0 ? null : `${daysText(e.balance_after)} after this`].filter(Boolean).join(' · ')}</div>
              </div>
              <span className={`badge ${Number(e.days) >= 0 ? 'badge-success' : 'badge-outline'}`}>{Number(e.days) >= 0 ? `+${Number(e.days)}` : Number(e.days)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
