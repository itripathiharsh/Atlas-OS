import React, { useEffect, useState } from 'react';
import { Clock, Plus, Check, X, AlertCircle, Timer } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { accessControlService } from '../../services/accessControlService';
import { attendanceOpsService, ShiftItem, AttendanceRegularisation, OvertimeRequest } from '../../services/attendanceOpsService';
import { getLocalDateString } from '../../lib/dateUtils';

export const AttendanceOpsPanel: React.FC = () => {
  const { user } = useAuth();
  const [shifts, setShifts] = useState<ShiftItem[]>([]);
  const [regs, setRegs] = useState<AttendanceRegularisation[]>([]);
  const [ots, setOts] = useState<OvertimeRequest[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [regForm, setRegForm] = useState({ workDate: getLocalDateString(), clockIn: '09:30', clockOut: '18:30', workMode: 'office' as 'office' | 'remote' | 'focus' | 'field', reason: '' });
  const [otForm, setOtForm] = useState({ workDate: getLocalDateString(), minutes: 60, reason: '' });
  const [newShift, setNewShift] = useState({ code: '', name: '', start_time: '09:30', end_time: '18:30', working_hours: 9, grace_minutes: 15 });

  const isMgr = accessControlService.isManagerOrAbove(user?.role) || accessControlService.isHR(user);
  const isHR = accessControlService.isHR(user);

  const load = async () => {
    try {
      const [s, r, o] = await Promise.all([
        attendanceOpsService.getShifts(),
        attendanceOpsService.getRegularisations(),
        attendanceOpsService.getOvertimeRequests(),
      ]);
      setShifts(s);
      setRegs(r);
      setOts(o);
    } catch (e: any) {
      setErr(e?.message || 'Failed to load attendance workflows');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const act = async (fn: () => Promise<void>, ok: string) => {
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Action failed');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 18 }}>
      {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
      {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

      <div className="panel-grid-2">
        <div className="atlas-card card-body stack">
          <h3><Clock size={15} /> Attendance Regularisation</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            <input className="atlas-input" type="date" value={regForm.workDate} onChange={(e) => setRegForm({ ...regForm, workDate: e.target.value })} />
            <select className="atlas-select" value={regForm.workMode} onChange={(e) => setRegForm({ ...regForm, workMode: e.target.value as any })}>
              <option value="office">Office</option>
              <option value="remote">WFH</option>
              <option value="field">Field</option>
              <option value="focus">Focus</option>
            </select>
            <input className="atlas-input" type="time" value={regForm.clockIn} onChange={(e) => setRegForm({ ...regForm, clockIn: e.target.value })} />
            <input className="atlas-input" type="time" value={regForm.clockOut} onChange={(e) => setRegForm({ ...regForm, clockOut: e.target.value })} />
          </div>
          <input className="atlas-input" placeholder="Reason for correction" value={regForm.reason} onChange={(e) => setRegForm({ ...regForm, reason: e.target.value })} />
          <button type="button" className="btn btn-primary btn-sm" disabled={!user?.id || !regForm.reason.trim()} onClick={() => act(async () => {
            await attendanceOpsService.submitRegularisation({ userId: user!.id, ...regForm });
            setRegForm({ ...regForm, reason: '' });
          }, 'Regularisation request submitted.')}><Plus size={13} /> Submit Correction</button>
          <div className="stack">
            {regs.slice(0, 8).map((r) => (
              <div key={r.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{r.work_date} · {r.requested_clock_in}–{r.requested_clock_out || '—'} ({r.requested_work_mode})</div>
                  <div className="card-sub">{r.reason}</div>
                </div>
                <span className={`badge ${r.status === 'approved' ? 'badge-success' : r.status === 'rejected' ? 'badge-danger' : 'badge-yellow'}`}>{r.status}</span>
                {isMgr && r.status === 'pending' && r.user_id !== user?.id && (
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button type="button" className="icon-btn" aria-label="Approve regularisation" onClick={() => act(() => attendanceOpsService.decideRegularisation(r.id, 'approved'), 'Regularisation approved.')}><Check size={13} /></button>
                    <button type="button" className="icon-btn" aria-label="Reject regularisation" onClick={() => act(() => attendanceOpsService.decideRegularisation(r.id, 'rejected'), 'Regularisation rejected.')}><X size={13} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="atlas-card card-body stack">
          <h3><Timer size={15} /> Overtime Requests</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 8 }}>
            <input className="atlas-input" type="date" value={otForm.workDate} onChange={(e) => setOtForm({ ...otForm, workDate: e.target.value })} />
            <input className="atlas-input" type="number" min={15} step={15} value={otForm.minutes} onChange={(e) => setOtForm({ ...otForm, minutes: Number(e.target.value) })} />
          </div>
          <input className="atlas-input" placeholder="Overtime justification" value={otForm.reason} onChange={(e) => setOtForm({ ...otForm, reason: e.target.value })} />
          <button type="button" className="btn btn-primary btn-sm" disabled={!user?.id || !otForm.reason.trim()} onClick={() => act(async () => {
            await attendanceOpsService.submitOvertime({ userId: user!.id, ...otForm });
            setOtForm({ ...otForm, reason: '' });
          }, 'Overtime request submitted.')}><Plus size={13} /> Request Overtime</button>
          <div className="stack">
            {ots.slice(0, 8).map((o) => (
              <div key={o.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{o.work_date} · {o.requested_minutes} mins ({o.multiplier}x)</div>
                  <div className="card-sub">{o.reason}</div>
                </div>
                <span className={`badge ${o.status === 'approved' ? 'badge-success' : o.status === 'rejected' ? 'badge-danger' : 'badge-yellow'}`}>{o.status}</span>
                {isMgr && o.status === 'pending' && o.user_id !== user?.id && (
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button type="button" className="icon-btn" aria-label="Approve OT" onClick={() => act(() => attendanceOpsService.decideOvertime(o.id, 'approved', o.requested_minutes), 'OT approved.')}><Check size={13} /></button>
                    <button type="button" className="icon-btn" aria-label="Reject OT" onClick={() => act(() => attendanceOpsService.decideOvertime(o.id, 'rejected'), 'OT rejected.')}><X size={13} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="atlas-card card-body stack">
        <h3>Configured Shifts ({shifts.length})</h3>
        {isHR && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
            <input className="atlas-input" placeholder="Code (NIGHT)" value={newShift.code} onChange={(e) => setNewShift({ ...newShift, code: e.target.value.toUpperCase() })} />
            <input className="atlas-input" placeholder="Name" value={newShift.name} onChange={(e) => setNewShift({ ...newShift, name: e.target.value })} />
            <input className="atlas-input" type="time" value={newShift.start_time} onChange={(e) => setNewShift({ ...newShift, start_time: e.target.value })} />
            <input className="atlas-input" type="time" value={newShift.end_time} onChange={(e) => setNewShift({ ...newShift, end_time: e.target.value })} />
            <button type="button" className="btn btn-primary btn-sm" disabled={!newShift.code || !newShift.name} onClick={() => act(async () => {
              await attendanceOpsService.saveShift({ ...newShift, shift_type: 'fixed' });
              setNewShift({ code: '', name: '', start_time: '09:30', end_time: '18:30', working_hours: 9, grace_minutes: 15 });
            }, 'Shift saved.')}><Plus size={13} /> Add Shift</button>
          </div>
        )}
        <div className="table-scroll">
          <table className="atlas-table">
            <thead><tr><th>Code</th><th>Name</th><th>Type</th><th>Hours</th><th>Grace</th></tr></thead>
            <tbody>
              {shifts.map((s) => (
                <tr key={s.id}><td>{s.code}</td><td>{s.name}</td><td>{s.shift_type}</td><td>{s.start_time}–{s.end_time} ({s.working_hours}h)</td><td>{s.grace_minutes} min</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
