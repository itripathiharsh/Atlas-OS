import React, { useEffect, useState } from 'react';
import { BarChart3, Download, AlertCircle, Loader2 } from 'lucide-react';
import { usersService } from '../services/usersService';
import { hrms2026Service } from '../services/hrms2026Service';
import { leaveService } from '../services/calendarLeaveService';
import { expensesService } from '../services/expensesService';
import { buildCsvBlob, triggerDownload } from '../services/payrollEngineService';

interface ReportsScreenProps {
  navigate: (path: string) => void;
}

type ReportTab = 'employees' | 'attendance' | 'leave' | 'payroll' | 'expenses';

export const ReportsScreen: React.FC<ReportsScreenProps> = () => {
  const [tab, setTab] = useState<ReportTab>('employees');
  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        if (tab === 'employees') {
          const data = await usersService.getAllUsers();
          setRows(data.map((u) => ({ name: u.name, email: u.email, role: u.role, department: u.department_name, status: u.account_status, location: u.location })));
        } else if (tab === 'attendance') {
          const data = await hrms2026Service.getAttendanceLogs();
          setRows(data.map((l) => ({ date: l.work_date, user_id: l.user_id, clock_in: l.clock_in, clock_out: l.clock_out || '', mode: l.work_mode, hours: l.hours_worked, status: l.status })));
        } else if (tab === 'leave') {
          const data = await leaveService.getAllVisibleLeaveRequests();
          setRows(data.map((r: any) => ({ user: r.requesterName || r.user_id, type: r.leave_type, start: r.start_date, end: r.end_date, days: r.total_days, status: r.status })));
        } else if (tab === 'payroll') {
          const data = await hrms2026Service.getPayrollRuns();
          setRows(data.map((p) => ({ period: p.period, pay_date: p.pay_date, employees: p.employees_count, gross: p.gross_total, tax: p.tax_total, net: p.net_total, status: p.status })));
        } else {
          const data = await expensesService.getClaims();
          setRows(data.map((c) => ({ title: c.title, category: c.category, amount: c.amount, status: c.status, reimbursement: c.reimbursement_status, date: c.submitted_at })));
        }
      } catch (e: any) {
        setErr(e?.message || 'Failed to generate report');
      } finally {
        setLoading(false);
      }
    })();
  }, [tab]);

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
            <span className="badge badge-yellow"><BarChart3 size={11} /> Operational Reporting</span>
            <h1 className="hero-title">Reports &amp; <em>exports</em></h1>
            <p className="hero-subtitle">Permission-scoped Employee, Attendance, Leave, Payroll, and Expense reports with CSV export.</p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" disabled={rows.length === 0} onClick={exportCsv}>
            <Download size={14} /> Export CSV ({rows.length})
          </button>
        </div>
      </section>

      <div className="page-container stack">
        {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}
        <div className="seg" role="tablist">
          {(['employees', 'attendance', 'leave', 'payroll', 'expenses'] as ReportTab[]).map((t) => (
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
