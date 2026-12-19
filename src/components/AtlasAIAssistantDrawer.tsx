import React, { useState, useEffect } from 'react';
import { Sparkles, X, Send, ExternalLink, Loader2 } from 'lucide-react';
import { aiService, AISource } from '../services/aiService';
import { AtlasMessageContent } from './AtlasMessageContent';
import { useAuth } from '../context/AuthContext';

interface AIAssistantProps {
  isOpen: boolean;
  onClose: () => void;
  navigate: (path: string) => void;
}

export const AtlasAIAssistantDrawer: React.FC<AIAssistantProps> = ({
  isOpen,
  onClose,
  navigate,
}) => {
  const { user } = useAuth();
  const userName = user?.name ? user.name.split(' ')[0] : 'there';
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<
    { sender: 'user' | 'atlas'; text: string; sources?: AISource[] }[]
  >([
    {
      sender: 'atlas',
      text: `Namaste, ${userName}. I can look up your tasks, leave, projects and company policies.\n\nWhat do you need?`,
    },
  ]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSend = async (userQuery?: string) => {
    const textToSend = userQuery || prompt;
    if (!textToSend.trim()) return;

    const newMessages = [...messages, { sender: 'user' as const, text: textToSend }];
    setMessages(newMessages);
    setPrompt('');
    setLoading(true);

    try {
      const result = await aiService.queryAtlasAI(textToSend);
      setMessages([
        ...newMessages,
        { sender: 'atlas', text: result.answer, sources: result.sources },
      ]);
    } catch (err: any) {
      setMessages([
        ...newMessages,
        { sender: 'atlas', text: err?.message || 'An unexpected error occurred while querying Atlas AI.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const samplePrompts = [
    'What tasks are currently in my queue?',
    'What are the active projects in the organization?',
    'Which SOPs are published in the Knowledge Hub?',
  ];

  return (
    <aside className="ai-drawer" role="dialog" aria-modal="true" aria-label="Atlas AI Assistant">
      <div
        style={{
          padding: '1rem 1.25rem',
          borderBottom: '1px solid var(--sidebar-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--sidebar-bg)',
          color: '#FFFFFF',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 8,
              background: 'color-mix(in oklab, var(--accent-gold-bright) 20%, transparent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Sparkles size={16} color="var(--accent-gold-bright)" />
          </div>
          <span style={{ fontSize: '0.9rem', fontWeight: 700, fontFamily: 'var(--font-ui)', color: '#FFFFFF' }}>
            Atlas AI Assistant
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Atlas AI Assistant"
          style={{
            background: 'rgba(255,255,255,0.08)',
            border: 'none',
            borderRadius: 6,
            color: '#FFFFFF',
            cursor: 'pointer',
            padding: 6,
            display: 'inline-flex',
          }}
        >
          <X size={16} />
        </button>
      </div>

      <div className="ai-chat-body" style={{ flex: 1, overflowY: 'auto', padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {messages.map((msg, index) => (
          <div
            key={index}
            style={{
              alignSelf: msg.sender === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: '88%',
              background: msg.sender === 'user' ? 'var(--btn-secondary-bg)' : 'var(--surface-subtle)',
              color: msg.sender === 'user' ? 'var(--btn-secondary-text)' : 'var(--text-primary)',
              padding: '0.75rem 1rem',
              borderRadius: 12,
              border: '1px solid var(--border-subtle)',
              fontSize: '0.84rem',
              lineHeight: 1.55,
            }}
          >
            {msg.sender === 'atlas' ? (
              <AtlasMessageContent text={msg.text} />
            ) : (
              <div style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>
            )}

            {msg.sources && msg.sources.length > 0 && (
              <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                <div className="atlas-label" style={{ marginBottom: 6 }}>
                  Verified Sources
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {msg.sources.map((s, idx) => (
                    <button
                      type="button"
                      key={idx}
                      onClick={() => {
                        navigate(s.path);
                        onClose();
                      }}
                      className="btn btn-outline btn-sm"
                      style={{ fontSize: '0.72rem', gap: 4 }}
                    >
                      <span>{s.title}</span>
                      <ExternalLink size={10} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
            <Loader2 size={16} className="animate-spin" style={{ color: 'var(--accent-gold-bright)' }} />
            <span>Analyzing organizational telemetry…</span>
          </div>
        )}
      </div>

      <div style={{ padding: '0.65rem 1.1rem', display: 'flex', flexDirection: 'column', gap: 4, borderTop: '1px solid var(--border-subtle)' }}>
        <div className="atlas-label" style={{ marginBottom: 2 }}>
          Try asking
        </div>
        {samplePrompts.map((p) => (
          <button
            type="button"
            key={p}
            onClick={() => handleSend(p)}
            className="btn btn-ghost btn-sm"
            style={{ justifyContent: 'flex-start', textAlign: 'left', fontWeight: 500, whiteSpace: 'normal', height: 'auto' }}
          >
            • {p}
          </button>
        ))}
      </div>

      <div style={{ padding: '0.9rem 1.1rem', borderTop: '1px solid var(--border-subtle)', background: 'var(--surface-card)' }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          style={{ display: 'flex', gap: 8 }}
        >
          <input
            type="text"
            className="atlas-input"
            aria-label="Ask Atlas AI about tasks, projects, or SOPs"
            placeholder="Ask about tasks, leave, projects, or SOPs..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={loading || !prompt.trim()}
            aria-label="Send message to Atlas AI"
          >
            <Send size={14} />
          </button>
        </form>
      </div>
    </aside>
  );
};
