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
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  echoService,
  EchoConversation,
  EchoMessage,
  EchoPendingAction,
  EchoSource,
} from '../../services/echoService';

interface EchoWidgetProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  currentPath: string;
}

function getSuggestedPrompts(role: string, currentPath: string): string[] {
  if (role === 'super_admin' || role === 'admin') {
    return [
      'Check our organisation configuration health',
      'Summarise recent audit activity',
      'Who is absent today?',
      'Which employee records are incomplete?',
    ];
  }
  if (role === 'hr') {
    return [
      'Show employees who joined this month',
      'Which employee records are incomplete?',
      'Summarise pending HR requests',
      'Draft an onboarding email',
    ];
  }
  if (role === 'manager' || role === 'ceo') {
    return [
      'Who is absent today?',
      'Show my pending approvals',
      'Summarise my team attendance this month',
      'What happened to my expense request?',
    ];
  }
  if (currentPath.startsWith('/payroll')) {
    return ['Why was my salary lower this month?', 'Explain my latest payslip', 'Show my leave balances'];
  }
  if (currentPath.startsWith('/leave') || currentPath.startsWith('/attendance')) {
    return ['How many leaves do I have left?', 'Show my attendance this month', 'Apply for leave tomorrow', 'What is the leave policy for sick leave?'];
  }
  return [
    'How many leaves do I have left?',
    'Show my attendance this month',
    'What is the leave policy for sick leave?',
    'What happened to my expense request?',
  ];
}

export const EchoWidget: React.FC<EchoWidgetProps> = ({ isOpen, onOpen, onClose, currentPath }) => {
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [conversations, setConversations] = useState<EchoConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<EchoMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const prompts = useMemo(() => getSuggestedPrompts(user?.role || 'employee', currentPath), [user?.role, currentPath]);

  const loadConversations = async () => {
    try {
      setConversations(await echoService.getConversations());
    } catch {
      /* handled softly on open */
    }
  };

  useEffect(() => {
    if (isOpen) void loadConversations();
  }, [isOpen]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming, statusNote]);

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
    setStatusNote(null);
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
    setStatusNote('Thinking…');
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
      setStatusNote(null);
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
    void echoService.saveMessage({ ...userMsg, user_id: user.id }).catch(() => {});

    let finalContent = '';
    let finalSources: EchoSource[] = [];
    let finalAction: EchoPendingAction | null = null;

    try {
      await echoService.streamChat({
        conversationId: convId,
        contextRoute: currentPath,
        messages: historyForApi,
        onStatus: (m) => setStatusNote(m),
        onSources: (s) => {
          finalSources = s;
          setMessages((prev) => prev.map((m) => (m.id === asstId ? { ...m, sources: s } : m)));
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
          setStatusNote(null);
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
      }
    } catch (e: any) {
      setError(e?.message || 'Atlas Echo failed to respond.');
      setMessages((prev) => prev.filter((m) => m.id !== asstId));
    } finally {
      setStreaming(false);
      setStatusNote(null);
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
        prev.map((m) => (m.id === msg.id ? { ...m, action_status: 'confirmed', content: `${m.content}\n\n✅ ${outcome}` } : m))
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
      {/* Floating launcher button */}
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
            padding: '0.72rem 1.05rem',
            borderRadius: 999,
            border: '1px solid rgba(255,176,112,0.45)',
            background: 'var(--surface-stage)',
            color: '#fff',
            fontWeight: 600,
            fontSize: '0.86rem',
            boxShadow: '0 10px 28px rgba(0,0,0,0.28)',
            cursor: 'pointer',
          }}
        >
          <Sparkles size={16} color="#FFB070" />
          <span>Atlas Echo</span>
        </button>
      )}

      {/* Popup / Expanded window */}
      {isOpen && (
        <section
          role="dialog"
          aria-label="Atlas Echo AI Workplace Assistant"
          style={{
            position: 'fixed',
            right: expanded ? 24 : 20,
            bottom: expanded ? 24 : 20,
            width: expanded ? 'min(920px, calc(100vw - 48px))' : 'min(420px, calc(100vw - 32px))',
            height: expanded ? 'min(760px, calc(100vh - 48px))' : 'min(610px, calc(100vh - 88px))',
            zIndex: 950,
            display: 'flex',
            flexDirection: 'column',
            borderRadius: 'var(--radius-xl)',
            background: 'var(--surface-card)',
            border: '1px solid var(--border-strong, var(--border-subtle))',
            boxShadow: '0 24px 64px rgba(0,0,0,0.32)',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.8rem 1rem',
              background: 'var(--surface-stage)',
              color: '#fff',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={16} color="#FFB070" />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Atlas Echo</div>
                <div style={{ fontSize: '0.68rem', opacity: 0.72 }}>Role-scoped · Groq AI assistant</div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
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

          {/* Body */}
          <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
            {showHistory && (
              <aside
                style={{
                  width: 210,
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
                  <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)' }}>MY CHATS</span>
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

            <div style={{ flex: 1, overflowY: 'auto', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {messages.length === 0 && (
                <div style={{ margin: 'auto 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: '0.88rem', fontWeight: 600 }}>How can I help you today?</div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    Echo only accesses data permitted for your role ({user?.role?.replace(/_/g, ' ')}) and asks before submitting any changes.
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                    {prompts.map((p) => (
                      <button
                        key={p}
                        type="button"
                        className="list-row"
                        style={{ cursor: 'pointer', textAlign: 'left', border: '1px solid var(--border-subtle)' }}
                        onClick={() => sendPrompt(p)}
                      >
                        <Sparkles size={13} color="var(--kesar-500)" />
                        <span className="list-row-main" style={{ fontSize: '0.82rem' }}>{p}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m) => (
                <div
                  key={m.id}
                  style={{
                    alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                    maxWidth: '88%',
                    padding: '0.62rem 0.85rem',
                    borderRadius: 14,
                    background: m.role === 'user' ? 'var(--kesar-500)' : 'var(--surface-subtle)',
                    color: m.role === 'user' ? '#fff' : 'var(--text-primary)',
                    fontSize: '0.84rem',
                    lineHeight: 1.5,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {m.content || (streaming && m.role === 'assistant' ? '…' : '')}

                  {m.sources && m.sources.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
                      {m.sources.map((s, idx) => (
                        <span key={idx} className="badge badge-outline" style={{ fontSize: '0.66rem' }}>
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
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: '0.8rem' }}>{m.pending_action.title}</div>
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
              ))}

              {statusNote && (
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Loader2 size={12} className="animate-spin" /> {statusNote}
                </div>
              )}

              {error && (
                <div role="alert" className="list-row tone-danger">
                  <span className="tone-icon danger"><AlertCircle size={13} /></span>
                  <span className="list-row-main" style={{ fontSize: '0.78rem', whiteSpace: 'normal' }}>{error}</span>
                </div>
              )}
              <div ref={endRef} />
            </div>
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt();
            }}
            style={{
              display: 'flex',
              gap: 8,
              padding: '0.7rem 0.85rem',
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
            />
            <button type="submit" className="btn btn-primary btn-sm" disabled={streaming || !input.trim()} aria-label="Send message">
              {streaming ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            </button>
          </form>
        </section>
      )}
    </>
  );
};
