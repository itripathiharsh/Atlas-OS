import React, { useEffect, useState } from 'react';
import { Calculator, Check, AlertCircle, ShieldCheck } from 'lucide-react';
import { payrollEngineService, StatutoryRuleVersion } from '../../services/payrollEngineService';
import { SalaryPanel } from './SalaryPanel';
import type { PayRights } from '../../lib/payRights';
import type { PayrollRunItem } from '../../services/hrms2026Service';
import { organisationService, LegalEntity } from '../../services/organisationService';
import { formatDay, getLocalDateString } from '../../lib/dateUtils';

interface PayrollEnginePanelProps {
  rights: PayRights;
  runs: PayrollRunItem[];
  onCalculated: () => Promise<void>;
}

export const PayrollEnginePanel: React.FC<PayrollEnginePanelProps> = ({ rights, runs, onCalculated }) => {
  const [rules, setRules] = useState<StatutoryRuleVersion[]>([]);
  const [entities, setEntities] = useState<LegalEntity[]>([]);
  const [month, setMonth] = useState(() => getLocalDateString().slice(0, 7));
  const [y, m] = month.split('-').map(Number);
  const period = new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const periodStart = `${month}-01`;
  const periodEnd = getLocalDateString(new Date(y, m, 0));
  const [payDate, setPayDate] = useState(periodEnd);
  const [entityId, setEntityId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [r, le] = await Promise.all([payrollEngineService.getStatutoryRules(), organisationService.getLegalEntities()]);
        setRules(r);
        setEntities(le);
      } catch (e: any) {
        setErr(e?.message || 'Failed to load statutory rules');
      }
    })();
  }, []);

  const runCalc = async () => {
    setBusy(true); setErr(null); setMsg(null);
    // With one company, "All companies" and that company are the same people, so redo the run that is already there.
    const monthRuns = runs.filter((r) => { const d = new Date(`1 ${r.period}`); return d.getFullYear() === y && d.getMonth() === m - 1; });
    const company = entityId || (entities.length <= 1 && monthRuns.length === 1 ? monthRuns[0].legal_entity_id : null) || null;
    try {
      await payrollEngineService.calculatePayrollRun({ period, periodStart, periodEnd, payDate, legalEntityId: company });
      setMsg(`Payroll for ${period} is calculated. Check everyone’s pay in the list above, then approve and pay.`);
      await onCalculated();
    } catch (e: any) {
      setErr(e?.message || 'Payroll calculation failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
      {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

      {rights.can_pay && (
        <div className="atlas-card card-body stack">
          <h3><Calculator size={15} /> Calculate a month</h3>
          <div className="form-grid">
            <label className="atlas-field"><span className="atlas-label">Month</span>
              <input className="atlas-input" type="month" required value={month} onChange={(e) => {
                if (!e.target.value) return;
                const [yy, mm] = e.target.value.split('-').map(Number);
                setMonth(e.target.value);
                setPayDate(getLocalDateString(new Date(yy, mm, 0)));
              }} /></label>
            <label className="atlas-field"><span className="atlas-label">Pay date</span>
              <input className="atlas-input" type="date" required value={payDate} min={periodStart} onChange={(e) => e.target.value && setPayDate(e.target.value)} /></label>
            {entities.length > 1 && <label className="atlas-field"><span className="atlas-label">Company</span>
              <select className="atlas-select" value={entityId} onChange={(e) => setEntityId(e.target.value)}>
                <option value="">All companies</option>
                {entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select></label>}
            <button type="button" className="btn btn-primary" style={{ alignSelf: 'end' }} disabled={busy} onClick={runCalc}>
              <Calculator size={13} /> {busy ? 'Calculating…' : 'Calculate'}
            </button>
          </div>
        </div>
      )}

      <SalaryPanel rights={rights} />

      <div className="atlas-card card-body stack">
        <h3><ShieldCheck size={15} /> PF, ESI and tax rules ({rules.length})</h3>
        <div className="table-scroll">
          <table className="atlas-table">
            <thead><tr><th>Rule</th><th>State</th><th>Version</th><th>From</th><th>Status</th></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <td>{r.rule_type.replace(/_/g, ' ').toUpperCase()}</td>
                  <td>{r.state === 'ALL' ? 'All India' : r.state}</td>
                  <td>{r.version_label}</td>
                  <td>{formatDay(r.effective_from)}</td>
                  <td><span className={`badge ${r.active ? 'badge-success' : 'badge-outline'}`}>{r.effective_from > getLocalDateString() ? 'Starts later' : !r.active || (r.effective_to && r.effective_to < getLocalDateString()) ? 'Ended' : 'In use'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
