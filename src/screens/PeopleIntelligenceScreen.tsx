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
  PeopleIntelligenceDashboard,
  peopleIntelService,
} from '../services/peopleIntelService';

interface PeopleIntelligenceScreenProps {
  navigate: (path: string) => void;
}

export const PeopleIntelligenceScreen: React.FC<PeopleIntelligenceScreenProps> = () => {
  const [loading, setLoading] = useState(true);
  const [dash, setDash] = useState<PeopleIntelligenceDashboard | null>(null);
  const [depts, setDepts] = useState<Array<{ id: string; name: string }>>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [fDept, setFDept] = useState('');
  const [fBranch, setFBranch] = useState('');
  const [fFrom, setFFrom] = useState(() => new Date(Date.now() - 180 * 86_400_000).toISOString().slice(0, 10));
  const [fTo, setFTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, depRes, brRes] = await Promise.all([
        peopleIntelService.getDashboard({ deptId: fDept || undefined, branchId: fBranch || undefined, fromDate: fFrom, toDate: fTo }),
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
              <span className="badge">{dash?.pulse_enabled ? 'Pulse survey feed connected' : 'Pulse disabled · Core HR metrics only'}</span>
            </div>
            <h1 className="hero-title">People <em>Intelligence</em></h1>
            <p className="hero-subtitle">Aggregate workforce trends across headcount, attrition, absenteeism, tenure, and planning — never employee surveillance.</p>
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

      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
        ) : !dash || !ov ? null : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              <ShieldCheck size={13} color="var(--kesar-500)" /> {dash.privacy_note}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
              {[
                ['Total Workforce', ov.total_workforce],
                ['Active', ov.active_employees],
                ['New Joiners', ov.new_joiners],
                ['Exits (Vol/Inv)', `${ov.exits} (${ov.voluntary_exits}/${ov.involuntary_exits})`],
                ['Attrition Rate', `${ov.attrition_rate_pct}%`],
                ['Absenteeism', `${ov.absenteeism_rate_pct}%`],
                ['Mgr : Emp Ratio', `1 : ${ov.manager_to_employee_ratio}`],
              ].map(([lbl, val]) => (
                <div key={String(lbl)} className="atlas-card" style={{ padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{lbl}</div>
                  <div className="tabular-nums" style={{ fontSize: '1.2rem', fontWeight: 700, marginTop: 3 }}>{val}</div>
                </div>
              ))}
            </div>

            <div className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontWeight: 700, fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={14} color="var(--kesar-500)" /> Data-Backed Workforce Insights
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
                <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Aggregate Leave Utilisation</div>
                {dash.leave_utilisation.length === 0 ? <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No approved leaves in range.</div> : dash.leave_utilisation.map((l) => (
                  <div key={l.leave_type} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border-subtle)', fontSize: '0.8rem' }}>
                    <span>{l.leave_type} ({l.requests} req)</span><strong className="tabular-nums">{l.days} d</strong>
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
