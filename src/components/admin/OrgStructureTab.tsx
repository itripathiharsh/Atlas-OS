import React, { useEffect, useState } from 'react';
import { Building2, MapPin, Plus, Briefcase, Layers, Check, AlertCircle, Loader2, GitBranch } from 'lucide-react';
import {
  organisationService,
  Organisation,
  OrgSettings,
  LegalEntity,
  Branch,
  JobGrade,
  Designation,
  Position,
} from '../../services/organisationService';
import { UserManagementItem } from '../../services/usersService';
import { DepartmentRow, TeamRow } from '../../types/database';

interface OrgStructureTabProps {
  departments: DepartmentRow[];
  teams: TeamRow[];
  usersList: UserManagementItem[];
  onRefresh: () => Promise<void>;
}

export const OrgStructureTab: React.FC<OrgStructureTabProps> = ({ departments, teams, usersList, onRefresh }) => {
  const [subTab, setSubTab] = useState<'profile' | 'entities' | 'branches' | 'depts' | 'roles_structure'>('profile');
  const [org, setOrg] = useState<Organisation | null>(null);
  const [settings, setSettings] = useState<OrgSettings | null>(null);
  const [entities, setEntities] = useState<LegalEntity[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [grades, setGrades] = useState<JobGrade[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Quick-add form states
  const [newEntity, setNewEntity] = useState({ name: '', legal_name: '', code: '', cin: '', tan: '', gstin: '', state: 'KA', city: 'Bengaluru', currency: 'INR' });
  const [newBranch, setNewBranch] = useState({ name: '', code: '', legal_entity_id: '', city: '', state: '', timezone: 'Asia/Kolkata', geofence_radius_m: 250 });
  const [newDept, setNewDept] = useState({ name: '', code: '', description: '', lead_id: '', parent_id: '', branch_id: '' });
  const [newTeam, setNewTeam] = useState({ name: '', code: '', department_id: '', lead_id: '' });
  const [newGrade, setNewGrade] = useState({ code: '', name: '', level_rank: 1 });
  const [newDesig, setNewDesig] = useState({ code: '', title: '', job_category: 'Engineering', employment_classification: 'Full-time', grade_id: '' });
  const [newPos, setNewPos] = useState({ code: '', title: '', department_id: '', branch_id: '', designation_id: '' });

  const load = async () => {
    setLoading(true);
    setErr(null);
    try {
      const [o, s, le, br, gr, ds, pos] = await Promise.all([
        organisationService.getCurrentOrganisation(),
        organisationService.getOrgSettings(),
        organisationService.getLegalEntities(),
        organisationService.getBranches(),
        organisationService.getJobGrades(),
        organisationService.getDesignations(),
        organisationService.getPositions(),
      ]);
      setOrg(o);
      setSettings(s);
      setEntities(le);
      setBranches(br);
      setGrades(gr);
      setDesignations(ds);
      setPositions(pos);
    } catch (e: any) {
      setErr(e?.message || 'Failed to load organisation configuration');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const runAction = async (fn: () => Promise<void>, successText: string) => {
    setSaving(true);
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(successText);
      await load();
      await onRefresh();
    } catch (e: any) {
      setErr(e?.message || 'Operation failed');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="atlas-card card-body"><Loader2 size={16} className="animate-spin" /> Loading organisation setup…</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {msg && (
        <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span className="list-row-main">{msg}</span></div>
      )}
      {err && (
        <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span className="list-row-main">{err}</span></div>
      )}

      <div className="seg" role="tablist" aria-label="Organisation setup sections">
        <button type="button" role="tab" aria-selected={subTab === 'profile'} onClick={() => setSubTab('profile')}><Building2 size={13} /> Profile &amp; Settings</button>
        <button type="button" role="tab" aria-selected={subTab === 'entities'} onClick={() => setSubTab('entities')}><Briefcase size={13} /> Legal Entities ({entities.length})</button>
        <button type="button" role="tab" aria-selected={subTab === 'branches'} onClick={() => setSubTab('branches')}><MapPin size={13} /> Branches ({branches.length})</button>
        <button type="button" role="tab" aria-selected={subTab === 'depts'} onClick={() => setSubTab('depts')}><Layers size={13} /> Departments &amp; Teams</button>
        <button type="button" role="tab" aria-selected={subTab === 'roles_structure'} onClick={() => setSubTab('roles_structure')}><GitBranch size={13} /> Grades, Designations &amp; Positions</button>
      </div>

      {subTab === 'profile' && org && settings && (
        <div className="atlas-card card-body" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div><label className="atlas-label">Organisation Name</label><input className="atlas-input" value={org.name} onChange={(e) => setOrg({ ...org, name: e.target.value })} /></div>
          <div><label className="atlas-label">Industry</label><input className="atlas-input" value={org.industry || ''} onChange={(e) => setOrg({ ...org, industry: e.target.value })} /></div>
          <div><label className="atlas-label">Size Band</label><input className="atlas-input" placeholder="e.g. 50-200" value={org.size_band || ''} onChange={(e) => setOrg({ ...org, size_band: e.target.value })} /></div>
          <div><label className="atlas-label">Country (ISO-2)</label><input className="atlas-input" maxLength={2} value={org.country} onChange={(e) => setOrg({ ...org, country: e.target.value.toUpperCase() })} /></div>
          <div><label className="atlas-label">State</label><input className="atlas-input" value={org.state || ''} onChange={(e) => setOrg({ ...org, state: e.target.value })} /></div>
          <div><label className="atlas-label">City</label><input className="atlas-input" value={org.city || ''} onChange={(e) => setOrg({ ...org, city: e.target.value })} /></div>
          <div><label className="atlas-label">Timezone</label><input className="atlas-input" value={org.timezone} onChange={(e) => setOrg({ ...org, timezone: e.target.value })} /></div>
          <div><label className="atlas-label">Currency (ISO-3)</label><input className="atlas-input" maxLength={3} value={org.currency} onChange={(e) => setOrg({ ...org, currency: e.target.value.toUpperCase() })} /></div>
          <div><label className="atlas-label">Contact Email</label><input className="atlas-input" value={org.email || ''} onChange={(e) => setOrg({ ...org, email: e.target.value })} /></div>
          <div><label className="atlas-label">Phone</label><input className="atlas-input" value={org.phone || ''} onChange={(e) => setOrg({ ...org, phone: e.target.value })} /></div>
          <div style={{ gridColumn: '1 / -1' }}><label className="atlas-label">Registered Address</label><input className="atlas-input" value={org.address || ''} onChange={(e) => setOrg({ ...org, address: e.target.value })} /></div>
          <div><label className="atlas-label">FY Start Month (1–12)</label><input className="atlas-input" type="number" min={1} max={12} value={settings.financial_year_start_month} onChange={(e) => setSettings({ ...settings, financial_year_start_month: Number(e.target.value) })} /></div>
          <div><label className="atlas-label">Default Working Hours</label><input className="atlas-input" type="number" step="0.5" value={settings.default_working_hours} onChange={(e) => setSettings({ ...settings, default_working_hours: Number(e.target.value) })} /></div>
          <div><label className="atlas-label">Default Work Start</label><input className="atlas-input" type="time" value={settings.default_work_start} onChange={(e) => setSettings({ ...settings, default_work_start: e.target.value })} /></div>
          <div><label className="atlas-label">Default Work End</label><input className="atlas-input" type="time" value={settings.default_work_end} onChange={(e) => setSettings({ ...settings, default_work_end: e.target.value })} /></div>
          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={saving}
              onClick={() => runAction(async () => {
                await organisationService.updateOrganisation(org.id, {
                  name: org.name, industry: org.industry, size_band: org.size_band,
                  country: org.country, state: org.state, city: org.city,
                  timezone: org.timezone, currency: org.currency, email: org.email,
                  phone: org.phone, address: org.address,
                });
                await organisationService.updateOrgSettings(org.id, {
                  financial_year_start_month: settings.financial_year_start_month,
                  default_working_hours: settings.default_working_hours,
                  default_work_start: settings.default_work_start,
                  default_work_end: settings.default_work_end,
                });
              }, 'Organisation profile and settings saved.')}
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save Profile &amp; Settings
            </button>
          </div>
        </div>
      )}

      {subTab === 'entities' && (
        <div className="atlas-card card-body stack">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
            <input className="atlas-input" placeholder="Short name" value={newEntity.name} onChange={(e) => setNewEntity({ ...newEntity, name: e.target.value })} />
            <input className="atlas-input" placeholder="Registered legal name" value={newEntity.legal_name} onChange={(e) => setNewEntity({ ...newEntity, legal_name: e.target.value })} />
            <input className="atlas-input" placeholder="Code (e.g. IN-HQ)" value={newEntity.code} onChange={(e) => setNewEntity({ ...newEntity, code: e.target.value })} />
            <input className="atlas-input" placeholder="CIN" value={newEntity.cin} onChange={(e) => setNewEntity({ ...newEntity, cin: e.target.value })} />
            <input className="atlas-input" placeholder="TAN" value={newEntity.tan} onChange={(e) => setNewEntity({ ...newEntity, tan: e.target.value })} />
            <input className="atlas-input" placeholder="GSTIN" value={newEntity.gstin} onChange={(e) => setNewEntity({ ...newEntity, gstin: e.target.value })} />
            <button type="button" className="btn btn-primary btn-sm" disabled={saving || !newEntity.name || !newEntity.code} onClick={() => runAction(async () => {
              await organisationService.saveLegalEntity({ ...newEntity, legal_name: newEntity.legal_name || newEntity.name });
              setNewEntity({ name: '', legal_name: '', code: '', cin: '', tan: '', gstin: '', state: 'KA', city: 'Bengaluru', currency: 'INR' });
            }, 'Legal entity created.')}><Plus size={14} /> Add Entity</button>
          </div>
          <div className="table-scroll">
            <table className="atlas-table">
              <thead><tr><th>Code</th><th>Legal Name</th><th>CIN / GSTIN</th><th>Location</th><th>Currency</th><th>Status</th></tr></thead>
              <tbody>
                {entities.map((le) => (
                  <tr key={le.id}>
                    <td className="tabular-nums">{le.code}</td>
                    <td><strong>{le.name}</strong><div className="card-sub">{le.legal_name}</div></td>
                    <td>{le.cin || '—'} · {le.gstin || '—'}</td>
                    <td>{[le.city, le.state, le.country].filter(Boolean).join(', ')}</td>
                    <td>{le.currency}</td>
                    <td><span className={`badge ${le.active ? 'badge-success' : 'badge-outline'}`}>{le.active ? 'Active' : 'Inactive'}</span></td>
                  </tr>
                ))}
                {entities.length === 0 && <tr><td colSpan={6} className="empty-state">No legal entities configured yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'branches' && (
        <div className="atlas-card card-body stack">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
            <input className="atlas-input" placeholder="Branch name" value={newBranch.name} onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })} />
            <input className="atlas-input" placeholder="Code (e.g. BLR-01)" value={newBranch.code} onChange={(e) => setNewBranch({ ...newBranch, code: e.target.value })} />
            <select className="atlas-select" value={newBranch.legal_entity_id} onChange={(e) => setNewBranch({ ...newBranch, legal_entity_id: e.target.value })}>
              <option value="">Any entity</option>
              {entities.map((le) => <option key={le.id} value={le.id}>{le.name}</option>)}
            </select>
            <input className="atlas-input" placeholder="City" value={newBranch.city} onChange={(e) => setNewBranch({ ...newBranch, city: e.target.value })} />
            <input className="atlas-input" placeholder="State (e.g. KA)" value={newBranch.state} onChange={(e) => setNewBranch({ ...newBranch, state: e.target.value })} />
            <input className="atlas-input" placeholder="Timezone" value={newBranch.timezone} onChange={(e) => setNewBranch({ ...newBranch, timezone: e.target.value })} />
            <button type="button" className="btn btn-primary btn-sm" disabled={saving || !newBranch.name || !newBranch.code} onClick={() => runAction(async () => {
              await organisationService.saveBranch({ ...newBranch, legal_entity_id: newBranch.legal_entity_id || null });
              setNewBranch({ name: '', code: '', legal_entity_id: '', city: '', state: '', timezone: 'Asia/Kolkata', geofence_radius_m: 250 });
            }, 'Branch created.')}><Plus size={14} /> Add Branch</button>
          </div>
          <div className="table-scroll">
            <table className="atlas-table">
              <thead><tr><th>Code</th><th>Name</th><th>Location</th><th>Timezone</th><th>Geofence</th><th>Action</th></tr></thead>
              <tbody>
                {branches.map((b) => (
                  <tr key={b.id}>
                    <td className="tabular-nums">{b.code}</td>
                    <td><strong>{b.name}</strong></td>
                    <td>{[b.city, b.state, b.country].filter(Boolean).join(', ')}</td>
                    <td>{b.timezone}</td>
                    <td>{b.geofence_radius_m ?? 250} m</td>
                    <td>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => runAction(async () => {
                        await organisationService.saveBranch({ ...b, active: !b.active });
                      }, b.active ? 'Branch deactivated.' : 'Branch reactivated.')}>{b.active ? 'Deactivate' : 'Activate'}</button>
                    </td>
                  </tr>
                ))}
                {branches.length === 0 && <tr><td colSpan={6} className="empty-state">No branches yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'depts' && (
        <div className="panel-grid-2">
          <div className="atlas-card card-body stack">
            <h3>Departments ({departments.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input className="atlas-input" placeholder="Department name" value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} />
              <select className="atlas-select" value={newDept.lead_id} onChange={(e) => setNewDept({ ...newDept, lead_id: e.target.value })}>
                <option value="">Department Head (optional)</option>
                {usersList.filter((u) => u.account_status === 'active').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <select className="atlas-select" value={newDept.parent_id} onChange={(e) => setNewDept({ ...newDept, parent_id: e.target.value })}>
                <option value="">Parent Department (top-level)</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <button type="button" className="btn btn-primary btn-sm" disabled={saving || !newDept.name} onClick={() => runAction(async () => {
                await organisationService.saveDepartment({
                  name: newDept.name, code: newDept.code || null, description: newDept.description || null,
                  lead_id: newDept.lead_id || null, parent_id: newDept.parent_id || null, branch_id: newDept.branch_id || null,
                });
                setNewDept({ name: '', code: '', description: '', lead_id: '', parent_id: '', branch_id: '' });
              }, 'Department created.')}><Plus size={14} /> Add Department</button>
            </div>
            <div className="stack">{departments.map((d) => (
              <div key={d.id} className="list-row"><div className="list-row-main"><div className="list-row-title">{d.name}</div><div className="card-sub">Head: {usersList.find((u) => u.id === d.lead_id)?.name || 'Unassigned'}</div></div></div>
            ))}</div>
          </div>

          <div className="atlas-card card-body stack">
            <h3>Teams ({teams.length})</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <select className="atlas-select" value={newTeam.department_id} onChange={(e) => setNewTeam({ ...newTeam, department_id: e.target.value })}>
                <option value="">Select department</option>
                {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input className="atlas-input" placeholder="Team name" value={newTeam.name} onChange={(e) => setNewTeam({ ...newTeam, name: e.target.value })} />
              <select className="atlas-select" value={newTeam.lead_id} onChange={(e) => setNewTeam({ ...newTeam, lead_id: e.target.value })}>
                <option value="">Team Lead (optional)</option>
                {usersList.filter((u) => u.account_status === 'active').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <button type="button" className="btn btn-primary btn-sm" disabled={saving || !newTeam.name || !newTeam.department_id} onClick={() => runAction(async () => {
                await organisationService.saveTeam({ department_id: newTeam.department_id, name: newTeam.name, code: newTeam.code || null, lead_id: newTeam.lead_id || null });
                setNewTeam({ name: '', code: '', department_id: '', lead_id: '' });
              }, 'Team created.')}><Plus size={14} /> Add Team</button>
            </div>
            <div className="stack">{teams.map((t) => (
              <div key={t.id} className="list-row"><div className="list-row-main"><div className="list-row-title">{t.name}</div><div className="card-sub">{departments.find((d) => d.id === t.department_id)?.name || '—'} · Lead: {usersList.find((u) => u.id === t.lead_id)?.name || 'Unassigned'}</div></div></div>
            ))}</div>
          </div>
        </div>
      )}

      {subTab === 'roles_structure' && (
        <div className="panel-grid-3">
          <div className="atlas-card card-body stack">
            <h3>Job Grades ({grades.length})</h3>
            <input className="atlas-input" placeholder="Code (L3)" value={newGrade.code} onChange={(e) => setNewGrade({ ...newGrade, code: e.target.value })} />
            <input className="atlas-input" placeholder="Name (Engineer)" value={newGrade.name} onChange={(e) => setNewGrade({ ...newGrade, name: e.target.value })} />
            <input className="atlas-input" type="number" min={1} value={newGrade.level_rank} onChange={(e) => setNewGrade({ ...newGrade, level_rank: Number(e.target.value) })} />
            <button type="button" className="btn btn-primary btn-sm" disabled={saving || !newGrade.code || !newGrade.name} onClick={() => runAction(async () => {
              await organisationService.saveJobGrade(newGrade);
              setNewGrade({ code: '', name: '', level_rank: 1 });
            }, 'Job grade added.')}><Plus size={14} /> Add Grade</button>
            {grades.map((g) => <div key={g.id} className="list-row"><div className="list-row-main">{g.code} — {g.name} (Rank {g.level_rank})</div></div>)}
          </div>

          <div className="atlas-card card-body stack">
            <h3>Designations ({designations.length})</h3>
            <input className="atlas-input" placeholder="Code (SWE-2)" value={newDesig.code} onChange={(e) => setNewDesig({ ...newDesig, code: e.target.value })} />
            <input className="atlas-input" placeholder="Title" value={newDesig.title} onChange={(e) => setNewDesig({ ...newDesig, title: e.target.value })} />
            <select className="atlas-select" value={newDesig.grade_id} onChange={(e) => setNewDesig({ ...newDesig, grade_id: e.target.value })}>
              <option value="">Grade (optional)</option>
              {grades.map((g) => <option key={g.id} value={g.id}>{g.code} — {g.name}</option>)}
            </select>
            <button type="button" className="btn btn-primary btn-sm" disabled={saving || !newDesig.code || !newDesig.title} onClick={() => runAction(async () => {
              await organisationService.saveDesignation({ ...newDesig, grade_id: newDesig.grade_id || null });
              setNewDesig({ code: '', title: '', job_category: 'Engineering', employment_classification: 'Full-time', grade_id: '' });
            }, 'Designation added.')}><Plus size={14} /> Add Designation</button>
            {designations.map((d) => <div key={d.id} className="list-row"><div className="list-row-main">{d.code} — {d.title}</div></div>)}
          </div>

          <div className="atlas-card card-body stack">
            <h3>Positions &amp; Vacancies ({positions.length})</h3>
            <input className="atlas-input" placeholder="Position Code" value={newPos.code} onChange={(e) => setNewPos({ ...newPos, code: e.target.value })} />
            <input className="atlas-input" placeholder="Position Title" value={newPos.title} onChange={(e) => setNewPos({ ...newPos, title: e.target.value })} />
            <select className="atlas-select" value={newPos.department_id} onChange={(e) => setNewPos({ ...newPos, department_id: e.target.value })}>
              <option value="">Department</option>
              {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <button type="button" className="btn btn-primary btn-sm" disabled={saving || !newPos.code || !newPos.title} onClick={() => runAction(async () => {
              await organisationService.savePosition({
                code: newPos.code, title: newPos.title,
                department_id: newPos.department_id || null,
                branch_id: newPos.branch_id || null,
                designation_id: newPos.designation_id || null,
              });
              setNewPos({ code: '', title: '', department_id: '', branch_id: '', designation_id: '' });
            }, 'Position created.')}><Plus size={14} /> Add Position</button>
            {positions.map((p) => (
              <div key={p.id} className="list-row"><div className="list-row-main">{p.code} — {p.title}</div><span className="badge badge-outline">{p.status}</span></div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
