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
  CalendarDays

} from 'lucide-react';
import { Meeting, Project } from '../data/atlasData';
import { meetingsService } from '../services/meetingsService';
import { projectsService } from '../services/projectsService';
import { calendarEventsService, holidaysService } from '../services/calendarLeaveService';
import { leaveOpsService } from '../services/leaveOpsService';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { CalendarEventRow, HolidayRow } from '../types/database';
import { getLocalDateString } from '../lib/dateUtils';
import { isDayOff, useWorkWeek } from '../lib/workWeek';
import { financialYear } from '../lib/indiaLocale';
import { CountUp } from '../components/motion';
import { AtlasDialog } from '../components/AtlasDialog';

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
  /** A meeting on one of my projects that I am not invited to. */
  notInvited?: boolean;
  /** Who can see this event. */
  audience?: string;
}

export const CalendarScreen: React.FC<CalendarScreenProps> = ({ navigate, openCreate }) => {
  const { user } = useAuth();
  const { week } = useWorkWeek();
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
  const [myMeetingIds, setMyMeetingIds] = useState<Set<string>>(new Set());
  const [showOthers, setShowOthers] = useState(false);
  const [seesHrDates, setSeesHrDates] = useState(false);
  const [evProject, setEvProject] = useState('');
  const [evType, setEvType] = useState<'deadline' | 'personal' | 'company'>('personal');
  const [evStart, setEvStart] = useState('');
  const [evEnd, setEvEnd] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);
  const [evError, setEvError] = useState<string | null>(null);

  const canAddCompanyEvent = ['super_admin', 'admin', 'hr', 'ceo'].includes(user?.role || '');
  const canCreateMeeting = accessControlService.canCreateMeeting(user, userProjects.length);

  const loadData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [mList, pList, eList, hList, lAll, hrDates] = await Promise.all([
        meetingsService.getMeetings(),
        projectsService.getUserProjects(user?.id, user?.role).catch(() => [] as Project[]),
        calendarEventsService.getEvents(),
        holidaysService.getHolidays(),
        leaveOpsService.getTeamLeaveCalendar(`${new Date().getFullYear() - 1}-01-01`, `${new Date().getFullYear() + 1}-12-31`),
        calendarEventsService.seesHrFinanceDates()
      ]);
      setMyMeetingIds(user?.id ? await meetingsService.getMyMeetingIds(user.id, mList || []) : new Set());
      setSeesHrDates(hrDates);
      setMeetings(mList || []);
      setUserProjects(pList || []);
      setEvents(eList || []);
      setHolidays(hList || []);
      setApprovedLeaves(
        (lAll || [])
          .filter((r) => r.status === 'approved')
          .map((r) => ({ id: `${r.user_id}-${r.start_date}`, requesterName: r.user_name, start_date: r.start_date, end_date: r.end_date }))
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

  // All calendar dates are local (IST) calendar days. toISOString() would shift local midnight into
  // the previous UTC day and put every item one day late.
  const isoOf = (d: Date) => getLocalDateString(d);

  const mondayOf = (date: Date) => {
    const day = date.getDay();
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + (day === 0 ? -6 : 1 - day));
  };

  const getHeaderTitle = () => {
    if (view === 'day') return selectedDate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
    if (view === 'week') {
      const monday = mondayOf(selectedDate);
      const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
      return `${monday.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – ${sunday.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    }
    if (view === 'month') return selectedDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    if (view === 'year') return String(selectedDate.getFullYear());
    return 'Next 90 days';
  };

  const todayIso = isoOf(new Date());
  const selectedIso = isoOf(selectedDate);

  const otherMeetings = meetings.filter((m) => !myMeetingIds.has(m.id));
  const shownMeetings = showOthers ? meetings : meetings.filter((m) => myMeetingIds.has(m.id));
  const projectName = (id: string) => userProjects.find((p) => p.id === id)?.name;
  const audienceOf = (e: CalendarEventRow) => {
    if (e.event_type === 'company') return 'Everyone in the company';
    if (e.event_type !== 'deadline') return 'Only you';
    return e.project_id ? projectName(e.project_id) || 'The project team' : 'HR and finance';
  };

  const itemsOnDate = (iso: string): CalItem[] => {
    const out: CalItem[] = [];
    if (showMeetings) {
      for (const m of shownMeetings) {
        if (m.date === iso) out.push({ kind: 'meeting', id: m.id, title: m.title, dateIso: iso, time: m.time, duration: m.duration, notInvited: !myMeetingIds.has(m.id) });
      }
    }
    if (showEvents) {
      for (const e of events) {
        const end = e.end_date || e.start_date;
        if (iso >= e.start_date && iso <= end) {
          out.push({ kind: 'event', id: e.id, title: e.title, dateIso: iso, isOwn: e.owner_id === user?.id, audience: audienceOf(e) });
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
          out.push({ kind: 'leave', id: l.id, title: `${l.requesterName || 'Teammate'} on leave`, dateIso: iso });
        }
      }
    }
    return out.sort((a, b) => {
      const order: Record<string, number> = { holiday: 0, leave: 1, meeting: 2, event: 3 };
      return (order[a.kind] ?? 9) - (order[b.kind] ?? 9);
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
      setLoadError(err?.message || 'Failed to delete event');
    } finally {
      setDeletingId(null);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evTitle.trim()) { setEvError('Title is required.'); return; }
    if (!evStart) { setEvError('Start date is required.'); return; }
    if (evType === 'deadline' && !evProject && !seesHrDates) { setEvError('Choose the project this deadline is for.'); return; }
    setSavingEvent(true);
    setEvError(null);
    try {
      await calendarEventsService.createEvent({
        title: evTitle.trim(),
        eventType: evType,
        startDate: evStart,
        endDate: evEnd || undefined,
        projectId: evType === 'deadline' ? evProject || undefined : undefined
      });
      setEvOpen(false);
      setEvTitle(''); setEvStart(''); setEvEnd(''); setEvProject(''); setEvType('personal');
      await loadData();
    } catch (err: any) {
      setEvError(err?.message || 'Failed to create event.');
    } finally {
      setSavingEvent(false);
    }
  };

  const KIND_META: Record<CalItem['kind'], { label: string; tone: string; icon: React.ReactNode }> = {
    meeting: { label: 'Meeting', tone: 'kesar', icon: <Video size={14} /> },
    event: { label: 'Event', tone: 'indigo', icon: <CalendarDays size={14} /> },
    holiday: { label: 'Holiday', tone: 'teal', icon: <Star size={14} /> },
    leave: { label: 'Leave', tone: 'warn', icon: <Plane size={14} /> },
  };

  const openItem = (item: CalItem) => {
    if (item.kind === 'meeting') navigate(`/meeting/${item.id}`);
  };

  const getWeekDays = () => {
    const monday = mondayOf(selectedDate);
    return [0, 1, 2, 3, 4, 5, 6].map((offset) => {
      const current = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + offset);
      const iso = isoOf(current);
      return { dateObj: current, isoDate: iso, isToday: iso === todayIso, isWeekend: isDayOff(iso, week) };
    });
  };

  const getMonthGrid = () => {
    const year = selectedDate.getFullYear();
    const month = selectedDate.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const slots = startOffset + daysInMonth <= 35 ? 35 : 42;
    return Array.from({ length: slots }, (_, i) => {
      const date = new Date(year, month, 1 - startOffset + i);
      const iso = isoOf(date);
      return { date, isoDate: iso, isCurrentMonth: date.getMonth() === month, isToday: iso === todayIso };
    });
  };

  // Hero numbers: this week, at a glance.
  const weekDays = getWeekDays();
  const weekMeetings = weekDays.reduce((n, d) => n + meetings.filter((m) => m.date === d.isoDate && myMeetingIds.has(m.id)).length, 0);
  const awayToday = approvedLeaves.filter((l) => todayIso >= l.start_date && todayIso <= l.end_date).length;
  const nextHoliday = [...holidays].filter((h) => h.holiday_date >= todayIso).sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))[0];
  const daysToHoliday = nextHoliday
    ? Math.round((new Date(`${nextHoliday.holiday_date}T00:00:00`).getTime() - new Date(`${todayIso}T00:00:00`).getTime()) / 86400000)
    : null;

  const chip = (item: CalItem, compact = false) => {
    const clickable = item.kind === 'meeting';
    return (
      <div
        key={`${item.kind}-${item.id}`}
        className={`cal-chip ${item.kind}${item.notInvited ? ' is-other' : ''}`}
        role={clickable ? 'button' : undefined}
        tabIndex={clickable ? 0 : undefined}
        onClick={clickable ? () => openItem(item) : undefined}
        onKeyDown={clickable ? (e) => { if (e.key === 'Enter') openItem(item); } : undefined}
        title={[item.title, item.notInvited ? 'You are not invited' : item.audience && `Seen by: ${item.audience}`].filter(Boolean).join(' · ')}
      >
        {!compact && item.time && <span className="cal-chip-time">{item.time.replace(/\s*IST$/i, '')}{item.notInvited ? ' · not invited' : ''}</span>}
        <span className="cal-chip-title">{compact ? item.title : <>{item.kind === 'holiday' ? '★ ' : ''}{item.title}</>}</span>
      </div>
    );
  };

  const VIEWS: ViewMode[] = ['day', 'week', 'month', 'year', 'agenda'];
  const LAYERS = [
    { key: 'meeting' as const, label: 'Meetings', val: showMeetings, set: setShowMeetings },
    { key: 'event' as const, label: 'Events', val: showEvents, set: setShowEvents },
    { key: 'holiday' as const, label: 'Holidays', val: showHolidays, set: setShowHolidays },
    { key: 'leave' as const, label: 'Leave', val: showLeave, set: setShowLeave },
  ];

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 380px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">Calendar</span>
              <span className="badge">{financialYear()}</span>
            </div>
            <h1 className="hero-title">Your <em>calendar</em></h1>
            <p className="hero-subtitle">{user?.role === 'guest' ? 'Meetings you are invited to, and Indian public holidays.' : 'Your meetings and events, company dates, holidays and who is on leave.'}</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 18, flexWrap: 'wrap' }}>
              {canCreateMeeting && (
                <button type="button" className="btn btn-primary" onClick={openCreate}><Plus size={15} /> Schedule meeting</button>
              )}
              {user?.role !== 'guest' && <button type="button" className="btn btn-outline" onClick={() => setEvOpen(true)}><CalendarDays size={15} /> Add event</button>}
            </div>
          </div>
          <div className="hero-stats">
            <div className="hero-stat">
              <div className="hero-stat-label"><Video size={12} /> Your week</div>
              <div className="hero-stat-value"><CountUp value={weekMeetings} /></div>
              <div className="hero-stat-meta">meeting{weekMeetings === 1 ? '' : 's'}</div>
            </div>
            <div className="hero-stat">
              <div className="hero-stat-label"><Plane size={12} /> Away today</div>
              <div className="hero-stat-value"><CountUp value={awayToday} /></div>
              <div className="hero-stat-meta">on approved leave</div>
            </div>
            <div className="hero-stat" style={{ gridColumn: '1 / -1' }}>
              <div className="hero-stat-label"><Star size={12} /> Next holiday</div>
              {nextHoliday ? (
                <>
                  <div style={{ fontSize: '1.05rem', fontWeight: 600, marginTop: 4 }}>{nextHoliday.name}</div>
                  <div className="hero-stat-meta">
                    {new Date(`${nextHoliday.holiday_date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}
                    {daysToHoliday !== null && ` · ${daysToHoliday === 0 ? 'today' : daysToHoliday === 1 ? 'tomorrow' : `in ${daysToHoliday} days`}`}
                  </div>
                </>
              ) : (
                <div className="hero-stat-meta" style={{ marginTop: 4 }}>None on the calendar</div>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="page-container">
        {/* Toolbar: period navigation, view switcher, layers */}
        <div className="cal-toolbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="icon-btn" aria-label="Previous period" onClick={handlePrev}><ChevronLeft size={16} /></button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setSelectedDate(new Date())}>Today</button>
            <button type="button" className="icon-btn" aria-label="Next period" onClick={handleNext}><ChevronRight size={16} /></button>
            <h2 className="cal-period" aria-live="polite">{getHeaderTitle()}</h2>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <div className="seg" role="tablist" aria-label="Calendar view">
              {VIEWS.map((v) => (
                <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} style={{ textTransform: 'capitalize' }}>{v}</button>
              ))}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          {LAYERS.map((f) => (
            <button key={f.key} type="button" aria-pressed={f.val} className={`cal-layer ${f.key}`} onClick={() => f.set(!f.val)}>
              <span className="cal-layer-dot" aria-hidden />
              {f.label}
            </button>
          ))}
          {showMeetings && (otherMeetings.length > 0 || showOthers) && (
            <button type="button" role="switch" aria-checked={showOthers} className="cal-others" onClick={() => setShowOthers(!showOthers)}>
              <span className="switch-track" aria-hidden><span className="switch-thumb" /></span>
              Show meetings I’m not invited to
            </button>
          )}
        </div>

        <AtlasDialog isOpen={evOpen} onClose={() => setEvOpen(false)} title="New event" subtitle="You choose who can see it" titleId="new-event-title" maxWidth={460}>
          <form onSubmit={handleCreateEvent} style={{ display: 'grid', gap: 12, padding: '1.1rem 1.35rem 1.35rem' }}>
            {evError && (
              <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span className="list-row-main"><span className="list-row-title">{evError}</span></span></div>
            )}
            <label>
              <span className="atlas-label">Title</span>
              <input type="text" className="atlas-input" required placeholder="e.g. Diwali celebration, board pack due" value={evTitle} onChange={(e) => setEvTitle(e.target.value)} />
            </label>
            <label>
              <span className="atlas-label">Type</span>
              <select className="atlas-select" value={evType} onChange={(e) => setEvType(e.target.value as typeof evType)}>
                <option value="personal">Personal</option>
                {(seesHrDates || userProjects.length > 0) && <option value="deadline">Deadline</option>}
                {canAddCompanyEvent && <option value="company">Company event</option>}
              </select>
            </label>
            {evType === 'deadline' && (
              <label>
                <span className="atlas-label">Who is it for?</span>
                <select className="atlas-select" required={!seesHrDates} value={evProject} onChange={(e) => setEvProject(e.target.value)}>
                  <option value="">{seesHrDates ? 'HR and finance' : 'Choose a project'}</option>
                  {userProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            <p className="cal-audience">
              {evType === 'personal' ? 'Only you will see this.'
                : evType === 'company' ? 'Everyone in the company will see this.'
                  : evProject ? 'Only the people on this project, admins and the CEO will see this.'
                    : seesHrDates ? 'Only HR, finance, admins and the CEO will see this.' : 'Only the people on the project you choose will see this.'}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <label>
                <span className="atlas-label">Starts</span>
                <input type="date" className="atlas-input" required value={evStart} onChange={(e) => setEvStart(e.target.value)} />
              </label>
              <label>
                <span className="atlas-label">Ends (optional)</span>
                <input type="date" className="atlas-input" value={evEnd} min={evStart || undefined} onChange={(e) => setEvEnd(e.target.value)} />
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setEvOpen(false)}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={savingEvent}>{savingEvent ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Create event</button>
            </div>
          </form>
        </AtlasDialog>

        {loadError && (
          <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
            <span className="tone-icon danger"><AlertCircle size={15} /></span>
            <span className="list-row-main"><span className="list-row-title">{loadError}</span></span>
            <button type="button" className="btn btn-outline btn-sm" onClick={loadData}>Retry</button>
          </div>
        )}

        {loading && <div className="skeleton" style={{ height: 460, borderRadius: 'var(--radius-xl)' }} />}

        {/* DAY */}
        {!loading && view === 'day' && (() => {
          const dayItems = itemsOnDate(selectedIso);
          return (
            <div className="atlas-card">
              <div className="card-header">
                <div>
                  <h2>{selectedIso === todayIso ? 'Today' : selectedDate.toLocaleDateString('en-IN', { weekday: 'long' })}</h2>
                  <div className="card-sub">{dayItems.length} item{dayItems.length === 1 ? '' : 's'}</div>
                </div>
              </div>
              <div className="card-body">
                {dayItems.length === 0 ? (
                  <div className="empty-state"><Clock size={26} /><p style={{ marginTop: 8 }}>Nothing on this day.</p></div>
                ) : (
                  <div className="stack">
                    {dayItems.map((item) => {
                      const meta = KIND_META[item.kind];
                      return (
                        <div key={`${item.kind}-${item.id}`} className="list-row">
                          <span className={`tone-icon ${meta.tone}`}>{meta.icon}</span>
                          <span className="list-row-main">
                            <span className="list-row-title" style={{ display: 'block' }}>{item.title}</span>
                            <span className="list-row-meta" style={{ display: 'block' }}>{meta.label}{item.time ? ` · ${item.time} · ${item.duration}` : ''}{item.notInvited ? ' · you are not invited' : ''}{item.audience ? ` · seen by: ${item.audience}` : ''}</span>
                          </span>
                          {item.kind === 'event' && item.isOwn && (
                            <button type="button" className="icon-btn" aria-label={`Delete ${item.title}`} onClick={(e) => handleDeleteEvent(e, item.id)} disabled={deletingId === item.id}>
                              {deletingId === item.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                            </button>
                          )}
                          {item.kind === 'meeting' && (
                            <button type="button" className="btn btn-outline btn-sm" onClick={() => openItem(item)}>Open <ChevronRight size={13} /></button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* WEEK */}
        {!loading && view === 'week' && (
          <div className="cal-week">
            {weekDays.map((d) => {
              const dayItems = itemsOnDate(d.isoDate);
              return (
                <div key={d.isoDate} className={`cal-week-day${d.isToday ? ' is-today' : ''}${d.isWeekend ? ' is-weekend' : ''}`}>
                  <button type="button" className="cal-week-head" onClick={() => { setSelectedDate(d.dateObj); setView('day'); }}>
                    <span className="cal-week-dow">{d.dateObj.toLocaleDateString('en-IN', { weekday: 'short' })}</span>
                    <span className="cal-week-num tabular-nums">{d.dateObj.getDate()}</span>
                  </button>
                  <div className="cal-week-items">
                    {dayItems.length === 0 ? <span className="cal-empty">—</span> : dayItems.map((item) => chip(item))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* MONTH */}
        {!loading && view === 'month' && (
          <div className="atlas-card" style={{ padding: 12 }}>
            <div className="table-scroll">
              <div style={{ minWidth: 680 }}>
                <div className="cal-month-head">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((dn) => <div key={dn}>{dn}</div>)}
                </div>
                <div className="cal-month">
                  {getMonthGrid().map((cell) => {
                    const cellItems = itemsOnDate(cell.isoDate);
                    return (
                      <button
                        type="button"
                        key={cell.isoDate}
                        onClick={() => { setSelectedDate(cell.date); setView('day'); }}
                        className={`cal-cell${cell.isCurrentMonth ? '' : ' is-outside'}${cell.isToday ? ' is-today' : ''}`}
                        aria-label={`${cell.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}, ${cellItems.length} item${cellItems.length === 1 ? '' : 's'}`}
                      >
                        <span className="cal-cell-num tabular-nums">{cell.date.getDate()}</span>
                        <span className="cal-cell-items">
                          {cellItems.slice(0, 3).map((item) => (
                            <span key={`${item.kind}-${item.id}`} className={`cal-chip ${item.kind}${item.notInvited ? ' is-other' : ''}`}><span className="cal-chip-title">{item.title}</span></span>
                          ))}
                          {cellItems.length > 3 && <span className="cal-more">+{cellItems.length - 3} more</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* YEAR */}
        {!loading && view === 'year' && (
          <div className="panel-grid-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
            {Array.from({ length: 12 }, (_, monthIdx) => {
              const year = selectedDate.getFullYear();
              const mDate = new Date(year, monthIdx, 1);
              const daysIn = new Date(year, monthIdx + 1, 0).getDate();
              const offset = (mDate.getDay() + 6) % 7;
              const counts = Array.from({ length: daysIn }, (_, d) => itemsOnDate(isoOf(new Date(year, monthIdx, d + 1))).length);
              const total = counts.reduce((a, b) => a + b, 0);
              return (
                <button key={monthIdx} type="button" className="atlas-card cal-year-month" onClick={() => { setSelectedDate(mDate); setView('month'); }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
                    <span style={{ fontWeight: 600 }}>{mDate.toLocaleDateString('en-IN', { month: 'long' })}</span>
                    <span className="tabular-nums" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{total} item{total === 1 ? '' : 's'}</span>
                  </div>
                  <div className="cal-mini">
                    {Array.from({ length: offset }, (_, i) => <span key={`b${i}`} />)}
                    {counts.map((c, d) => {
                      const iso = isoOf(new Date(year, monthIdx, d + 1));
                      return (
                        <span key={d} className={`cal-mini-day${iso === todayIso ? ' is-today' : ''}`} data-level={Math.min(c, 3)}>{d + 1}</span>
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* AGENDA */}
        {!loading && view === 'agenda' && (() => {
          const start = new Date();
          const days = Array.from({ length: 90 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
            .map((d) => ({ d, iso: isoOf(d), items: itemsOnDate(isoOf(d)) }))
            .filter((x) => x.items.length > 0);
          return days.length === 0 ? (
            <div className="empty-state"><Inbox size={28} /><p style={{ marginTop: 8 }}>Nothing in the next 90 days.</p></div>
          ) : (
            <div className="atlas-card">
              <div className="card-body">
                <div className="timeline">
                  {days.map(({ d, iso, items }) => (
                    <div key={iso} className="timeline-item" style={{ alignItems: 'flex-start' }}>
                      <span className="date-chip" style={{ flexShrink: 0 }}>
                        <span className="date-chip-month" style={{ display: 'block' }}>{d.toLocaleDateString('en-IN', { month: 'short' })}</span>
                        <span className="date-chip-day tabular-nums" style={{ display: 'block' }}>{d.getDate()}</span>
                      </span>
                      <div className="timeline-body" style={{ flex: 1, minWidth: 0 }}>
                        <div className="timeline-time" style={{ marginBottom: 6 }}>
                          {iso === todayIso ? 'Today' : d.toLocaleDateString('en-IN', { weekday: 'long' })}
                        </div>
                        <div className="stack" style={{ gap: 6 }}>
                          {items.map((item) => {
                            const meta = KIND_META[item.kind];
                            return (
                              <div
                                key={`${item.kind}-${item.id}`}
                                className="list-row"
                                role={item.kind === 'meeting' ? 'button' : undefined}
                                tabIndex={item.kind === 'meeting' ? 0 : undefined}
                                onClick={() => openItem(item)}
                                onKeyDown={(e) => { if (e.key === 'Enter') openItem(item); }}
                                style={{ cursor: item.kind === 'meeting' ? 'pointer' : 'default' }}
                              >
                                <span className={`tone-icon ${meta.tone}`}>{meta.icon}</span>
                                <span className="list-row-main">
                                  <span className="list-row-title" style={{ display: 'block' }}>{item.title}</span>
                                  <span className="list-row-meta" style={{ display: 'block' }}>{meta.label}{item.time ? ` · ${item.time}` : ''}{item.notInvited ? ' · you are not invited' : ''}{item.audience ? ` · seen by: ${item.audience}` : ''}</span>
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
