import React, { useEffect, useState } from 'react';
import { BarChart3, Download, AlertCircle, Loader2 } from 'lucide-react';
import { usersService } from '../services/usersService';
import { hrms2026Service } from '../services/hrms2026Service';
import { leaveService } from '../services/calendarLeaveService';
import { expensesService } from '../services/expensesService';
import { formatDay } from '../lib/dateUtils';
import { hoursText, WORK_MODE_LABEL } from '../lib/attendance';
import { useAuth } from '../context/AuthContext';
import { organisationService } from '../services/organisationService';
import { buildCsvBlob, triggerDownload } from '../services/payrollEngineService';

interface ReportsScreenProps {
  navigate: (path: string) => void;
}

const DAY = (v?: string | null) => formatDay(v, { year: 'numeric' });
const WORDS = (v?: string | null) => (v || '').replace(/_/g, ' ');

type ReportTab = 'employees' | 'attendance' | 'leave' | 'payroll' | 'expenses';

export const ReportsScreen: React.FC<ReportsScreenProps> = () => {
  const { user } = useAuth();
  // Managers report on their own people. Payroll totals are for HR and leadership.
  const teamOnly = user?.role === 'manager';
  // Finance gets the money reports for the whole company, next to any their own role gives them.
  const moneyOnly = Boolean(user?.is_finance) && !['super_admin', 'admin', 'ceo', 'hr', 'manager'].includes(user?.role || '');
  const tabs: ReportTab[] = moneyOnly ? ['payroll', 'expenses'] : teamOnly && !user?.is_finance ? ['employees', 'attendance', 'leave', 'expenses'] : ['employees', 'attendance', 'leave', 'payroll', 'expenses'];
  const [tab, setTab] = useState<ReportTab>(tabs[0]);
  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const people = (await usersService.getAllUsers()).filter((u) => u.role !== 'guest');
        const nameOf = (id: string) => people.find((p) => p.id === id)?.name || 'Former colleague';
        const team = teamOnly && user ? new Set((await organisationService.getReportingSubtree(user.id)).map((r) => r.user_id)) : null;
        if (tab === 'employees') {
          setRows(people.filter((u) => !team || team.has(u.id)).sort((a, b) => a.name.localeCompare(b.name))
            .map((u) => ({ name: u.name, email: u.email, role: WORDS(u.role), department: u.department_name, reports_to: u.manager_name || '', status: u.account_status, location: u.location })));
        } else if (tab === 'attendance') {
          const data = await hrms2026Service.getAttendanceLogs();
          setRows(data.map((l) => ({ date: DAY(l.work_date), name: nameOf(l.user_id), clock_in: l.clock_in, clock_out: l.clock_out || '', working_from: WORK_MODE_LABEL[l.work_mode], hours: l.status === 'clocked_in' ? '' : hoursText(Number(l.hours_worked)), status: l.status === 'clocked_in' ? 'on shift' : WORDS(l.attendance_status || 'present') })));
        } else if (tab === 'leave') {
          const data = await leaveService.getAllVisibleLeaveRequests();
          setRows(data.map((r: any) => ({ name: r.requesterName || nameOf(r.user_id), type: r.leave_type === 'annual' ? 'earned' : r.leave_type, start: DAY(r.start_date), end: DAY(r.end_date), days: r.total_days, status: r.status })));
        } else if (tab === 'payroll') {
          const data = await hrms2026Service.getPayrollRuns();
          setRows(data.map((p) => ({ period: p.period, pay_date: DAY(p.pay_date), employees: p.employees_count, gross: p.gross_total, tax: p.tax_total, net: p.net_total, status: WORDS(p.status) })));
        } else {
          const data = await expensesService.getClaims();
          setRows(data.map((c) => ({ date: DAY(c.expense_date || c.submitted_at), name: nameOf(c.user_id), title: c.title, category: c.category, amount: c.amount, status: c.status, reimbursement: WORDS(c.reimbursement_status) })));
        }
      } catch (e: any) {
        setErr(e?.message || 'Failed to generate report');
      } finally {
        setLoading(false);
      }
    })();
  }, [tab, teamOnly, user?.id]);

  const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
  const exportCsv = () => {
    if (rows.length === 0) return;
    triggerDownload(buildCsvBlob(headers, rows.map((r) => headers.map((h) => r[h]))), `atlas-report-${tab}.csv`);
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <span className="badge badge-yellow"><BarChart3 size={11} /> Reports</span>
            <h1 className="hero-title">Reports &amp; <em>exports</em></h1>
            <p className="hero-subtitle">{moneyOnly ? 'Payroll and expenses for the whole company, ready to download.' : teamOnly ? 'Your team’s people, attendance, leave and expenses, ready to download.' : 'People, attendance, leave, payroll and expenses for the whole company, ready to download.'}</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" disabled={rows.length === 0} onClick={exportCsv}>
            <Download size={14} /> Export CSV ({rows.length})
          </button>
        </div>
      </section>

      <div className="page-container stack">
        {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}
        <div className="seg" role="tablist">
          {tabs.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} style={{ textTransform: 'capitalize' }}>{t}</button>
          ))}
        </div>

        <div className="atlas-card" style={{ overflow: 'hidden' }}>
          {loading ? <div className="card-body"><Loader2 size={15} className="animate-spin" /> Loading report…</div> : rows.length === 0 ? (
            <div className="card-body"><div className="empty-state">No records available for this report.</div></div>
          ) : (
            <div className="table-scroll">
              <table className="atlas-table">
                <thead><tr>{headers.map((h) => <th key={h} style={{ textTransform: 'capitalize' }}>{h.replace(/_/g, ' ')}</th>)}</tr></thead>
                <tbody>
                  {rows.slice(0, 200).map((r, idx) => (
                    <tr key={idx}>{headers.map((h) => <td key={h}>{String(r[h] ?? '')}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
