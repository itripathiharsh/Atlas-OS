import React, { useState, useEffect } from 'react';
import { AlertCircle, AtSign, Bell, BellOff, BellRing, Calendar, Check, CheckCheck, CheckSquare, FolderKanban, Inbox, Loader2, Mail, MailOpen, Radio, Video, X } from 'lucide-react';
import { notificationsService, NotificationItem } from '../services/notificationsService';
import { useAuth } from '../context/AuthContext';
import { webPushService, PushStatus } from '../services/webPushService';
import { dayGroup, plainText, whenText, type DayGroup } from '../lib/notificationText';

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
  | 'announcement'
  | 'other';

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
  if (category === 'other') return !TYPES.some((c) => matchesFilterCategory(item, c.id));
  return true;
}

const TYPES: { id: NotificationFilterCategory; label: string; icon: React.ComponentType<{ size?: number }>; tone: string }[] = [
  { id: 'mention', label: 'Mentions', icon: AtSign, tone: 'indigo' },
  { id: 'task', label: 'Tasks', icon: CheckSquare, tone: 'kesar' },
  { id: 'meeting', label: 'Meetings', icon: Video, tone: 'indigo' },
  { id: 'project', label: 'Projects', icon: FolderKanban, tone: 'teal' },
  { id: 'leave', label: 'Leave', icon: Calendar, tone: 'teal' },
  { id: 'announcement', label: 'Announcements', icon: Radio, tone: 'warn' },
];

function lookOf(item: NotificationItem): { Icon: React.ComponentType<{ size?: number }>; tone: string } {
  const type = TYPES.find((c) => matchesFilterCategory(item, c.id));
  const bad = /overdue|rejected|escalation/i.test(item.type);
  return { Icon: type?.icon || Bell, tone: bad ? 'danger' : type?.tone || '' };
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
      setError(e?.message || 'Your notifications did not load.');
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

  const openNotification = async (n: NotificationItem) => {
    if (!n.isRead) {
      try {
        await notificationsService.markAsRead(n.id);
        setNotifications((prev) => prev.map((x) => x.id === n.id ? { ...x, isRead: true } : x));
        window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
      } catch (e: any) {
        setError(e?.message || 'That was not marked as read.');
      }
    }
    if (n.linkUrl) navigate(n.linkUrl);
  };

  const toggleRead = async (n: NotificationItem) => {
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
      setError(err?.message || 'That was not changed.');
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
      setError(e?.message || 'They were not marked as read.');
    }
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this notification?')) return;
    setDeletingId(id);
    setError(null);
    try {
      await notificationsService.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      window.dispatchEvent(new CustomEvent('atlas:refresh-data'));
    } catch (err: any) {
      setError(err?.message || 'That was not deleted.');
    } finally {
      setDeletingId(null);
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const filters = [
    { id: 'all' as NotificationFilterCategory, label: 'All', count: notifications.length },
    { id: 'unread' as NotificationFilterCategory, label: 'Unread', count: unreadCount },
    // Only the kinds this person really has.
    ...[...TYPES, { id: 'other' as NotificationFilterCategory, label: 'Other' }]
      .map((c) => ({ id: c.id, label: c.label, count: notifications.filter((n) => matchesFilterCategory(n, c.id)).length }))
      .filter((c) => c.count > 0 || c.id === activeCategory),
  ];
  const shown = notifications.filter((n) => matchesFilterCategory(n, activeCategory));
  const groups = (['Today', 'Yesterday', 'Earlier'] as DayGroup[])
    .map((name) => ({ name, items: shown.filter((n) => dayGroup(n.createdAt) === name) }))
    .filter((g) => g.items.length > 0);
  const blocked = pushStatus.permission === 'denied';

  return (
    <div>
      <section className="hero-band">
        <div className="hero-row">
          <div>
            <h1 className="hero-title">Notifications</h1>
            <p className="hero-subtitle">{loading ? 'Loading…' : unreadCount > 0 ? `${unreadCount} new for you.` : 'You are all caught up.'}</p>
          </div>
          {unreadCount > 0 && <button type="button" className="btn btn-outline" onClick={markAllRead}><CheckCheck size={15} /> Mark all as read</button>}
        </div>
      </section>
      <div className="page-container inbox">

      {error && (
        <div role="alert" className="list-row tone-danger">
          <span className="tone-icon danger"><AlertCircle size={14} /></span>
          <span style={{ flex: 1 }}>{error}</span>
          <button type="button" className="btn btn-outline btn-sm" onClick={loadNotifications}>Try again</button>
        </div>
      )}

      <div className="inbox-grid">
        <div className="atlas-card inbox-card">
          <div className="inbox-filters">
            <div className="seg" role="group" aria-label="Show">
              {filters.map((f) => (
                <button key={f.id} type="button" aria-pressed={activeCategory === f.id} onClick={() => setActiveCategory(f.id)}>
                  {f.label}{f.id === 'unread' && f.count > 0 && <span className="inbox-count">{f.count}</span>}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="inbox-list" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 58, margin: '6px 10px', borderRadius: 12 }} />)}</div>
          ) : shown.length === 0 ? (
            <div className="inbox-empty">
              <span className="tone-icon"><Inbox size={18} /></span>
              <h2>{activeCategory === 'unread' ? 'Nothing new' : 'No notifications yet'}</h2>
              <p>{activeCategory === 'unread' ? 'You have read everything.' : 'Tasks, meetings and leave updates for you will show up here.'}</p>
            </div>
          ) : (
            <div className="inbox-list">
              {groups.map((g) => (
                <section key={g.name} aria-label={g.name}>
                  <h2 className="inbox-day">{g.name}</h2>
                  {g.items.map((n) => {
                    const { Icon, tone } = lookOf(n);
                    return (
                      <div key={n.id} className={`inbox-row${n.isRead ? '' : ' is-new'}`}>
                        <button type="button" className="inbox-open" onClick={() => openNotification(n)}>
                          <span className={`tone-icon ${tone}`}><Icon size={16} /></span>
                          <span className="inbox-text">
                            <span className="inbox-title">{plainText(n.title)}{!n.isRead && <span className="sr-only"> (new)</span>}</span>
                            {n.subtitle && <span className="inbox-sub">{plainText(n.subtitle)}</span>}
                          </span>
                          <time dateTime={n.createdAt} title={new Date(n.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}>{whenText(n.createdAt)}</time>
                        </button>
                        <span className="inbox-actions">
                          <button type="button" className="icon-btn" disabled={togglingId === n.id} aria-label={n.isRead ? 'Mark as unread' : 'Mark as read'} title={n.isRead ? 'Mark as unread' : 'Mark as read'} onClick={() => toggleRead(n)}>
                            {togglingId === n.id ? <Loader2 size={14} className="animate-spin" /> : n.isRead ? <Mail size={14} /> : <MailOpen size={14} />}
                          </button>
                          <button type="button" className="icon-btn" disabled={deletingId === n.id} aria-label="Delete" title="Delete" onClick={() => remove(n.id)}>
                            {deletingId === n.id ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
          )}
        </div>

        <aside className="atlas-card inbox-side" aria-label="Pop-up alerts">
          <span className={`tone-icon ${pushStatus.isEnabled ? 'teal' : blocked ? 'danger' : 'kesar'}`}>{pushStatus.isEnabled ? <BellRing size={16} /> : blocked ? <BellOff size={16} /> : <Bell size={16} />}</span>
          <h2>Pop-up alerts{pushStatus.isEnabled && <span className="badge badge-success"><Check size={11} /> On</span>}</h2>
          <p>
            {!pushStatus.isSupported
              ? 'This browser cannot show pop-ups.'
              : blocked
                ? 'Your browser is blocking them. Click the icon beside the web address and allow notifications.'
                : pushStatus.isEnabled
                  ? 'You get a pop-up when something new arrives while Atlas is open in a tab.'
                  : 'See new tasks and meetings even when you are in another tab.'}
          </p>
          {pushStatus.isSupported && !blocked && (
            <button type="button" className={`btn btn-sm ${pushStatus.isEnabled ? 'btn-outline' : 'btn-primary'}`} onClick={handleTogglePush} disabled={pushLoading}>
              {pushLoading ? <Loader2 size={14} className="animate-spin" /> : pushStatus.isEnabled ? 'Turn off' : 'Turn on'}
            </button>
          )}
          <button type="button" className="inbox-link" onClick={() => navigate('/settings')}>Choose what you get in Settings</button>
        </aside>
      </div>
      </div>
    </div>
  );
};
