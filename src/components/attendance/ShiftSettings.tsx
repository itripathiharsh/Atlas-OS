import React, { useEffect, useState } from 'react';
import { AlertCircle, Plus } from 'lucide-react';
import { attendanceOpsService, ShiftItem } from '../../services/attendanceOpsService';
import { AtlasDialog } from '../AtlasDialog';
import { hoursText, toMinutes } from '../../lib/attendance';

const empty = { code: '', name: '', start_time: '09:30', end_time: '18:30', grace_minutes: 15 };

/** HR only: the shifts people can be put on. */
export const ShiftSettings: React.FC = () => {
  const [shifts, setShifts] = useState<ShiftItem[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = () => attendanceOpsService.getShifts().then(setShifts).catch((e) => setErr(e?.message || 'Could not load the shifts.'));
  useEffect(() => { void load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const mins = toMinutes(form.end_time) - toMinutes(form.start_time);
      await attendanceOpsService.saveShift({ ...form, shift_type: mins <= 0 ? 'night' : 'fixed', crosses_midnight: mins <= 0, working_hours: Math.round(((mins <= 0 ? mins + 1440 : mins) / 60) * 10) / 10 });
      setForm(empty);
      setOpen(false);
      await load();
    } catch (ex: any) {
      setErr(ex?.code === '23505' ? 'That short code is already used.' : ex?.message || 'The shift was not saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="atlas-card">
      <div className="card-header">
        <div><h2>Shifts</h2><p className="card-sub">Everyone works the General shift (GEN) unless they are given another one.</p></div>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { setErr(null); setOpen(true); }}><Plus size={13} /> Add shift</button>
      </div>
      <div className="table-scroll">
        <table className="atlas-table">
          <thead><tr><th scope="col">Shift</th><th scope="col">Hours</th><th scope="col">Length</th><th scope="col">Counted late after</th></tr></thead>
          <tbody>
            {shifts.map((s) => (
              <tr key={s.id}><td><strong>{s.name}</strong><div className="card-sub">{s.code}</div></td><td className="tabular-nums">{s.start_time.slice(0, 5)} to {s.end_time.slice(0, 5)}</td><td>{hoursText(Number(s.working_hours))}</td><td>{s.grace_minutes} minutes</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <AtlasDialog isOpen={open} onClose={() => setOpen(false)} title="Add a shift" maxWidth={460} titleId="shift-dialog">
        <form onSubmit={save} className="stack" style={{ gap: 14 }}>
          {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}
          <div className="form-grid">
            <label className="atlas-field"><span className="atlas-label">Name</span><input className="atlas-input" required placeholder="Night support" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">Short code</span><input className="atlas-input" required maxLength={10} placeholder="NIGHT" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></label>
            <label className="atlas-field"><span className="atlas-label">Starts</span><input className="atlas-input" type="time" required value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">Ends</span><input className="atlas-input" type="time" required value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} /></label>
          </div>
          <label className="atlas-field"><span className="atlas-label">Minutes allowed before it counts as late</span><input className="atlas-input" type="number" min={0} max={120} required value={form.grace_minutes} onChange={(e) => setForm({ ...form, grace_minutes: Number(e.target.value) })} /></label>
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Save shift</button>
          </div>
        </form>
      </AtlasDialog>
    </div>
  );
};
