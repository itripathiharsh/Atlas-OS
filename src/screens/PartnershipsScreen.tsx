import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, Columns3, ExternalLink, FolderKanban, Handshake, Pencil, Plus, RotateCcw, Search, Table2, Trash2, Users, Wrench } from 'lucide-react';
import type { Partner } from '../data/atlasData';
import { partnershipsService, type PartnerContactItem } from '../services/partnershipsService';
import { PartnershipFormModal } from '../components/PartnershipFormModal';
import { AtlasDialog } from '../components/AtlasDialog';
import { UserAvatar } from '../components/UserAvatar';
import { LeadwisePanel } from '../components/extensions/LeadwisePanel';
import { NextStep, PartnerBoard, PartnerTable } from '../components/partners/PartnerBoard';
import { PartnerRequirements } from '../components/partners/PartnerRequirements';
import { PartnerComments } from '../components/partners/PartnerComments';
import { ProjectEmpty, ProjectError, ProjectLoading, ProjectPanel } from './projects/ProjectPanel';
import { usePageLabel } from '../lib/pageLabel';
import { useAuth } from '../context/AuthContext';
import { filterPartners, nextStepLate, openRequirements, PARTNER_STAGES, type PartnerFilter, type PartnerStage } from '../lib/partners';

interface PartnershipsScreenProps {
  partnerId?: string;
  navigate: (path: string) => void;
}

const messageOf = (e: unknown, instead: string) => (e as Error)?.message || instead;

/** Asks why it is over before a partner moves to Ended. The reason may stay empty. */
const EndDialog: React.FC<{ partner: Partner | null; onClose: () => void; onEnd: (p: Partner, why: string) => void }> = ({ partner, onClose, onEnd }) => {
  const [why, setWhy] = useState('');
  const open = partner ? openRequirements(partner).length : 0;
  return (
    <AtlasDialog isOpen={Boolean(partner)} onClose={onClose} title={`End the partnership with ${partner?.name || ''}?`} subtitle="Nothing is deleted. You can start it again later." maxWidth={460} titleId="end-partner">
      <form className="stack" style={{ gap: 14 }} onSubmit={(e) => { e.preventDefault(); if (partner) onEnd(partner, why); }}>
        {open > 0 && <p className="project-note">{open} requirement{open === 1 ? ' is' : 's are'} still open.</p>}
        <label className="atlas-field"><span className="atlas-label">Why, if you want to note it</span><input className="atlas-input" autoFocus maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Chose another vendor on price" /></label>
        <div className="form-actions"><button type="button" className="btn btn-outline" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary">Move to Ended</button></div>
      </form>
    </AtlasDialog>
  );
};

/* ---------- One partner ---------- */

const Contacts: React.FC<{ partnerId: string }> = ({ partnerId }) => {
  const [list, setList] = useState<PartnerContactItem[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [form, setForm] = useState<{ name: string; role: string; email: string; phone: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setList(await partnershipsService.getContacts(partnerId)); } catch (e) { setList([]); setProblem(messageOf(e, 'The contacts did not load.')); }
  }, [partnerId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  const run = async (work: Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try { await work; await load(); setForm(null); } catch (e) { setProblem(messageOf(e, 'That was not saved. Please try again.')); } finally { setBusy(false); }
  };
  return (
    <ProjectPanel title="People to call" action={!form ? <button type="button" className="btn btn-outline btn-sm" onClick={() => setForm({ name: '', role: '', email: '', phone: '' })}><Plus size={13} /> Add</button> : undefined}>
      <ProjectError message={problem} />
      {form && (
        <form className="project-form" onSubmit={(e) => { e.preventDefault(); void run(partnershipsService.addContact(partnerId, form)); }}>
          <input className="atlas-input" required autoFocus aria-label="Name" placeholder="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input className="atlas-input" aria-label="Their job" placeholder="Their job" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
          <input className="atlas-input" required type="email" aria-label="Email" placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <input className="atlas-input" type="tel" aria-label="Phone" placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <div className="form-actions"><button type="button" className="btn btn-outline btn-sm" onClick={() => setForm(null)}>Cancel</button><button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Add</button></div>
        </form>
      )}
      {list === null ? <ProjectLoading /> : list.length === 0 && !form ? <p className="project-note">Nobody added yet.</p> : (
        <ul className="pt-people">
          {list.map((c) => (
            <li key={c.id}>
              <UserAvatar name={c.name} size={32} />
              <div><strong>{c.name}</strong><small>{c.role}</small><a href={`mailto:${c.email}`}>{c.email}</a>{c.phone && <a href={`tel:${c.phone.replace(/[^+\d]/g, '')}`}>{c.phone}</a>}</div>
              <button type="button" className="icon-btn" aria-label={`Remove ${c.name}`} disabled={busy} onClick={() => { if (window.confirm(`Remove ${c.name}?`)) void run(partnershipsService.removeContact(c.id)); }}><Trash2 size={13} /></button>
            </li>
          ))}
        </ul>
      )}
    </ProjectPanel>
  );
};

const PartnerPage: React.FC<{ partner: Partner; navigate: (path: string) => void; onMove: (p: Partner, to: PartnerStage) => void; reload: () => Promise<void>; problem: string | null }> = ({ partner: p, navigate, onMove, reload, problem }) => {
  const [editing, setEditing] = useState(false);
  const steps = PARTNER_STAGES.filter((s) => s.id !== 'Ended');
  const at = steps.findIndex((s) => s.id === p.stage);
  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 18 }}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <button type="button" className="project-back" onClick={() => navigate('/partnerships')}><ArrowLeft size={14} /> All partners</button>
            <h1 className="hero-title" style={{ marginTop: 0, overflowWrap: 'anywhere' }}>{p.name}</h1>
            {p.scope && <p className="hero-subtitle">{p.scope}</p>}
            <div className="project-hero-meta">
              {p.domain && <span><Handshake size={14} /> {p.domain}</span>}
              <span><UserAvatar name={p.ownerName} size={20} /> {p.ownerName || 'Nobody'} looks after them</span>
              {p.partnershipPriority && <span>{p.partnershipPriority} priority</span>}
            </div>
          </div>
          <button type="button" className="btn btn-outline" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>
        </div>
      </section>
      <div className="page-container stack" style={{ gap: 16 }}>
        <ProjectError message={problem} />
        <section className="atlas-card project-panel" aria-label="Stage">
          {p.stage === 'Ended' ? (
            <ProjectEmpty icon={<Handshake size={16} />} title="This partnership has ended" action={<button type="button" className="btn btn-outline btn-sm" onClick={() => onMove(p, 'Talking')}><RotateCcw size={13} /> Start again</button>}>{p.endedReason || 'No reason was written.'}</ProjectEmpty>
          ) : (
            <div className="pt-steps">
              {steps.map((s, i) => (
                <button key={s.id} type="button" className={i < at ? 'is-past' : i === at ? 'is-now' : ''} aria-current={i === at ? 'step' : undefined} title={i === at ? 'It is here now' : `Move to ${s.id}`} onClick={() => { if (i !== at) onMove(p, s.id); }}>
                  <i>{i < at ? <CheckCircle2 size={14} /> : i + 1}</i><span><strong>{s.id}</strong><small>{s.means}</small></span>
                </button>
              ))}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onMove(p, 'Ended')}>End it</button>
            </div>
          )}
        </section>
        <div className="pj-split">
          <div className="stack" style={{ gap: 16 }}>
            <PartnerRequirements partner={p} onChanged={reload} />
            <PartnerComments partner={p} onChanged={reload} />
          </div>
          <div className="stack" style={{ gap: 16 }}>
            {p.stage !== 'Ended' && (
              <ProjectPanel title="Next step" action={<button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>{p.nextAction ? 'Change' : 'Set one'}</button>}>
                <NextStep p={p} />
              </ProjectPanel>
            )}
            <Contacts partnerId={p.id} />
            {(p.website || p.professionalsCount !== null || p.connectedProjectId) && (
              <ProjectPanel title="Details">
                <ul className="pt-facts">
                  {p.website && <li><ExternalLink size={14} /><a href={p.website} target="_blank" rel="noopener noreferrer">{p.website.replace(/^https?:\/\//i, '').replace(/\/$/, '')}</a></li>}
                  {p.professionalsCount !== null && <li><Users size={14} />{p.professionalsCount.toLocaleString('en-IN')} {p.professionalsCount === 1 ? 'person' : 'people'} work there</li>}
                  {p.connectedProjectId && <li><FolderKanban size={14} /><button type="button" className="project-link" onClick={() => navigate(`/project/${p.connectedProjectId}`)}>Open the project</button></li>}
                </ul>
              </ProjectPanel>
            )}
          </div>
        </div>
      </div>
      <PartnershipFormModal isOpen={editing} partner={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void reload(); }} />
    </div>
  );
};

/* ---------- All partners ---------- */

export const PartnershipsScreen: React.FC<PartnershipsScreenProps> = ({ partnerId, navigate }) => {
  const { user } = useAuth();
  const [partners, setPartners] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PartnerFilter>('all');
  const [asTable, setAsTable] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [ending, setEnding] = useState<Partner | null>(null);

  const load = useCallback(async () => {
    try {
      if (partnerId) { const one = await partnershipsService.getPartnerById(partnerId); setPartners(one ? [one] : []); } else setPartners(await partnershipsService.getPartners());
      setFailed(null);
    } catch (e) {
      setFailed(messageOf(e, 'The partners did not load.'));
    } finally {
      setLoading(false);
    }
  }, [partnerId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setLoading(true); setPartners([]); setProblem(null); void load(); }, [load]);

  const moveNow = async (p: Partner, to: PartnerStage, why?: string) => {
    setEnding(null);
    setProblem(null);
    // Shown at once. The reload brings the real state back if it was refused.
    setPartners((all) => all.map((x) => (x.id === p.id ? { ...x, stage: to, endedReason: to === 'Ended' ? why || '' : '' } : x)));
    try { await partnershipsService.updateStage(p.id, to, why); } catch (e) { setProblem(messageOf(e, `${p.name} was not moved. Please try again.`)); }
    await load();
  };
  const move = (p: Partner, to: PartnerStage) => { if (to === p.stage) return; if (to === 'Ended') setEnding(p); else void moveNow(p, to); };

  const one = partnerId ? partners.find((p) => p.id === partnerId) : undefined;
  usePageLabel(one?.name);
  const ended = partners.filter((p) => p.stage === 'Ended').length;
  const live = partners.filter((p) => p.stage !== 'Ended');
  const list = useMemo(() => filterPartners(partners, filter, search, user?.id), [partners, filter, search, user?.id]);
  const shown = showEnded ? list : list.filter((p) => p.stage !== 'Ended');
  const asks = live.reduce((n, p) => n + openRequirements(p).length, 0);
  const late = live.filter((p) => nextStepLate(p)).length;
  const endDialog = <EndDialog key={ending?.id} partner={ending} onClose={() => setEnding(null)} onEnd={(p, why) => void moveNow(p, 'Ended', why)} />;

  if (partnerId) {
    if (one) return <><PartnerPage partner={one} navigate={navigate} onMove={move} reload={load} problem={problem || failed} />{endDialog}</>;
    return (
      <div className="page-container">
        {loading ? <ProjectLoading /> : failed ? <ProjectError message={failed} onRetry={() => void load()} />
          : <ProjectEmpty icon={<Handshake size={16} />} title="This partner was not found" action={<button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/partnerships')}>All partners</button>}>It may have been removed, or you may not have access to it.</ProjectEmpty>}
      </div>
    );
  }

  const stats = [
    { icon: Handshake, label: 'Working together', n: partners.filter((p) => p.stage === 'Active').length, note: `of ${live.length} partners` },
    { icon: ArrowRight, label: 'Being discussed', n: live.filter((p) => p.stage !== 'Active').length, note: 'not signed yet' },
    { icon: Wrench, label: 'Open requirements', n: asks, note: asks ? 'asked for or agreed' : 'nothing waiting' },
    { icon: late ? AlertTriangle : CalendarDays, label: 'Late next steps', n: late, note: late ? 'past their date' : 'all in time' },
  ];
  return (
    <div>
      <section className="hero-band">
        <div className="ins-hero">
          <div>
            <span className="badge badge-yellow">Partnerships</span>
            <h1 className="hero-title">Partner <em>pipeline</em></h1>
            <p className="hero-subtitle">Vendors, CA firms, insurers and channel partners: where each one stands, what is needed, and what comes next.</p>
            <div className="ins-actions"><button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={15} /> New partner</button></div>
          </div>
          <div className="hero-stats">
            {stats.map(({ icon: Icon, label, n, note }) => <div key={label} className="hero-stat"><div className="hero-stat-label"><Icon size={12} /> {label}</div><div className="hero-stat-value">{loading ? '–' : n}</div><div className="hero-stat-meta">{note}</div></div>)}
          </div>
        </div>
      </section>

      <div className="page-container stack" style={{ gap: 16 }}>
        <ProjectError message={problem} />
        <div className="chart-filters pt-tools">
          <div className="pj-find"><Search size={14} /><input className="atlas-input" type="search" aria-label="Find a partner" placeholder="Find a partner or requirement" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <select className="atlas-input" aria-label="Which partners" value={filter} onChange={(e) => setFilter(e.target.value as PartnerFilter)}>
            <option value="all">All partners</option><option value="mine">The ones I look after</option><option value="requirements">With open requirements</option>
          </select>
          {ended > 0 && <button type="button" className="btn btn-ghost btn-sm" aria-pressed={showEnded} onClick={() => setShowEnded(!showEnded)}>{showEnded ? 'Hide ended' : `Show ${ended} ended`}</button>}
          <div className="seg" role="group" aria-label="Show as">
            <button type="button" aria-pressed={!asTable} onClick={() => setAsTable(false)}><Columns3 size={13} /> Board</button>
            <button type="button" aria-pressed={asTable} onClick={() => setAsTable(true)}><Table2 size={13} /> Table</button>
          </div>
        </div>
        {failed ? <ProjectError message={failed} onRetry={() => { setLoading(true); void load(); }} /> : loading ? <ProjectLoading />
          : partners.length === 0 ? <ProjectEmpty icon={<Handshake size={16} />} title="No partners yet" action={<button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}><Plus size={14} /> New partner</button>}>Add a vendor, CA firm or insurer to follow them from the first call to the signed deal.</ProjectEmpty>
            : shown.length === 0 && (search || filter !== 'all' || asTable) ? <ProjectEmpty icon={<Search size={16} />} title="No partner matches" action={<button type="button" className="btn btn-outline btn-sm" onClick={() => { setSearch(''); setFilter('all'); if (ended) setShowEnded(true); }}>Show all</button>} />
              : asTable ? <PartnerTable partners={shown} onMove={move} navigate={navigate} /> : <PartnerBoard partners={shown} onMove={move} navigate={navigate} showEnded={showEnded && ended > 0} />}
        <LeadwisePanel navigate={navigate} canManage={user?.role === 'super_admin' || user?.role === 'admin'} />
      </div>
      <PartnershipFormModal isOpen={adding} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); void load(); }} />
      {endDialog}
    </div>
  );
};
