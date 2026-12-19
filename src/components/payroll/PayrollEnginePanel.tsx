import React, { useEffect, useState } from 'react';
import { Calculator, Download, Check, AlertCircle, ShieldCheck } from 'lucide-react';
import { payrollEngineService, StatutoryRuleVersion } from '../../services/payrollEngineService';
import { organisationService, LegalEntity } from '../../services/organisationService';

interface PayrollEnginePanelProps {
  onCalculated: () => Promise<void>;
}

export const PayrollEnginePanel: React.FC<PayrollEnginePanelProps> = ({ onCalculated }) => {
  const [rules, setRules] = useState<StatutoryRuleVersion[]>([]);
  const [entities, setEntities] = useState<LegalEntity[]>([]);
  const [period, setPeriod] = useState('Dec 2026');
  const [periodStart, setPeriodStart] = useState('2026-12-01');
  const [periodEnd, setPeriodEnd] = useState('2026-12-31');
  const [payDate, setPayDate] = useState('2026-12-31');
  const [entityId, setEntityId] = useState('');
  const [lastRunId, setLastRunId] = useState<string | null>(null);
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
    try {
      const id = await payrollEngineService.calculatePayrollRun({ period, periodStart, periodEnd, payDate, legalEntityId: entityId || null });
      setLastRunId(id);
      setMsg(`Payroll run for ${period} calculated server-side.`);
      await onCalculated();
    } catch (e: any) {
      setErr(e?.message || 'Payroll calculation failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ marginTop: 18 }}>
      {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
      {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

      <div className="atlas-card card-body stack">
        <h3><Calculator size={15} /> Server-Side Payroll Calculator</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
          <input className="atlas-input" placeholder="Period label" value={period} onChange={(e) => setPeriod(e.target.value)} />
          <input className="atlas-input" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
          <input className="atlas-input" type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
          <input className="atlas-input" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
          <select className="atlas-select" value={entityId} onChange={(e) => setEntityId(e.target.value)}>
            <option value="">All legal entities</option>
            {entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={runCalc}>
            <Calculator size={13} /> Calculate Run
          </button>
        </div>
        {lastRunId && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={async () => {
              const items = await payrollEngineService.getRunItems(lastRunId);
              payrollEngineService.exportPayrollRegisterCsv(period, items);
            }}><Download size={13} /> Register CSV</button>
            <button type="button" className="btn btn-outline btn-sm" onClick={async () => {
              const items = await payrollEngineService.getRunItems(lastRunId);
              payrollEngineService.exportBankTransferCsv(period, items);
            }}><Download size={13} /> NEFT Bank Batch CSV</button>
          </div>
        )}
      </div>

      <div className="atlas-card card-body stack">
        <h3><ShieldCheck size={15} /> Effective-Dated Statutory Rules ({rules.length})</h3>
        <div className="table-scroll">
          <table className="atlas-table">
            <thead><tr><th>Type</th><th>State</th><th>Version</th><th>Effective From</th><th>Status</th></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id}>
                  <td>{r.rule_type.toUpperCase()}</td>
                  <td>{r.state}</td>
                  <td>{r.version_label}</td>
                  <td>{r.effective_from}</td>
                  <td><span className={`badge ${r.active ? 'badge-success' : 'badge-outline'}`}>{r.active ? 'Active' : 'Archived'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
