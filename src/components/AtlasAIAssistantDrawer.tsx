import React, { useState } from 'react';
import {
  Sparkles,
  X,
  Send,
  ExternalLink,
  Loader2
} from 'lucide-react';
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
  navigate
}) => {
  const { user } = useAuth();
  const userName = user?.name ? user.name.split(' ')[0] : 'there';
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<
    { sender: 'user' | 'atlas'; text: string; sources?: AISource[] }[]
  >([
    {
      sender: 'atlas',
      text: `Good day, ${userName}. I am Atlas Assistant, your organizational intelligence engine. I have real-time access to your active projects, tasks, decision logs, and SOP documents.\n\nHow can I help accelerate your work today?`
    }
  ]);
  const [loading, setLoading] = useState(false);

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
        { sender: 'atlas', text: result.answer, sources: result.sources }
      ]);
    } catch (err: any) {
      setMessages([
        ...newMessages,
        { sender: 'atlas', text: err?.message || 'An unexpected error occurred while querying Atlas AI.' }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const samplePrompts = [
    'What tasks are currently in my queue?',
    'What are the active projects in the organization?',
    'Which SOPs are published in the Knowledge Hub?'
  ];

  return (
    <aside className="ai-drawer">
      {/* Header */}
      <div
        style={{
          padding: '16px 20px',
          borderBottom: '1px solid var(--atlas-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--atlas-sidebar-bg)',
          color: '#FFFFFF'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 26,
              height: 26,
              borderRadius: 6,
              background: 'rgba(252, 163, 17, 0.2)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Sparkles size={16} color="#FCA311" />
          </div>
          <span style={{ fontSize: 14, fontWeight: 700, fontFamily: 'var(--font-ui)', color: '#FFFFFF' }}>
            Atlas AI Assistant
          </span>
        </div>
        <button
          onClick={onClose}
          style={{ background: 'transparent', border: 'none', color: '#FFFFFF', cursor: 'pointer', padding: 4 }}
          aria-label="Close Assistant"
        >
          <X size={18} />
        </button>
      </div>

      {/* Messages Thread */}
      <div className="ai-chat-body" style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {messages.map((msg, index) => (
          <div
            key={index}
            style={{
              alignSelf: msg.sender === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: '88%',
              background: msg.sender === 'user' ? 'var(--atlas-navy-dark)' : 'var(--atlas-card-bg)',
              color: msg.sender === 'user' ? '#FFFFFF' : 'var(--atlas-text-primary)',
              padding: '12px 16px',
              borderRadius: 8,
              border: '1px solid var(--atlas-border)',
              fontSize: 13.5,
              lineHeight: 1.6
            }}
          >
            {msg.sender === 'atlas' ? (
              <AtlasMessageContent text={msg.text} />
            ) : (
              <div style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>
            )}

            {msg.sources && msg.sources.length > 0 && (
              <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--atlas-border)' }}>
                <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 6 }}>
                  Verified Sources
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {msg.sources.map((s, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        navigate(s.path);
                        onClose();
                      }}
                      className="btn btn-outline btn-sm"
                      style={{ fontSize: 11, padding: '2px 8px', gap: 4, background: 'var(--atlas-card-bg)' }}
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
          <div style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 8, color: 'var(--atlas-text-secondary)', fontSize: 13 }}>
            <Loader2 size={16} className="animate-spin" style={{ color: 'var(--atlas-yellow)' }} />
            <span>Analyzing organizational telemetry…</span>
          </div>
        )}
      </div>

      {/* Suggested Prompts */}
      <div style={{ padding: '8px 20px', display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--atlas-border)' }}>
        <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)' }}>
          Suggested Prompts:
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {samplePrompts.map((p) => (
            <button
              key={p}
              onClick={() => handleSend(p)}
              className="btn btn-ghost btn-sm"
              style={{ justifyContent: 'flex-start', fontSize: 12, padding: '4px 8px', textAlign: 'left', color: 'var(--atlas-text-body-muted)' }}
            >
              • {p}
            </button>
          ))}
        </div>
      </div>

      {/* Input Box */}
      <div style={{ padding: '16px 20px', borderTop: '1px solid var(--atlas-border)', background: 'var(--atlas-card-bg)' }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          style={{ display: 'flex', gap: 8 }}
        >
          <input
            type="text"
            placeholder="Ask about tasks, projects, or SOPs..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            style={{
              flex: 1,
              padding: '9px 12px',
              borderRadius: 6,
              border: '1px solid var(--atlas-border)',
              background: 'var(--atlas-bg)',
              color: 'var(--atlas-text-primary)',
              fontSize: 13,
              outline: 'none'
            }}
          />
          <button
            type="submit"
            className="btn btn-primary btn-sm"
            disabled={loading || !prompt.trim()}
            style={{ gap: 6 }}
          >
            <Send size={14} />
          </button>
        </form>
      </div>
    </aside>
  );
};
