import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeIndianRupee, Building2, CheckCircle2, Download, FileText, Landmark, PiggyBank, Printer, Receipt, ShieldCheck, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hrms2026Service, PayslipItem, PayrollRunItem } from '../services/hrms2026Service';
import { accessControlService } from '../services/accessControlService';
import { AtlasDialog } from '../components/AtlasDialog';
import { CountUp } from '../components/motion';
import { financialYear, formatINR, formatINRCompact } from '../lib/indiaLocale';
import { PayrollEnginePanel } from '../components/payroll/PayrollEnginePanel';
import { RunPeopleDialog } from '../components/payroll/RunPeopleDialog';
import { NO_PAY_RIGHTS, payerFor, PayRights } from '../lib/payRights';
import { addonsService } from '../services/addonsService';
import { buildSimplePdfBlob, payrollEngineService, PayrollRunItemDetail, triggerDownload } from '../services/payrollEngineService';
import { payslipBreakdown } from '../lib/payslipLines';
import { employeeCoreService } from '../services/employeeCoreService';
import { getLocalDateString } from '../lib/dateUtils';
import { LegalEntity, organisationService, Organisation } from '../services/organisationService';

interface PayrollScreenProps {
  navigate: (path: string) => void;
}

/** Financial-year start (1 April) for a pay date. */
function fyStart(date: Date) {
  return new Date(date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1, 3, 1);
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function twoDigits(n: number) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}
/** 3,26,200 → "Three Lakh Twenty Six Thousand Two Hundred" (Indian numbering). */
export function rupeesInWords(amount: number): string {
  let n = Math.round(Math.abs(amount));
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 1_00_00_000); n %= 1_00_00_000;
  const lakh = Math.floor(n / 1_00_000); n %= 1_00_000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  const hundred = Math.floor(n / 100); n %= 100;
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred) parts.push(`${ONES[hundred]} Hundred`);
  if (n) parts.push(twoDigits(n));
  return parts.join(' ');
}

const csvCell = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

const Row: React.FC<{ label: string; value: number; negative?: boolean; strong?: boolean }> = ({ label, value, negative, strong }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.42rem 0', fontSize: '0.86rem', borderBottom: '1px dashed var(--hairline)', fontWeight: strong ? 600 : 400 }}>
    <span style={{ color: strong ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{label}</span>
    <span className="tabular-nums" style={{ color: negative ? 'var(--atlas-danger-strong)' : 'var(--text-primary)' }}>
      {negative && value > 0 ? '−' : ''}
      {formatINR(value)}
    </span>
  </div>
);

export const PayrollScreen: React.FC<PayrollScreenProps> = () => {
  const { user } = useAuth();
  const [payslips, setPayslips] = useState<PayslipItem[]>([]);
  const [runs, setRuns] = useState<PayrollRunItem[]>([]);
  const [runItems, setRunItems] = useState<Map<string, PayrollRunItemDetail>>(new Map());
  const [entities, setEntities] = useState<LegalEntity[]>([]);
  const [selectedSlip, setSelectedSlip] = useState<PayslipItem | null>(null);
  const [disbursing, setDisbursing] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [orgInfo, setOrgInfo] = useState<Organisation | null>(null);
  const [employeeCode, setEmployeeCode] = useState('');
  const [payRun, setPayRun] = useState<PayrollRunItem | null>(null);

  useEffect(() => {
    organisationService.getCurrentOrganisation().then(setOrgInfo).catch(() => {});
  }, []);

  // Finance calculates and pays. HR, admins and the CEO look, and HR pays only when nobody is in finance.
  const [rights, setRights] = useState<PayRights>(NO_PAY_RIGHTS);
  const [tally, setTally] = useState(false);
  const [viewRun, setViewRun] = useState<PayrollRunItem | null>(null);
  const [tab, setTab] = useState<'mine' | 'company' | null>(null);
  const canPay = rights.can_pay;
  const seesSalaries = accessControlService.isHR(user) || Boolean(user?.is_finance);
  const seesCompany = seesSalaries || accessControlService.isCEO(user);
  const view = seesCompany ? tab ?? (user?.is_finance ? 'company' : 'mine') : 'mine';
  const breakdown = useCallback((slip: PayslipItem) => payslipBreakdown(slip, slip.payroll_run_id ? runItems.get(slip.payroll_run_id) : null), [runItems]);

  const loadData = async () => {
    if (!user?.id) return;
    setPayError(null);
    try {
      const [slips, items, ents, batchRuns, pay] = await Promise.all([
        hrms2026Service.getMyPayslips(user.id),
        payrollEngineService.getMyRunItems(user.id),
        seesCompany ? organisationService.getLegalEntities().catch(() => []) : Promise.resolve([] as LegalEntity[]),
        seesCompany ? hrms2026Service.getPayrollRuns() : Promise.resolve([] as PayrollRunItem[]),
        seesCompany ? payrollEngineService.getPayRights() : Promise.resolve(NO_PAY_RIGHTS),
      ]);
      setPayslips([...slips].sort((a, b) => b.pay_date.localeCompare(a.pay_date)));
      setRunItems(items);
      setEntities(ents);
      setRuns(batchRuns);
      setRights(pay);
    } catch (err: any) {
      setPayError(err?.message || 'Failed to load payroll data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.id) employeeCoreService.getEmployeeByProfile(user.id).then((e) => setEmployeeCode(e?.employee_code || '')).catch(() => {});
    if (seesCompany) addonsService.isEnabled('integration_hub').then(setTally).catch(() => {});
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.is_finance]);

  const latestSlip = payslips[0] || null;
  const latest = latestSlip ? breakdown(latestSlip) : null;

  const fy = useMemo(() => {
    const start = fyStart(new Date());
    const inFy = payslips.filter((s) => s.status === 'paid' && new Date(s.pay_date) >= start);
    return inFy.reduce(
      (acc, s) => {
        const b = breakdown(s);
        acc.gross += b.gross;
        acc.tds += b.tds;
        acc.epf += b.pf ? b.pf.employee + b.pf.employer : 0;
        acc.pfKnown = acc.pfKnown && Boolean(b.pf);
        acc.net += s.net_pay;
        return acc;
      },
      { gross: 0, tds: 0, epf: 0, net: 0, count: inFy.length, pfKnown: true }
    );
  }, [payslips, breakdown]);

  const trend = useMemo(() => [...payslips].slice(0, 6).reverse(), [payslips]);
  const trendMax = Math.max(1, ...trend.map((s) => breakdown(s).gross));

  // After a salary, leave or claim changed: the same month, date and company once more.
  const recalculate = async (run: PayrollRunItem) => {
    const first = new Date(`1 ${run.period}`);
    setDisbursing(run.id);
    setPayError(null);
    setNotice(null);
    try {
      await payrollEngineService.calculatePayrollRun({
        period: run.period, periodStart: getLocalDateString(first), periodEnd: getLocalDateString(new Date(first.getFullYear(), first.getMonth() + 1, 0)),
        payDate: run.pay_date, legalEntityId: run.legal_entity_id || null,
      });
      await loadData();
      setNotice(`${run.period} is calculated again with the latest salaries, leave and claims.`);
    } catch (err: any) {
      setPayError(err?.message || 'The payroll run was not calculated again.');
    } finally {
      setDisbursing(null);
    }
  };

  const handleDisburseRun = async (runId: string) => {
    setDisbursing(runId);
    setPayError(null);
    setNotice(null);
    try {
      await hrms2026Service.disbursePayrollRun(runId, user?.name || 'Finance');
      await loadData();
    } catch (err: any) {
      setPayError(err?.message || 'The payroll run was not marked as paid.');
    } finally {
      setDisbursing(null);
    }
  };

  const exportPayslipCSV = (slip: PayslipItem) => {
    const b = breakdown(slip);
    const rows: [string, string | number][] = [
      ['Employee', user?.name || 'Employee'],
      ['Period', slip.period],
      ['Pay date', slip.pay_date],
      ...b.earnings,
      ['Gross earnings', b.gross],
      ...b.cuts.map(([label, v]): [string, number] => [label, -v]),
      ['Net pay', slip.net_pay],
      ['Currency', slip.currency || 'INR'],
    ];
    const csv = ['Component,Amount', ...rows.map(([k, v]) => `${csvCell(k)},${csvCell(v)}`)].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `payslip-${slip.period.replace(/\s+/g, '-').toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingRun = runs.find((r) => r.status !== 'disbursed');

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 24 }}>
          <div style={{ flex: '1 1 360px' }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
              <span className="badge badge-yellow">Payroll</span>
              <span className="badge">{financialYear()}</span>
            </div>
            <h1 className="hero-title">
              {view === 'company' ? <>Company <em>payroll</em></> : <>Your pay, <em>clearly</em> explained</>}
            </h1>
            <p className="hero-subtitle">{view === 'company'
              ? canPay ? 'Set salaries, calculate the month, check what everyone gets, then pay.' : `Everyone’s salaries and each month’s payroll. ${payerFor(rights)} calculates and pays it.`
              : 'Payslips with every rupee accounted for — Basic, HRA, EPF, Professional Tax and TDS.'}</p>
            {view === 'mine' && latestSlip && (
              <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-primary" onClick={() => setSelectedSlip(latestSlip)}>
                  <FileText size={15} /> Open {latestSlip.period.split(' ')[0]} payslip
                </button>
                <button type="button" className="btn btn-outline" onClick={() => exportPayslipCSV(latestSlip)}>
                  <Download size={15} /> Download CSV
                </button>
              </div>
            )}
          </div>

          {view === 'mine' && latest && latestSlip && (
            <div style={{ minWidth: 300, flex: '0 1 420px' }}>
              <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.6)' }}>
                Take-home · {latestSlip.period} {latestSlip.status === 'paid' ? '· credited' : '· scheduled'}
              </div>
              <div className="tabular-nums" style={{ fontSize: 'clamp(2.2rem, 1.6rem + 2vw, 3.1rem)', fontWeight: 600, letterSpacing: '-0.05em', lineHeight: 1.05, margin: '4px 0 12px' }}>
                <CountUp value={latestSlip.net_pay} format={formatINR} duration={1200} />
              </div>
              <div style={{ display: 'flex', height: 10, borderRadius: 99, overflow: 'hidden', background: 'rgba(255,255,255,0.08)' }} aria-hidden="true">
                <span className="progress-fill" style={{ width: `${(latestSlip.net_pay / latest.gross) * 100}%`, borderRadius: 0 }} />
                <span style={{ width: `${(latest.tds / latest.gross) * 100}%`, background: 'rgba(255,255,255,0.38)' }} />
                <span style={{ width: `${((latest.deductions - latest.tds) / latest.gross) * 100}%`, background: '#2CC4B8' }} />
              </div>
              <div style={{ display: 'flex', gap: 14, marginTop: 8, fontSize: '0.72rem', color: 'rgba(255,255,255,0.65)', flexWrap: 'wrap' }}>
                <span>● Take-home {Math.round((latestSlip.net_pay / latest.gross) * 100)}%</span>
                <span style={{ color: 'rgba(255,255,255,0.8)' }}>● TDS {formatINRCompact(latest.tds)}</span>
                <span style={{ color: '#7FE3DA' }}>● PF and other {formatINRCompact(latest.deductions - latest.tds)}</span>
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="page-container">
        {payError && (
          <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
            <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{payError}</span></span>
          </div>
        )}
        {notice && <div role="status" className="list-row" style={{ marginBottom: 14 }}><span className="tone-icon teal"><CheckCircle2 size={14} /></span><span>{notice}</span></div>}
        {seesCompany && (
          <div className="seg" role="tablist" aria-label="Whose pay" style={{ marginBottom: 14 }}>
            <button type="button" role="tab" aria-selected={view === 'company'} onClick={() => setTab('company')}><Building2 size={14} /> Company payroll</button>
            <button type="button" role="tab" aria-selected={view === 'mine'} onClick={() => setTab('mine')}><Wallet size={14} /> My pay</button>
          </div>
        )}
        {view === 'mine' && <>
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">
              <span>Gross earned · {financialYear()}</span>
              <BadgeIndianRupee size={15} />
            </div>
            <div className="kpi-value">{loading ? '—' : <CountUp value={fy.gross} format={formatINRCompact} />}</div>
            <div className="kpi-meta">{fy.count} payslip{fy.count === 1 ? '' : 's'} paid since 1 April</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">
              <span>TDS deducted</span>
              <Receipt size={15} />
            </div>
            <div className="kpi-value">{loading ? '—' : <CountUp value={fy.tds} format={formatINRCompact} />}</div>
            <div className="kpi-meta">Reflected in Form 16 / 26AS</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">
              <span>EPF saved</span>
              <PiggyBank size={15} />
            </div>
            <div className="kpi-value">{loading ? '—' : fy.pfKnown ? <CountUp value={fy.epf} format={formatINRCompact} /> : 'Not available'}</div>
            <div className="kpi-meta">Your share and the employer’s</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">
              <span>Salary account</span>
              <Landmark size={15} />
            </div>
            <div className="kpi-value font-mono" style={{ fontSize: '1.5rem' }}>
              {latestSlip?.bank_last4 ? `•••• ${latestSlip.bank_last4}` : 'Not linked'}
            </div>
            <div className="kpi-meta">{latestSlip?.bank_last4 ? 'Your salary is paid here' : 'Ask HR to add your bank details'}</div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: '0.875rem', marginBottom: '1.25rem' }}>
          {/* Trend */}
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>Monthly pay</h2>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>Take-home vs deductions, last {trend.length} months</p>
              </div>
            </div>
            <div className="card-body">
              {trend.length === 0 ? (
                <div className="empty-state">No payslips yet — your first one appears after the month’s payroll run.</div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, height: 190, paddingTop: 10 }}>
                  {trend.map((s, i) => {
                    const b = breakdown(s);
                    const h = (b.gross / trendMax) * 100;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSelectedSlip(s)}
                        title={`${s.period}: ${formatINR(s.net_pay)} take-home`}
                        style={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
                      >
                        <span className="tabular-nums" style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{formatINRCompact(s.net_pay)}</span>
                        <span
                          style={{
                            width: '100%',
                            maxWidth: 46,
                            height: `${h}%`,
                            display: 'flex',
                            flexDirection: 'column-reverse',
                            borderRadius: 8,
                            overflow: 'hidden',
                            animation: `growY 900ms var(--ease-out) ${i * 70}ms both`,
                            transformOrigin: 'bottom',
                          }}
                        >
                          <span style={{ flex: s.net_pay, background: 'var(--brand-gradient)' }} />
                          <span style={{ flex: b.deductions, background: 'var(--surface-sunken)', borderBottom: '1px solid var(--surface-card)' }} />
                        </span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{s.period.slice(0, 3)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Latest breakdown */}
          <div className="atlas-card">
            <div className="card-header">
              <div>
                <h2>{latestSlip ? `${latestSlip.period} breakdown` : 'Breakdown'}</h2>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>What you earned and what was taken off</p>
              </div>
              {latestSlip && (
                <span className={`badge badge-dot ${latestSlip.status === 'paid' ? 'badge-success' : 'badge-yellow'}`}>
                  {latestSlip.status === 'paid' ? 'Credited' : 'Scheduled'}
                </span>
              )}
            </div>
            <div className="card-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 1.5rem' }}>
              {latest ? (
                <>
                  <div>
                    <div className="eyebrow" style={{ marginBottom: 4 }}>Earnings</div>
                    {latest.earnings.map(([label, v]) => <Row key={label} label={label} value={v} />)}
                    <Row label="Gross" value={latest.gross} strong />
                  </div>
                  <div>
                    <div className="eyebrow" style={{ marginBottom: 4 }}>Deductions</div>
                    {latest.cuts.map(([label, v]) => <Row key={label} label={label} value={v} negative />)}
                    <Row label="Total" value={latest.deductions} negative strong />
                  </div>
                </>
              ) : (
                <div className="empty-state" style={{ gridColumn: '1 / -1' }}>Nothing to break down yet.</div>
              )}
            </div>
          </div>
        </div>

        </>}

        {/* The whole company's payroll */}
        {view === 'company' && !loading && runs.length === 0 && (
          <div className="empty-state" style={{ marginBottom: '1.25rem' }}>
            <strong>No payroll has been calculated yet.</strong>
            <span>{canPay ? 'Check the salaries below, then calculate a month.' : `It shows here once ${payerFor(rights)} calculates it.`}</span>
          </div>
        )}
        {view === 'company' && runs.length > 0 && (
          <div className="atlas-card" style={{ marginBottom: '1.25rem' }}>
            <div className="card-header">
              <div>
                <h2>Payroll runs</h2>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  {pendingRun ? canPay ? `${pendingRun.period} is waiting for your approval.` : `${pendingRun.period} is waiting for ${payerFor(rights)} to approve and pay it.` : 'Every run is paid.'}
                </p>
              </div>
              <span className="badge badge-teal">
                <ShieldCheck size={12} /> Finance, HR and leadership only
              </span>
            </div>
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Organisation payroll runs">
              <table className="atlas-table">
                <thead>
                  <tr>
                    <th scope="col">Period</th>
                    <th scope="col">Pay date</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Employees</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Gross</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Deductions</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Net payout</th>
                    <th scope="col">Status</th>
                    <th scope="col" aria-label="Action" />
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.id}>
                      <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{run.period}{run.legal_entity_id && entities.length > 0 ? <div className="card-sub">{entities.find((e) => e.id === run.legal_entity_id)?.name}</div> : null}</td>
                      <td className="tabular-nums">{new Date(run.pay_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</td>
                      <td className="tabular-nums" style={{ textAlign: 'right' }}>{run.employees_count}</td>
                      <td className="tabular-nums" style={{ textAlign: 'right' }}>{formatINRCompact(run.gross_total)}</td>
                      <td className="tabular-nums" style={{ textAlign: 'right', color: 'var(--text-secondary)' }}>{formatINRCompact(Math.max(0, Number(run.gross_total) - Number(run.net_total)))}</td>
                      <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 600 }}>{formatINRCompact(run.net_total)}</td>
                      <td>
                        <span className={`badge badge-dot ${run.status === 'disbursed' ? 'badge-success' : 'badge-yellow'}`}>
                          {run.status === 'disbursed' ? 'Paid' : 'Needs approval'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center', whiteSpace: 'nowrap' }}>
                          {run.status === 'disbursed' && run.approved_by && <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>by {run.approved_by}</span>}
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => setViewRun(run)} aria-label={`See everyone in ${run.period} payroll`}>See people</button>
                          {run.status !== 'disbursed' && canPay && !Number.isNaN(Date.parse(`1 ${run.period}`)) && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => void recalculate(run)} disabled={!!disbursing}>Calculate again</button>
                          )}
                          {run.status !== 'disbursed' && canPay && (
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => setPayRun(run)} disabled={!!disbursing}>
                              <CheckCircle2 size={13} />
                              {disbursing === run.id ? 'Working…' : 'Approve & pay'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Payslip history */}
        {view === 'mine' && <div className="atlas-card">
          <div className="card-header">
            <h2>Payslips</h2>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Open any month for the full slip</span>
          </div>
          {payslips.length === 0 && !loading ? (
            <div className="card-body">
              <div className="empty-state">No payslips have been issued to you yet.</div>
            </div>
          ) : (
            <div className="table-scroll" tabIndex={0} role="region" aria-label="My payslips">
              <table className="atlas-table">
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Gross</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Deductions</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Take-home</th>
                    <th scope="col">Status</th>
                    <th scope="col" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {payslips.map((slip) => {
                    const b = breakdown(slip);
                    return (
                      <tr key={slip.id}>
                        <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{slip.period}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right' }}>{formatINR(b.gross)}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right', color: 'var(--atlas-danger-strong)' }}>−{formatINR(b.deductions)}</td>
                        <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 600 }}>{formatINR(slip.net_pay)}</td>
                        <td>
                          <span className={`badge badge-dot ${slip.status === 'paid' ? 'badge-success' : 'badge-yellow'}`}>
                            {slip.status === 'paid' ? 'Credited' : 'Scheduled'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelectedSlip(slip)}>
                              View
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => exportPayslipCSV(slip)} aria-label={`Download ${slip.period} CSV`}>
                              <Download size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>}
        {view === 'company' && seesSalaries && <PayrollEnginePanel rights={rights} runs={runs} onCalculated={loadData} />}
      </div>

      <RunPeopleDialog run={viewRun} onClose={() => setViewRun(null)} canPay={canPay} tally={tally && seesSalaries} />

      <AtlasDialog isOpen={Boolean(payRun)} onClose={() => setPayRun(null)} title={`Approve ${payRun?.period || ''} payroll?`} maxWidth={440}>
        {payRun && (
          <div className="stack" style={{ gap: 14 }}>
            <p style={{ fontSize: '0.88rem' }}>
              {payRun.employees_count} {payRun.employees_count === 1 ? 'person gets' : 'people get'} {formatINR(payRun.net_total)} in total. Everyone’s payslip changes to “Credited” and the run is closed. This cannot be undone here.
            </p>
            <p className="card-sub">Atlas does not move money. Send the salaries from your bank first. The bank list is under “See people”.</p>
            <div className="form-actions">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setPayRun(null)}>Cancel</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => { const id = payRun.id; setPayRun(null); void handleDisburseRun(id); }}><CheckCircle2 size={13} /> Yes, mark as paid</button>
            </div>
          </div>
        )}
      </AtlasDialog>

      {/* Payslip document */}
      <AtlasDialog
        isOpen={Boolean(selectedSlip)}
        onClose={() => setSelectedSlip(null)}
        title={selectedSlip ? `Payslip · ${selectedSlip.period}` : 'Payslip'}
        subtitle={orgInfo ? `${orgInfo.name}${orgInfo.address ? ` · ${orgInfo.address}` : ''}` : 'Organisation Payslip'}
        maxWidth={620}
      >
        {selectedSlip &&
          (() => {
            const b = breakdown(selectedSlip);
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, fontSize: '0.78rem' }}>
                  {[
                    ['Employee', user?.name || '—'],
                    ['Designation', user?.title || '—'],
                    ['Pay date', new Date(selectedSlip.pay_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })],
                    ['Employee ID', employeeCode || '—'],
                    ['Location', user?.location || '—'],
                    ['Bank', selectedSlip.bank_last4 ? `•••• ${selectedSlip.bank_last4}` : '—'],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <div style={{ color: 'var(--text-muted)' }}>{k}</div>
                      <div style={{ fontWeight: 550 }}>{v}</div>
                    </div>
                  ))}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 1.5rem', padding: '0.75rem 1rem', borderRadius: 'var(--radius-md)', background: 'var(--surface-subtle)' }}>
                  <div>
                    <div className="eyebrow" style={{ marginBottom: 2 }}>Earnings</div>
                    {b.earnings.map(([label, v]) => <Row key={label} label={label} value={v} />)}
                    <Row label="Gross earnings" value={b.gross} strong />
                  </div>
                  <div>
                    <div className="eyebrow" style={{ marginBottom: 2 }}>Deductions</div>
                    {b.cuts.map(([label, v]) => <Row key={label} label={label} value={v} negative />)}
                    <Row label="Total deductions" value={b.deductions} negative strong />
                  </div>
                </div>

                <div
                  style={{
                    position: 'relative',
                    overflow: 'hidden',
                    padding: '1rem 1.25rem',
                    borderRadius: 'var(--radius-md)',
                    background: 'var(--surface-stage)',
                    color: '#fff',
                  }}
                >
                  <div style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.6)' }}>Net pay</div>
                  <div className="tabular-nums" style={{ fontSize: '2rem', fontWeight: 600, letterSpacing: '-0.04em' }}>
                    {formatINR(selectedSlip.net_pay)}
                  </div>
                  <div className="font-serif-accent" style={{ fontSize: '0.98rem', color: '#FFC9A6' }}>
                    Rupees {rupeesInWords(selectedSlip.net_pay)} only
                  </div>
                </div>

                <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  This is a system-generated payslip and does not need a signature.{b.pf && b.pf.employer > 0 ? ` Your employer also pays ${formatINR(b.pf.employer)} into your PF.` : ''}
                </p>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => window.print()}>
                    <Printer size={14} /> Print
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => {
                      const pdf = buildSimplePdfBlob(
                        `${orgInfo?.name || 'Atlas OS'} — Payslip (${selectedSlip.period})`,
                        [
                          `Employee: ${user?.name || ''}`,
                          `Pay Date: ${selectedSlip.pay_date}`,
                          `Bank: ${selectedSlip.bank_last4 ? '****' + selectedSlip.bank_last4 : 'N/A'}`,
                          ...b.earnings.map(([label, v]) => `${label}: INR ${v}`),
                          `Gross Earnings: INR ${b.gross}`,
                          ...b.cuts.map(([label, v]) => `${label}: INR -${v}`),
                          `Net Pay: INR ${selectedSlip.net_pay}`,
                          `In Words: Rupees ${rupeesInWords(selectedSlip.net_pay)} only`,
                        ]
                      );
                      triggerDownload(pdf, `payslip-${selectedSlip.period.replace(/\s+/g, '-')}.pdf`);
                    }}
                  >
                    <Download size={14} /> Download PDF
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => exportPayslipCSV(selectedSlip)}>
                    <Download size={14} /> Download CSV
                  </button>
                </div>
              </div>
            );
          })()}
      </AtlasDialog>
    </div>
  );
};
