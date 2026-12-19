import React, { useState, useEffect } from 'react';
import {
  Bell,
  AlertCircle,
  Inbox,
  Check,
  Loader2,
  X,
  Volume2,
  ShieldCheck,
  BellOff,
  CheckSquare,
  Video,
  FolderKanban,
  Calendar,
  AtSign,
  Radio,
  Eye,
  EyeOff
} from 'lucide-react';
import { notificationsService, NotificationItem } from '../services/notificationsService';
import { useAuth } from '../context/AuthContext';
import { webPushService, PushStatus } from '../services/webPushService';

interface NotificationsScreenProps {
  navigate: (path: string) => void;
}

export type NotificationFilterCategory =
  | 'all'
  | 'unread'
  | 'task'
  | 'meeting'
  | 'project'
  | 'leave'
  | 'mention'
  | 'announcement';

export function matchesFilterCategory(item: NotificationItem, category: NotificationFilterCategory): boolean {
  if (category === 'all') return true;
  if (category === 'unread') return !item.isRead;
  const t = (item.type || '').toLowerCase();
  if (category === 'task') return t.includes('task') || t.includes('todo');
  if (category === 'meeting') return t.includes('meeting');
  if (category === 'project') return t.includes('project');
  if (category === 'leave') return t.includes('leave');
  if (category === 'mention') return t.includes('mention');
  if (category === 'announcement') return t.includes('announcement') || t.includes('broadcast');
  return true;
}

function getNotificationIcon(type: string) {
  const t = (type || '').toLowerCase();
  if (t.includes('task')) return <CheckSquare size={16} />;
  if (t.includes('meeting')) return <Video size={16} />;
  if (t.includes('project')) return <FolderKanban size={16} />;
  if (t.includes('leave')) return <Calendar size={16} />;
  if (t.includes('mention')) return <AtSign size={16} />;
  if (t.includes('announcement')) return <Radio size={16} />;
  return <Bell size={16} />;
}

export const NotificationsScreen: React.FC<NotificationsScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<PushStatus>(webPushService.getStatus());
  const [pushLoading, setPushLoading] = useState(false);
  const [activeCategory, setActiveCategory] = useState<NotificationFilterCategory>('all');

  const loadNotifications = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await notificationsService.getNotifications();
      setNotifications(list || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
    setPushStatus(webPushService.getStatus());

    if (!user?.id) return;

    // Realtime notification subscription for active screen + native browser notification
    const unsubscribe = notificationsService.subscribeToNotifications(user.id, (event) => {
      if (event.eventType === 'INSERT' && event.new) {
        const item = event.new;
        setNotifications((prev) => {
          if (prev.some((n) => n.id === item.id)) return prev;
          return [item, ...prev];
        });

        // Trigger native desktop notification if user enabled it
        webPushService.showNotification({
          title: item.title,
          body: item.subtitle || undefined,
          linkUrl: item.linkUrl || undefined
        });
      } else if (event.eventType === 'UPDATE' && event.new) {
        const item = event.new;
        setNotifications((prev) => prev.map((n) => (n.id === item.id ? item : n)));
      } else if (event.eventType === 'DELETE' && event.old?.id) {
        const delId = event.old.id;
        setNotifications((prev) => prev.filter((n) => n.id !== delId));
      }
    });

    return () => {
      unsubscribe();
    };
  }, [user?.id]);

  const handleTogglePush = async () => {
    if (!pushStatus.isSupported) return;
    setPushLoading(true);
    try {
      if (pushStatus.permission === 'granted') {
        const next = !pushStatus.isEnabled;
        webPushService.setEnabled(next);
        setPushStatus(webPushService.getStatus());
      } else {
        await webPushService.requestPermission();
        setPushStatus(webPushService.getStatus());
      }
    } finally {
      setPushLoading(false);
    }
  };

  const handleNotificationClick = async (n: NotificationItem) => {
    if (!n.isRead) {
      try {
        await notificationsService.markAsRead(n.id);
        setNotifications((prev) => prev.map((x) => x.id === n.id ? { ...x, isRead: true } : x));
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
      } catch (e: any) {
        setError(e?.message || 'Failed to mark as read');
      }
    }
    if (n.linkUrl) navigate(n.linkUrl);
  };

  const handleToggleReadStatus = async (e: React.MouseEvent, n: NotificationItem) => {
    e.stopPropagation();
    setTogglingId(n.id);
    setError(null);
    try {
      if (n.isRead) {
        await notificationsService.markAsUnread(n.id);
        setNotifications((prev) => prev.map((x) => x.id === n.id ? { ...x, isRead: false } : x));
      } else {
        await notificationsService.markAsRead(n.id);
        setNotifications((prev) => prev.map((x) => x.id === n.id ? { ...x, isRead: true } : x));
      }
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      setError(err?.message || 'Failed to update read state');
    } finally {
      setTogglingId(null);
    }
  };

  const markAllRead = async () => {
    try {
      await notificationsService.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (e: any) {
      setError(e?.message || 'Failed to mark all as read');
    }
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm('Dismiss this notification?')) return;
    setDeletingId(id);
    setError(null);
    try {
      await notificationsService.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      setError(err?.message || 'Failed to delete notification');
    } finally {
      setDeletingId(null);
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const categories: { id: NotificationFilterCategory; label: string; icon: React.ReactNode }[] = [
    { id: 'all', label: 'All', icon: <Bell size={13} /> },
    { id: 'unread', label: 'Unread', icon: <EyeOff size={13} /> },
    { id: 'task', label: 'Tasks', icon: <CheckSquare size={13} /> },
    { id: 'meeting', label: 'Meetings', icon: <Video size={13} /> },
    { id: 'project', label: 'Projects', icon: <FolderKanban size={13} /> },
    { id: 'mention', label: 'Mentions', icon: <AtSign size={13} /> },
    { id: 'leave', label: 'Leave', icon: <Calendar size={13} /> },
    { id: 'announcement', label: 'Broadcasts', icon: <Radio size={13} /> },
  ];

  const filteredNotifications = notifications.filter((n) => matchesFilterCategory(n, activeCategory));

  return (
    <div className="page-container">
      <section className="hero-band" style={{ borderRadius: 14, marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <span className="badge badge-yellow">ACTIVITY &amp; ALERTS</span>
              {unreadCount > 0 && <span className="badge badge-danger">{unreadCount} UNREAD</span>}
            </div>
            <h1 className="hero-title">Your <em>inbox</em></h1>
            <p className="hero-subtitle" style={{ margin: 0 }}>
              Approvals, mentions, payroll and leave updates — one tap to act.
            </p>
          </div>
          {unreadCount > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={markAllRead}>
              <Check size={14} />
              <span>Mark All Read ({unreadCount})</span>
            </button>
          )}
        </div>
      </section>

      {/* Browser Push Notification Permission Banner (§₹0 Cost Rule) */}
      <div
        className="atlas-card"
        style={{
          padding: '16px 20px',
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          background: pushStatus.isEnabled ? 'color-mix(in oklab, var(--status-active) 4%, transparent)' : 'var(--atlas-surface-muted)',
          border: pushStatus.isEnabled ? '1px solid color-mix(in oklab, var(--status-active) 25%, transparent)' : '1px solid var(--atlas-grey)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: pushStatus.isEnabled ? 'color-mix(in oklab, var(--status-active) 12%, transparent)' : 'rgba(20, 33, 61, 0.08)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: pushStatus.isEnabled ? 'var(--status-active)' : 'var(--atlas-navy)'
            }}
          >
            {pushStatus.isEnabled ? <Volume2 size={18} /> : pushStatus.permission === 'denied' ? <BellOff size={18} /> : <Bell size={18} />}
          </div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--atlas-navy)', display: 'flex', alignItems: 'center', gap: 8 }}>
              Native Browser Push Alerts
              {pushStatus.isEnabled && (
                <span className="badge badge-active" style={{ fontSize: 11, padding: '2px 8px' }}>
                  <ShieldCheck size={11} style={{ marginRight: 4 }} /> Active
                </span>
              )}
              {pushStatus.permission === 'denied' && (
                <span className="badge badge-danger" style={{ fontSize: 11, padding: '2px 8px' }}>
                  Blocked in Browser
                </span>
              )}
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>
              {pushStatus.permission === 'denied'
                ? 'Notifications are blocked in your browser settings. Enable permissions in the URL bar to receive alerts.'
                : pushStatus.isEnabled
                ? 'Desktop notifications are active. You will receive immediate OS alerts for task assignments, meetings, and updates.'
                : 'Receive native OS/browser popups when you are working on other tabs or applications (100% Free & Private).'}
            </p>
          </div>
        </div>

        {pushStatus.isSupported && pushStatus.permission !== 'denied' && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className={`btn btn-sm ${pushStatus.isEnabled ? 'btn-outline' : 'btn-primary'}`}
              onClick={handleTogglePush}
              disabled={pushLoading}
              style={{ gap: 6 }}
            >
              {pushLoading ? (
                <Loader2 size={14} className="animate-spin" />
              ) : pushStatus.isEnabled ? (
                <span>Disable Alerts</span>
              ) : (
                <>
                  <Bell size={14} />
                  <span>Enable Desktop Alerts</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Filter Tabs (§Feature 4) */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, overflowX: 'auto', paddingBottom: 4 }}>
        {categories.map((cat) => {
          const count = cat.id === 'all'
            ? notifications.length
            : cat.id === 'unread'
            ? unreadCount
            : notifications.filter((n) => matchesFilterCategory(n, cat.id)).length;

          const isActive = activeCategory === cat.id;

          return (
            <button
              key={cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={`btn btn-sm ${isActive ? 'btn-primary' : 'btn-secondary'}`}
              style={{
                gap: 6,
                padding: '6px 12px',
                borderRadius: 20,
                fontSize: 12.5,
                fontWeight: isActive ? 700 : 500
              }}
            >
              {cat.icon}
              <span>{cat.label}</span>
              <span
                style={{
                  fontSize: 11,
                  padding: '1px 6px',
                  borderRadius: 10,
                  background: isActive ? 'rgba(9, 13, 22, 0.14)' : 'rgba(255,255,255,0.14)',
                  color: isActive ? 'var(--on-accent-text)' : 'inherit'
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div style={{ padding: '12px 16px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><AlertCircle size={16} />{error}</span>
          <button className="btn btn-outline btn-sm" onClick={loadNotifications} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 30%, transparent)' }}>Retry</button>
        </div>
      )}

      <div className="atlas-card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
            <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading notifications…</p>
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
            <Inbox size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>
              {activeCategory === 'all'
                ? 'No Notifications'
                : `No ${activeCategory.charAt(0).toUpperCase() + activeCategory.slice(1)} Notifications`}
            </h3>
            <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)' }}>
              {activeCategory === 'unread'
                ? 'You have read all notifications.'
                : 'No alerts currently match this category.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {filteredNotifications.map((n) => (
              <div
                key={n.id}
                onClick={() => handleNotificationClick(n)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '16px 20px',
                  borderBottom: '1px solid var(--atlas-grey-light)',
                  background: !n.isRead ? 'color-mix(in oklab, var(--accent-gold-bright) 5%, transparent)' : 'transparent',
                  cursor: 'pointer',
                  transition: 'background 0.15s'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: !n.isRead ? 'var(--atlas-yellow)' : 'var(--atlas-surface-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: !n.isRead ? 'var(--atlas-navy)' : 'var(--atlas-text-secondary)'
                    }}
                  >
                    {getNotificationIcon(n.type)}
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 14, fontWeight: !n.isRead ? 700 : 500, color: 'var(--atlas-navy)' }}>
                        {n.title}
                      </span>
                      {!n.isRead && <span className="badge badge-yellow" style={{ fontSize: 10 }}>Unread</span>}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--atlas-text-secondary)', marginTop: 2 }}>{n.subtitle}</div>
                    <div style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2 }}>{n.type} {n.linkUrl ? `· ${n.linkUrl}` : ''}</div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontSize: 12, color: 'var(--atlas-text-muted)' }}>
                    {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>

                  {/* Mark as read / Mark as unread 1-click action (§Feature 3) */}
                  <button
                    onClick={(e) => handleToggleReadStatus(e, n)}
                    disabled={togglingId === n.id}
                    title={n.isRead ? 'Mark as unread' : 'Mark as read'}
                    className="btn btn-ghost btn-sm"
                    style={{
                      padding: '4px 8px',
                      fontSize: 11.5,
                      gap: 4,
                      color: 'var(--atlas-text-secondary)'
                    }}
                  >
                    {togglingId === n.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : n.isRead ? (
                      <>
                        <EyeOff size={13} />
                        <span>Unread</span>
                      </>
                    ) : (
                      <>
                        <Eye size={13} />
                        <span>Read</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={(e) => handleDelete(e, n.id)}
                    disabled={deletingId === n.id}
                    title="Dismiss notification"
                    style={{
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      color: 'var(--atlas-text-muted)',
                      padding: 4,
                      display: 'flex',
                      alignItems: 'center'
                    }}
                  >
                    {deletingId === n.id ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
