import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import type { Partner, Person, Project } from '../data/atlasData';
import { useAuth } from '../context/AuthContext';
import { PARTNER_STAGES, type PartnerStage } from '../lib/partners';
import { ROUTE_ROLES } from '../services/accessControlService';
import { partnershipsService } from '../services/partnershipsService';
import { projectsService } from '../services/projectsService';
import { usersService } from '../services/usersService';
import { AtlasDialog } from './AtlasDialog';

const KINDS = ['Accounts and tax', 'Cloud hosting', 'Consulting', 'Data and analytics', 'Health insurance', 'Office and facilities', 'Research and AI', 'Sales channel', 'Security audits', 'Software'];

interface PartnershipFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Changes this partner. Without it, a new one is added. */
  partner?: Partner;
}

const start = (p?: Partner, me = '') => ({
  name: p?.name || '', domain: p?.domain || '', website: p?.website || '', stage: (p?.stage || 'Prospect') as PartnerStage, priority: p?.partnershipPriority || '',
  size: p?.professionalsCount == null ? '' : String(p.professionalsCount), scope: p?.scope || '', ownerId: p?.ownerId || me, next: p?.nextAction || '', nextDate: p?.nextActionDate || '', projectId: p?.connectedProjectId || '',
});

export const PartnershipFormModal: React.FC<PartnershipFormModalProps> = ({ isOpen, onClose, onSaved, partner }) => {
  const { user } = useAuth();
  const [f, setF] = useState(() => start(partner, user?.id));
  const [people, setPeople] = useState<Person[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (!isOpen) return;
    setF(start(partner, user?.id));
    setError(null);
    usersService.getStaffDirectory().then(setPeople).catch(() => setPeople([]));
    projectsService.getActiveProjects().then(setProjects).catch(() => setProjects([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, partner?.id]);

  // Someone who cannot open this page cannot look after a partner. Whoever does so today stays in the list.
  const owners = people.filter((p) => (ROUTE_ROLES.partnerships as readonly string[]).includes(p.role || '') || p.id === f.ownerId).sort((a, b) => a.name.localeCompare(b.name));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const values = {
      name: f.name, domain: f.domain, website: f.website, partnershipPriority: f.priority, professionalsCount: f.size.trim() ? Number(f.size) : null,
      scope: f.scope, ownerId: f.ownerId, nextAction: f.next, nextActionDate: f.next.trim() ? f.nextDate : '', connectedProjectId: f.projectId,
    };
    try {
      if (partner) await partnershipsService.updatePartner(partner.id, values);
      else {
        const res = await partnershipsService.createPartner({ ...values, stage: f.stage });
        if (res.error) throw new Error(res.error);
      }
      onSaved();
    } catch (err) {
      setError((err as Error)?.message || 'The partner was not saved. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AtlasDialog isOpen={isOpen} onClose={() => { if (!busy) onClose(); }} title={partner ? `Edit ${partner.name}` : 'New partner'} subtitle={partner ? undefined : 'A vendor, CA firm, insurer or channel partner'} maxWidth={560} titleId="partner-form">
      <form onSubmit={save} className="stack" style={{ gap: 14 }}>
        {error && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span className="list-row-main">{error}</span></div>}
        <label className="atlas-field"><span className="atlas-label">Company name</span><input className="atlas-input" required autoFocus maxLength={160} value={f.name} onChange={set('name')} placeholder="Sahyadri Cloud Pvt. Ltd." /></label>
        <div className="form-grid">
          <label className="atlas-field"><span className="atlas-label">What they do</span><input className="atlas-input" required maxLength={120} list="partner-kinds" value={f.domain} onChange={set('domain')} placeholder="Cloud hosting" /><datalist id="partner-kinds">{KINDS.map((k) => <option key={k} value={k} />)}</datalist></label>
          <label className="atlas-field"><span className="atlas-label">Website</span><input className="atlas-input" type="url" value={f.website} onChange={set('website')} placeholder="https://example.in" /></label>
        </div>
        <label className="atlas-field"><span className="atlas-label">What you do together</span><textarea className="atlas-input" rows={2} maxLength={1000} value={f.scope} onChange={set('scope')} placeholder="Hosting in Mumbai and Hyderabad" /></label>
        <div className="form-grid">
          {!partner && <label className="atlas-field"><span className="atlas-label">Stage</span><select className="atlas-select" value={f.stage} onChange={set('stage')}>{PARTNER_STAGES.filter((s) => s.id !== 'Ended').map((s) => <option key={s.id} value={s.id}>{s.id}</option>)}</select></label>}
          <label className="atlas-field"><span className="atlas-label">Who looks after them</span><select className="atlas-select" value={f.ownerId} onChange={set('ownerId')}>{!owners.some((p) => p.id === f.ownerId) && <option value={f.ownerId}>{partner?.ownerName || user?.name || 'You'}</option>}{owners.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === user?.id ? ' (you)' : ''}</option>)}</select></label>
          <label className="atlas-field"><span className="atlas-label">Priority</span><select className="atlas-select" value={f.priority} onChange={set('priority')}><option value="">Not set</option>{['High', 'Medium', 'Low'].map((p) => <option key={p}>{p}</option>)}</select></label>
        </div>
        <div className="form-grid">
          <label className="atlas-field"><span className="atlas-label">Next step</span><input className="atlas-input" maxLength={300} value={f.next} onChange={set('next')} placeholder="Send the revised price" /></label>
          <label className="atlas-field"><span className="atlas-label">By when</span><input className="atlas-input" type="date" disabled={!f.next.trim()} value={f.nextDate} onChange={set('nextDate')} /></label>
        </div>
        <div className="form-grid">
          <label className="atlas-field"><span className="atlas-label">Project</span><select className="atlas-select" value={f.projectId} onChange={set('projectId')}><option value="">None</option>{f.projectId && !projects.some((p) => p.id === f.projectId) && <option value={f.projectId}>A project you cannot open</option>}{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="atlas-field"><span className="atlas-label">People at the company</span><input className="atlas-input" type="number" min={0} step={1} value={f.size} onChange={set('size')} placeholder="50" /></label>
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !f.name.trim()}>{busy && <Loader2 size={14} className="animate-spin" />}{partner ? 'Save' : 'Add partner'}</button>
        </div>
      </form>
    </AtlasDialog>
  );
};
