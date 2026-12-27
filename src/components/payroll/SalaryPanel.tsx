import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Check, IndianRupee } from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import { EmployeeRecord, employeeCoreService } from '../../services/employeeCoreService';
import { payrollEngineService, SalaryAssignment } from '../../services/payrollEngineService';
import { usersService } from '../../services/usersService';
import { getLocalDateString } from '../../lib/dateUtils';
import { formatINR } from '../../lib/indiaLocale';
import { canPayPerson, payerFor, PayRights } from '../../lib/payRights';
import { useAuth } from '../../context/AuthContext';

const GONE = ['exited', 'retired', 'terminated'];
const monthly = (s: SalaryAssignment) => Number(s.monthly_basic) + Number(s.monthly_hra) + Number(s.monthly_allowances);

/** Each person's monthly salary. Whoever pays people sets it; anyone without one is left out of payroll. */
export const SalaryPanel: React.FC<{ rights: PayRights }> = ({ rights }) => {
  const { user } = useAuth();
  const [employees, setEmployees] = useState<Array<EmployeeRecord & { name: string }>>([]);
  const [salaries, setSalaries] = useState<Map<string, SalaryAssignment>>(new Map());
  const [target, setTarget] = useState<(EmployeeRecord & { name: string }) | null>(null);
  const [form, setForm] = useState({ basic: '', hra: '', allowances: '', deductions: '', from: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [emps, people, current] = await Promise.all([
        employeeCoreService.getAllEmployees(), usersService.getStaffDirectory(), payrollEngineService.getCurrentSalaries(),
      ]);
      const names = new Map(people.map((p) => [p.id, p.name]));
      setEmployees(emps.filter((e) => !GONE.includes(e.lifecycle_status) && names.has(e.profile_id))
        .map((e) => ({ ...e, name: names.get(e.profile_id)! }))
        .sort((a, b) => Number(current.has(a.id)) - Number(current.has(b.id)) || a.name.localeCompare(b.name)));
      setSalaries(current);
    } catch (e: any) {
      setErr(e?.message || 'Could not load salaries.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const open = (e: EmployeeRecord & { name: string }) => {
    const s = salaries.get(e.id);
    const str = (v?: number) => (v ? String(Number(v)) : '');
    setForm({
      basic: str(s?.monthly_basic), hra: str(s?.monthly_hra), allowances: str(s?.monthly_allowances), deductions: str(s?.monthly_fixed_deductions),
      from: s ? getLocalDateString() : e.joining_date || `${getLocalDateString().slice(0, 8)}01`, reason: '',
    });
    setFormErr(null);
    setTarget(e);
  };

  const total = Number(form.basic || 0) + Number(form.hra || 0) + Number(form.allowances || 0);

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!target) return;
    setBusy(true);
    setFormErr(null);
    try {
      await payrollEngineService.assignSalary({
        employee_id: target.id,
        annual_ctc: total * 12,
        monthly_basic: Number(form.basic),
        monthly_hra: Number(form.hra || 0),
        monthly_allowances: Number(form.allowances || 0),
        monthly_fixed_deductions: Number(form.deductions || 0),
        effective_from: form.from,
        reason: form.reason.trim() || undefined,
      });
      setMsg(`Salary saved for ${target.name}. ${rights.can_pay ? 'Press “Calculate again” on an unpaid month to use it.' : `It is used the next time ${payerFor(rights)} calculates payroll.`}`);
      setTarget(null);
      await load();
    } catch (e: any) {
      setFormErr(e?.message || 'Could not save the salary.');
    } finally {
      setBusy(false);
    }
  };

  const missing = employees.filter((e) => !salaries.has(e.id)).length;
  const field = (key: 'basic' | 'hra' | 'allowances' | 'deductions', label: string, required = false) => (
    <div>
      <label className="atlas-label" htmlFor={`sal-${key}`}>{label}</label>
      <input id={`sal-${key}`} className="atlas-input" type="number" min={required ? 1 : 0} step="0.01" required={required} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </div>
  );

  return (
    <div className="atlas-card card-body stack">
      <div>
        <h3><IndianRupee size={15} /> Salaries</h3>
        <p className="card-sub" style={{ margin: '2px 0 0' }}>
          {missing > 0 ? `${missing} ${missing === 1 ? 'person has' : 'people have'} no salary yet and will be left out of payroll.` : 'Everyone has a salary.'}{rights.can_pay ? '' : ` ${payerFor(rights)} sets and changes them.`}
        </p>
      </div>
      {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
      {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}
      <div className="table-scroll" style={{ maxHeight: 480 }} tabIndex={0} role="region" aria-label="Employee salaries">
        <table className="atlas-table">
          <thead><tr><th scope="col">Employee</th><th scope="col" style={{ textAlign: 'right' }}>Per month</th><th scope="col">From</th><th scope="col" aria-label="Action" /></tr></thead>
          <tbody>
            {employees.map((e) => {
              const s = salaries.get(e.id);
              return (
                <tr key={e.id}>
                  <td><strong>{e.name}</strong><div className="card-sub">{e.employee_code}</div></td>
                  <td className="tabular-nums" style={{ textAlign: 'right' }}>{s ? formatINR(monthly(s)) : <span className="badge badge-yellow">Not set</span>}</td>
                  <td>{s ? new Date(`${s.effective_from}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</td>
                  <td style={{ textAlign: 'right' }}>
                    {!canPayPerson(rights, user, e.profile_id) ? (rights.is_finance ? <span className="card-sub">Set by {payerFor(rights, e.profile_id)}</span> : null) : <button type="button" className={`btn btn-sm ${s ? 'btn-outline' : 'btn-primary'}`} onClick={() => open(e)} aria-label={`${s ? 'Change' : 'Set'} salary for ${e.name}`}>{s ? 'Change' : 'Set salary'}</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AtlasDialog isOpen={Boolean(target)} onClose={() => setTarget(null)} title={target ? `Salary for ${target.name}` : 'Salary'} subtitle="Monthly amounts in rupees" titleId="salary-dlg" maxWidth={460}>
        <form className="stack" onSubmit={save}>
          {formErr && <div role="alert" className="list-row tone-danger"><span>{formErr}</span></div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {field('basic', 'Basic', true)}
            {field('hra', 'House rent allowance')}
            {field('allowances', 'Other allowances')}
            {field('deductions', 'Fixed deductions')}
          </div>
          <div>
            <label className="atlas-label" htmlFor="sal-from">Applies from</label>
            <input id="sal-from" className="atlas-input" type="date" required value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
            <p className="card-sub" style={{ margin: '4px 0 0' }}>A month uses the latest salary that starts on or before its last day.</p>
          </div>
          <div>
            <label className="atlas-label" htmlFor="sal-reason">Reason (optional)</label>
            <input id="sal-reason" className="atlas-input" placeholder="Joining salary, yearly revision…" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <strong className="tabular-nums">{formatINR(total)} a month</strong>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !Number(form.basic)}>{busy ? 'Saving…' : 'Save salary'}</button>
          </div>
        </form>
      </AtlasDialog>
    </div>
  );
};
