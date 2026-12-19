import React, { useState, useEffect } from 'react';
import {
  Calendar,
  CheckCircle2,
  AlertCircle,
  Plus,
  Shield,
  Plane,
  Loader2,
  Inbox,
  X,
  XCircle
} from 'lucide-react';
import { Person } from '../data/atlasData';
import { usersService } from '../services/usersService';
import { leaveService, computeWorkingDays, leaveRangesOverlap } from '../services/calendarLeaveService';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { AtlasDialog } from '../components/AtlasDialog';
import { UserAvatar } from '../components/UserAvatar';
import { LeaveRequestRow, LeaveType } from '../types/database';

interface AvailabilityScreenProps {
  navigate: (path: string) => void;
  openCreate: () => void;
}

const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  annual: 'Earned Leave (EL)',
  sick: 'Sick Leave (SL)',
  casual: 'Casual Leave (CL)',
  unpaid: 'Loss of Pay (LOP)'
};

const STATUS_BADGE: Record<string, string> = {
  pending: 'badge-yellow',
  approved: 'badge-success',
  rejected: 'badge-danger',
  cancelled: 'badge-outline'
};

function daysBetween(start: string, end: string): number {
  const s = new Date(start);
  const e = new Date(end);
  if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return 0;
  return Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
}

export const AvailabilityScreen: React.FC<AvailabilityScreenProps> = ({
  navigate,
  openCreate
}) => {
  const { user } = useAuth();
  const isManager = accessControlService.isAdminOrLead(user?.role);

  // Status state (existing behavior)
  const [currentStatus, setCurrentStatus] = useState<'available' | 'focus' | 'away'>(
    (user?.status as any) || 'available'
  );
  const [people, setPeople] = useState<Person[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(true);
  const [peopleError, setPeopleError] = useState<string | null>(null);

  // Leave state
  const [myLeave, setMyLeave] = useState<LeaveRequestRow[]>([]);
  const [allPending, setAllPending] = useState<(LeaveRequestRow & { requesterName?: string })[]>([]);
  const [leaveLoading, setLeaveLoading] = useState(true);
  const [leaveError, setLeaveError] = useState<string | null>(null);

  // Form state
  const [formOpen, setFormOpen] = useState(false);
  const [fType, setFType] = useState<LeaveType>('annual');
  const [fStart, setFStart] = useState('');
  const [fEnd, setFEnd] = useState('');
  const [fReason, setFReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // Action state (cancel/approve/reject)
  const [actingId, setActingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{ id: string; name: string } | null>(null);
  const [rejectComment, setRejectComment] = useState('');

  const loadLeave = async () => {
    setLeaveLoading(true);
    setLeaveError(null);
    try {
      const mine = await leaveService.getMyLeaveRequests();
      setMyLeave(mine || []);
      if (isManager) {
        const all = await leaveService.getAllVisibleLeaveRequests();
        setAllPending((all || []).filter((r) => r.status === 'pending' && r.user_id !== user?.id));
      }
    } catch (e: any) {
      setLeaveError(e?.message || 'Failed to load leave requests');
    } finally {
      setLeaveLoading(false);
    }
  };

  const loadPeople = async () => {
    setPeopleLoading(true);
    setPeopleError(null);
    try {
      const list = await usersService.getPeopleDirectory();
      setPeople(list || []);
    } catch (e: any) {
      setPeopleError(e?.message || 'Failed to load team availability');
    } finally {
      setPeopleLoading(false);
    }
  };

  useEffect(() => {
    loadPeople();
    loadLeave();
  }, [user?.id, isManager]);

  useEffect(() => {
    if (user) {
      setCurrentStatus((user.status as any) || 'available');
    }
  }, [user]);

  const handleStatusChange = async (status: 'available' | 'focus' | 'away') => {
    setCurrentStatus(status);
    if (user?.id) {
      try {
        await usersService.updateUserAccount(user.id, {
          status,
          status_text:
            status === 'available' ? 'Available' : status === 'focus' ? 'Focus Mode' : 'Away'
        });
      } catch (e: any) {
        setActionError(e?.message || 'Failed to update status');
      }
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!fStart || !fEnd) {
      setSubmitError('Start and end dates are required.');
      return;
    }
    if (daysBetween(fStart, fEnd) <= 0) {
      setSubmitError('End date must be on or after start date.');
      return;
    }
    const overlapping = myLeave.find(
      (r) => (r.status === 'pending' || r.status === 'approved') && leaveRangesOverlap(fStart, fEnd, r.start_date, r.end_date)
    );
    if (overlapping) {
      setSubmitError(`Overlaps with your ${overlapping.status} request (${overlapping.start_date} → ${overlapping.end_date}).`);
      return;
    }
    if (!fReason.trim()) {
      setSubmitError('A reason is required.');
      return;
    }

    setSubmitting(true);
    try {
      await leaveService.submitLeave({
        leaveType: fType,
        reason: fReason.trim(),
        startDate: fStart,
        endDate: fEnd
      });
      setSubmitSuccess(true);
      setFormOpen(false);
      setFType('annual');
      setFStart('');
      setFEnd('');
      setFReason('');
      setTimeout(() => setSubmitSuccess(false), 4000);
      await loadLeave();
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to submit leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (id: string) => {
    if (!confirm('Cancel this leave request?')) return;
    setActingId(id);
    setActionError(null);
    try {
      await leaveService.cancelLeave(id);
      await loadLeave();
    } catch (e: any) {
      setActionError(e?.message || 'Failed to cancel leave request.');
    } finally {
      setActingId(null);
    }
  };

  const submitDecision = async (id: string, decision: 'approved' | 'rejected', comment?: string) => {
    setActingId(id);
    setActionError(null);
    try {
      await leaveService.decideLeave(id, decision, comment);
      await loadLeave();
    } catch (e: any) {
      setActionError(e?.message || `Failed to ${decision === 'approved' ? 'approve' : 'reject'} leave.`);
    } finally {
      setActingId(null);
    }
  };

  const handleDecision = async (id: string, decision: 'approved' | 'rejected', requesterName?: string) => {
    if (decision === 'rejected') {
      setRejectComment('');
      setRejectTarget({ id, name: requesterName || 'Teammate' });
      return;
    }
    await submitDecision(id, 'approved');
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    const id = rejectTarget.id;
    const comment = rejectComment.trim() || undefined;
    setRejectTarget(null);
    await submitDecision(id, 'rejected', comment);
  };

  const displayName = user?.name || 'Teammate';

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <span className="badge badge-yellow">PRESENCE &amp; APPROVALS</span>
              <span className="badge badge-indigo">TEAM ALIGNMENT</span>
            </div>
            <h1 className="hero-title">Who’s <em>around</em></h1>
            <p className="hero-subtitle">
              Set your status, see who’s on leave and plan cover for your team.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/leave')} style={{ background: 'rgba(255,255,255,0.08)', color: '#FFFFFF', borderColor: 'rgba(255,255,255,0.22)' }}>
              <Calendar size={14} />
              <span>My Leave →</span>
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setFormOpen(!formOpen)}>
              {formOpen ? <X size={14} /> : <Plane size={14} />}
              <span>{formOpen ? 'Close Form' : 'Request Leave / PTO'}</span>
            </button>
          </div>
        </div>
      </section>

      <div className="page-container">

      {/* Action error */}
      {actionError && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
          <AlertCircle size={15} />
          <span>{actionError}</span>
        </div>
      )}

      {/* Submit success */}
      {submitSuccess && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: 'color-mix(in oklab, var(--status-active) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-active) 25%, transparent)', color: 'var(--atlas-success-strong)', fontSize: 13, marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
          <CheckCircle2 size={15} />
          <span>Leave request submitted. Pending manager approval.</span>
        </div>
      )}

      {/* Submit Leave Form */}
      {formOpen && (
        <div className="atlas-card" style={{ padding: 20, marginBottom: 24, border: '1px solid var(--atlas-yellow)' }}>
          <h3 style={{ fontSize: 15, color: 'var(--atlas-navy)', marginBottom: 14 }}>New Leave Request</h3>
          {submitError && (
            <div style={{ padding: '8px 12px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
              <AlertCircle size={14} />{submitError}
            </div>
          )}
          <form onSubmit={handleSubmitLeave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 175px), 1fr))', gap: 12 }}>
              <div>
                <label htmlFor="avail-leave-type" className="atlas-label">Leave Type</label>
                <select id="avail-leave-type" className="atlas-select" value={fType} onChange={(e) => setFType(e.target.value as LeaveType)}>
                  {Object.entries(LEAVE_TYPE_LABELS).map(([v, label]) => (
                    <option key={v} value={v}>{label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="avail-start-date" className="atlas-label">Start Date *</label>
                <input id="avail-start-date" className="atlas-input" type="date" required value={fStart} onChange={(e) => setFStart(e.target.value)} />
              </div>
              <div>
                <label htmlFor="avail-end-date" className="atlas-label">End Date *</label>
                <input id="avail-end-date" className="atlas-input" type="date" required value={fEnd} min={fStart || undefined} onChange={(e) => setFEnd(e.target.value)} />
              </div>
            </div>

            {fStart && fEnd && daysBetween(fStart, fEnd) > 0 && (
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--atlas-navy)' }}>
                Total: {daysBetween(fStart, fEnd)} calendar day{daysBetween(fStart, fEnd) === 1 ? '' : 's'}
                <span style={{ fontWeight: 500, color: 'var(--atlas-text-secondary)' }}>
                  {' '}· {computeWorkingDays(fStart, fEnd)} working day{computeWorkingDays(fStart, fEnd) === 1 ? '' : 's'} (weekends excluded)
                </span>
              </div>
            )}

            <div>
              <label htmlFor="avail-reason" className="atlas-label">Reason *</label>
              <textarea id="avail-reason" className="atlas-textarea" rows={2} required value={fReason} onChange={(e) => setFReason(e.target.value)} placeholder="Brief reason for this request…" />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { setFormOpen(false); setSubmitError(null); }}>Cancel</button>
              <button type="submit" className="btn btn-primary btn-sm" disabled={submitting} style={{ gap: 6 }}>
                {submitting ? <Loader2 size={14} className="animate-spin" /> : <Plane size={14} />}
                <span>{submitting ? 'Submitting…' : 'Submit Request'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Status Banner */}
      <div className="atlas-card" style={{ padding: 20, marginBottom: 24, background: 'linear-gradient(135deg, #14213D 0%, #1E3159 100%)', color: '#FFF' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent-gold-bright)', textTransform: 'uppercase', marginBottom: 4 }}>
              My Current Status ({displayName})
            </div>
            <h2 style={{ fontSize: 20, color: '#FFF', textTransform: 'capitalize' }}>
              {currentStatus === 'available' ? 'Available for Collaboration' : currentStatus === 'focus' ? 'Deep Focus Mode' : 'Away / Out of Office'}
            </h2>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 4 }}>
              📍 {user?.location || 'Remote'} · 🕒 {user?.timezone || 'UTC'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[
              { id: 'available', label: 'Available', color: 'var(--status-active)' },
              { id: 'focus', label: 'Focus Mode', color: 'var(--accent-gold-bright)' },
              { id: 'away', label: 'Away / Out', color: '#94A3B8' }
            ].map((st) => {
              const active = currentStatus === st.id;
              return (
                <button
                  type="button"
                  key={st.id}
                  aria-pressed={active}
                  onClick={() => handleStatusChange(st.id as any)}
                  className={`btn btn-sm ${active ? 'btn-primary' : 'btn-outline'}`}
                  style={!active ? {
                    background: 'rgba(255,255,255,0.12)',
                    color: '#FFFFFF',
                    borderColor: 'rgba(255,255,255,0.22)',
                  } : undefined}
                >
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: active ? '#090D16' : st.color, display: 'inline-block' }} />
                  <span>{st.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Manager: Pending Approvals */}
      {isManager && (
        <div className="atlas-card" style={{ marginBottom: 24 }}>
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Shield size={17} color="var(--accent-gold-bright)" />
              <h3 style={{ fontSize: 15 }}>Pending Approvals</h3>
              {allPending.length > 0 && (
                <span className="badge badge-yellow">{allPending.length}</span>
              )}
            </div>
            <button className="btn btn-ghost btn-sm" onClick={loadLeave}>Refresh</button>
          </div>
          <div className="card-body">
            {leaveLoading && allPending.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 24 }}>
                <Loader2 size={20} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
                <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 12.5 }}>Loading approval queue…</p>
              </div>
            ) : allPending.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>
                No pending leave requests awaiting your review.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {allPending.map((r) => (
                  <div key={r.id} style={{ padding: '12px 14px', borderRadius: 8, border: '1px solid var(--atlas-grey)', background: 'var(--atlas-bg)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 3 }}>
                        {r.requesterName || 'Teammate'} · {LEAVE_TYPE_LABELS[r.leave_type]}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--atlas-text-secondary)', marginBottom: 3 }}>
                        📅 {r.start_date} → {r.end_date} · {r.total_days} day{r.total_days === 1 ? '' : 's'}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--atlas-text-body)' }}>{r.reason}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <button
                        className="btn btn-primary btn-sm"
                        disabled={actingId === r.id}
                        onClick={() => handleDecision(r.id, 'approved')}
                        style={{ gap: 4 }}
                      >
                        {actingId === r.id ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={actingId === r.id}
                        onClick={() => handleDecision(r.id, 'rejected', r.requesterName)}
                        style={{ gap: 4, color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 35%, transparent)' }}
                      >
                        <XCircle size={13} />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* My Leave Requests */}
      <div className="atlas-card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calendar size={17} color="var(--atlas-navy)" />
            <h3 style={{ fontSize: 15 }}>My Leave Requests</h3>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={loadLeave}>Refresh</button>
        </div>
        <div className="card-body">
          {leaveError ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <AlertCircle size={28} style={{ margin: '0 auto 10px', color: 'var(--atlas-danger-strong)' }} />
              <p style={{ fontSize: 13, color: 'var(--atlas-danger-strong)', marginBottom: 14 }}>{leaveError}</p>
              <button className="btn btn-outline btn-sm" onClick={loadLeave} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 30%, transparent)' }}>Retry</button>
            </div>
          ) : leaveLoading && myLeave.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <Loader2 size={20} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
              <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 12.5 }}>Loading your requests…</p>
            </div>
          ) : myLeave.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--atlas-text-muted)' }}>
              <Inbox size={30} style={{ margin: '0 auto 10px', opacity: 0.6 }} />
              <p style={{ fontSize: 13, marginBottom: 10 }}>
                No leave requests yet. Apply from your personal Leave page or the form above.
              </p>
              <button className="btn btn-outline btn-sm" onClick={() => navigate('/leave')}>Go to My Leave →</button>
            </div>
          ) : (
            <div className="table-scroll">
            <table className="atlas-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Dates</th>
                  <th>Days</th>
                  <th>Status</th>
                  <th>Review</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {myLeave.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{LEAVE_TYPE_LABELS[r.leave_type]}</td>
                    <td>{r.start_date} → {r.end_date}</td>
                    <td>{r.total_days}</td>
                    <td><span className={`badge ${STATUS_BADGE[r.status] || 'badge-navy'}`} style={{ textTransform: 'capitalize' }}>{r.status}</span></td>
                    <td style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>
                      {r.review_comment ? `"${r.review_comment}"` : r.reviewed_at ? new Date(r.reviewed_at).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {r.status === 'pending' && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={actingId === r.id}
                          onClick={() => handleCancel(r.id)}
                          style={{ gap: 4, color: 'var(--atlas-danger-strong)', fontSize: 12 }}
                        >
                          {actingId === r.id ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />}
                          <span>Cancel</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
      </div>

      {/* Team Availability Matrix */}
      <div className="atlas-card">
        <div className="card-header">
          <h3 style={{ fontSize: 15 }}>Team Availability & Timezone Alignment Matrix</h3>
        </div>
        <div className="card-body">
          {peopleLoading ? (
            <div style={{ textAlign: 'center', padding: 30 }}>
              <Loader2 size={20} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
              <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 12.5 }}>Loading teammate availability…</p>
            </div>
          ) : peopleError ? (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <AlertCircle size={26} style={{ margin: '0 auto 10px', color: 'var(--atlas-danger-strong)' }} />
              <p style={{ fontSize: 13, color: 'var(--atlas-danger-strong)', marginBottom: 14 }}>{peopleError}</p>
              <button type="button" className="btn btn-outline btn-sm" onClick={loadPeople} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 30%, transparent)' }}>Retry</button>
            </div>
          ) : people.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>
              No active teammates registered.
            </div>
          ) : (
            <div className="table-scroll">
            <table className="atlas-table">
              <thead>
                <tr>
                  <th>Teammate</th>
                  <th>Department</th>
                  <th>Location & Timezone</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {people.map((p) => (
                  <tr key={p.id} onClick={() => navigate(`/person/${p.id}`)} style={{ cursor: 'pointer' }}>
                    <td style={{ fontWeight: 700, color: 'var(--atlas-navy)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <UserAvatar name={p.name} src={p.avatar} size={28} />
                        <span>{p.name}</span>
                      </div>
                    </td>
                    <td><span className="badge badge-navy">{p.department}</span></td>
                    <td style={{ color: 'var(--atlas-text-secondary)' }}>📍 {p.location} ({p.timezone})</td>
                    <td>
                      <span className={`badge ${p.status === 'available' ? 'badge-success' : p.status === 'focus' ? 'badge-yellow' : 'badge-navy'}`}>
                        {p.statusText}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
      </div>

      <AtlasDialog
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Decline Leave Request"
        subtitle={rejectTarget ? `Optional reviewer feedback for ${rejectTarget.name}` : undefined}
        maxWidth={440}
      >
        <form onSubmit={handleConfirmReject} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label htmlFor="avail-reject-comment" className="atlas-label">Reviewer Note (optional)</label>
            <textarea
              id="avail-reject-comment"
              className="atlas-textarea"
              rows={3}
              value={rejectComment}
              onChange={(e) => setRejectComment(e.target.value)}
              placeholder="Explain why this request is declined or suggest alternate dates…"
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setRejectTarget(null)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm">Confirm Rejection</button>
          </div>
        </form>
      </AtlasDialog>
      </div>
    </div>
  );
};
