import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardList,
  FileCheck,
  Laptop,
  LayoutTemplate,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { AtlasDialog } from '../components/AtlasDialog';
import {
  ONBOARDING_STAGES,
  OnboardingDashboard,
  OnboardingTemplate,
  onboardingAddonService,
} from '../services/onboardingAddonService';

interface EmployeeOnboardingScreenProps {
  navigate: (path: string) => void;
}

type MainTab = 'journeys' | 'templates';
type DetailTab = 'tasks' | 'documents' | 'assets' | 'probation' | 'welcome';

export const EmployeeOnboardingScreen: React.FC<EmployeeOnboardingScreenProps> = () => {
  const { user } = useAuth();
  const isHrAdmin = ['hr', 'admin', 'super_admin'].includes(user?.role || '');
  const isMgrUp = ['manager', 'ceo', 'hr', 'admin', 'super_admin'].includes(user?.role || '');

  const [tab, setTab] = useState<MainTab>('journeys');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [dash, setDash] = useState<OnboardingDashboard | null>(null);
  const [templates, setTemplates] = useState<OnboardingTemplate[]>([]);
  const [depts, setDepts] = useState<Array<{ id: string; name: string }>>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [profiles, setProfiles] = useState<Array<{ id: string; name: string; email: string }>>([]);

  // Filters
  const [fDept, setFDept] = useState('');
  const [fBranch, setFBranch] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fFrom, setFFrom] = useState('');

  // Create journey modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newUserId, setNewUserId] = useState('');
  const [newStart, setNewStart] = useState(new Date().toISOString().slice(0, 10));
  const [newTplId, setNewTplId] = useState('');
  const [newProbMonths, setNewProbMonths] = useState(6);
  const [newWelcome, setNewWelcome] = useState('Welcome to the team! Please complete your documents and checklist before Day 1.');

  // Template modal
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCat, setTplCat] = useState('full_time');
  const [tplTaskText, setTplTaskText] = useState('Collect PAN & Aadhaar copies\nProvision laptop & SSO\nSchedule manager welcome 1:1');

  // Detail modal
  const [selected, setSelected] = useState<OnboardingDashboard['journeys'][0] | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('tasks');
  const [details, setDetails] = useState<{ items: any[]; documents: any[]; assets: any[]; reviews: any[] }>({ items: [], documents: [], assets: [], reviews: [] });
  const [assetLabel, setAssetLabel] = useState('');
  const [assetCat, setAssetCat] = useState('laptop');
  const [assetSerial, setAssetSerial] = useState('');
  const [probFeedback, setProbFeedback] = useState('');
  const [probRec, setProbRec] = useState<'confirm' | 'extend' | 'terminate'>('confirm');
  const [probApply, setProbApply] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, tRes, depRes, brRes, prRes] = await Promise.allSettled([
        onboardingAddonService.getDashboard({ deptId: fDept || undefined, branchId: fBranch || undefined, status: fStatus || undefined, fromDate: fFrom || undefined }),
        onboardingAddonService.getTemplates(),
        supabase.from('departments').select('id, name').order('name'),
        supabase.from('branches').select('id, name').order('name'),
        isHrAdmin ? supabase.from('profiles').select('id, name, email').eq('account_status', 'active').order('name') : Promise.resolve({ data: [] }),
      ]);
      if (dRes.status === 'fulfilled') setDash(dRes.value);
      else throw dRes.reason;
      if (tRes.status === 'fulfilled') setTemplates(tRes.value);
      if (depRes.status === 'fulfilled') setDepts((depRes.value as any).data || []);
      if (brRes.status === 'fulfilled') setBranches((brRes.value as any).data || []);
      if (prRes.status === 'fulfilled') setProfiles((prRes.value as any).data || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load Employee Onboarding data.');
    } finally {
      setLoading(false);
    }
  }, [fDept, fBranch, fStatus, fFrom, isHrAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openJourney = async (j: OnboardingDashboard['journeys'][0]) => {
    setSelected(j);
    setDetailTab('tasks');
    try {
      setDetails(await onboardingAddonService.getJourneyDetails(j.id));
    } catch (e: any) {
      setError(e?.message || 'Could not load journey details.');
    }
  };

  const refreshSelected = async (id: string) => {
    setDetails(await onboardingAddonService.getJourneyDetails(id));
    await loadAll();
  };

  const handleCreateJourney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserId) return;
    setBusy(true);
    setError(null);
    try {
      await onboardingAddonService.createJourney({ userId: newUserId, startDate: newStart, templateId: newTplId || null, probationMonths: newProbMonths, welcomeMessage: newWelcome });
      setCreateOpen(false);
      setNotice('Onboarding journey created, tasks assigned, documents queued, and welcome notification sent.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not start onboarding journey.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim()) return;
    setBusy(true);
    try {
      const items = tplTaskText.split('\n').map((s) => s.trim()).filter(Boolean).map((title) => ({ title, owner_role: 'hr', due_offset_days: 2 }));
      await onboardingAddonService.createTemplate({ name: tplName.trim(), employee_category: tplCat, default_probation_months: 6, items });
      setTplOpen(false);
      setTplName('');
      setNotice('Reusable onboarding template created.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to create template.');
    } finally {
      setBusy(false);
    }
  };

  const k = dash?.kpis;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow"><UserPlus size={11} /> Employee Onboarding Add-on</span>
              <span className="badge">
                {k?.atlas_flow_enabled ? 'Atlas Flow orchestration active' : 'Using Core built-in onboarding stages'}
              </span>
            </div>
            <h1 className="hero-title">Employee <em>Onboarding</em></h1>
            <p className="hero-subtitle">Guide every joiner from offer acceptance through KYC verification, IT provisioning, induction, and probation confirmation.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {isHrAdmin && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
                <Plus size={14} /> Start Journey
              </button>
            )}
            <button type="button" className="btn btn-outline btn-sm" disabled={loading} onClick={() => void loadAll()}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : undefined} /> Refresh
            </button>
          </div>
        </div>
      </section>

      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className={`btn btn-sm ${tab === 'journeys' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('journeys')}>
            <ClipboardList size={13} /> Dashboard &amp; Journeys
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'templates' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('templates')}>
            <LayoutTemplate size={13} /> Templates ({templates.length})
          </button>
        </div>

        {(notice || error) && (
          <div role="status" className={`list-row ${error ? 'tone-danger' : ''}`}>
            <span className={`tone-icon ${error ? 'danger' : 'teal'}`}>{error ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}</span>
            <span className="list-row-main" style={{ fontSize: '0.8rem', whiteSpace: 'normal' }}>{error || notice}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNotice(null); setError(null); }}><X size={12} /></button>
          </div>
        )}

        {loading ? (
          <div className="skeleton" style={{ height: 240, borderRadius: 'var(--radius-xl)' }} />
        ) : tab === 'journeys' ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
              {[
                ['Total Onboarding', k?.total ?? 0],
                ['Upcoming Joiners', k?.upcoming ?? 0],
                ['In Progress', k?.in_progress ?? 0],
                ['Completed', k?.completed ?? 0],
                ['Overdue Tasks', k?.overdue_tasks ?? 0],
                ['Pending Docs', k?.pending_documents ?? 0],
                ['Completion', `${k?.completion_pct ?? 0}%`],
              ].map(([lbl, val]) => (
                <div key={String(lbl)} className="atlas-card" style={{ padding: '12px 14px' }}>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{lbl}</div>
                  <div className="tabular-nums" style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: 3 }}>{val}</div>
                </div>
              ))}
            </div>

            <div className="atlas-card" style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <select className="atlas-input" style={{ width: 'auto' }} value={fDept} onChange={(e) => setFDept(e.target.value)}>
                <option value="">All departments</option>
                {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select className="atlas-input" style={{ width: 'auto' }} value={fBranch} onChange={(e) => setFBranch(e.target.value)}>
                <option value="">All branches</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <select className="atlas-input" style={{ width: 'auto' }} value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
                <option value="">All statuses</option>
                <option value="upcoming">Upcoming</option>
                <option value="in_progress">In progress</option>
                <option value="completed">Completed</option>
              </select>
              <input type="date" className="atlas-input" style={{ width: 'auto' }} value={fFrom} onChange={(e) => setFFrom(e.target.value)} />
            </div>

            {(dash?.journeys || []).length === 0 ? (
              <div className="atlas-card card-body" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                No onboarding journeys yet. {isHrAdmin ? 'Click "Start Journey" to onboard a new joiner.' : 'HR will assign your checklist here.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(dash?.journeys || []).map((j) => (
                  <div key={j.id} className="atlas-card" style={{ padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>{j.employee_name}</strong>
                        <span className={`badge ${j.status === 'completed' ? 'badge-success' : j.status === 'upcoming' ? 'badge-yellow' : 'badge-outline'}`}>{j.status.replace('_', ' ')}</span>
                        <span className="badge badge-outline" style={{ fontSize: '0.64rem' }}>{j.stage.replace(/_/g, ' ')}</span>
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 3 }}>
                        {j.department_name || 'No dept'} · {j.branch_name || 'No branch'} · Joining {j.start_date} · Tasks {j.done_tasks}/{j.total_tasks} · Docs verified {j.verified_docs}/{j.total_docs} · Probation: {j.probation_status}
                      </div>
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void openJourney(j)}>Manage Journey</button>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {isHrAdmin && (
              <div><button type="button" className="btn btn-primary btn-sm" onClick={() => setTplOpen(true)}><Plus size={13} /> New Template</button></div>
            )}
            <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))' }}>
              {templates.map((t) => (
                <article key={t.id} className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{t.name}</strong>
                    <span className="badge badge-outline">{t.employee_category}</span>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Probation: {t.default_probation_months} months · {t.items?.length || 0} checklist steps</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'grid', gap: 3 }}>
                    {(t.items || []).map((i) => <li key={i.id}>{i.title} <span style={{ opacity: 0.65 }}>({i.owner_role})</span></li>)}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Create Journey Modal */}
      <AtlasDialog isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Start Onboarding Journey" titleId="onb-create-title" maxWidth={490}>
        <form onSubmit={handleCreateJourney} style={{ display: 'grid', gap: 12, padding: '1.1rem 1.35rem 1.35rem' }}>
          <label className="atlas-field">
            <span className="atlas-label">Employee</span>
            <select className="atlas-input" required value={newUserId} onChange={(e) => setNewUserId(e.target.value)}>
              <option value="">Select employee…</option>
              {profiles.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.email})</option>)}
            </select>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <label className="atlas-field">
              <span className="atlas-label">Joining date</span>
              <input type="date" className="atlas-input" required value={newStart} onChange={(e) => setNewStart(e.target.value)} />
            </label>
            <label className="atlas-field">
              <span className="atlas-label">Probation (months)</span>
              <input type="number" min={1} max={24} className="atlas-input" value={newProbMonths} onChange={(e) => setNewProbMonths(Number(e.target.value))} />
            </label>
          </div>
          <label className="atlas-field">
            <span className="atlas-label">Template</span>
            <select className="atlas-input" value={newTplId} onChange={(e) => setNewTplId(e.target.value)}>
              <option value="">Default 4-step checklist</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="atlas-field">
            <span className="atlas-label">Welcome message</span>
            <textarea className="atlas-input" rows={2} value={newWelcome} onChange={(e) => setNewWelcome(e.target.value)} />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Create Journey</button>
          </div>
        </form>
      </AtlasDialog>

      {/* Template Modal */}
      <AtlasDialog isOpen={tplOpen} onClose={() => setTplOpen(false)} title="New Onboarding Template" titleId="onb-tpl-title" maxWidth={460}>
        <form onSubmit={handleCreateTemplate} style={{ display: 'grid', gap: 12, padding: '1.1rem 1.35rem 1.35rem' }}>
          <label className="atlas-field"><span className="atlas-label">Template name</span><input className="atlas-input" required value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="e.g. Engineering Senior Hire" /></label>
          <label className="atlas-field"><span className="atlas-label">Category</span><input className="atlas-input" value={tplCat} onChange={(e) => setTplCat(e.target.value)} /></label>
          <label className="atlas-field"><span className="atlas-label">Checklist tasks (one per line)</span><textarea className="atlas-input" rows={4} value={tplTaskText} onChange={(e) => setTplTaskText(e.target.value)} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setTplOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Save Template</button>
          </div>
        </form>
      </AtlasDialog>

      {/* Journey Detail Modal */}
      <AtlasDialog isOpen={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? `Onboarding · ${selected.employee_name}` : ''} subtitle={selected ? `Joining ${selected.start_date} · Stage: ${selected.stage.replace(/_/g, ' ')}` : ''} titleId="onb-detail-title" maxWidth={780}>
        {selected && (
          <div style={{ padding: '1rem 1.35rem 1.35rem', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {([['tasks', 'Checklist & Stages'], ['documents', 'Documents'], ['assets', 'Assets'], ['probation', 'Probation'], ['welcome', 'Welcome']] as Array<[DetailTab, string]>).map(([k2, l]) => (
                <button key={k2} type="button" className={`btn btn-sm ${detailTab === k2 ? 'btn-primary' : 'btn-outline'}`} onClick={() => setDetailTab(k2)}>{l}</button>
              ))}
            </div>

            {detailTab === 'tasks' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {isHrAdmin && (
                  <label className="atlas-field">
                    <span className="atlas-label">Current stage (10-stage journey)</span>
                    <select className="atlas-input" value={selected.stage} onChange={async (e) => {
                      const next = e.target.value;
                      await onboardingAddonService.updateStage(selected.id, next);
                      setSelected({ ...selected, stage: next });
                      await loadAll();
                    }}>
                      {ONBOARDING_STAGES.map((st) => <option key={st.key} value={st.key}>{st.label}</option>)}
                    </select>
                  </label>
                )}
                {details.items.map((it) => (
                  <label key={it.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)', fontSize: '0.8rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={Boolean(it.completed)} onChange={async (e) => { await onboardingAddonService.toggleTaskItem(it.id, e.target.checked); await refreshSelected(selected.id); }} />
                    <span style={{ flex: 1, textDecoration: it.completed ? 'line-through' : 'none' }}>{it.title}</span>
                    <span className="badge badge-outline" style={{ fontSize: '0.62rem' }}>{it.owner_role}</span>
                    {it.due_date && <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Due {it.due_date}</span>}
                  </label>
                ))}
              </div>
            )}

            {detailTab === 'documents' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', display: 'flex', gap: 6, alignItems: 'center' }}><ShieldCheck size={13} color="var(--kesar-500)" /> Sensitive KYC documents are restricted to the employee, HR, and admins.</div>
                {details.documents.map((doc) => (
                  <div key={doc.id} style={{ padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <FileCheck size={13} /> <strong>{doc.title}</strong>
                        <span className={`badge ${doc.status === 'verified' ? 'badge-success' : doc.status === 'rejected' ? 'badge-danger' : 'badge-outline'}`}>{doc.status.replace('_', ' ')}</span>
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {doc.reference_masked ? `Ref: ${doc.reference_masked} · ` : ''}{doc.review_comment || (doc.due_date ? `Due ${doc.due_date}` : '')}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {(doc.user_id === user?.id || isHrAdmin) && doc.status !== 'verified' && (
                        <button type="button" className="btn btn-outline btn-sm" onClick={async () => {
                          const ref = window.prompt('Enter masked document reference (e.g. XXXXX1234F or file link):');
                          if (!ref) return;
                          await onboardingAddonService.submitDocumentRef(doc.id, ref);
                          await refreshSelected(selected.id);
                        }}>Submit</button>
                      )}
                      {isHrAdmin && doc.status !== 'verified' && (
                        <>
                          <button type="button" className="btn btn-primary btn-sm" onClick={async () => { await onboardingAddonService.reviewDocument(doc.id, 'verified', 'Verified by HR'); await refreshSelected(selected.id); }}>Verify</button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { await onboardingAddonService.reviewDocument(doc.id, 'resubmission_requested', 'Please upload clearer scan'); await refreshSelected(selected.id); }}>Resubmit</button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {detailTab === 'assets' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {isHrAdmin && (
                  <form onSubmit={async (e) => {
                    e.preventDefault();
                    if (!assetLabel.trim()) return;
                    await onboardingAddonService.allocateAsset({ onboardingId: selected.id, category: assetCat, label: assetLabel.trim(), serial: assetSerial.trim() || undefined });
                    setAssetLabel(''); setAssetSerial('');
                    await refreshSelected(selected.id);
                  }} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <select className="atlas-input" style={{ width: 'auto' }} value={assetCat} onChange={(e) => setAssetCat(e.target.value)}>
                      <option value="laptop">Laptop</option><option value="desktop">Desktop</option><option value="mobile">Mobile</option><option value="id_card">ID Card</option><option value="access_credentials">Access Credentials</option><option value="other">Other</option>
                    </select>
                    <input className="atlas-input" style={{ flex: 1, minWidth: 160 }} placeholder="Asset name (e.g. MacBook Pro 14)" value={assetLabel} onChange={(e) => setAssetLabel(e.target.value)} />
                    <input className="atlas-input" style={{ width: 130 }} placeholder="Serial #" value={assetSerial} onChange={(e) => setAssetSerial(e.target.value)} />
                    <button type="submit" className="btn btn-primary btn-sm"><Laptop size={12} /> Allocate</button>
                  </form>
                )}
                {details.assets.length === 0 ? <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No onboarding assets allocated yet.</div> : details.assets.map((a) => (
                  <div key={a.id} style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontSize: '0.8rem' }}><strong>{a.asset_label}</strong> <span className="badge badge-outline">{a.asset_category}</span> {a.serial_number && <span style={{ color: 'var(--text-muted)' }}>· {a.serial_number}</span>}</div>
                    {a.status === 'allocated' && a.user_id === user?.id ? (
                      <button type="button" className="btn btn-primary btn-sm" onClick={async () => { await onboardingAddonService.acknowledgeAsset(a.id); await refreshSelected(selected.id); }}>Acknowledge</button>
                    ) : (
                      <span className={`badge ${a.status === 'acknowledged' ? 'badge-success' : 'badge-outline'}`}>{a.status}</span>
                    )}
                  </div>
                ))}
              </div>
            )}

            {detailTab === 'probation' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Window: <strong>{selected.probation_start_date || '—'}</strong> to <strong>{selected.probation_end_date || '—'}</strong> · Status: <span className="badge badge-outline">{selected.probation_status}</span>
                </div>
                {isMgrUp && (
                  <form onSubmit={async (e) => {
                    e.preventDefault();
                    if (!probFeedback.trim()) return;
                    await onboardingAddonService.submitProbationReview({ onboardingId: selected.id, feedback: probFeedback.trim(), recommendation: probRec, applyToCore: probApply });
                    setProbFeedback('');
                    await refreshSelected(selected.id);
                  }} style={{ display: 'grid', gap: 8, padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)' }}>
                    <textarea className="atlas-input" rows={2} placeholder="Manager / HR probation review feedback…" value={probFeedback} onChange={(e) => setProbFeedback(e.target.value)} />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <select className="atlas-input" style={{ width: 'auto' }} value={probRec} onChange={(e) => setProbRec(e.target.value as any)}>
                        <option value="confirm">Confirm employment</option><option value="extend">Extend probation</option><option value="terminate">Terminate / exit</option>
                      </select>
                      {isHrAdmin && <label style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={probApply} onChange={(e) => setProbApply(e.target.checked)} /> Apply status to Atlas Core</label>}
                      <button type="submit" className="btn btn-primary btn-sm">Submit Review</button>
                    </div>
                  </form>
                )}
                {details.reviews.map((r) => (
                  <div key={r.id} style={{ padding: 9, borderRadius: 8, background: 'var(--surface-subtle)', fontSize: '0.78rem' }}>
                    <strong>{r.recommendation.toUpperCase()}</strong> ({r.reviewer_role}) {r.applied_to_core && <span className="badge badge-success">Applied to Core</span>}
                    <div style={{ color: 'var(--text-secondary)', marginTop: 3 }}>{r.feedback}</div>
                  </div>
                ))}
              </div>
            )}

            {detailTab === 'welcome' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ padding: 12, borderRadius: 10, background: 'var(--surface-subtle)', fontSize: '0.84rem', lineHeight: 1.55 }}>
                  Welcome notification sent: <strong>{selected.welcome_sent_at ? new Date(selected.welcome_sent_at).toLocaleString('en-IN') : 'Pending'}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 10, borderRadius: 9, border: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '0.82rem' }}>Employee handbook &amp; company policy acknowledgement</span>
                  {selected.policy_acknowledged_at ? (
                    <span className="badge badge-success">Acknowledged {new Date(selected.policy_acknowledged_at).toLocaleDateString('en-IN')}</span>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm" onClick={async () => { await onboardingAddonService.acknowledgePolicy(selected.id); await refreshSelected(selected.id); }}>Acknowledge</button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </AtlasDialog>
    </div>
  );
};
