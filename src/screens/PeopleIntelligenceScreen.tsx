import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  LineChart,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  PeopleEcosystemV2Dashboard,
  peopleIntelService,
} from '../services/peopleIntelService';
import { dayFromNow, getLocalDateString } from '../lib/dateUtils';
import { daysText, leaveName } from '../lib/leaveTypes';
import { HorizontalBarChart } from '../components/intel/IntelCharts';

interface PeopleIntelligenceScreenProps {
  navigate: (path: string) => void;
}

export const PeopleIntelligenceScreen: React.FC<PeopleIntelligenceScreenProps> = () => {
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'overview' | 'planning' | 'ecosystem' | 'insights'>('overview');
  const [dash, setDash] = useState<PeopleEcosystemV2Dashboard | null>(null);
  const [planDept, setPlanDept] = useState('');
  const [planQuarter, setPlanQuarter] = useState('Q1 2027');
  const [planHC, setPlanHC] = useState(25);
  const [planVac, setPlanVac] = useState(2);
  const [planNotes, setPlanNotes] = useState('');
  const [depts, setDepts] = useState<Array<{ id: string; name: string }>>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [fDept, setFDept] = useState('');
  const [fBranch, setFBranch] = useState('');
  const [fFrom, setFFrom] = useState(() => dayFromNow(-180));
  const [fTo, setFTo] = useState(() => getLocalDateString());
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, depRes, brRes] = await Promise.all([
        peopleIntelService.getEcosystemV2({ deptId: fDept || undefined, branchId: fBranch || undefined, fromDate: fFrom, toDate: fTo }),
        supabase.from('departments').select('id, name').order('name'),
        supabase.from('branches').select('id, name').order('name'),
      ]);
      setDash(dRes);
      setDepts(depRes.data || []);
      setBranches(brRes.data || []);
    } catch (e: any) {
      setError(e?.message || 'Restricted or unavailable: HR, CEO, or Admin access required.');
    } finally {
      setLoading(false);
    }
  }, [fDept, fBranch, fFrom, fTo]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const ov = dash?.overview;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow"><LineChart size={11} /> People Intelligence Add-on</span>
              <span className="badge">{dash?.pulse_enabled ? 'Includes Pulse surveys' : 'Pulse surveys are off'}</span>
            </div>
            <h1 className="hero-title">People <em>Intelligence</em></h1>
            <p className="hero-subtitle">Company totals for headcount, people leaving, absence and hiring plans. It never shows one person’s data.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {dash && (
              <button type="button" className="btn btn-primary btn-sm" onClick={async () => {
                try { await peopleIntelService.saveSnapshot(dash); setNotice('Saved today’s workforce snapshot.'); } catch (e: any) { setError(e?.message || 'Could not save snapshot.'); }
              }}>
                <Save size={13} /> Save Snapshot
              </button>
            )}
            <button type="button" className="btn btn-outline btn-sm" disabled={loading} onClick={() => void loadAll()}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : undefined} /> Refresh
            </button>
          </div>
        </div>
      </section>

      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 92 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {([
            ['overview', 'Workforce Overview'],
            ['planning', 'Workforce Planning'],
            ['ecosystem', 'OKR, LMS & Compliance Signals'],
            ['insights', 'Structured Insights'],
          ] as const).map(([k, lbl]) => (
            <button key={k} type="button" className={`btn btn-sm ${tab === k ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab(k)}>{lbl}</button>
          ))}
        </div>

        <div className="atlas-card" style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select className="atlas-input" style={{ width: 'auto' }} value={fDept} onChange={(e) => setFDept(e.target.value)}>
            <option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <select className="atlas-input" style={{ width: 'auto' }} value={fBranch} onChange={(e) => setFBranch(e.target.value)}>
            <option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <input type="date" className="atlas-input" style={{ width: 'auto' }} value={fFrom} onChange={(e) => setFFrom(e.target.value)} />
          <input type="date" className="atlas-input" style={{ width: 'auto' }} value={fTo} onChange={(e) => setFTo(e.target.value)} />
        </div>

        {(notice || error) && (
          <div role="status" className={`list-row ${error ? 'tone-danger' : ''}`}>
            <span className={`tone-icon ${error ? 'danger' : 'teal'}`}>{error ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}</span>
            <span className="list-row-main" style={{ fontSize: '0.8rem', whiteSpace: 'normal' }}>{error || notice}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNotice(null); setError(null); }}><X size={12} /></button>
          </div>
        )}

        {loading ? (
          <div className="skeleton" style={{ height: 260, borderRadius: 'var(--radius-xl)' }} />
        ) : !dash || !ov ? null : tab === 'planning' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <form
              className="atlas-card card-body"
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await peopleIntelService.saveWorkforcePlan({ departmentId: planDept || null, targetQuarter: planQuarter, plannedHeadcount: planHC, openVacancies: planVac, assumptions: planNotes });
                  setNotice(`Workforce plan saved for ${planQuarter}.`);
                  setPlanNotes('');
                  await loadAll();
                } catch (err2: any) { setError(err2?.message || 'Could not save plan.'); }
              }}
            >
              <label className="atlas-field"><span className="atlas-label">Quarter</span><input className="atlas-input" required value={planQuarter} onChange={(e) => setPlanQuarter(e.target.value)} /></label>
              <label className="atlas-field"><span className="atlas-label">Department</span><select className="atlas-input" value={planDept} onChange={(e) => setPlanDept(e.target.value)}><option value="">Organisation-wide</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
              <label className="atlas-field"><span className="atlas-label">Planned HC</span><input className="atlas-input" type="number" min={0} value={planHC} onChange={(e) => setPlanHC(Number(e.target.value))} /></label>
              <label className="atlas-field"><span className="atlas-label">Open Vacancies</span><input className="atlas-input" type="number" min={0} value={planVac} onChange={(e) => setPlanVac(Number(e.target.value))} /></label>
              <label className="atlas-field" style={{ flex: 1, minWidth: 180 }}><span className="atlas-label">Assumptions</span><input className="atlas-input" value={planNotes} onChange={(e) => setPlanNotes(e.target.value)} placeholder="Hiring ramp / attrition buffer..." /></label>
              <button type="submit" className="btn btn-primary btn-sm"><Save size={13} /> Save Plan</button>
            </form>
            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Configured Workforce Plans</div>
              {dash.workforce_plans.length === 0 ? <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No workforce plans saved yet.</div> : dash.workforce_plans.map((wp) => (
                <div key={wp.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: '0.8rem', flexWrap: 'wrap', gap: 6 }}>
                  <span><strong>{wp.target_quarter}</strong> · {wp.department_name} {wp.assumptions ? `— ${wp.assumptions}` : ''}</span>
                  <span className="tabular-nums">Planned: <strong>{wp.planned_headcount}</strong> · Vacancies: <strong>{wp.open_vacancies}</strong></span>
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'ecosystem' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Performance &amp; OKRs (Aggregate)</div>
              {!dash.performance_okrs_enabled || !dash.okr_summary ? (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Performance &amp; OKRs add-on is disabled.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem' }}>
                  <div>Goals tracked: <strong>{dash.okr_summary.total_goals}</strong> · Avg progress: <strong>{dash.okr_summary.avg_goal_progress_pct}%</strong></div>
                  <div>Review completion: <strong>{dash.okr_summary.review_completion_pct}%</strong> · Skill gaps: <strong>{dash.okr_summary.competency_gaps_count}</strong></div>
                  <HorizontalBarChart items={dash.okr_summary.by_department.map((d) => ({ label: d.department, value: d.avg_progress, meta: `(${d.goals} goals, %)` }))} />
                </div>
              )}
            </div>
            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>LMS Mandatory Training (Aggregate)</div>
              {!dash.lms_enabled || !dash.lms_summary ? (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>LMS add-on is disabled.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem' }}>
                  <div>Completion: <strong>{dash.lms_summary.completion_rate_pct}%</strong> · Mandatory pending: <strong>{dash.lms_summary.mandatory_pending}</strong></div>
                  <div>Learning hrs: <strong>{dash.lms_summary.learning_hours_completed}h</strong> · Expiring certs (30d): <strong>{dash.lms_summary.expiring_certificates_30d}</strong></div>
                  {dash.lms_summary.by_department.map((d) => (
                    <div key={d.department} style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', padding: '3px 0' }}>
                      <span>{d.department}</span><strong className="tabular-nums">{d.completion_pct}% ({d.mandatory_pending} pending)</strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="atlas-card card-body">
              <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Document Compliance &amp; Cost</div>
              {dash.doc_intel_enabled && dash.doc_compliance ? (
                <div style={{ fontSize: '0.8rem', marginBottom: 10 }}>
                  Pending verification: <strong>{dash.doc_compliance.pending_verification}</strong> · Expiring (30d): <strong>{dash.doc_compliance.expiring_30d}</strong> · Expired: <strong>{dash.doc_compliance.expired}</strong>
                </div>
              ) : <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: 8 }}>Document Intelligence disabled.</div>}
              {dash.payroll_intel_enabled && dash.workforce_cost ? (
                <div style={{ fontSize: '0.8rem', borderTop: '1px solid var(--border-subtle)', paddingTop: 8 }}>
                  Latest payroll ({dash.workforce_cost.latest_period}): <strong>₹{Number(dash.workforce_cost.latest_gross).toLocaleString('en-IN')}</strong><br />
                  Avg cost / employee: <strong>₹{Number(dash.workforce_cost.avg_cost_per_employee).toLocaleString('en-IN')}</strong>
                </div>
              ) : <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Payroll &amp; Expense Intel disabled or no cycles.</div>}
            </div>
          </div>
        ) : tab === 'insights' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {(dash.structured_insights || []).map((si, idx) => (
              <div key={idx} className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: '0.8rem' }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span className="badge badge-yellow">{si.kind}</span><strong>{si.observation}</strong></div>
                <div style={{ color: 'var(--text-secondary)' }}><strong>Period:</strong> {si.period} · <strong>Metric:</strong> <code>{si.metric}</code> · <strong>Baseline:</strong> {si.baseline}</div>
                <div style={{ color: 'var(--text-secondary)' }}><strong>Affected:</strong> {si.affected}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}><strong>Possible interpretation (non-causal):</strong> {si.interpretation}</div>
              </div>
            ))}
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              <ShieldCheck size={13} color="var(--kesar-500)" /> {dash.privacy_note}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
              {[
                ['Worked here in this period', ov.total_workforce],
                ['Work here now', ov.active_employees],
                ['Joined', ov.new_joiners],
                ['Left', ov.involuntary_exits ? `${ov.exits} (${ov.involuntary_exits} let go)` : ov.exits],
                ['Share who left', `${ov.attrition_rate_pct}%`],
                ['Days lost to sick, casual or unpaid leave', `${ov.absenteeism_rate_pct}%`],
                ['People per manager', ov.manager_to_employee_ratio],
              ].map(([lbl, val]) => (
                <div key={String(lbl)} className="atlas-card" style={{ padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{lbl}</div>
                  <div className="tabular-nums" style={{ fontSize: '1.2rem', fontWeight: 700, marginTop: 3 }}>{val}</div>
                </div>
              ))}
            </div>

            <div className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={14} color="var(--kesar-500)" /> What stands out
              </div>
              {dash.insights.map((ins, i) => (
                <div key={i} style={{ fontSize: '0.8rem', padding: '7px 10px', borderRadius: 8, background: 'var(--surface-subtle)', display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span className="badge badge-outline" style={{ fontSize: '0.62rem' }}>{ins.kind}</span>
                  <span>{ins.message}</span>
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 12 }}>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Department Headcount</div>
                {dash.by_department.map((d) => (
                  <div key={d.department} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: '0.8rem' }}>
                    <span>{d.department}</span><span className="tabular-nums"><strong>{d.headcount}</strong> ({d.exits} exit)</span>
                  </div>
                ))}
              </div>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Branch Distribution</div>
                {dash.by_branch.map((b) => (
                  <div key={b.branch} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: '0.8rem' }}>
                    <span>{b.branch}</span><strong className="tabular-nums">{b.headcount}</strong>
                  </div>
                ))}
              </div>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Tenure &amp; Employment Type</div>
                {dash.tenure_distribution.map((t) => (
                  <div key={t.bucket} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: '0.8rem' }}>
                    <span>{t.bucket}</span><strong className="tabular-nums">{t.count}</strong>
                  </div>
                ))}
              </div>
              <div className="atlas-card card-body">
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Approved leave</div>
                {dash.leave_utilisation.length === 0 ? <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No approved leaves in range.</div> : dash.leave_utilisation.map((l) => (
                  <div key={l.leave_type} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: '0.8rem' }}>
                    <span>{leaveName(l.leave_type)}, {l.requests} {l.requests === 1 ? 'request' : 'requests'}</span><strong className="tabular-nums">{daysText(l.days)}</strong>
                  </div>
                ))}
              </div>
            </div>

            <div className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.9rem' }}>
                Workforce Forecast (6 months) <span className="badge badge-yellow" style={{ fontSize: '0.62rem' }}>ESTIMATE</span>
              </div>
              <div style={{ fontSize: '0.82rem' }}>
                Projected headcount: <strong>{dash.forecast.projected_headcount_6m}</strong> · Expected aggregate exits: <strong>{dash.forecast.estimated_exits_6m}</strong>
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Assumptions: {dash.forecast.assumptions}</div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Confidence: {dash.forecast.confidence}</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
