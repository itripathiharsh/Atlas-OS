import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  GitBranch,
  History,
  LayoutTemplate,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  RotateCcw,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AtlasDialog } from '../components/AtlasDialog';
import { FlowCanvasBuilder } from '../components/flow/FlowCanvasBuilder';
import {
  FlowAnalytics,
  FlowEdge,
  FlowExecution,
  FlowExecutionStep,
  FlowNode,
  FlowTriggerDef,
  FlowWorkflow,
  FlowWorkflowVersion,
  flowService,
} from '../services/flowService';

interface AtlasFlowScreenProps {
  navigate: (path: string) => void;
}

type TabKey = 'dashboard' | 'workflows' | 'builder' | 'templates' | 'executions';

const STATUS_BADGE: Record<string, string> = {
  active: 'badge-success',
  completed: 'badge-success',
  approved: 'badge-success',
  waiting: 'badge-yellow',
  running: 'badge-yellow',
  pending: 'badge-outline',
  draft: 'badge-outline',
  inactive: 'badge-outline',
  failed: 'badge-danger',
  rejected: 'badge-danger',
  escalated: 'badge-danger',
  timed_out: 'badge-danger',
};

export const AtlasFlowScreen: React.FC<AtlasFlowScreenProps> = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const canEdit = isAdmin || user?.role === 'hr';
  const canAnalytics = isAdmin || user?.role === 'hr' || user?.role === 'ceo';

  const [tab, setTab] = useState<TabKey>('dashboard');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [workflows, setWorkflows] = useState<FlowWorkflow[]>([]);
  const [triggers, setTriggers] = useState<FlowTriggerDef[]>([]);
  const [executions, setExecutions] = useState<FlowExecution[]>([]);
  const [analytics, setAnalytics] = useState<FlowAnalytics | null>(null);

  // Builder state
  const [activeWf, setActiveWf] = useState<FlowWorkflow | null>(null);
  const [activeVer, setActiveVer] = useState<FlowWorkflowVersion | null>(null);

  // Filters on executions
  const [fWorkflow, setFWorkflow] = useState('');
  const [fDept, setFDept] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fInit, setFInit] = useState('');
  const [fFrom, setFFrom] = useState('');

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newTriggerKey, setNewTriggerKey] = useState('manual.invoke');

  // Run modal
  const [runTarget, setRunTarget] = useState<FlowWorkflow | null>(null);
  const [runJson, setRunJson] = useState('{"amount": 15000, "days": 6, "tenure_months": 4}');

  // Execution timeline drawer/dialog
  const [inspectExec, setInspectExec] = useState<FlowExecution | null>(null);
  const [inspectSteps, setInspectSteps] = useState<FlowExecutionStep[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [wfRes, trRes, exRes, anRes] = await Promise.allSettled([
        flowService.getWorkflows(true),
        flowService.getTriggers(),
        flowService.getExecutions(),
        canAnalytics ? flowService.getAnalytics(30) : Promise.resolve(null),
      ]);
      if (wfRes.status === 'fulfilled') setWorkflows(wfRes.value);
      else throw wfRes.reason;
      if (trRes.status === 'fulfilled') setTriggers(trRes.value);
      if (exRes.status === 'fulfilled') setExecutions(exRes.value);
      if (anRes.status === 'fulfilled') setAnalytics(anRes.value);
    } catch (e: any) {
      setError(e?.message || 'Could not load Atlas Flow workspace.');
    } finally {
      setLoading(false);
    }
  }, [canAnalytics]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const userWorkflows = useMemo(() => workflows.filter((w) => !w.is_template), [workflows]);
  const templates = useMemo(() => workflows.filter((w) => w.is_template), [workflows]);
  const wfNameById = useMemo(() => Object.fromEntries(workflows.map((w) => [w.id, w.name])), [workflows]);

  const filteredExecs = useMemo(() => {
    return executions.filter((ex) => {
      if (fWorkflow && ex.workflow_id !== fWorkflow) return false;
      if (fDept && (ex.department_name || '').toLowerCase() !== fDept.toLowerCase()) return false;
      if (fStatus && ex.status !== fStatus) return false;
      if (fInit && !(ex.initiator_name || '').toLowerCase().includes(fInit.toLowerCase())) return false;
      if (fFrom && ex.started_at.slice(0, 10) < fFrom) return false;
      return true;
    });
  }, [executions, fWorkflow, fDept, fStatus, fInit, fFrom]);

  const openInBuilder = async (wf: FlowWorkflow) => {
    setBusy(true);
    setError(null);
    try {
      const ver = await flowService.getLatestVersion(wf.id);
      setActiveWf(wf);
      setActiveVer(ver);
      setTab('builder');
    } catch (e: any) {
      setError(e?.message || 'Failed to open workflow.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const trig = triggers.find((t) => t.trigger_key === newTriggerKey);
      const { workflow, version } = await flowService.createWorkflow({
        name: newName.trim(),
        description: newDesc.trim(),
        trigger_type: trig?.category || 'manual',
        trigger_key: newTriggerKey,
        category: trig?.entity_type || 'general',
      });
      setCreateOpen(false);
      setNewName('');
      setNewDesc('');
      setActiveWf(workflow);
      setActiveVer(version);
      setTab('builder');
      void loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not create workflow.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDraft = async (nodes: FlowNode[], edges: FlowEdge[]) => {
    if (!activeWf) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const nextVer = (activeVer?.version || 0) + 1;
      const saved = await flowService.saveDraftVersion(activeWf.id, nextVer, nodes, edges);
      setActiveVer(saved);
      setNotice(`Saved draft version v${nextVer}.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to save draft.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async (nodes: FlowNode[], edges: FlowEdge[]) => {
    if (!activeWf) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const nextVer = (activeVer?.version || 0) + 1;
      const saved = await flowService.saveDraftVersion(activeWf.id, nextVer, nodes, edges, 'Pre-publish snapshot');
      const res = await flowService.publishWorkflow(activeWf.id, saved.id);
      if (!res.published) {
        setError((res.errors || ['Validation failed']).join(' · '));
        return;
      }
      setActiveVer({ ...saved, is_published: true });
      setActiveWf({ ...activeWf, status: 'active', active_version_id: saved.id });
      setNotice(`Published "${activeWf.name}" (v${res.version}).`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to publish workflow.');
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicate = async (wf: FlowWorkflow, isTpl = false) => {
    setBusy(true);
    setError(null);
    try {
      const newId = await flowService.duplicateWorkflow(wf.id, isTpl ? wf.name : undefined);
      setNotice(isTpl ? `Created editable workflow draft from "${wf.name}".` : `Duplicated "${wf.name}".`);
      const list = await flowService.getWorkflows(true);
      setWorkflows(list);
      const created = list.find((x) => x.id === newId);
      if (created) await openInBuilder(created);
    } catch (err: any) {
      setError(err?.message || 'Could not duplicate workflow.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runTarget) return;
    setBusy(true);
    setError(null);
    try {
      const ctx = JSON.parse(runJson || '{}');
      const execId = await flowService.startExecution({
        workflowId: runTarget.id,
        contextData: ctx,
        entityType: runTarget.category,
        idempotencyKey: `ui-${runTarget.id}-${Date.now()}`,
      });
      setRunTarget(null);
      setNotice(`Started execution ${execId.slice(0, 8)}…`);
      await loadAll();
      setTab('executions');
    } catch (err: any) {
      setError(err?.message || 'Could not start workflow execution (check valid JSON & published status).');
    } finally {
      setBusy(false);
    }
  };

  const openExecution = async (ex: FlowExecution) => {
    setInspectExec({ ...ex, workflow_name: wfNameById[ex.workflow_id] || ex.workflow_name });
    try {
      setInspectSteps(await flowService.getExecutionSteps(ex.id));
    } catch (err: any) {
      setError(err?.message || 'Could not load execution timeline.');
    }
  };

  const handleDecide = async (stepId: string, decision: 'approved' | 'rejected') => {
    const comment = window.prompt(decision === 'rejected' ? 'Reason for rejection:' : 'Optional approval note:') || undefined;
    setBusy(true);
    setError(null);
    try {
      await flowService.decideApproval(stepId, decision, comment);
      setNotice(`Approval step marked ${decision}.`);
      if (inspectExec) {
        setInspectSteps(await flowService.getExecutionSteps(inspectExec.id));
      }
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRetry = async (stepId: string) => {
    setBusy(true);
    setError(null);
    try {
      await flowService.retryStep(stepId);
      setNotice('Step retried safely (idempotent) and execution resumed.');
      if (inspectExec) setInspectSteps(await flowService.getExecutionSteps(inspectExec.id));
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Retry failed.');
    } finally {
      setBusy(false);
    }
  };

  const runTick = async () => {
    setBusy(true);
    try {
      const r = await flowService.runBackgroundTick();
      setNotice(`Background check complete: ${r.delays_resumed} delay(s) resumed, ${r.approvals_escalated} approval(s) escalated.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Background check failed.');
    } finally {
      setBusy(false);
    }
  };

  const depts = useMemo(() => [...new Set(executions.map((e) => e.department_name || 'Unassigned'))], [executions]);

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow"><Workflow size={11} /> Atlas Flow Add-on</span>
              <span className="badge">Built on Atlas Core Workflow Engine</span>
            </div>
            <h1 className="hero-title">Atlas <em>Flow</em></h1>
            <p className="hero-subtitle">
              Create a workflow once, automate every branch and approval, and trace every step with durable execution timelines.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {canEdit && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
                <Plus size={14} /> New Workflow
              </button>
            )}
            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void runTick()}>
              <Clock size={13} /> Run Due Timers
            </button>
            <button type="button" className="btn btn-outline btn-sm" disabled={loading} onClick={() => void loadAll()}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : undefined} /> Refresh
            </button>
          </div>
        </div>
      </section>

      <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {/* Tab Bar */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {([
            ['dashboard', 'Dashboard', BarChart3],
            ['workflows', `Workflows (${userWorkflows.length})`, GitBranch],
            ['builder', 'Visual Builder', Workflow],
            ['templates', `Templates (${templates.length})`, LayoutTemplate],
            ['executions', `Executions (${executions.length})`, History],
          ] as Array<[TabKey, string, React.FC<{ size?: number }>]>).map(([k, lbl, Icon]) => (
            <button key={k} type="button" className={`btn btn-sm ${tab === k ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab(k)}>
              <Icon size={13} /> {lbl}
            </button>
          ))}
        </div>

        {(notice || error) && (
          <div role="status" className={`list-row ${error ? 'tone-danger' : ''}`}>
            <span className={`tone-icon ${error ? 'danger' : 'teal'}`}>{error ? <AlertCircle size={14} /> : <CheckCircle2 size={14} />}</span>
            <span className="list-row-main" style={{ fontSize: '0.8rem', whiteSpace: 'normal' }}>{error || notice}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNotice(null); setError(null); }}><X size={12} /></button>
          </div>
        )}

        {loading ? (
          <div className="skeleton" style={{ height: 280, borderRadius: 'var(--radius-xl)' }} />
        ) : (
          <>
            {tab === 'dashboard' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                  {[
                    ['Total Workflows', analytics?.workflows.total ?? userWorkflows.length],
                    ['Active', analytics?.workflows.active ?? userWorkflows.filter((w) => w.status === 'active').length],
                    ['Draft', analytics?.workflows.draft ?? userWorkflows.filter((w) => w.status === 'draft').length],
                    ['Running / Waiting', analytics?.executions.running ?? executions.filter((e) => ['running', 'waiting'].includes(e.status)).length],
                    ['Completed', analytics?.executions.completed ?? executions.filter((e) => e.status === 'completed').length],
                    ['Failed', analytics?.executions.failed ?? executions.filter((e) => e.status === 'failed').length],
                    ['Pending Approvals', analytics?.executions.pending_approvals ?? 0],
                    ['Overdue', analytics?.executions.overdue ?? 0],
                  ].map(([lbl, val]) => (
                    <div key={String(lbl)} className="atlas-card" style={{ padding: '12px 14px' }}>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{lbl}</div>
                      <div className="tabular-nums" style={{ fontSize: '1.3rem', fontWeight: 700, marginTop: 4 }}>{val}</div>
                    </div>
                  ))}
                </div>

                {analytics && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
                    <div className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ fontWeight: 700, fontSize: '0.88rem', display: 'flex', gap: 6, alignItems: 'center' }}>
                        <Activity size={14} color="var(--kesar-500)" /> Workflow Performance (30d)
                      </div>
                      <div style={{ fontSize: '0.8rem', display: 'grid', gap: 5, color: 'var(--text-secondary)' }}>
                        <div>Avg completion time: <strong>{analytics.executions.avg_completion_mins} mins</strong></div>
                        <div>Avg approval time: <strong>{analytics.avg_approval_mins} mins</strong></div>
                        <div>Rejection rate: <strong>{analytics.executions.rejection_rate_pct}%</strong></div>
                        <div>Ready-made templates: <strong>{analytics.workflows.templates}</strong></div>
                      </div>
                    </div>

                    <div className="atlas-card card-body">
                      <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>Bottlenecks</div>
                      {analytics.bottlenecks.length === 0 ? (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No bottlenecks detected in the past 30 days.</div>
                      ) : (
                        <table style={{ width: '100%', fontSize: '0.76rem', borderCollapse: 'collapse' }}>
                          <tbody>
                            {analytics.bottlenecks.map((b) => (
                              <tr key={`${b.node_label}-${b.node_type}`} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                                <td style={{ padding: '4px 0' }}>{b.node_label}</td>
                                <td className="tabular-nums" style={{ textAlign: 'right' }}>{b.waiting_or_failed} · {b.avg_mins}m</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>

                    <div className="atlas-card card-body">
                      <div style={{ fontWeight: 700, fontSize: '0.88rem', marginBottom: 8 }}>By Department</div>
                      {analytics.by_department.length === 0 ? (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>No execution data yet.</div>
                      ) : (
                        <table style={{ width: '100%', fontSize: '0.76rem', borderCollapse: 'collapse' }}>
                          <tbody>
                            {analytics.by_department.map((d) => (
                              <tr key={d.department} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                                <td style={{ padding: '4px 0' }}>{d.department}</td>
                                <td className="tabular-nums" style={{ textAlign: 'right' }}>{d.completed}/{d.total} done</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'workflows' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {userWorkflows.length === 0 ? (
                  <div className="atlas-card card-body" style={{ textAlign: 'center', padding: '2rem' }}>
                    <div style={{ fontWeight: 650 }}>No custom workflows yet</div>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Create a blank workflow or clone one of the 10 ready-made templates.</p>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('templates')}>Browse Templates</button>
                  </div>
                ) : (
                  userWorkflows.map((wf) => (
                    <div key={wf.id} className="atlas-card" style={{ padding: '12px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                      <div style={{ minWidth: 0, flex: '1 1 280px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong>{wf.name}</strong>
                          <span className={`badge ${STATUS_BADGE[wf.status] || 'badge-outline'}`}>{wf.status}</span>
                          <span className="badge badge-outline" style={{ fontSize: '0.64rem' }}>{wf.trigger_type}: {wf.trigger_key}</span>
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 3 }}>{wf.description || 'Custom visual workflow'}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-outline btn-sm" onClick={() => void openInBuilder(wf)}><Workflow size={12} /> Builder</button>
                        {wf.status === 'active' && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => setRunTarget(wf)}><Play size={12} /> Run</button>
                        )}
                        {canEdit && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleDuplicate(wf)}><Copy size={12} /></button>
                        )}
                        {isAdmin && wf.status === 'active' && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void flowService.updateWorkflowMeta(wf.id, { status: 'inactive' }).then(loadAll)}>
                            Deactivate
                          </button>
                        )}
                        {isAdmin && wf.status !== 'active' && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void flowService.deleteWorkflow(wf.id).then(loadAll)}>
                            <Trash2 size={12} color="#ef4444" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === 'builder' && (
              activeWf && activeVer ? (
                <FlowCanvasBuilder
                  key={`${activeWf.id}-${activeVer.version}`}
                  workflowName={activeWf.name}
                  initialNodes={activeVer.nodes || []}
                  initialEdges={activeVer.edges || []}
                  canEdit={canEdit}
                  canPublish={isAdmin}
                  busy={busy}
                  onSaveDraft={handleSaveDraft}
                  onValidate={(n, e) => flowService.validateGraph(n, e)}
                  onPublish={handlePublish}
                  onRunTest={activeWf.status === 'active' ? () => setRunTarget(activeWf) : undefined}
                />
              ) : (
                <div className="atlas-card card-body" style={{ textAlign: 'center', padding: '2rem' }}>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem' }}>Select a workflow or clone a template to open the visual drag-and-drop builder.</p>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
                    {canEdit && <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}><Plus size={13} /> New Workflow</button>}
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setTab('templates')}>Browse Templates</button>
                  </div>
                </div>
              )
            )}

            {tab === 'templates' && (
              <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 310px), 1fr))' }}>
                {templates.map((tpl) => (
                  <article key={tpl.id} className="atlas-card card-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: '0.94rem' }}>{tpl.name}</strong>
                      <span className="badge badge-outline" style={{ fontSize: '0.62rem' }}>{tpl.trigger_type}</span>
                    </div>
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: 0, flex: 1 }}>{tpl.description}</p>
                    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      {canEdit && (
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handleDuplicate(tpl, true)}>
                          <Rocket size={12} /> Use Template
                        </button>
                      )}
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => void openInBuilder(tpl)}>Preview</button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {tab === 'executions' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="atlas-card" style={{ padding: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <select className="atlas-input" style={{ width: 'auto' }} value={fWorkflow} onChange={(e) => setFWorkflow(e.target.value)}>
                    <option value="">All workflows</option>
                    {userWorkflows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                  <select className="atlas-input" style={{ width: 'auto' }} value={fDept} onChange={(e) => setFDept(e.target.value)}>
                    <option value="">All departments</option>
                    {depts.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                  <select className="atlas-input" style={{ width: 'auto' }} value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
                    <option value="">All statuses</option>
                    {['running', 'waiting', 'completed', 'failed', 'rejected', 'timed_out'].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input className="atlas-input" style={{ width: 170 }} placeholder="Filter initiator…" value={fInit} onChange={(e) => setFInit(e.target.value)} />
                  <input type="date" className="atlas-input" style={{ width: 'auto' }} value={fFrom} onChange={(e) => setFFrom(e.target.value)} />
                </div>

                {filteredExecs.length === 0 ? (
                  <div className="atlas-card card-body" style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>No executions match these filters.</div>
                ) : (
                  filteredExecs.map((ex) => (
                    <div key={ex.id} className="atlas-card" style={{ padding: '11px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong>{wfNameById[ex.workflow_id] || ex.workflow_name}</strong>
                          <span className="badge badge-outline" style={{ fontSize: '0.62rem' }}>v{ex.workflow_version}</span>
                          <span className={`badge ${STATUS_BADGE[ex.status] || 'badge-outline'}`}>{ex.status}</span>
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 3 }}>
                          Initiated by {ex.initiator_name} · {ex.department_name} · {new Date(ex.started_at).toLocaleString('en-IN')}
                          {ex.error_message && <span style={{ color: '#ef4444' }}> · {ex.error_message}</span>}
                        </div>
                      </div>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => void openExecution(ex)}>
                        <History size={12} /> Timeline
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Create Workflow Dialog */}
      <AtlasDialog isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Create Workflow" titleId="flow-create-title" maxWidth={480}>
        <form onSubmit={handleCreate} style={{ display: 'grid', gap: 12, padding: '1.1rem 1.35rem 1.35rem' }}>
          <label className="atlas-field">
            <span className="atlas-label">Workflow name</span>
            <input className="atlas-input" required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Travel Approval > ₹10k" />
          </label>
          <label className="atlas-field">
            <span className="atlas-label">Description</span>
            <textarea className="atlas-input" rows={2} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
          </label>
          <label className="atlas-field">
            <span className="atlas-label">Trigger</span>
            <select className="atlas-input" value={newTriggerKey} onChange={(e) => setNewTriggerKey(e.target.value)}>
              {triggers.map((t) => (
                <option key={t.trigger_key} value={t.trigger_key}>[{t.category}] {t.label}</option>
              ))}
            </select>
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Create &amp; Open Builder
            </button>
          </div>
        </form>
      </AtlasDialog>

      {/* Run Workflow Dialog */}
      <AtlasDialog isOpen={Boolean(runTarget)} onClose={() => setRunTarget(null)} title={`Run "${runTarget?.name || ''}"`} subtitle="Provide JSON context payload for conditional routing" titleId="flow-run-title" maxWidth={460}>
        <form onSubmit={handleRunWorkflow} style={{ display: 'grid', gap: 12, padding: '1.1rem 1.35rem 1.35rem' }}>
          <textarea className="atlas-input" rows={5} style={{ fontFamily: 'ui-monospace, monospace', fontSize: '0.78rem' }} value={runJson} onChange={(e) => setRunJson(e.target.value)} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setRunTarget(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}><Play size={13} /> Start Execution</button>
          </div>
        </form>
      </AtlasDialog>

      {/* Visual Execution Timeline Dialog */}
      <AtlasDialog isOpen={Boolean(inspectExec)} onClose={() => setInspectExec(null)} title={`Execution Timeline · ${inspectExec?.workflow_name || ''}`} subtitle={inspectExec ? `ID ${inspectExec.id.slice(0, 8)} · v${inspectExec.workflow_version} · ${inspectExec.status}` : ''} titleId="flow-exec-title" maxWidth={680}>
        <div style={{ padding: '1.1rem 1.35rem 1.35rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {inspectSteps.length === 0 ? (
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No steps recorded yet.</div>
          ) : (
            inspectSteps.map((s) => (
              <div key={s.id} style={{ padding: 10, borderRadius: 10, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong>{s.node_label}</strong>
                    <span className="badge badge-outline" style={{ fontSize: '0.62rem' }}>{s.node_type}</span>
                    <span className={`badge ${STATUS_BADGE[s.status] || 'badge-outline'}`}>{s.status}</span>
                  </div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>attempt {s.attempt}/{s.max_attempts}</span>
                </div>
                {s.delegated_from_id && <div style={{ fontSize: '0.72rem', color: 'var(--kesar-500)' }}>Routed via active delegation</div>}
                {s.error_message && <div style={{ fontSize: '0.74rem', color: '#ef4444' }}>{s.error_message}</div>}
                {s.comment && <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Note: {s.comment}</div>}
                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                  Started: {new Date(s.started_at).toLocaleString('en-IN')}
                  {s.completed_at && ` · Completed: ${new Date(s.completed_at).toLocaleString('en-IN')}`}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                  {s.node_type === 'approval' && s.status === 'waiting' && (
                    <>
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handleDecide(s.id, 'approved')}>Approve</button>
                      <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void handleDecide(s.id, 'rejected')}>Reject</button>
                    </>
                  )}
                  {s.status === 'failed' && canEdit && (
                    <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handleRetry(s.id)}>
                      <RotateCcw size={12} /> Safe Retry
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </AtlasDialog>
    </div>
  );
};
