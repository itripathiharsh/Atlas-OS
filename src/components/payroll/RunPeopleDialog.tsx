import React, { useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { AtlasDialog } from '../AtlasDialog';
import { PayrollRunItem } from '../../services/hrms2026Service';
import { PaidPerson, payrollEngineService, PayrollRunItemDetail } from '../../services/payrollEngineService';
import { employeeCoreService } from '../../services/employeeCoreService';
import { integrationHubService } from '../../services/integrationHubService';
import { usersService } from '../../services/usersService';
import { formatINR } from '../../lib/indiaLocale';

interface Props {
  run: PayrollRunItem | null;
  onClose: () => void;
  /** The person who sends the money gets the bank list. */
  canPay: boolean;
  /** Only when the Integration Hub add-on is on. */
  tally: boolean;
}

/** Everyone in one payroll run: what each person gets and where it goes. */
export const RunPeopleDialog: React.FC<Props> = ({ run, onClose, canPay, tally }) => {
  const [items, setItems] = useState<PayrollRunItemDetail[] | null>(null);
  const [who, setWho] = useState<Map<string, PaidPerson>>(new Map());
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!run) return;
    let gone = false;
    setItems(null);
    setErr(null);
    (async () => {
      try {
        const [list, employees, people, banks] = await Promise.all([
          payrollEngineService.getRunItems(run.id), employeeCoreService.getAllEmployees(), usersService.getStaffDirectory(), payrollEngineService.getBankAccounts(),
        ]);
        if (gone) return;
        const names = new Map(people.map((p) => [p.id, p.name]));
        const map = new Map<string, PaidPerson>(employees.map((e) => [e.profile_id, { name: names.get(e.profile_id) || 'Former colleague', code: e.employee_code, bank: banks.get(e.id) }]));
        setWho(map);
        setItems([...list].sort((a, b) => (map.get(a.user_id)?.name || '').localeCompare(map.get(b.user_id)?.name || '')));
      } catch (e: any) {
        if (!gone) setErr(e?.message || 'Could not load this payroll run.');
      }
    })();
    return () => { gone = true; };
  }, [run]);

  const noBank = (items || []).filter((i) => Number(i.net_pay) > 0 && !who.get(i.user_id)?.bank).map((i) => who.get(i.user_id)?.name || 'Former colleague');
  const cuts = (i: PayrollRunItemDetail) => Number(i.epf_employee) + Number(i.esi_employee) + Number(i.pt_deduction) + Number(i.tds_deduction) + Number(i.other_deductions);

  return (
    <AtlasDialog isOpen={Boolean(run)} onClose={onClose} title={`${run?.period || ''} payroll`} subtitle={run ? `${run.employees_count} ${run.employees_count === 1 ? 'person' : 'people'}, ${formatINR(run.net_total)} in total` : undefined} titleId="run-people" maxWidth={860}>
      {err ? <div role="alert" className="list-row tone-danger"><span>{err}</span></div> : !items ? (
        <div className="card-sub"><Loader2 size={14} className="animate-spin" /> Loading…</div>
      ) : (
        <div className="stack">
          {canPay && noBank.length > 0 && <div role="status" className="list-row tone-warn"><span>No bank account saved for {noBank.join(', ')}.</span></div>}
          <div className="table-scroll" style={{ maxHeight: '52vh' }} tabIndex={0} role="region" aria-label={`People in ${run?.period} payroll`}>
            <table className="atlas-table">
              <thead>
                <tr>
                  <th scope="col">Employee</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Earned</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Taken off</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Expenses</th>
                  <th scope="col" style={{ textAlign: 'right' }}>To pay</th>
                  <th scope="col">Bank account</th>
                </tr>
              </thead>
              <tbody>
                {items.map((i) => {
                  const p = who.get(i.user_id);
                  return (
                    <tr key={i.id}>
                      <td><strong>{p?.name || 'Former colleague'}</strong><div className="card-sub">{p?.code}{Number(i.lop_days) > 0 ? ` · ${Number(i.lop_days)} unpaid day${Number(i.lop_days) === 1 ? '' : 's'}` : ''}</div></td>
                      <td className="tabular-nums" style={{ textAlign: 'right' }}>{formatINR(Number(i.gross_earnings))}</td>
                      <td className="tabular-nums" style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>{formatINR(cuts(i))}</td>
                      <td className="tabular-nums" style={{ textAlign: 'right' }}>{Number(i.reimbursements) > 0 ? formatINR(Number(i.reimbursements)) : ''}</td>
                      <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 600 }}>{formatINR(Number(i.net_pay))}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{p?.bank ? `${p.bank.bank_name} •••• ${p.bank.account_last4}` : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {canPay && <p className="card-sub" style={{ margin: 0 }}>Atlas keeps only the last four digits of an account, so use the bank list to check amounts against the payees saved with your bank.</p>}
          <div className="form-actions" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => payrollEngineService.exportPayrollRegisterCsv(run!.period, items, who)}><Download size={13} /> Salary list</button>
            {tally && (
              <button type="button" className="btn btn-outline btn-sm" onClick={async () => {
                try {
                  const t = await integrationHubService.generateTallyPayrollXml(run!.id);
                  integrationHubService.downloadXml(`atlas-tally-${t.period.replace(/\s+/g, '-')}.xml`, t.xml);
                } catch (e: any) {
                  setErr(e?.message || 'The Tally file was not made.');
                }
              }}><Download size={13} /> Tally file</button>
            )}
            {canPay && <button type="button" className="btn btn-primary btn-sm" onClick={() => payrollEngineService.exportBankTransferCsv(run!.period, items, who)}><Download size={13} /> Bank list</button>}
          </div>
        </div>
      )}
    </AtlasDialog>
  );
};
