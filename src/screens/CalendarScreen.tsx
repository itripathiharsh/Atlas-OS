import React, { useState, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Video,
  Plus,
  Inbox,
  Loader2,
  AlertCircle,
  Trash2,
  Star,
  Plane,
  CalendarDays,
  X
} from 'lucide-react';
import { Meeting, Project } from '../data/atlasData';
import { meetingsService } from '../services/meetingsService';
import { projectsService } from '../services/projectsService';
import { calendarEventsService, holidaysService, leaveService } from '../services/calendarLeaveService';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { CalendarEventRow, HolidayRow } from '../types/database';

interface CalendarScreenProps {
  navigate: (path: string) => void;
  openCreate: () => void;
}

type ViewMode = 'day' | 'week' | 'month' | 'year' | 'agenda';

interface CalItem {
  kind: 'meeting' | 'event' | 'holiday' | 'leave';
  id: string;
  title: string;
  dateIso: string;
  time?: string;
  duration?: string;
  isOwn?: boolean;
}

export const CalendarScreen: React.FC<CalendarScreenProps> = ({ navigate, openCreate }) => {
  const { user } = useAuth();
  const [view, setView] = useState<ViewMode>('week');
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [userProjects, setUserProjects] = useState<Project[]>([]);
  const [events, setEvents] = useState<CalendarEventRow[]>([]);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [approvedLeaves, setApprovedLeaves] = useState<{ id: string; requesterName?: string; start_date: string; end_date: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Layer filters
  const [showMeetings, setShowMeetings] = useState(true);
  const [showEvents, setShowEvents] = useState(true);
  const [showHolidays, setShowHolidays] = useState(true);
  const [showLeave, setShowLeave] = useState(true);

  // Event creation form
  const [evOpen, setEvOpen] = useState(false);
  const [evTitle, setEvTitle] = useState('');
  const [evType, setEvType] = useState<'deadline' | 'personal' | 'company'>('personal');
  const [evStart, setEvStart] = useState('');
  const [evEnd, setEvEnd] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);
  const [evError, setEvError] = useState<string | null>(null);

  const canCreateMeeting = accessControlService.canCreateMeeting(user, userProjects.length);

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [mList, pList, eList, hList, lAll] = await Promise.all([
        meetingsService.getMeetings(),
        projectsService.getUserProjects(user?.id, user?.role).catch(() => [] as Project[]),
        calendarEventsService.getEvents(),
        holidaysService.getHolidays(),
        leaveService.getAllVisibleLeaveRequests()
      ]);
      setMeetings(mList || []);
      setUserProjects(pList || []);
      setEvents(eList || []);
      setHolidays(hList || []);
      setApprovedLeaves(
        (lAll || [])
          .filter((r) => r.status === 'approved')
          .map((r) => ({ id: r.id, requesterName: r.requesterName, start_date: r.start_date, end_date: r.end_date }))
      );
    } catch (e: any) {
      setLoadError(e?.message || 'Failed to load calendar data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const handler = () => loadData();
    window.addEventListener('atlas:refresh-data', handler);
    return () => window.removeEventListener('atlas:refresh-data', handler);
  }, [user?.id, user?.role]);

  const handlePrev = () => {
    setSelectedDate((curr) => {
      const d = new Date(curr);
      if (view === 'day') d.setDate(d.getDate() - 1);
      else if (view === 'week') d.setDate(d.getDate() - 7);
      else if (view === 'month') d.setMonth(d.getMonth() - 1);
      else if (view === 'year') d.setFullYear(d.getFullYear() - 1);
      else d.setMonth(d.getMonth() - 1);
      return d;
    });
  };

  const handleNext = () => {
    setSelectedDate((curr) => {
      const d = new Date(curr);
      if (view === 'day') d.setDate(d.getDate() + 1);
      else if (view === 'week') d.setDate(d.getDate() + 7);
      else if (view === 'month') d.setMonth(d.getMonth() + 1);
      else if (view === 'year') d.setFullYear(d.getFullYear() + 1);
      else d.setMonth(d.getMonth() + 1);
      return d;
    });
  };

  const getHeaderTitle = () => {
    if (view === 'day') return selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    if (view === 'week') {
      const d = new Date(selectedDate);
      const day = d.getDay();
      const diff = d.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(d.setDate(diff));
      const friday = new Date(monday);
      friday.setDate(monday.getDate() + 4);
      return `${monday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – ${friday.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    if (view === 'month') return selectedDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    if (view === 'year') return `Year ${selectedDate.getFullYear()}`;
    return 'Schedule & Agenda Overview';
  };

  const todayIso = new Date().toISOString().split('T')[0];
  const selectedIso = selectedDate.toISOString().split('T')[0];

  const itemsOnDate = (iso: string): CalItem[] => {
    const out: CalItem[] = [];
    if (showMeetings) {
      for (const m of meetings) {
        if (m.date === iso) out.push({ kind: 'meeting', id: m.id, title: m.title, dateIso: iso, time: m.time, duration: m.duration });
      }
    }
    if (showEvents) {
      for (const e of events) {
        const end = e.end_date || e.start_date;
        if (iso >= e.start_date && iso <= end) {
          out.push({ kind: 'event', id: e.id, title: e.title, dateIso: e.start_date, isOwn: e.owner_id === user?.id });
        }
      }
    }
    if (showHolidays) {
      for (const h of holidays) {
        if (h.holiday_date === iso) out.push({ kind: 'holiday', id: h.id, title: h.name, dateIso: iso });
      }
    }
    if (showLeave) {
      for (const l of approvedLeaves) {
        if (iso >= l.start_date && iso <= l.end_date) {
          out.push({ kind: 'leave', id: l.id, title: `On Leave: ${l.requesterName || 'Teammate'}`, dateIso: l.start_date });
        }
      }
    }
    return out.sort((a, b) => {
      const order: Record<string, number> = { holiday: 0, leave: 1, meeting: 2, event: 3 };
      return (order[a.kind] || 9) - (order[b.kind] || 9);
    });
  };

  const handleDeleteEvent = async (e: React.MouseEvent, eventId: string) => {
    e.stopPropagation();
    if (!confirm('Delete this event?')) return;
    setDeletingId(eventId);
    try {
      await calendarEventsService.deleteEvent(eventId);
      await loadData();
    } catch (err: any) {
      alert(err?.message || 'Failed to delete event');
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) { setEvError('Title is required.'); return; }
    if (!evStart) { setEvError('Start date is required.'); return; }
    setSavingEvent(true);
    setEvError(null);
    try {
      await calendarEventsService.createEvent({
        title: evTitle.trim(),
        eventType: evType,
        startDate: evStart,
        endDate: evEnd || undefined
      });
      setEvOpen(false);
      setEvTitle(''); setEvStart(''); setEvEnd('');
      await loadData();
    } catch (err: any) {
      setEvError(err?.message || 'Failed to create event.');
    } finally {
      setSavingEvent(false);
    }
  };

  const getItemStyle = (kind: CalItem['kind']) => {
    switch (kind) {
      case 'meeting': return { background: 'var(--atlas-navy)', color: 'var(--atlas-white)', border: 'none' };
      case 'event': return { background: 'var(--atlas-yellow-light)', color: 'var(--atlas-warning-strong)', border: '1px solid #FCA311' };
      case 'holiday': return { background: 'var(--status-active-bg)', color: 'var(--atlas-success-badge-text)', border: '1px solid #A7F3D0' };
      case 'leave': return { background: 'var(--status-info-bg)', color: 'var(--atlas-info-strong)', border: '1px solid #BFDBFE' };
      default: return { background: 'var(--atlas-bg)', color: 'var(--atlas-text-body)', border: '1px solid var(--atlas-grey)' };
    }
  };

  const getWeekDays = () => {
    const d = new Date(selectedDate);
    const day = d.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + mondayOffset);
    return [0, 1, 2, 3, 4].map((offset) => {
      const current = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + offset);
      const iso = current.toISOString().split('T')[0];
      return {
        dateObj: current,
        dayName: current.toLocaleDateString('en-US', { weekday: 'short' }),
        dateStr: current.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        isoDate: iso,
        isToday: iso === todayIso
      };
    });
  };

  const getMonthGrid = () => {
    const year = selectedDate.getFullYear();
    const month = selectedDate.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    let startDay = firstDayOfMonth.getDay();
    startDay = startDay === 0 ? 6 : startDay - 1;

    const days: { date: Date; isoDate: string; isCurrentMonth: boolean; isToday: boolean }[] = [];
    for (let i = startDay - 1; i >= 0; i--) {
      const prevDate = new Date(year, month, -i);
      days.push({ date: prevDate, isoDate: prevDate.toISOString().split('T')[0], isCurrentMonth: false, isToday: prevDate.toISOString().split('T')[0] === todayIso });
    }
    for (let d = 1; d <= lastDayOfMonth.getDate(); d++) {
      const curDate = new Date(year, month, d);
      days.push({ date: curDate, isoDate: curDate.toISOString().split('T')[0], isCurrentMonth: true, isToday: curDate.toISOString().split('T')[0] === todayIso });
    }
    const totalSlots = days.length <= 35 ? 35 : 42;
    const remaining = totalSlots - days.length;
    for (let d = 1; d <= remaining; d++) {
      const nextDate = new Date(year, month + 1, d);
      days.push({ date: nextDate, isoDate: nextDate.toISOString().split('T')[0], isCurrentMonth: false, isToday: nextDate.toISOString().split('T')[0] === todayIso });
    }
    return days;
  };
  return (
    <div className="page-container">
      {/* Top Header Controls */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <h1 style={{ fontSize: 22, color: 'var(--atlas-navy)', fontWeight: 700 }}>{getHeaderTitle()}</h1>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="btn btn-outline btn-sm" onClick={handlePrev} style={{ padding: '5px 8px' }}><ChevronLeft size={14} /></button>
            <button className="btn btn-outline btn-sm" onClick={() => setSelectedDate(new Date())} style={{ fontSize: 12, padding: '4px 10px', fontWeight: 600 }}>Today</button>
            <button className="btn btn-outline btn-sm" onClick={handleNext} style={{ padding: '5px 8px' }}><ChevronRight size={14} /></button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', background: 'var(--atlas-surface-muted)', borderRadius: 6, padding: 3, gap: 2 }}>
            {(['day', 'week', 'month', 'year', 'agenda'] as const).map((v) => (
              <button key={v} className={`btn btn-sm ${view === v ? 'btn-secondary' : 'btn-ghost'}`} onClick={() => setView(v)} style={{ textTransform: 'capitalize', fontSize: 12, fontWeight: view === v ? 700 : 500, padding: '4px 12px' }}>{v}</button>
            ))}
          </div>
          <button className="btn btn-outline btn-sm" onClick={() => setEvOpen(!evOpen)} style={{ gap: 6 }}>
            {evOpen ? <X size={14} /> : <Plus size={14} />}
            <span>{evOpen ? 'Close' : 'New Event'}</span>
          </button>
          {canCreateMeeting && (
            <button className="btn btn-primary btn-sm" onClick={openCreate} style={{ gap: 6 }}>
              <Plus size={14} /><span>Schedule Meeting</span>
            </button>
          )}
        </div>
      </div>

      {/* Layer Filter Pills */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)' }}>Show:</span>
        {([
          { label: 'Meetings', val: showMeetings, set: setShowMeetings, color: '#14213D' },
          { label: 'Events', val: showEvents, set: setShowEvents, color: '#FCA311' },
          { label: 'Holidays', val: showHolidays, set: setShowHolidays, color: 'var(--status-active)' },
          { label: 'Leave', val: showLeave, set: setShowLeave, color: '#3B82F6' }
        ] as const).map((f) => (
          <button
            key={f.label}
            onClick={() => f.set(!f.val)}
            className="btn btn-sm"
            style={{
              fontSize: 11,
              padding: '3px 10px',
              borderRadius: 12,
              background: f.val ? f.color : 'var(--atlas-white)',
              color: f.val ? 'var(--on-status-text)' : 'var(--atlas-text-secondary)',
              border: `1px solid ${f.val ? f.color : 'var(--atlas-grey)'}`,
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.15s'
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Event Creation Form Modal */}
      {evOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={() => setEvOpen(false)}>
          <form onSubmit={handleCreateEvent} onClick={(e) => e.stopPropagation()} style={{ background: 'var(--atlas-white)', borderRadius: 12, padding: 24, maxWidth: 420, width: '90%', boxShadow: '0 20px 40px rgba(0,0,0,0.2)' }}>
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 16 }}>New Calendar Event</h3>
            {evError && (
              <div style={{ padding: '8px 10px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12, marginBottom: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                <AlertCircle size={14} />{evError}
              </div>
            )}
            <input type="text" required placeholder="Event title *" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13.5, marginBottom: 10 }} />
            <select value={evType} onChange={(e) => setEvType(e.target.value as any)} style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, marginBottom: 10 }}>
              <option value="personal">Personal</option>
              <option value="deadline">Deadline</option>
              <option value="company">Company Event</option>
            </select>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 4, display: 'block' }}>Start *</label>
                <input type="date" required value={evStart} onChange={(e) => setEvStart(e.target.value)} style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 4, display: 'block' }}>End (optional)</label>
                <input type="date" value={evEnd} min={evStart || undefined} onChange={(e) => setEvEnd(e.target.value)} style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEvOpen(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingEvent}>{savingEvent ? 'Creating…' : 'Create Event'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Load Error Banner */}
      {loadError && (
        <div style={{ padding: '12px 16px', background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 20, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><AlertCircle size={16} />{loadError}</span>
          <button className="btn btn-outline btn-sm" onClick={loadData} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'rgba(239,68,68,0.3)' }}>Retry</button>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div style={{ textAlign: 'center', padding: 60 }}>
          <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
          <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading calendar…</p>
        </div>
      )}

      {/* DAY VIEW */}
      {!loading && view === 'day' && (
        <div className="atlas-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 20, borderBottom: '1px solid var(--atlas-grey)', paddingBottom: 12 }}>
            <h2 style={{ fontSize: 18, color: 'var(--atlas-navy)', fontWeight: 700 }}>{selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {itemsOnDate(selectedIso).length === 0 ? (
              <div style={{ padding: '48px 16px', textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
                <Clock size={36} style={{ margin: '0 auto 12px', opacity: 0.6 }} />
                <p style={{ fontSize: 13 }}>No items scheduled for this day.</p>
              </div>
            ) : itemsOnDate(selectedIso).map((item) => {
              const s = getItemStyle(item.kind);
              return (
                <div key={`${item.kind}-${item.id}`} style={{ padding: 14, borderRadius: 8, background: s.background, border: s.border || '1px solid var(--atlas-grey)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                    <div style={{ width: 36, height: 36, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {item.kind === 'meeting' ? <Video size={18} color="#FCA311" /> :
                       item.kind === 'holiday' ? <Star size={18} color="var(--status-active)" /> :
                       item.kind === 'leave' ? <Plane size={18} color="#3B82F6" /> :
                       <CalendarDays size={18} color="#FCA311" />}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14, color: item.kind === 'meeting' ? 'var(--atlas-white)' : s.color }}>{item.title}</div>
                      {item.time && <div style={{ fontSize: 11, opacity: 0.75 }}>{item.time} ({item.duration})</div>}
                      <span className="badge badge-yellow" style={{ fontSize: 9, marginTop: 2 }}>{item.kind}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {item.kind === 'event' && item.isOwn && (
                      <button className="btn btn-ghost btn-sm" onClick={(e) => handleDeleteEvent(e, item.id)} disabled={deletingId === item.id} style={{ color: 'var(--status-danger)', padding: '4px 6px' }}>
                        {deletingId === item.id ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={14} />}
                      </button>
                    )}
                    {item.kind === 'meeting' && (
                      <button className="btn btn-outline btn-sm" style={{ fontSize: 11 }} onClick={(e) => { e.stopPropagation(); navigate(`/meeting/${item.id}`); }}>View</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* WEEK VIEW */}
      {!loading && view === 'week' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
          {getWeekDays().map((d, index) => {
            const dayItems = itemsOnDate(d.isoDate);
            return (
              <div key={index} style={{ background: d.isToday ? 'rgba(252,163,17,0.06)' : 'var(--atlas-white)', border: d.isToday ? '2px solid var(--atlas-yellow)' : '1px solid var(--atlas-grey)', borderRadius: 10, padding: 14, minHeight: 380, display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, borderBottom: '1px solid var(--atlas-grey-light)', paddingBottom: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: d.isToday ? '#FCA311' : 'var(--atlas-navy)' }}>{d.dayName}</span>
                  <span style={{ fontSize: 12, color: 'var(--atlas-text-secondary)', fontWeight: 600 }}>{d.dateStr}</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
                  {dayItems.length === 0 ? <div style={{ padding: '20px 4px', textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 12 }}>—</div> : dayItems.map((item) => {
                    const s = getItemStyle(item.kind);
                    return (
                      <div key={`${item.kind}-${item.id}`} onClick={() => { if (item.kind === 'meeting') navigate(`/meeting/${item.id}`); }} style={{ ...s, padding: 8, borderRadius: 6, fontSize: 11.5, cursor: item.kind === 'meeting' ? 'pointer' : 'default', fontWeight: 600 }}>
                        {item.time && <div style={{ opacity: 0.65, fontSize: 10 }}>{item.time}</div>}
                        {item.title}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MONTH VIEW */}
      {!loading && view === 'month' && (
        <div className="atlas-card" style={{ padding: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, marginBottom: 8, textAlign: 'center' }}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((dn) => (
              <div key={dn} style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', padding: '6px 0' }}>{dn}</div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
            {getMonthGrid().map((cell, idx) => {
              const cellItems = itemsOnDate(cell.isoDate);
              return (
                <div key={idx} onClick={() => { setSelectedDate(cell.date); setView('day'); }} style={{ minHeight: 96, padding: 8, borderRadius: 8, border: cell.isToday ? '2px solid var(--atlas-yellow)' : '1px solid var(--atlas-grey)', background: cell.isCurrentMonth ? (cell.isToday ? 'rgba(252,163,17,0.05)' : '#FFF') : 'var(--atlas-bg)', opacity: cell.isCurrentMonth ? 1 : 0.45, cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 12, fontWeight: cell.isToday ? 800 : 600, color: cell.isToday ? '#FCA311' : 'var(--atlas-navy)' }}>{cell.date.getDate()}</span>
                    {cellItems.length > 0 && <span className="badge badge-navy" style={{ fontSize: 10, padding: '1px 5px' }}>{cellItems.length}</span>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 4 }}>
                    {cellItems.slice(0, 2).map((item) => {
                      const s = getItemStyle(item.kind);
                      return <div key={`${item.kind}-${item.id}`} style={{ ...s, fontSize: 10, padding: '2px 4px', borderRadius: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.title}</div>;
                    })}
                    {cellItems.length > 2 && <span style={{ fontSize: 9.5, color: 'var(--atlas-text-secondary)', fontWeight: 600 }}>+{cellItems.length - 2} more</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* YEAR VIEW */}
      {!loading && view === 'year' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
          {Array.from({ length: 12 }, (_, monthIdx) => {
            const mDate = new Date(selectedDate.getFullYear(), monthIdx, 1);
            const mName = mDate.toLocaleDateString('en-US', { month: 'long' });
            const mCount = Array.from({ length: 31 }, (_, d) => {
              const iso = new Date(selectedDate.getFullYear(), monthIdx, d + 1).toISOString().split('T')[0];
              return itemsOnDate(iso).length;
            }).reduce((a, b) => a + b, 0);

            return (
              <div key={monthIdx} className="atlas-card" onClick={() => { setSelectedDate(mDate); setView('month'); }} style={{ padding: 16, cursor: 'pointer' }}
                onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--atlas-navy)')}
                onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--atlas-grey)')}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <h3 style={{ fontSize: 15, color: 'var(--atlas-navy)', fontWeight: 700 }}>{mName}</h3>
                  <span className="badge badge-yellow" style={{ fontSize: 11 }}>{mCount} items</span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* AGENDA VIEW */}
      {!loading && view === 'agenda' && (() => {
        const agendaItems = Array.from({ length: 90 }, (_, i) => {
          const d = new Date();
          d.setDate(d.getDate() + i);
          return d.toISOString().split('T')[0];
        }).flatMap((iso) => itemsOnDate(iso));
        return (
          <div className="atlas-card" style={{ padding: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 20, borderBottom: '1px solid var(--atlas-grey)', paddingBottom: 12 }}>
              <h2 style={{ fontSize: 18, color: 'var(--atlas-navy)', fontWeight: 700 }}>Upcoming Agenda (next 90 days)</h2>
              <span className="badge badge-navy">{agendaItems.length} items</span>
            </div>
            {agendaItems.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--atlas-text-muted)' }}><Inbox size={32} style={{ margin: '0 auto 8px', opacity: 0.6 }} /><p>No upcoming items.</p></div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {agendaItems.map((item) => {
                  const s = getItemStyle(item.kind);
                  return (
                    <div key={`${item.kind}-${item.id}-${item.dateIso}`} style={{ ...s, padding: '10px 14px', borderRadius: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <span style={{ fontWeight: 700, fontSize: 12.5 }}>{item.dateIso}</span>
                        <span style={{ fontSize: 12.5 }}>{item.title}</span>
                        {item.time && <span style={{ fontSize: 11, opacity: 0.7 }}>{item.time}</span>}
                      </div>
                      <span className="badge badge-yellow" style={{ fontSize: 9 }}>{item.kind}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
};
