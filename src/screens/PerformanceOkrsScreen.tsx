import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Lock,
  Plus,
  Shield,
  Target,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { KrMeasurementType, perfOkrsService, PerfOkrsDashboard } from '../services/perfOkrsService';
import { lmsService } from '../services/lmsService';
import { usersService } from '../services/usersService';
import { AtlasDialog } from '../components/AtlasDialog';

interface PerformanceOkrsScreenProps {
  navigate: (path: string) => void;
}

export const PerformanceOkrsScreen: React.FC<PerformanceOkrsScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const isHR = accessControlService.isHR(user);
  const isMgr = accessControlService.isManagerOrAbove(user?.role);
  const [tab, setTab] = useState<'okrs' | 'reviews' | 'feedback360' | 'continuous' | 'competencies' | 'pips'>('okrs');
  const [dash, setDash] = useState<PerfOkrsDashboard | null>(null);
  const [gaps, setGaps] = useState<any[]>([]);
  const [agg360, setAgg360] = useState<any[]>([]);
  const [devProgress, setDevProgress] = useState<any>({ lms_enabled: false, items: [] });
  const [continuous, setContinuous] = useState<any[]>([]);
  const [cfForm, setCfForm] = useState({ toUserId: '', kind: 'appreciation' as 'appreciation' | 'recognition' | 'development' | 'suggestion', visibility: 'manager_and_employee' as 'private' | 'manager_and_employee' | 'public', message: '' });
  const [people, setPeople] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [goalOpen, setGoalOpen] = useState(false);
  const [goalForm, setGoalForm] = useState({ title: '', description: '', goalLevel: 'individual' as const, cycle: 'Q4 2026', priority: 'high' });

  const [krTargetGoalId, setKrTargetGoalId] = useState<string | null>(null);
  const [krForm, setKrForm] = useState<{ title: string; type: KrMeasurementType; start: string; target: string; current: string; unit: string; milestonesText: string }>({
    title: '', type: 'numeric', start: '0', target: '100', current: '0', unit: '%', milestonesText: 'Design\nBuild\nLaunch',
  });

  const [fbOpen, setFbOpen] = useState<{ requestId: string; subject: string; isAnon: boolean } | null>(null);
  const [fbForm, setFbForm] = useState({ rating: 4, strengths: '', improvements: '' });

  const [cycleForm, setCycleForm] = useState({ name: '', cadence: 'quarterly' as const, startDate: '2027-01-01', endDate: '2027-03-31' });
  const [compForm, setCompForm] = useState({ code: '', name: '', category: 'Core', expectedLevel: 3 });
  const [pipOpen, setPipOpen] = useState(false);
  const [pipForm, setPipForm] = useState({ employeeId: '', title: '', objectives: '', expectedOutcomes: '', reviewDate: '2027-02-28' });

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [d, g, f, dp, cf] = await Promise.all([
        perfOkrsService.getDashboard(),
        perfOkrsService.getCompetencyGaps().catch(() => []),
        perfOkrsService.get360Aggregated().catch(() => []),
        perfOkrsService.getEmployeeDevProgress().catch(() => ({ lms_enabled: false, items: [] })),
        perfOkrsService.getContinuousFeedback().catch(() => []),
      ]);
      setDash(d);
      setGaps(g);
      setAgg360(f);
      setDevProgress(dp);
      setContinuous(cf);
    } catch (e: any) {
      setErr(e?.message || 'Could not load Performance & OKRs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    usersService.getPeopleDirectory().then((p) => setPeople(p.map((x) => ({ id: x.id, name: x.name })))).catch(() => {});
  }, []);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !goalForm.title.trim()) return;
    try {
      await perfOkrsService.createGoal({ ownerId: user.id, ...goalForm });
      setGoalOpen(false);
      setGoalForm({ title: '', description: '', goalLevel: 'individual', cycle: 'Q4 2026', priority: 'high' });
      setNotice('Objective created.');
      await load();
    } catch (e: any) { setErr(e?.message); }
  };

  const handleAddKr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !krTargetGoalId || !krForm.title.trim()) return;
    try {
      const milestones = krForm.type === 'milestone'
        ? krForm.milestonesText.split('\n').map((s) => s.trim()).filter(Boolean).map((label) => ({ label, done: false }))
        : [];
      await perfOkrsService.addKeyResult({
        goalId: krTargetGoalId,
        ownerId: user.id,
        title: krForm.title.trim(),
        measurementType: krForm.type,
        startValue: Number(krForm.start) || 0,
        targetValue: Number(krForm.target) || 100,
        currentValue: Number(krForm.current) || 0,
        unit: krForm.unit,
        milestones,
        binaryCompleted: false,
      });
      setKrTargetGoalId(null);
      setNotice('Key Result added — progress auto-calculates server-side.');
      await load();
    } catch (e: any) { setErr(e?.message); }
  };

  const avgOkr = dash?.goals.length
    ? Math.round(dash.goals.reduce((s, g) => s + (g.progress || 0), 0) / dash.goals.length)
    : 0;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span className="badge badge-yellow"><Target size={11} /> Performance &amp; OKRs Add-on</span>
              <span className="badge badge-outline">Extends Core Goals &amp; Kudos</span>
            </div>
            <h1 className="hero-title">Align &amp; <em>grow</em></h1>
            <p className="hero-subtitle">
              Multi-level OKRs with percentage, numeric, milestone, and binary KRs, review cycles, truly anonymous 360 feedback, competency gaps linked to LMS, and restricted PIPs.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/performance')}>Core Kudos &amp; View</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setGoalOpen(true)}>
              <Plus size={14} /> New Objective
            </button>
          </div>
        </div>
      </section>

      <div className="page-container stack">
        {notice && (
          <div role="status" className="list-row">
            <span className="tone-icon teal"><CheckCircle2 size={15} /></span>
            <span className="list-row-main">{notice}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
          </div>
        )}
        {err && (
          <div role="alert" className="list-row tone-danger">
            <span className="tone-icon danger"><AlertCircle size={15} /></span>
            <span className="list-row-main">{err}</span>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          {[
            ['Objectives', dash?.goals.length ?? 0],
            ['Avg OKR Progress', `${avgOkr}%`],
            ['Review Cycles', dash?.cycles.length ?? 0],
            ['Pending 360s', dash?.my_360_pending.length ?? 0],
            ['Skill Gaps', gaps.length],
            ['Active PIPs', dash?.pips.filter((p) => p.status === 'active').length ?? 0],
          ].map(([label, val]) => (
            <div key={String(label)} className="atlas-card card-body">
              <div className="card-sub" style={{ fontSize: '0.72rem' }}>{label}</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: 4 }} className="tabular-nums">{val}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {([
            ['okrs', 'OKRs & Goals', Target],
            ['reviews', 'Review Cycles', ClipboardList],
            ['feedback360', '360° Feedback', Users],
            ['continuous', 'Continuous Feedback', Award],
            ['competencies', 'Competencies & Gaps', Award],
            ['pips', 'PIPs (Restricted)', Lock],
          ] as const).map(([key, label, Icon]) => (
            <button key={key} type="button" className={`btn btn-sm ${tab === key ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab(key)}>
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading Performance &amp; OKRs…</div>
        ) : tab === 'okrs' ? (
          <div className="stack">
            {(dash?.goals || []).length === 0 ? (
              <div className="atlas-card card-body empty-state">No objectives yet. Create an org, department, team, or individual objective and attach measurable Key Results.</div>
            ) : dash!.goals.map((g) => (
              <div key={g.id} className="atlas-card card-body stack">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong>{g.title}</strong>
                      <span className="badge badge-outline" style={{ fontSize: '0.62rem' }}>{g.goal_level}</span>
                      <span className={`badge ${g.status === 'completed' ? 'badge-success' : g.status === 'at_risk' ? 'badge-danger' : 'badge-yellow'}`} style={{ fontSize: '0.62rem' }}>{g.status.replace('_', ' ')}</span>
                    </div>
                    <div className="card-sub">{g.owner_name} · {g.cycle} · Priority: {g.priority}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontWeight: 700, fontSize: '1.1rem' }} className="tabular-nums">{g.progress}%</span>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setKrTargetGoalId(g.id)}><Plus size={12} /> Add KR</button>
                  </div>
                </div>
                {g.krs.length > 0 && (
                  <div className="stack" style={{ gap: 6 }}>
                    {g.krs.map((kr) => (
                      <div key={kr.id} className="list-row">
                        <div className="list-row-main">
                          <div style={{ fontSize: '0.82rem', fontWeight: 550 }}>
                            {kr.title} <span className="badge badge-outline" style={{ fontSize: '0.6rem', marginLeft: 4 }}>{kr.measurement_type}</span>
                          </div>
                          <div className="card-sub">
                            {kr.measurement_type === 'numeric' && `${kr.current_value} / ${kr.target_value} ${kr.unit || ''}`}
                            {kr.measurement_type === 'percentage' && `${kr.current_value}%`}
                            {kr.measurement_type === 'binary' && (kr.binary_completed ? 'Completed' : 'Not done')}
                            {kr.measurement_type === 'milestone' && `${(kr.milestones || []).filter((m) => m.done).length}/${(kr.milestones || []).length} milestones`}
                          </div>
                        </div>
                        <span className="badge badge-yellow tabular-nums">{kr.progress_pct}%</span>
                        {kr.measurement_type === 'binary' && !kr.binary_completed && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={async () => {
                            await perfOkrsService.updateKeyResult(kr.id, { binary_completed: true });
                            await load();
                          }}>Mark Done</button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : tab === 'reviews' ? (
          <div className="atlas-card card-body stack">
            {isHR && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input className="atlas-input" style={{ width: 180 }} placeholder="Cycle name (e.g. Q1 2027)" value={cycleForm.name} onChange={(e) => setCycleForm({ ...cycleForm, name: e.target.value })} />
                <select className="atlas-input" style={{ width: 140 }} value={cycleForm.cadence} onChange={(e) => setCycleForm({ ...cycleForm, cadence: e.target.value as any })}>
                  <option value="quarterly">Quarterly</option>
                  <option value="half_yearly">Half-Yearly</option>
                  <option value="annual">Annual</option>
                  <option value="custom">Custom</option>
                </select>
                <button type="button" className="btn btn-primary btn-sm" disabled={!cycleForm.name.trim()} onClick={async () => {
                  try { await perfOkrsService.createCycle(cycleForm); setCycleForm({ ...cycleForm, name: '' }); setNotice('Review cycle created.'); await load(); } catch (e: any) { setErr(e?.message); }
                }}>Create Cycle</button>
              </div>
            )}
            {(dash?.cycles || []).map((c) => (
              <div key={c.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{c.name}</div>
                  <div className="card-sub">{c.cadence.replace('_', ' ')} · {c.start_date} to {c.end_date}</div>
                </div>
                <span className="badge badge-yellow">{c.status}</span>
              </div>
            ))}
            {(dash?.reviews || []).length === 0 ? <div className="empty-state">No review records assigned yet.</div> : dash!.reviews.map((r) => (
              <div key={r.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{r.employee_name} — {r.cycle}</div>
                  <div className="card-sub">Self: {r.self_status} · Manager: {r.manager_status} · Rating: {r.rating || 'Pending'}</div>
                </div>
              </div>
            ))}
          </div>
        ) : tab === 'feedback360' ? (
          <div className="stack">
            <div className="list-row" style={{ borderLeft: '3px solid var(--kesar-500)' }}>
              <span className="tone-icon"><Shield size={15} /></span>
              <span className="list-row-main" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Anonymous 360 responses store zero respondent identity in the database response row — ordinary UI and APIs cannot deanonymise reviewers.
              </span>
            </div>
            {(dash?.my_360_pending || []).length > 0 && (
              <div className="atlas-card card-body stack">
                <h3>Pending Feedback Requests For You</h3>
                {dash!.my_360_pending.map((p) => (
                  <div key={p.request_id} className="list-row">
                    <div className="list-row-main">
                      <div className="list-row-title">Feedback for {p.subject_name} ({p.reviewer_role})</div>
                      <div className="card-sub">{p.is_anonymous ? 'Anonymous submission' : 'Named submission'}</div>
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setFbOpen({ requestId: p.request_id, subject: p.subject_name, isAnon: p.is_anonymous })}>Submit</button>
                  </div>
                ))}
              </div>
            )}
            <div className="atlas-card card-body stack">
              <h3>My Aggregated 360 Feedback</h3>
              {agg360.length === 0 ? <div className="empty-state">No 360 feedback received yet.</div> : agg360.map((a) => (
                <div key={a.request_id} className="stack" style={{ paddingBottom: 10, borderBottom: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <strong>{a.reviewer_role} {a.is_anonymous ? '(Anonymous)' : ''}</strong>
                    <span className="badge badge-yellow">{a.responses_count} response(s) · Avg {a.avg_rating ?? '—'}/5</span>
                  </div>
                  {(a.items || []).map((it: any, i: number) => (
                    <div key={i} className="card-sub">• {it.respondent_name} ({it.rating}/5): <strong>+</strong> {it.strengths || '—'} · <strong>△</strong> {it.improvements || '—'}</div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ) : tab === 'continuous' ? (
          <div className="atlas-card card-body stack">
            <form className="stack" onSubmit={async (e) => {
              e.preventDefault();
              if (!user?.id || !cfForm.toUserId || !cfForm.message.trim()) return;
              try {
                await perfOkrsService.submitContinuousFeedback({ fromUserId: user.id, ...cfForm });
                setCfForm({ ...cfForm, message: '' });
                setNotice('Continuous feedback shared.');
                await load();
              } catch (e2: any) { setErr(e2?.message); }
            }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select className="atlas-input" style={{ width: 'auto' }} required value={cfForm.toUserId} onChange={(e) => setCfForm({ ...cfForm, toUserId: e.target.value })}>
                  <option value="">Select colleague…</option>
                  {people.filter((p) => p.id !== user?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <select className="atlas-input" style={{ width: 'auto' }} value={cfForm.kind} onChange={(e) => setCfForm({ ...cfForm, kind: e.target.value as any })}>
                  <option value="appreciation">Appreciation</option>
                  <option value="recognition">Recognition</option>
                  <option value="development">Development</option>
                  <option value="suggestion">Suggestion</option>
                </select>
                <select className="atlas-input" style={{ width: 'auto' }} value={cfForm.visibility} onChange={(e) => setCfForm({ ...cfForm, visibility: e.target.value as any })}>
                  <option value="public">Public</option>
                  <option value="manager_and_employee">Manager &amp; Employee</option>
                  <option value="private">Private</option>
                </select>
              </div>
              <textarea className="atlas-input" required rows={2} placeholder="Write constructive feedback or appreciation…" value={cfForm.message} onChange={(e) => setCfForm({ ...cfForm, message: e.target.value })} />
              <div><button type="submit" className="btn btn-primary btn-sm">Share Feedback</button></div>
            </form>
            {continuous.length === 0 ? <div className="empty-state">No continuous feedback shared yet.</div> : continuous.map((cf) => (
              <div key={cf.id} className="list-row">
                <div className="list-row-main">
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><span className="badge badge-outline">{cf.kind}</span><span className="badge badge-yellow">{cf.visibility.replace(/_/g, ' ')}</span></div>
                  <div style={{ fontSize: '0.82rem', marginTop: 4 }}>{cf.message}</div>
                </div>
                <span className="card-sub">{String(cf.created_at).slice(0, 10)}</span>
              </div>
            ))}
          </div>
        ) : tab === 'competencies' ? (
          <div className="atlas-card card-body stack">
            {isHR && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input className="atlas-input" style={{ width: 110 }} placeholder="Code" value={compForm.code} onChange={(e) => setCompForm({ ...compForm, code: e.target.value })} />
                <input className="atlas-input" style={{ width: 200 }} placeholder="Competency name" value={compForm.name} onChange={(e) => setCompForm({ ...compForm, name: e.target.value })} />
                <button type="button" className="btn btn-primary btn-sm" disabled={!compForm.code || !compForm.name} onClick={async () => {
                  try { await perfOkrsService.createCompetency(compForm); setCompForm({ code: '', name: '', category: 'Core', expectedLevel: 3 }); await load(); } catch (e: any) { setErr(e?.message); }
                }}>Add Competency</button>
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(dash?.competencies || []).map((c) => (
                <span key={c.id} className="badge badge-outline">{c.code}: {c.name} (Target {c.expected_level}/5)</span>
              ))}
            </div>
            <h3 style={{ marginTop: 8 }}>Identified Skill Gaps (Linked to LMS)</h3>
            {gaps.length === 0 ? <div className="empty-state">No competency gaps recorded yet.</div> : gaps.map((g, i) => (
              <div key={i} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{g.employee_name} — {g.competency_name}</div>
                  <div className="card-sub">Current {g.current_level}/5 vs Target {g.expected_level}/5 (Gap: {g.gap})</div>
                </div>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/lms')}>View LMS Courses</button>
              </div>
            ))}
            {devProgress?.lms_enabled && (devProgress.items || []).length > 0 && (
              <div className="stack" style={{ marginTop: 8 }}>
                <h3>My Skill-Gap → LMS Development Progress</h3>
                <div className="card-sub">{devProgress.note}</div>
                {devProgress.items.map((it: any, idx: number) => (
                  <div key={idx} className="list-row">
                    <div className="list-row-main">
                      <strong>{it.competency_name}</strong> → {it.course_title || 'No matching published LMS course'}
                      <div className="card-sub">Gap: {it.gap} · Status: {it.enrollment_status || 'not enrolled'} ({it.progress_pct}%)</div>
                    </div>
                    {it.course_id && !it.enrollment_status && (isHR || isMgr) && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={async () => {
                        try {
                          await lmsService.assignCourseForGap({ userId: user!.id, courseId: it.course_id, reason: `Skill gap: ${it.competency_name}` });
                          setNotice(`Assigned "${it.course_title}" in LMS.`);
                          await load();
                        } catch (e2: any) { setErr(e2?.message); }
                      }}>Assign Course</button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="atlas-card card-body stack">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="card-sub">Strictly visible only to subject employee, assigned manager, HR &amp; Admin.</span>
              {(isHR || isMgr) && <button type="button" className="btn btn-primary btn-sm" onClick={() => setPipOpen(true)}><Plus size={13} /> New PIP</button>}
            </div>
            {(dash?.pips || []).length === 0 ? <div className="empty-state">No active Performance Improvement Plans.</div> : dash!.pips.map((p) => (
              <div key={p.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{p.title} — {p.employee_name}</div>
                  <div className="card-sub">Manager: {p.manager_name} · Review: {p.review_date} · Objectives: {p.objectives}</div>
                </div>
                <span className="badge badge-yellow">{p.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <AtlasDialog isOpen={goalOpen} onClose={() => setGoalOpen(false)} title="Create Objective" subtitle="Align org, department, team, or individual OKRs" titleId="okr-goal-dlg" maxWidth={480}>
        <form onSubmit={handleCreateGoal} className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }}>
          <input className="atlas-input" required placeholder="Objective title" value={goalForm.title} onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })} />
          <textarea className="atlas-input" rows={2} placeholder="Description" value={goalForm.description} onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <select className="atlas-input" value={goalForm.goalLevel} onChange={(e) => setGoalForm({ ...goalForm, goalLevel: e.target.value as any })}>
              <option value="organisation">Organisation</option>
              <option value="department">Department</option>
              <option value="team">Team</option>
              <option value="individual">Individual</option>
            </select>
            <input className="atlas-input" placeholder="Cycle (e.g. Q4 2026)" value={goalForm.cycle} onChange={(e) => setGoalForm({ ...goalForm, cycle: e.target.value })} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setGoalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm">Create Objective</button>
          </div>
        </form>
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(krTargetGoalId)} onClose={() => setKrTargetGoalId(null)} title="Add Measurable Key Result" subtitle="Server trigger calculates progress accurately per type" titleId="okr-kr-dlg" maxWidth={480}>
        <form onSubmit={handleAddKr} className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }}>
          <input className="atlas-input" required placeholder="Key Result title" value={krForm.title} onChange={(e) => setKrForm({ ...krForm, title: e.target.value })} />
          <select className="atlas-input" value={krForm.type} onChange={(e) => setKrForm({ ...krForm, type: e.target.value as KrMeasurementType })}>
            <option value="percentage">Percentage (%)</option>
            <option value="numeric">Numeric target (start → target)</option>
            <option value="milestone">Milestone checklist</option>
            <option value="binary">Binary (done / not done)</option>
          </select>
          {krForm.type === 'numeric' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <input className="atlas-input" type="number" placeholder="Start" value={krForm.start} onChange={(e) => setKrForm({ ...krForm, start: e.target.value })} />
              <input className="atlas-input" type="number" placeholder="Current" value={krForm.current} onChange={(e) => setKrForm({ ...krForm, current: e.target.value })} />
              <input className="atlas-input" type="number" placeholder="Target" value={krForm.target} onChange={(e) => setKrForm({ ...krForm, target: e.target.value })} />
            </div>
          )}
          {krForm.type === 'milestone' && (
            <textarea className="atlas-input" rows={3} placeholder="One milestone per line" value={krForm.milestonesText} onChange={(e) => setKrForm({ ...krForm, milestonesText: e.target.value })} />
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setKrTargetGoalId(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm">Add KR</button>
          </div>
        </form>
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(fbOpen)} onClose={() => setFbOpen(null)} title={`360° Feedback: ${fbOpen?.subject || ''}`} subtitle={fbOpen?.isAnon ? 'Your identity is NOT stored with this response' : 'Named feedback'} titleId="fb360-dlg" maxWidth={460}>
        {fbOpen && (
          <form className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }} onSubmit={async (e) => {
            e.preventDefault();
            try {
              await perfOkrsService.submit360(fbOpen.requestId, fbForm.rating, fbForm.strengths, fbForm.improvements);
              setFbOpen(null); setNotice('360 feedback submitted securely.'); await load();
            } catch (err2: any) { setErr(err2?.message); }
          }}>
            <input className="atlas-input" type="number" min={1} max={5} value={fbForm.rating} onChange={(e) => setFbForm({ ...fbForm, rating: Number(e.target.value) })} />
            <textarea className="atlas-input" rows={2} placeholder="Key strengths" value={fbForm.strengths} onChange={(e) => setFbForm({ ...fbForm, strengths: e.target.value })} />
            <textarea className="atlas-input" rows={2} placeholder="Growth areas" value={fbForm.improvements} onChange={(e) => setFbForm({ ...fbForm, improvements: e.target.value })} />
            <button type="submit" className="btn btn-primary btn-sm">Submit Feedback</button>
          </form>
        )}
      </AtlasDialog>

      <AtlasDialog isOpen={pipOpen} onClose={() => setPipOpen(false)} title="Create Improvement Plan (PIP)" subtitle="Restricted access & audited" titleId="pip-dlg" maxWidth={480}>
        <form className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }} onSubmit={async (e) => {
          e.preventDefault();
          if (!user?.id || !pipForm.employeeId) return;
          try {
            await perfOkrsService.createPip({ employeeId: pipForm.employeeId, managerId: user.id, title: pipForm.title, objectives: pipForm.objectives, expectedOutcomes: pipForm.expectedOutcomes, reviewDate: pipForm.reviewDate });
            setPipOpen(false); setNotice('PIP created with restricted visibility.'); await load();
          } catch (err2: any) { setErr(err2?.message); }
        }}>
          <select className="atlas-input" required value={pipForm.employeeId} onChange={(e) => setPipForm({ ...pipForm, employeeId: e.target.value })}>
            <option value="">Select employee…</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input className="atlas-input" required placeholder="Plan title" value={pipForm.title} onChange={(e) => setPipForm({ ...pipForm, title: e.target.value })} />
          <textarea className="atlas-input" required rows={2} placeholder="Objectives" value={pipForm.objectives} onChange={(e) => setPipForm({ ...pipForm, objectives: e.target.value })} />
          <textarea className="atlas-input" required rows={2} placeholder="Expected outcomes" value={pipForm.expectedOutcomes} onChange={(e) => setPipForm({ ...pipForm, expectedOutcomes: e.target.value })} />
          <input className="atlas-input" type="date" required value={pipForm.reviewDate} onChange={(e) => setPipForm({ ...pipForm, reviewDate: e.target.value })} />
          <button type="submit" className="btn btn-primary btn-sm">Create PIP</button>
        </form>
      </AtlasDialog>
    </div>
  );
};
