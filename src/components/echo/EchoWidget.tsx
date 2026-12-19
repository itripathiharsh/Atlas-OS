import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  X,
  Maximize2,
  Minimize2,
  Send,
  Plus,
  Trash2,
  Check,
  AlertCircle,
  Loader2,
  MessageSquare,
  FileText,
  Database,
  Copy,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  echoService,
  EchoConversation,
  EchoMessage,
  EchoPendingAction,
  EchoSource,
  EchoStatusEvent,
} from '../../services/echoService';
import { EchoMarkdown } from './EchoMarkdown';

interface EchoWidgetProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  currentPath: string;
}

interface TraceStep {
  id: string;
  tool?: string;
  label: string;
  done: boolean;
}

const PHASE_VERBS: Record<string, string[]> = {
  thinking: ['Understanding your question…', 'Mapping workspace context…', 'Deciding which records to check…'],
  synthesising: ['Synthesising the findings…', 'Organising a clear summary…', 'Formatting tables & highlights…'],
  get_workspace_briefing: ['Pulling live workspace briefing…', 'Combining projects, HR & approvals…'],
  get_projects_overview: ['Scanning active projects & milestones…', 'Checking project progress & owners…'],
  get_tasks_overview: ['Loading tasks & deadlines…', 'Checking priorities & assignees…'],
  get_workspace_updates: ['Checking announcements & meetings…', 'Reviewing decisions & events…'],
  get_org_directory: ['Browsing directory, departments & teams…', 'Checking branches & shifts…'],
  get_payroll_runs_summary: ['Reviewing payroll run summaries…', 'Reading validated cycle totals…'],
  get_my_leave_balances: ['Tallying leave balances…', 'Counting available & pending days…'],
  get_my_attendance: ['Pulling punch logs…', 'Reviewing shift hours & late marks…'],
  get_my_payslips: ['Reading validated payslips…', 'Comparing salary & LOP snapshots…'],
  get_my_requests_status: ['Checking your active requests…', 'Scanning workflow statuses…'],
  get_my_documents: ['Browsing your HR documents…', 'Checking signature statuses…'],
  search_company_documents: ['Flipping through company policies…', 'Extracting relevant clauses…'],
  get_team_absences_today: ['Checking the leave calendar…', 'Looking up today’s absences…'],
  get_team_attendance_summary: ['Aggregating team attendance…', 'Reviewing reporting-line punches…'],
  get_my_pending_approvals: ['Checking your approvals queue…', 'Gathering pending decisions…'],
  search_employees_hr: ['Searching authorised directory…', 'Matching employee records…'],
  get_recent_joiners: ['Looking up recent joiners…', 'Checking onboarding dates…'],
  get_incomplete_employee_records: ['Auditing profile completeness…', 'Spotting missing fields…'],
  get_hr_requests_summary: ['Scanning HR helpdesk tickets…', 'Checking SLA statuses…'],
  get_expense_summary: ['Adding up expense claims…', 'Checking reimbursement states…'],
  get_org_configuration_health: ['Inspecting entities & branches…', 'Auditing workflow setup…'],
  get_recent_audit_summary: ['Reviewing immutable audit trail…', 'Checking privileged events…'],
  prepare_leave_request: ['Preparing leave confirmation card…'],
  prepare_expense_claim: ['Preparing expense confirmation card…'],
  draft_hr_communication: ['Composing an editable draft…'],
};

function getSuggestedPrompts(role: string, currentPath: string): string[] {
  if (role === 'super_admin' || role === 'admin') {
    return [
      'Which projects are currently active?',
      'What is going on across our organisation?',
      'Show upcoming meetings & announcements',
      'Summarise payroll runs & pending approvals',
    ];
  }
  if (role === 'hr') {
    return [
      'What is going on in HR right now?',
      'Which projects are currently active?',
      'Which employee records are incomplete?',
      'Draft an onboarding email',
    ];
  }
  if (role === 'manager' || role === 'ceo') {
    return [
      'Which projects are currently active?',
      'Who is on leave?',
      'Show my team tasks & pending approvals',
      'Show upcoming meetings & decisions',
    ];
  }
  if (currentPath.startsWith('/projects') || currentPath.startsWith('/tasks')) {
    return ['Which projects are currently active?', 'Show my open tasks', 'What meetings are coming up?'];
  }
  if (currentPath.startsWith('/payroll')) {
    return ['Why was my salary lower this month?', 'Explain my latest payslip', 'How many leaves do I have left?'];
  }
  if (currentPath.startsWith('/leave') || currentPath.startsWith('/attendance')) {
    return ['How many leaves do I have left?', 'Show my attendance for November', 'Apply for leave tomorrow', 'What is the policy for sick leave?'];
  }
  return [
    'Which projects are currently active?',
    'How many leaves do I have left?',
    'Show my open tasks & meetings',
    'What is the policy for sick leave?',
  ];
}

function dedupeSources(list: EchoSource[]): EchoSource[] {
  const seen = new Set<string>();
  return list.filter((s) => {
    const k = `${s.kind}:${s.label}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

const ShimmerActivity: React.FC<{
  phaseKey: string;
  serverMessage: string;
  trace: TraceStep[];
  elapsedMs: number;
}> = ({ phaseKey, serverMessage, trace, elapsedMs }) => {
  const [tick, setTick] = useState(0);
  const verbs = PHASE_VERBS[phaseKey] || [serverMessage];

  useEffect(() => {
    setTick(0);
    const id = window.setInterval(() => setTick((t) => t + 1), 1900);
    return () => window.clearInterval(id);
  }, [phaseKey]);

  const activeText = verbs[tick % verbs.length] || serverMessage;
  const completedSteps = trace.filter((t) => t.done);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '2px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="echo-pulse-dot" aria-hidden="true" />
        <span className="echo-shimmer-text" style={{ fontSize: '0.82rem', fontWeight: 550 }}>
          {activeText}
        </span>
        <span className="tabular-nums" style={{ marginLeft: 'auto', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
          {(elapsedMs / 1000).toFixed(1)}s
        </span>
      </div>
      {completedSteps.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {completedSteps.map((s) => (
            <span
              key={s.id}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontSize: '0.68rem',
                color: 'var(--text-muted)',
                padding: '2px 7px',
                borderRadius: 999,
                background: 'color-mix(in oklab, var(--text-primary) 5%, transparent)',
              }}
            >
              <Check size={10} color="var(--kesar-500)" /> {s.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

export const EchoWidget: React.FC<EchoWidgetProps> = ({ isOpen, onOpen, onClose, currentPath }) => {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<EchoConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<EchoMessage[]>([]);
  const [tracesByMsgId, setTracesByMsgId] = useState<Record<string, TraceStep[]>>({});
  const [openTraceIds, setOpenTraceIds] = useState<Record<string, boolean>>({});
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [activePhase, setActivePhase] = useState<{ key: string; message: string }>({ key: 'thinking', message: 'Understanding your question…' });
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const streamStartRef = useRef<number>(0);

  const prompts = useMemo(() => getSuggestedPrompts(user?.role || 'employee', currentPath), [user?.role, currentPath]);

  const loadConversations = async () => {
    try {
      setConversations(await echoService.getConversations());
    } catch {
      /* soft */
    }
  };

  useEffect(() => {
    if (isOpen) void loadConversations();
  }, [isOpen]);

  useEffect(() => {
    if (!streaming) return;
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - streamStartRef.current);
    }, 100);
    return () => window.clearInterval(id);
  }, [streaming]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming, activePhase]);

  const openConversation = async (convId: string) => {
    setActiveConvId(convId);
    setShowHistory(false);
    setError(null);
    try {
      setMessages(await echoService.getMessages(convId));
    } catch (e: any) {
      setError(e?.message || 'Could not load conversation history.');
    }
  };

  const startNewConversation = () => {
    setActiveConvId(null);
    setMessages([]);
    setError(null);
    setShowHistory(false);
  };

  const clearMyHistory = async () => {
    if (!user?.id) return;
    if (!window.confirm('Clear all of your Atlas Echo conversations? This cannot be undone.')) return;
    try {
      await echoService.clearAllMyHistory(user.id);
      setConversations([]);
      startNewConversation();
    } catch (e: any) {
      setError(e?.message || 'Failed to clear history.');
    }
  };

  const sendPrompt = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || !user?.id || streaming) return;
    setInput('');
    setError(null);
    streamStartRef.current = Date.now();
    setElapsedMs(0);
    setActivePhase({ key: 'thinking', message: 'Understanding your question…' });
    setStreaming(true);

    let convId = activeConvId;
    try {
      if (!convId) {
        const created = await echoService.createConversation(user.id, text.slice(0, 60), currentPath);
        convId = created.id;
        setActiveConvId(convId);
        void loadConversations();
      }
    } catch (e: any) {
      setError(e?.message || 'Could not create conversation.');
      setStreaming(false);
      return;
    }

    const userMsg: EchoMessage = {
      id: `tmp-u-${Date.now()}`,
      conversation_id: convId,
      role: 'user',
      content: text,
      sources: [],
      action_status: 'none',
      created_at: new Date().toISOString(),
    };
    const asstId = `tmp-a-${Date.now()}`;
    const asstMsg: EchoMessage = {
      id: asstId,
      conversation_id: convId,
      role: 'assistant',
      content: '',
      sources: [],
      action_status: 'none',
      created_at: new Date().toISOString(),
    };

    const historyForApi = [...messages, userMsg].map((m) => ({
      role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: m.content,
    }));

    setMessages((prev) => [...prev, userMsg, asstMsg]);
    setTracesByMsgId((prev) => ({ ...prev, [asstId]: [] }));
    void echoService.saveMessage({
      conversation_id: convId,
      user_id: user.id,
      role: 'user',
      content: text,
      sources: [],
      action_status: 'none',
    }).catch(() => {});

    let finalContent = '';
    let finalSources: EchoSource[] = [];
    let finalAction: EchoPendingAction | null = null;
    let recordedTrace: TraceStep[] = [];

    try {
      await echoService.streamChat({
        conversationId: convId,
        contextRoute: currentPath,
        messages: historyForApi,
        onStatus: (ev: EchoStatusEvent) => {
          if (ev.phase === 'tool_start' && ev.tool) {
            setActivePhase({ key: ev.tool, message: ev.message });
            recordedTrace = [...recordedTrace, { id: `${ev.tool}-${recordedTrace.length}`, tool: ev.tool, label: ev.message.replace(/…$/, ''), done: false }];
            setTracesByMsgId((prev) => ({ ...prev, [asstId]: recordedTrace }));
          } else if (ev.phase === 'tool_done' && ev.tool) {
            recordedTrace = recordedTrace.map((t) => (t.tool === ev.tool && !t.done ? { ...t, label: ev.message, done: true } : t));
            setTracesByMsgId((prev) => ({ ...prev, [asstId]: recordedTrace }));
            setActivePhase({ key: 'synthesising', message: 'Putting it all together…' });
          } else if (ev.phase === 'synthesising') {
            setActivePhase({ key: 'synthesising', message: ev.message });
          } else {
            setActivePhase({ key: ev.tool || 'thinking', message: ev.message });
          }
        },
        onSources: (s) => {
          finalSources = dedupeSources(s);
          setMessages((prev) => prev.map((m) => (m.id === asstId ? { ...m, sources: finalSources } : m)));
        },
        onPendingAction: (a) => {
          finalAction = a;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === asstId
                ? { ...m, pending_action: a, action_status: a.type === 'draft_communication' ? 'none' : 'awaiting_confirmation' }
                : m
            )
          );
        },
        onDelta: (chunk) => {
          finalContent += chunk;
          setMessages((prev) => prev.map((m) => (m.id === asstId ? { ...m, content: finalContent } : m)));
        },
      });

      const saved = await echoService.saveMessage({
        conversation_id: convId,
        user_id: user.id,
        role: 'assistant',
        content: finalContent,
        sources: finalSources,
        pending_action: finalAction,
        action_status: finalAction && (finalAction as EchoPendingAction).type !== 'draft_communication' ? 'awaiting_confirmation' : 'none',
      });
      if (saved) {
        setMessages((prev) => prev.map((m) => (m.id === asstId ? saved : m)));
        if (recordedTrace.length > 0) {
          setTracesByMsgId((prev) => ({ ...prev, [saved.id]: recordedTrace }));
        }
      }
    } catch (e: any) {
      setError(e?.message || 'Atlas Echo failed to respond.');
      setMessages((prev) => prev.filter((m) => m.id !== asstId));
    } finally {
      setStreaming(false);
    }
  };

  const handleConfirm = async (msg: EchoMessage) => {
    if (!msg.pending_action || !user?.id) return;
    setActionBusyId(msg.id);
    setError(null);
    try {
      const outcome = await echoService.confirmPendingAction(msg.pending_action, user.id);
      await echoService.updateMessageActionStatus(msg.id, 'confirmed');
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, action_status: 'confirmed', content: `${m.content}\n\n**Confirmed:** ${outcome}` } : m))
      );
    } catch (e: any) {
      await echoService.updateMessageActionStatus(msg.id, 'failed').catch(() => {});
      setError(e?.message || 'Action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCancel = async (msg: EchoMessage) => {
    setActionBusyId(msg.id);
    try {
      await echoService.updateMessageActionStatus(msg.id, 'cancelled');
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, action_status: 'cancelled' } : m)));
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <>
      <style>{`
        @keyframes echoShimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
        @keyframes echoPulse {
          0%, 100% { transform: scale(1); opacity: 0.9; }
          50% { transform: scale(1.25); opacity: 0.45; }
        }
        .echo-shimmer-text {
          background: linear-gradient(90deg, var(--text-secondary) 0%, #FFB070 45%, var(--text-secondary) 100%);
          background-size: 200% 100%;
          -webkit-background-clip: text;
          background-clip: text;
          color: transparent;
          animation: echoShimmer 2.1s linear infinite;
        }
        .echo-pulse-dot {
          width: 8px;
          height: 8px;
          border-radius: 999px;
          background: var(--kesar-500);
          box-shadow: 0 0 10px rgba(232, 115, 42, 0.7);
          animation: echoPulse 1.3s ease-in-out infinite;
          flex-shrink: 0;
        }
        @media (prefers-reduced-motion: reduce) {
          .echo-shimmer-text, .echo-pulse-dot { animation: none; color: var(--text-secondary); background: none; }
        }
      `}</style>

      {!isOpen && (
        <button
          type="button"
          onClick={onOpen}
          aria-label="Open Atlas Echo"
          title="Open Atlas Echo"
          style={{
            position: 'fixed',
            right: 22,
            bottom: 22,
            zIndex: 900,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '0.72rem 1.08rem',
            borderRadius: 999,
            border: '1px solid rgba(255,176,112,0.45)',
            background: 'var(--surface-stage)',
            color: '#fff',
            fontWeight: 600,
            fontSize: '0.86rem',
            boxShadow: '0 10px 28px rgba(0,0,0,0.3)',
            cursor: 'pointer',
          }}
        >
          <Sparkles size={16} color="#FFB070" />
          <span>Atlas Echo</span>
        </button>
      )}

      {isOpen && (
        <section
          role="dialog"
          aria-label="Atlas Echo AI Workplace Assistant"
          style={{
            position: 'fixed',
            right: expanded ? 24 : 20,
            bottom: expanded ? 24 : 20,
            width: expanded ? 'min(920px, calc(100vw - 48px))' : 'min(440px, calc(100vw - 32px))',
            height: expanded ? 'min(760px, calc(100vh - 48px))' : 'min(640px, calc(100vh - 64px))',
            zIndex: 950,
            display: 'flex',
            flexDirection: 'column',
            borderRadius: 'var(--radius-xl)',
            background: 'var(--surface-card)',
            border: '1px solid var(--border-strong, var(--border-subtle))',
            boxShadow: '0 24px 64px rgba(0,0,0,0.36)',
            overflow: 'hidden',
          }}
        >
          <header
            style={{
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.85rem 1rem',
              background: 'var(--surface-stage)',
              color: '#fff',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <Sparkles size={16} color="#FFB070" />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.94rem', lineHeight: 1.2 }}>Atlas Echo</div>
                <div style={{ fontSize: '0.68rem', opacity: 0.72 }}>Role-scoped · Groq AI assistant</div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <button type="button" className="icon-btn" style={{ color: '#fff' }} title="Conversations" aria-label="Toggle conversations" onClick={() => setShowHistory((v) => !v)}>
                <MessageSquare size={15} />
              </button>
              <button type="button" className="icon-btn" style={{ color: '#fff' }} title="New conversation" aria-label="New conversation" onClick={startNewConversation}>
                <Plus size={15} />
              </button>
              <button type="button" className="icon-btn" style={{ color: '#fff' }} title={expanded ? 'Compact' : 'Expand'} aria-label={expanded ? 'Collapse Echo window' : 'Expand Echo window'} onClick={() => setExpanded((v) => !v)}>
                {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </button>
              <button type="button" className="icon-btn" style={{ color: '#fff' }} title="Close" aria-label="Close Atlas Echo" onClick={onClose}>
                <X size={16} />
              </button>
            </div>
          </header>

          <div style={{ flex: 1, display: 'flex', minHeight: 0, overflow: 'hidden' }}>
            {showHistory && (
              <aside
                style={{
                  width: 210,
                  flexShrink: 0,
                  borderRight: '1px solid var(--border-subtle)',
                  background: 'var(--surface-subtle)',
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  overflowY: 'auto',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.04em', color: 'var(--text-muted)' }}>MY CHATS</span>
                  <button type="button" className="icon-btn" aria-label="Clear all Echo history" title="Clear all" onClick={clearMyHistory}>
                    <Trash2 size={12} />
                  </button>
                </div>
                {conversations.length === 0 ? (
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>No saved chats yet.</div>
                ) : (
                  conversations.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => openConversation(c.id)}
                      style={{
                        textAlign: 'left',
                        padding: '6px 8px',
                        borderRadius: 8,
                        border: 'none',
                        background: c.id === activeConvId ? 'var(--surface-card)' : 'transparent',
                        color: 'var(--text-primary)',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {c.title}
                    </button>
                  ))
                )}
              </aside>
            )}

            <div style={{ flex: 1, overflowY: 'auto', padding: '1rem', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {messages.length === 0 && (
                <div style={{ margin: 'auto 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: '0.94rem', fontWeight: 650 }}>How can I help you today?</div>
                  <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                    Echo accesses only data permitted for your role ({user?.role?.replace(/_/g, ' ')}) and asks for confirmation before submitting changes.
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                    {prompts.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className="list-row"
                        style={{ cursor: 'pointer', textAlign: 'left', border: '1px solid var(--border-subtle)', padding: '9px 11px' }}
                        onClick={() => sendPrompt(p)}
                      >
                        <Sparkles size={13} color="var(--kesar-500)" />
                        <span className="list-row-main" style={{ fontSize: '0.82rem' }}>{p}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m, idx) => {
                const isLastStreaming = streaming && idx === messages.length - 1 && m.role === 'assistant';
                const trace = tracesByMsgId[m.id] || [];
                const traceOpen = Boolean(openTraceIds[m.id]);
                const uniqueSources = dedupeSources(m.sources || []);

                if (m.role === 'user') {
                  return (
                    <div
                      key={m.id}
                      style={{
                        alignSelf: 'flex-end',
                        maxWidth: '84%',
                        padding: '0.6rem 0.9rem',
                        borderRadius: '16px 16px 4px 16px',
                        background: 'var(--kesar-500)',
                        color: '#fff',
                        fontSize: '0.84rem',
                        lineHeight: 1.45,
                        fontWeight: 500,
                      }}
                    >
                      {m.content}
                    </div>
                  );
                }

                return (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: 'flex-start',
                      maxWidth: '94%',
                      width: m.content ? undefined : '100%',
                      padding: '0.75rem 0.95rem',
                      borderRadius: '16px 16px 16px 4px',
                      background: 'var(--surface-subtle)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                      fontSize: '0.83rem',
                      lineHeight: 1.55,
                    }}
                  >
                    {!isLastStreaming && trace.length > 0 && (
                      <div style={{ marginBottom: 8 }}>
                        <button
                          type="button"
                          onClick={() => setOpenTraceIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            fontSize: '0.71rem',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                          }}
                        >
                          {traceOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                          Used {trace.length} live lookup{trace.length === 1 ? '' : 's'}
                        </button>
                        {traceOpen && (
                          <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 2, paddingLeft: 14 }}>
                            {trace.map((t) => (
                              <div key={t.id} style={{ fontSize: '0.71rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                                <Check size={10} color="var(--kesar-500)" /> {t.label}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {isLastStreaming && !m.content && (
                      <ShimmerActivity
                        phaseKey={activePhase.key}
                        serverMessage={activePhase.message}
                        trace={trace}
                        elapsedMs={elapsedMs}
                      />
                    )}

                    {m.content && <EchoMarkdown content={m.content} />}

                    {isLastStreaming && m.content && (
                      <span
                        aria-hidden="true"
                        style={{
                          display: 'inline-block',
                          width: 6,
                          height: 13,
                          marginLeft: 3,
                          verticalAlign: 'text-bottom',
                          borderRadius: 2,
                          background: 'var(--kesar-500)',
                          animation: 'echoPulse 0.9s ease-in-out infinite',
                        }}
                      />
                    )}

                    {uniqueSources.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                        {uniqueSources.map((s, si) => (
                          <span key={si} className="badge badge-outline" style={{ fontSize: '0.67rem', gap: 4 }}>
                            {s.kind === 'company_document' ? <FileText size={10} /> : <Database size={10} />}
                            {s.kind === 'company_document' ? 'Doc' : 'Live'}: {s.label}
                          </span>
                        ))}
                      </div>
                    )}

                    {m.pending_action && (
                      <div
                        style={{
                          marginTop: 10,
                          padding: 10,
                          borderRadius: 10,
                          background: 'var(--surface-card)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div style={{ fontWeight: 650, fontSize: '0.81rem' }}>{m.pending_action.title}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2 }}>{m.pending_action.summary}</div>

                        {m.pending_action.type === 'draft_communication' ? (
                          <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <textarea readOnly className="atlas-input" rows={4} value={String(m.pending_action.payload.body || '')} />
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigator.clipboard?.writeText(String(m.pending_action?.payload.body || ''))}>
                              <Copy size={12} /> Copy draft
                            </button>
                          </div>
                        ) : m.action_status === 'awaiting_confirmation' ? (
                          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                            <button type="button" className="btn btn-primary btn-sm" disabled={actionBusyId === m.id} onClick={() => handleConfirm(m)}>
                              {actionBusyId === m.id ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />} Confirm
                            </button>
                            <button type="button" className="btn btn-outline btn-sm" disabled={actionBusyId === m.id} onClick={() => handleCancel(m)}>
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div style={{ marginTop: 6 }}>
                            <span className={`badge ${m.action_status === 'confirmed' ? 'badge-success' : 'badge-outline'}`}>
                              {m.action_status}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {error && (
                <div role="alert" className="list-row tone-danger">
                  <span className="tone-icon danger"><AlertCircle size={13} /></span>
                  <span className="list-row-main" style={{ fontSize: '0.78rem', whiteSpace: 'normal' }}>{error}</span>
                </div>
              )}
              <div ref={endRef} />
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt();
            }}
            style={{
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '0.75rem 0.9rem 0.85rem',
              borderTop: '1px solid var(--border-subtle)',
              background: 'var(--surface-card)',
            }}
          >
            <input
              type="text"
              className="atlas-input"
              placeholder="Ask Echo about leaves, payslips, policies, team…"
              aria-label="Message Atlas Echo"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={streaming}
              style={{ flex: 1, minHeight: 38 }}
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={streaming || !input.trim()}
              aria-label="Send message"
              style={{ minHeight: 38, minWidth: 38, padding: '0 12px', flexShrink: 0 }}
            >
              {streaming ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            </button>
          </form>
        </section>
      )}
    </>
  );
};
