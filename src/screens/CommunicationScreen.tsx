import React, { useState, useEffect, useRef } from 'react';
import {
  Radio,
  MessageSquare,
  Plus,
  Send,
  Hash,
  Search,
  AlertTriangle,
  Loader2,
  Edit2,
  Trash2,
  Check,
  X
} from 'lucide-react';
import { Announcement } from '../data/atlasData';
import { announcementsService } from '../services/announcementsService';
import { channelsService, messagesService, MessageItem } from '../services/channelsMessagesService';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { notificationsService } from '../services/notificationsService';
import { usersService } from '../services/usersService';
import { MentionInput, extractMentions, MentionText } from '../components/MentionInput';

interface CommunicationScreenProps {
  announcementId?: string;
  activeTab?: string;
  subView?: 'announcements' | 'discussions' | 'new';
  navigate: (path: string) => void;
  openCreate: () => void;
}

export const CommunicationScreen: React.FC<CommunicationScreenProps> = ({
  announcementId: _announcementId,
  subView = 'announcements',
  openCreate
}) => {
  const { user } = useAuth();

  const [view, setView] = useState<'announcements' | 'discussions'>(
    subView === 'discussions' ? 'discussions' : 'announcements'
  );
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const [inputText, setInputText] = useState('');
  const [channelSearch, setChannelSearch] = useState('');
  const [announcementsList, setAnnouncementsList] = useState<Announcement[]>([]);
  const [channelsList, setChannelsList] = useState<any[]>([]);
  const [channelMessages, setChannelMessages] = useState<MessageItem[]>([]);
  const [announcementsLoading, setAnnouncementsLoading] = useState(true);
  const [announcementsError, setAnnouncementsError] = useState<string | null>(null);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] = useState<string | null>(null);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // Edit message state
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const canPostBroadcast = accessControlService.canCreateAnnouncement(user);

  const currentChannel =
    channelsList.find((c) => c.id === selectedChannelId) || null;

  const filteredChannels = channelsList.filter(
    (c) =>
      (c.name || '').toLowerCase().includes(channelSearch.toLowerCase()) ||
      (c.description || '').toLowerCase().includes(channelSearch.toLowerCase())
  );

  const loadAnnouncements = async () => {
    setAnnouncementsLoading(true);
    setAnnouncementsError(null);
    try {
      const list = await announcementsService.getAnnouncements();
      setAnnouncementsList(list || []);
    } catch (e: any) {
      setAnnouncementsError(e?.message || 'Failed to load announcements');
    } finally {
      setAnnouncementsLoading(false);
    }
  };

  const loadChannels = async () => {
    setChannelsLoading(true);
    setChannelsError(null);
    try {
      const list = await channelsService.getChannels();
      setChannelsList(list || []);
      if (list && list.length > 0) {
        setSelectedChannelId((prev) => prev || list[0].id);
      }
    } catch (e: any) {
      setChannelsError(e?.message || 'Failed to load channels');
    } finally {
      setChannelsLoading(false);
    }
  };

  const loadMessages = async (chId: string) => {
    if (!chId) {
      setChannelMessages([]);
      return;
    }
    setMessagesLoading(true);
    setMessagesError(null);
    try {
      const list = await messagesService.getMessages(chId);
      setChannelMessages(list || []);
    } catch (e: any) {
      setMessagesError(e?.message || 'Failed to load messages');
    } finally {
      setMessagesLoading(false);
    }
  };

  useEffect(() => {
    loadAnnouncements();
    loadChannels();

    // Realtime channel list subscription
    const unsubChannels = channelsService.subscribeToChannels((event) => {
      if (event.eventType === 'INSERT' && event.new) {
        const ch = event.new;
        setChannelsList((prev) => {
          if (prev.some((c) => c.id === ch.id)) return prev;
          return [...prev, ch].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        });
      } else if (event.eventType === 'UPDATE' && event.new) {
        const ch = event.new;
        setChannelsList((prev) => prev.map((c) => (c.id === ch.id ? { ...c, ...ch } : c)));
      } else if (event.eventType === 'DELETE' && event.old?.id) {
        const delId = event.old.id;
        setChannelsList((prev) => prev.filter((c) => c.id !== delId));
      }
    });

    return () => {
      unsubChannels();
    };
  }, []);

  useEffect(() => {
    if (selectedChannelId) {
      loadMessages(selectedChannelId);

      // Realtime subscription with changes (INSERT, UPDATE, DELETE)
      const unsubMsg = messagesService.subscribeToMessages(selectedChannelId, (event) => {
        if (event.eventType === 'INSERT' && event.new) {
          const newMsg = event.new;
          setChannelMessages((prev) => {
            if (prev.some((m) => m.id === newMsg.id)) return prev;
            return [...prev, newMsg];
          });
        } else if (event.eventType === 'UPDATE' && event.new) {
          const updatedMsg = event.new;
          setChannelMessages((prev) => prev.map((m) => (m.id === updatedMsg.id ? updatedMsg : m)));
        } else if (event.eventType === 'DELETE' && event.old?.id) {
          const delId = event.old.id;
          setChannelMessages((prev) => prev.filter((m) => m.id !== delId));
        }
      });

      return () => {
        unsubMsg();
      };
    } else {
      setChannelMessages([]);
    }
  }, [selectedChannelId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [channelMessages]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = inputText.trim();
    if (!text || !selectedChannelId || sending) return;
    setSending(true);
    setSendError(null);
    setActionError(null);
    try {
      const created = await messagesService.sendMessage(selectedChannelId, text);
      setInputText('');
      setChannelMessages((prev) => {
        if (prev.some((m) => m.id === created.id)) return prev;
        return [...prev, created];
      });

      // Dispatch @mention notifications
      try {
        const dir = await usersService.getPeopleDirectory().catch(() => []);
        const mentionUsers = dir.map((p: any) => ({ id: p.id, name: p.name, email: p.email }));
        const mentionedUserIds = extractMentions(text, mentionUsers);
        const senderName = user?.name || user?.email?.split('@')[0] || 'A teammate';
        const ch = channelsList.find(c => c.id === selectedChannelId);

        for (const targetId of mentionedUserIds) {
          if (targetId && targetId !== user?.id) {
            await notificationsService.createNotification({
              userId: targetId,
              title: `${senderName} mentioned you in #${ch?.name || 'discussion'}`,
              subtitle: text.slice(0, 100),
              linkUrl: `/communication`,
              type: 'mention',
              dedupeKey: `mention:channel_msg:${selectedChannelId}:${created.id}:${targetId}`
            }).catch(err => console.warn('[Communication] mention notify warning:', err?.message));
          }
        }
      } catch (notifyErr) {
        console.warn('[Communication] mention dispatch error:', notifyErr);
      }
    } catch (err: any) {
      setSendError(err?.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleSaveEdit = async (msgId: string) => {
    const trimmed = editingContent.trim();
    if (!trimmed) return;
    setActionError(null);
    try {
      await messagesService.updateMessage(msgId, trimmed);
      setChannelMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, content: trimmed, updatedAt: new Date().toISOString() } : m))
      );
      setEditingMessageId(null);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update message');
    }
  };

  const handleDeleteMessage = async (msgId: string) => {
    if (!window.confirm('Delete this message?')) return;
    setActionError(null);
    try {
      await messagesService.deleteMessage(msgId);
      setChannelMessages((prev) => prev.filter((m) => m.id !== msgId));
    } catch (err: any) {
      setActionError(err?.message || 'Failed to delete message');
    }
  };

  return (
    <div className="page-container">
      {/* Top Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 24, marginBottom: 4, color: 'var(--atlas-navy)', fontWeight: 700 }}>
            Communication & Context Hub
          </h1>
          <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>
            Executive broadcasts, team announcements, and persistent discussion channels.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <div style={{ display: 'flex', background: 'var(--atlas-surface-muted)', borderRadius: 6, padding: 3, gap: 2 }}>
            <button
              className={`btn btn-sm ${view === 'announcements' ? 'btn-secondary' : 'btn-ghost'}`}
              onClick={() => setView('announcements')}
              style={{ gap: 6, fontWeight: view === 'announcements' ? 700 : 500 }}
            >
              <Radio size={13} color={view === 'announcements' ? '#FCA311' : 'currentColor'} />
              <span>Announcements</span>
            </button>
            <button
              className={`btn btn-sm ${view === 'discussions' ? 'btn-secondary' : 'btn-ghost'}`}
              onClick={() => setView('discussions')}
              style={{ gap: 6, fontWeight: view === 'discussions' ? 700 : 500 }}
            >
              <MessageSquare size={13} color={view === 'discussions' ? '#FCA311' : 'currentColor'} />
              <span>Discussions</span>
            </button>
          </div>

          {canPostBroadcast && (
            <button className="btn btn-primary btn-sm" onClick={openCreate} style={{ gap: 6 }}>
              <Plus size={14} />
              <span>Post Broadcast</span>
            </button>
          )}
        </div>
      </div>

      {view === 'announcements' ? (
        /* ---------------- Announcements Feed ---------------- */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {announcementsLoading ? (
            <div style={{ textAlign: 'center', padding: 40 }}>
              <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
              <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading announcements…</p>
            </div>
          ) : announcementsError ? (
            <div className="atlas-card" style={{ padding: 32, textAlign: 'center', border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.04)' }}>
              <AlertTriangle size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-danger-strong)' }} />
              <h3 style={{ fontSize: 16, color: 'var(--atlas-danger-strong)', marginBottom: 4 }}>Failed to load announcements</h3>
              <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>{announcementsError}</p>
              <button className="btn btn-outline btn-sm" onClick={loadAnnouncements} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'rgba(239,68,68,0.3)' }}>Retry</button>
            </div>
          ) : announcementsList.length === 0 ? (
            <div className="atlas-card" style={{ padding: 48, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
              <Radio size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
              <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>No Announcements Posted</h3>
              <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)' }}>
                Executive broadcasts, all-hands memos, and company milestones will appear here.
              </p>
            </div>
          ) : (
            announcementsList.map((ann) => (
              <div key={ann.id} className="atlas-card" style={{ padding: 24 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="badge badge-yellow">{ann.priority}</span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--atlas-navy)' }}>{ann.category}</span>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>{ann.date}</span>
                </div>

                <h2 style={{ fontSize: 19, marginBottom: 10, color: 'var(--atlas-navy)' }}>{ann.title}</h2>

                <p className="font-editorial" style={{ fontSize: 15, color: 'var(--atlas-text-body)', lineHeight: 1.7, marginBottom: 16 }}>
                  {ann.content}
                </p>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 14, borderTop: '1px solid var(--atlas-border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <img src={ann.authorAvatar} alt="" style={{ width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--atlas-border)' }} />
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--atlas-navy)' }}>{ann.authorName}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        /* ---------------- Discussions (persistent, Supabase-backed) ---------------- */
        <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 20, alignItems: 'stretch' }}>
          {/* Channels Sidebar */}
          <div className="atlas-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', height: '620px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 style={{ fontSize: 12, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', fontWeight: 700, letterSpacing: '0.05em' }}>
                Discussion Channels
              </h3>
              <span className="badge badge-navy" style={{ fontSize: 10 }}>
                {channelsList.length}
              </span>
            </div>

            <div style={{ position: 'relative', marginBottom: 12 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 9, color: 'var(--atlas-text-muted)' }} />
              <input
                type="text"
                placeholder="Filter channels..."
                value={channelSearch}
                onChange={(e) => setChannelSearch(e.target.value)}
                style={{
                  width: '100%',
                  padding: '7px 10px 7px 30px',
                  borderRadius: 6,
                  border: '1px solid var(--atlas-border)',
                  fontSize: 12,
                  outline: 'none',
                  background: 'var(--atlas-bg)',
                  color: 'var(--atlas-text-primary)'
                }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, overflowY: 'auto', flex: 1 }}>
              {channelsLoading ? (
                <div style={{ textAlign: 'center', padding: 20 }}>
                  <Loader2 size={22} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
                  <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 12 }}>Loading channels…</p>
                </div>
              ) : channelsError ? (
                <div style={{ padding: 12 }}>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', color: 'var(--atlas-danger-strong)', fontSize: 12, marginBottom: 8 }}>
                    <AlertTriangle size={14} />
                    <span>{channelsError}</span>
                  </div>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={loadChannels}
                    style={{ width: '100%', color: 'var(--atlas-danger-strong)', borderColor: 'rgba(239,68,68,0.3)' }}
                  >
                    Retry
                  </button>
                </div>
              ) : filteredChannels.length === 0 ? (
                <div style={{ padding: 16, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 12 }}>
                  No channels matching "{channelSearch}".
                </div>
              ) : (
                filteredChannels.map((c) => {
                  const isSelected = c.id === selectedChannelId;
                  return (
                    <div
                      key={c.id}
                      onClick={() => setSelectedChannelId(c.id)}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: isSelected ? 'var(--atlas-navy)' : 'transparent',
                        color: isSelected ? '#FFFFFF' : 'var(--atlas-navy)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        transition: 'all 0.15s'
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelected) (e.currentTarget as HTMLElement).style.background = 'var(--atlas-surface-muted)';
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelected) (e.currentTarget as HTMLElement).style.background = 'transparent';
                      }}
                    >
                      <Hash size={15} color={isSelected ? '#FCA311' : 'var(--atlas-text-secondary)'} />
                      <span style={{ fontSize: 13, fontWeight: isSelected ? 700 : 500 }}>{c.name}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Channel Chat View */}
          <div className="atlas-card" style={{ padding: 0, height: '620px', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {/* Channel Header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--atlas-border)', background: 'var(--atlas-surface-muted)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Hash size={18} color="#FCA311" />
                  <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', fontWeight: 700, margin: 0 }}>
                    #{currentChannel?.name || 'select-a-channel'}
                  </h3>
                </div>
                {currentChannel && <span className="badge badge-navy">{currentChannel.type || 'public'}</span>}
              </div>
              {currentChannel?.description && (
                <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', margin: '4px 0 0', lineHeight: 1.4 }}>
                  {currentChannel.description}
                </p>
              )}
            </div>

            {/* Messages Scroll Area */}
            <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
              {!selectedChannelId ? (
                <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--atlas-text-muted)', padding: 32 }}>
                  <MessageSquare size={32} style={{ margin: '0 auto 8px', opacity: 0.5 }} />
                  <p style={{ fontSize: 13 }}>Select a channel to view its messages.</p>
                </div>
              ) : messagesLoading ? (
                <div style={{ textAlign: 'center', padding: 40 }}>
                  <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
                  <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading messages…</p>
                </div>
              ) : messagesError ? (
                <div style={{ margin: 'auto', textAlign: 'center', padding: 32 }}>
                  <AlertTriangle size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-danger-strong)' }} />
                  <h4 style={{ fontSize: 14, color: 'var(--atlas-danger-strong)', marginBottom: 4 }}>Failed to load messages</h4>
                  <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>{messagesError}</p>
                  <button
                    className="btn btn-outline btn-sm"
                    onClick={() => loadMessages(selectedChannelId)}
                    style={{ color: 'var(--atlas-danger-strong)', borderColor: 'rgba(239,68,68,0.3)' }}
                  >
                    Retry
                  </button>
                </div>
              ) : channelMessages.length === 0 ? (
                <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--atlas-text-muted)', padding: 32 }}>
                  <MessageSquare size={32} style={{ margin: '0 auto 8px', opacity: 0.5 }} />
                  <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--atlas-navy)', margin: '0 0 4px' }}>
                    Welcome to #{currentChannel?.name || 'this channel'}
                  </p>
                  <p style={{ fontSize: 12 }}>This channel is ready. Post the first message to start the conversation.</p>
                </div>
              ) : (
                channelMessages.map((msg) => {
                  const isCurrentUser = msg.authorId === user?.id;
                  const isEditing = editingMessageId === msg.id;

                  return (
                    <div key={msg.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }} className="message-row">
                      <img
                        src={msg.authorAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80'}
                        alt={msg.authorName}
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: '50%',
                          flexShrink: 0,
                          border: isCurrentUser ? '2px solid var(--atlas-yellow)' : '1px solid var(--atlas-border)'
                        }}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--atlas-navy)' }}>
                              {msg.authorName}
                            </span>
                            <span style={{ fontSize: 11, color: 'var(--atlas-text-muted)' }}>
                              {new Date(msg.createdAt).toLocaleDateString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                            </span>
                            {msg.updatedAt && msg.updatedAt !== msg.createdAt && (
                              <span style={{ fontSize: 10.5, color: 'var(--atlas-text-muted)', fontStyle: 'italic' }}>
                                (edited)
                              </span>
                            )}
                          </div>

                          {isCurrentUser && !isEditing && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                type="button"
                                title="Edit message"
                                onClick={() => {
                                  setEditingMessageId(msg.id);
                                  setEditingContent(msg.content);
                                }}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: 'var(--atlas-text-secondary)',
                                  cursor: 'pointer',
                                  padding: 4,
                                  borderRadius: 4
                                }}
                              >
                                <Edit2 size={13} />
                              </button>
                              <button
                                type="button"
                                title="Delete message"
                                onClick={() => handleDeleteMessage(msg.id)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: 'var(--atlas-danger-strong)',
                                  cursor: 'pointer',
                                  padding: 4,
                                  borderRadius: 4
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}
                        </div>

                        {isEditing ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                            <input
                              type="text"
                              value={editingContent}
                              onChange={(e) => setEditingContent(e.target.value)}
                              style={{
                                width: '100%',
                                padding: '8px 12px',
                                borderRadius: 6,
                                border: '1px solid var(--atlas-navy)',
                                background: 'var(--atlas-bg)',
                                color: 'var(--atlas-text-primary)',
                                fontSize: 13.5,
                                outline: 'none'
                              }}
                              autoFocus
                            />
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => handleSaveEdit(msg.id)}
                                style={{ padding: '4px 10px', fontSize: 12, gap: 4 }}
                              >
                                <Check size={12} />
                                <span>Save</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => setEditingMessageId(null)}
                                style={{ padding: '4px 10px', fontSize: 12, gap: 4 }}
                              >
                                <X size={12} />
                                <span>Cancel</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div
                            style={{
                              fontSize: 13.5,
                              color: 'var(--atlas-text-body)',
                              lineHeight: 1.5,
                              background: isCurrentUser ? 'rgba(252, 163, 17, 0.08)' : 'var(--atlas-bg)',
                              padding: '10px 14px',
                              borderRadius: 8,
                              border: '1px solid var(--atlas-border)',
                              whiteSpace: 'pre-wrap'
                            }}
                          >
                            <MentionText text={msg.content} />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Action / Send Error Banner */}
            {(sendError || actionError) && (
              <div style={{ padding: '8px 20px', background: 'rgba(239,68,68,0.08)', borderTop: '1px solid rgba(239,68,68,0.2)', color: 'var(--atlas-danger-strong)', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={13} />
                <span>{sendError || actionError}</span>
              </div>
            )}

            {/* Chat Input Bar */}
            <form
              onSubmit={handleSendMessage}
              style={{
                padding: '14px 20px',
                borderTop: '1px solid var(--atlas-border)',
                background: 'var(--atlas-card-bg)',
                display: 'flex',
                gap: 10,
                alignItems: 'flex-end'
              }}
            >
              <div style={{ flex: 1 }}>
                <MentionInput
                  value={inputText}
                  onChange={setInputText}
                  onSubmit={() => handleSendMessage()}
                  placeholder={`Post to #${currentChannel?.name || 'channel'}… type @ to mention colleagues (Ctrl+Enter or button to send)`}
                  disabled={!selectedChannelId || sending}
                  rows={2}
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary btn-sm"
                disabled={!inputText.trim() || !selectedChannelId || sending}
                style={{ padding: '8px 14px', gap: 6, height: 38 }}
              >
                {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                <span>{sending ? 'Sending…' : 'Send'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
