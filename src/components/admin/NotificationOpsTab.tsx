import React, { useEffect, useState } from 'react';
import { Bell, Mail, AlertCircle, Check, Loader2 } from 'lucide-react';
import { notificationOpsService, NotificationTemplate, NotificationDelivery, DomainEventItem } from '../../services/notificationOpsService';

export const NotificationOpsTab: React.FC = () => {
  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [deliveries, setDeliveries] = useState<NotificationDelivery[]>([]);
  const [events, setEvents] = useState<DomainEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [t, d, e] = await Promise.all([
          notificationOpsService.getTemplates(),
          notificationOpsService.getDeliveries(50),
          notificationOpsService.getOutboxEvents(50),
        ]);
        setTemplates(t);
        setDeliveries(d);
        setEvents(e);
      } catch (ex: any) {
        setErr(ex?.message || 'Failed to load notification ops');
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading notification operations…</div>;
  if (err) return <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="atlas-card card-body stack">
        <h3><Mail size={15} /> Notification Templates ({templates.length})</h3>
        <div className="table-scroll">
          <table className="atlas-table">
            <thead><tr><th>Event</th><th>Channel</th><th>Subject</th><th>Status</th></tr></thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.id}>
                  <td>{t.event_type}</td>
                  <td><span className="badge badge-outline">{t.channel}</span></td>
                  <td>{t.subject_template}</td>
                  <td><span className={`badge ${t.active ? 'badge-success' : 'badge-outline'}`}>{t.active ? 'Active' : 'Paused'}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel-grid-2">
        <div className="atlas-card card-body stack">
          <h3><Bell size={15} /> Delivery Logs ({deliveries.length})</h3>
          {deliveries.length === 0 ? <div className="empty-state">No deliveries dispatched yet.</div> : deliveries.slice(0, 20).map((d) => (
            <div key={d.id} className="list-row">
              <span className={`tone-icon ${d.status === 'failed' ? 'danger' : 'teal'}`}>{d.status === 'failed' ? <AlertCircle size={13} /> : <Check size={13} />}</span>
              <div className="list-row-main">
                <div className="list-row-title">{d.channel} → {d.destination || d.recipient_id}</div>
                <div className="card-sub">{d.status} · attempts: {d.attempts}{d.last_error ? ` · ${d.last_error}` : ''}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="atlas-card card-body stack">
          <h3>Outbox Events ({events.length})</h3>
          {events.length === 0 ? <div className="empty-state">No queued domain events.</div> : events.slice(0, 20).map((ev) => (
            <div key={ev.id} className="list-row">
              <div className="list-row-main">
                <div className="list-row-title">{ev.event_type}</div>
                <div className="card-sub">{ev.entity_type}:{ev.entity_id} · {ev.status} · attempts: {ev.attempts}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
