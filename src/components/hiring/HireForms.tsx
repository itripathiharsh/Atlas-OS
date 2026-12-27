import React, { useEffect, useState } from 'react';
import { AtlasDialog } from '../AtlasDialog';
import { usersService } from '../../services/usersService';
import { hrms2026Service, type JobOpening } from '../../services/hrms2026Service';

interface FormProps { isOpen: boolean; onClose: () => void; onSaved: (message: string) => Promise<void> }

export const Field: React.FC<{ id: string; label: string; children: React.ReactNode }> = ({ id, label, children }) => (
  <div><label className="atlas-label" htmlFor={id}>{label}</label>{children}</div>
);

export function useSubmit(onClose: () => void, onSaved: (m: string) => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async (work: () => Promise<string>) => {
    setBusy(true);
    setErr(null);
    try {
      const message = await work();
      onClose();
      await onSaved(message);
    } catch (e: any) {
      setErr(e?.message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, setErr, submit };
}

const EMPTY_ROLE = { title: '', department: '', location: '', type: 'Full-time', manager: '', pay: '', description: '' };
const TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship'];

/** Adds a job, or changes one that is already there. */
export const RoleDialog: React.FC<FormProps & { departments: string[]; job: JobOpening | null }> = ({ isOpen, onClose, onSaved, departments, job }) => {
  const [f, setF] = useState(EMPTY_ROLE);
  const [staff, setStaff] = useState<Array<{ id: string; name: string; title?: string }>>([]);
  const { busy, err, setErr, submit } = useSubmit(onClose, onSaved);
  useEffect(() => {
    if (!isOpen) return;
    setF(job ? { title: job.title, department: job.department, location: job.location, type: job.type, manager: job.hiring_manager_id || '', pay: job.pay_range || '', description: job.description || '' } : EMPTY_ROLE);
    setErr(null);
    usersService.getStaffDirectory().then(setStaff).catch(() => setErr('Could not load the list of colleagues.'));
  }, [isOpen, job, setErr]);

  return (
    <AtlasDialog isOpen={isOpen} onClose={onClose} title={job ? 'Edit job' : 'Add a job'} subtitle="Everyone who works here can read it" titleId="hire-role-dlg" maxWidth={560}>
      <form className="stack" onSubmit={(e) => {
        e.preventDefault();
        void submit(async () => {
          const input = { title: f.title.trim(), department: f.department.trim(), location: f.location.trim(), type: f.type, description: f.description.trim() || null, pay_range: f.pay.trim() || null, hiring_manager_id: f.manager || null };
          if (job) { await hrms2026Service.updateJobOpening(job.id, input); return `${input.title} was updated.`; }
          await hrms2026Service.createJobOpening(input);
          return `${input.title} is open. Everyone can now see it and refer someone.`;
        });
      }}>
        {err && <div role="alert" className="list-row tone-danger"><span>{err}</span></div>}
        <Field id="role-title" label="Job title"><input id="role-title" className="atlas-input" required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 10 }}>
          <Field id="role-dept" label="Department">
            <input id="role-dept" className="atlas-input" list="role-dept-list" required value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} />
            <datalist id="role-dept-list">{departments.map((d) => <option key={d} value={d} />)}</datalist>
          </Field>
          <Field id="role-loc" label="Location"><input id="role-loc" className="atlas-input" required value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
          <Field id="role-type" label="Type">
            <select id="role-type" className="atlas-select" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              {[...new Set([...TYPES, f.type])].map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <Field id="role-pay" label="Pay range (optional)"><input id="role-pay" className="atlas-input" maxLength={80} placeholder="₹12–16 LPA" value={f.pay} onChange={(e) => setF({ ...f, pay: e.target.value })} /></Field>
        </div>
        <Field id="role-mgr" label="Hiring manager (optional)">
          <select id="role-mgr" className="atlas-select" value={f.manager} onChange={(e) => setF({ ...f, manager: e.target.value })}>
            <option value="">Nobody yet</option>
            {f.manager && !staff.some((p) => p.id === f.manager) && <option value={f.manager}>{job?.hiring_manager || 'Current manager'}</option>}
            {staff.map((p) => <option key={p.id} value={p.id}>{[p.name, p.title].filter(Boolean).join(', ')}</option>)}
          </select>
          <p className="hire-note">They can see and move the candidates of this job, whatever their role is.</p>
        </Field>
        <Field id="role-text" label="What is the work?">
          <textarea id="role-text" className="atlas-textarea" rows={7} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          <p className="hire-note">Start a line with ## for a heading, or with - for a list.</p>
        </Field>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Saving…' : job ? 'Save' : 'Add job'}</button></div>
      </form>
    </AtlasDialog>
  );
};

