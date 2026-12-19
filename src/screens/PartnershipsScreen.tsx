import React, { useState, useEffect } from 'react';
import {
  Plus, Users, Inbox, Loader2,
  AlertCircle, ArrowLeft, Search, Trash2, ExternalLink, Globe
} from 'lucide-react';
import { Partner } from '../data/atlasData';
import {
  partnershipsService,
  PartnerContactItem
} from '../services/partnershipsService';
import { PartnershipFormModal } from '../components/PartnershipFormModal';
import { LeadwisePanel } from '../components/extensions/LeadwisePanel';
import { useAuth } from '../context/AuthContext';
import { CountUp } from '../components/motion';

interface PartnershipsScreenProps {
  partnerId?: string;
  subView?: 'pipeline' | 'contracts' | 'contacts';
  navigate: (path: string) => void;
  openCreate: () => void;
}

const ALL_STAGES = ['Prospect', 'Contacted', 'Conversation', 'Meeting', 'Proposal', 'Negotiation', 'Active', 'Closed', 'Declined'] as const;

/** Renders partnership_priority only when a real value exists. */
const PriorityPill: React.FC<{ priority: string }> = ({ priority }) => {
  if (!priority) return null;
  const cls = priority.toLowerCase() === 'high' ? 'priority-high' : priority.toLowerCase() === 'medium' ? 'priority-medium' : 'priority-low';
  return (
    <span className={`priority-pill ${cls}`}>
      <span className="priority-dot" />
      <span>{priority}</span>
    </span>
  );
};

export const PartnershipsScreen: React.FC<PartnershipsScreenProps> = ({
  partnerId,
  navigate,
  openCreate
}) => {
  const { user } = useAuth();
  const canManageAddOns = user?.role === 'super_admin' || user?.role === 'admin';
  const [partnersList, setPartnersList] = useState<Partner[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Detail view state
  const [detailPartner, setDetailPartner] = useState<Partner | null>(null);
  const [contacts, setContacts] = useState<PartnerContactItem[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [newContactName, setNewContactName] = useState('');
  const [newContactRole, setNewContactRole] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [addingContact, setAddingContact] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const loadPartners = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await partnershipsService.getPartners();
      setPartnersList(list || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load partnerships');
    } finally {
      setLoading(false);
    }
  };

  const loadDetail = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const p = await partnershipsService.getPartnerById(id);
      if (!p) { setDetailPartner(null); setError('Partner not found or not accessible'); return; }
      setDetailPartner(p);
      setContactsLoading(true);
      const c = await partnershipsService.getContacts(id);
      setContacts(c || []);
      setContactsLoading(false);
    } catch (e: any) {
      setError(e?.message || 'Failed to load partner details');
      setDetailPartner(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (partnerId) { loadDetail(partnerId); }
    else { loadPartners(); }
  }, [partnerId]);

  const handleAddContact = async () => {
    if (!partnerId || !newContactName.trim() || !newContactEmail.trim()) return;
    setAddingContact(true);
    try {
      await partnershipsService.addContact(partnerId, {
        name: newContactName.trim(),
        role: newContactRole.trim() || 'Contact',
        email: newContactEmail.trim()
      });
      setNewContactName(''); setNewContactRole(''); setNewContactEmail('');
      const c = await partnershipsService.getContacts(partnerId);
      setContacts(c || []);
    } catch (e: any) {
      setContactsError(e?.message || 'Failed to add contact');
    } finally {
      setAddingContact(false);
    }
  };

  const handleRemoveContact = async (cid: string) => {
    if (!confirm('Remove this contact?')) return;
    try {
      await partnershipsService.removeContact(cid);
      setContacts((prev) => prev.filter((c) => c.id !== cid));
    } catch (e: any) {
      setContactsError(e?.message || 'Failed to remove contact');
    }
  };

  // ---- DETAIL VIEW ----
  if (partnerId) {
    return (
      <div className="page-container">
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/partnerships')} style={{ marginBottom: 16, gap: 6 }}>
          <ArrowLeft size={14} /><span>Back to Pipeline</span>
        </button>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 60 }}><Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 12px', color: 'var(--atlas-navy)' }} /><p style={{ color: 'var(--atlas-text-secondary)' }}>Loading partner…</p></div>
        ) : error || !detailPartner ? (
          <div className="atlas-card" style={{ padding: 40, textAlign: 'center', border: error ? '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)' : undefined }}>
            <AlertCircle size={32} style={{ margin: '0 auto 12px', color: error ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-muted)' }} />
            <h3 style={{ fontSize: 16, color: error ? 'var(--atlas-danger-strong)' : 'var(--atlas-navy)', marginBottom: 4 }}>{error || 'Partner Not Found'}</h3>
            <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>{error ? '' : 'This partner does not exist or you do not have access.'}</p>
            <button className="btn btn-primary btn-sm" onClick={() => (error ? loadDetail(partnerId) : navigate('/partnerships'))}>{error ? 'Retry' : 'Back'}</button>
          </div>
        ) : (
          <>
            {/* Partner Header — only real, database-backed fields */}
            <div className="atlas-card" style={{ padding: 24, marginBottom: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                <PriorityPill priority={detailPartner.partnershipPriority} />
                <span className="badge badge-yellow">{detailPartner.stage}</span>
              </div>
              <h1 style={{ fontSize: 24, color: 'var(--atlas-navy)', marginBottom: detailPartner.scope ? 8 : 16 }}>{detailPartner.name}</h1>
              {detailPartner.scope && (
                <p style={{ fontSize: 14, color: 'var(--atlas-text-body)', lineHeight: 1.5, marginBottom: 16 }}>{detailPartner.scope}</p>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 12 }}>
                <div><span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', display: 'block' }}>Domain</span>{detailPartner.domain || '—'}</div>
                {detailPartner.website && (
                  <div><span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', display: 'block' }}>Website</span>
                    <a href={detailPartner.website} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--status-info)', textDecoration: 'underline', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {detailPartner.website.replace(/^https?:\/\//i, '')}<ExternalLink size={11} />
                    </a>
                  </div>
                )}
                {detailPartner.professionalsCount !== null && (
                  <div><span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', display: 'block' }}>Professionals</span>{detailPartner.professionalsCount.toLocaleString()}</div>
                )}
                {detailPartner.connectedProjectId && (
                  <div><span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', display: 'block' }}>Linked Project</span>
                    <a href={`/project/${detailPartner.connectedProjectId}`} style={{ color: 'var(--status-info)', textDecoration: 'underline', cursor: 'pointer' }}>View Project →</a>
                  </div>
                )}
              </div>
            </div>

            {/* Contacts Section */}
            <div className="atlas-card" style={{ padding: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Users size={16} color="var(--atlas-navy)" />
                  <h3 style={{ fontSize: 15 }}>Contacts ({contacts.length})</h3>
                </div>
              </div>

              {contactsError && (
                <div style={{ padding: '8px 12px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12.5, marginBottom: 12 }}>{contactsError}</div>
              )}

              {/* Add Contact Form */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.5fr auto auto', gap: 8, marginBottom: 16, alignItems: 'end' }}>
                <input type="text" placeholder="Name *" value={newContactName} onChange={(e) => setNewContactName(e.target.value)} style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
                <input type="text" placeholder="Role" value={newContactRole} onChange={(e) => setNewContactRole(e.target.value)} style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
                <input type="email" placeholder="Email *" value={newContactEmail} onChange={(e) => setNewContactEmail(e.target.value)} style={{ padding: '7px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
                <button className="btn btn-primary btn-sm" onClick={handleAddContact} disabled={addingContact || !newContactName.trim() || !newContactEmail.trim()} style={{ gap: 4 }}>
                  {addingContact ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />}
                  <span>Add</span>
                </button>
              </div>

              {contactsLoading ? (
                <div style={{ textAlign: 'center', padding: 20 }}><Loader2 size={18} className="animate-spin" style={{ margin: '0 auto', color: 'var(--atlas-navy)' }} /></div>
              ) : contacts.length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', color: 'var(--atlas-text-muted)', fontSize: 13 }}>No contacts added yet.</div>
              ) : (
                <div className="table-scroll">
                <table className="atlas-table">
                  <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Phone</th><th></th></tr></thead>
                  <tbody>
                    {contacts.map((c) => (
                      <tr key={c.id}>
                        <td style={{ fontWeight: 600 }}>{c.name}</td>
                        <td>{c.role}</td>
                        <td><a href={`mailto:${c.email}`} style={{ color: 'var(--accent-indigo)' }}>{c.email}</a></td>
                        <td>{c.phone || '—'}</td>
                        <td style={{ textAlign: 'right' }}>
                          <button type="button" aria-label={`Remove contact ${c.name}`} onClick={() => handleRemoveContact(c.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--status-danger)' }}><Trash2 size={14} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  // ---- PIPELINE LIST VIEW ----
  const totalPartners = partnersList.length;
  const activeCount = partnersList.filter(p => p.stage === 'Active').length;
  const proposalCount = partnersList.filter(p => p.stage === 'Proposal' || p.stage === 'Negotiation').length;

  const filtered = partnersList.filter((p) => {
    const q = searchQuery.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.domain.toLowerCase().includes(q) ||
      p.website.toLowerCase().includes(q)
    );
  });

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 28 }}>
          <div style={{ flex: '1 1 380px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">Partnerships</span>
              <span className="badge">{totalPartners} partners</span>
            </div>
            <h1 className="hero-title">Partner <em>pipeline</em></h1>
            <p className="hero-subtitle">Vendors, CA firms and channel partners: deal value, owners and next steps.</p>
            <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
              <button type="button" className="btn btn-primary" onClick={() => setFormOpen(true)}><Plus size={15} /> New partner</button>
            </div>
          </div>
          <div className="hero-stats">
            <div className="hero-stat">
              <div className="hero-stat-label"><Users size={12} /> Active alliances</div>
              <div className="hero-stat-value"><CountUp value={activeCount} /></div>
              <div className="hero-stat-meta">of {totalPartners} partners</div>
            </div>
            <div className="hero-stat">
              <div className="hero-stat-label"><Globe size={12} /> In negotiation</div>
              <div className="hero-stat-value"><CountUp value={proposalCount} /></div>
              <div className="hero-stat-meta">proposal or negotiation</div>
            </div>
          </div>
        </div>
      </section>

      <div className="page-container">
      {error && (
        <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
          <span className="tone-icon danger"><AlertCircle size={15} /></span>
          <span className="list-row-main"><span className="list-row-title">{error}</span></span>
          <button type="button" className="btn btn-outline btn-sm" onClick={loadPartners}>Retry</button>
        </div>
      )}

      <LeadwisePanel navigate={navigate} canManage={canManageAddOns} />

      {/* Search */}
      <div style={{ position: 'relative', maxWidth: 400, marginBottom: 20 }}>
        <Search size={15} style={{ position: 'absolute', left: 12, top: 10, color: 'var(--atlas-text-muted)' }} />
        <input type="text" placeholder="Search partners by name, domain, website…" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} style={{ width: '100%', padding: '9px 14px', paddingLeft: 36, borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }} />
      </div>

      {/* Kanban */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: 60 }}><Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} /><p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading partnerships…</p></div>
      ) : filtered.length === 0 ? (
        <div className="atlas-card" style={{ padding: 48, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
          <Inbox size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
          <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>{searchQuery ? `No results for "${searchQuery}"` : 'No strategic partnerships yet.'}</h3>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)', maxWidth: 420, margin: '0 auto 16px' }}>
            {searchQuery ? 'Try a different search term.' : 'Create your first partnership to start tracking the pipeline.'}
          </p>
          {!searchQuery && <button className="btn btn-primary btn-sm" onClick={() => setFormOpen(true)}><Plus size={14} /> Create Partner</button>}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 16, alignItems: 'stretch' }}>
          {ALL_STAGES.map((stage) => {
            const stagePartners = filtered.filter(p => p.stage === stage);
            if (stagePartners.length === 0) return null;
            return (
              <div key={stage}>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 10, paddingBottom: 6, borderBottom: '2px solid var(--atlas-yellow)' }}>
                  {stage} ({stagePartners.length})
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {stagePartners.map(partner => (
                    <div
                      key={partner.id}
                      className="partner-card"
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate(`/partner/${partner.id}`)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navigate(`/partner/${partner.id}`); } }}
                      aria-label={`Open ${partner.name}`}
                    >
                      <PriorityPill priority={partner.partnershipPriority} />
                      <h4 style={{ fontSize: 15, fontWeight: 700, color: 'var(--atlas-navy)', lineHeight: 1.35, margin: '2px 0 0', overflowWrap: 'anywhere' }}>{partner.name}</h4>
                      {partner.domain && (
                        <div style={{ fontSize: 12, color: 'var(--atlas-text-secondary)', overflowWrap: 'anywhere' }}>{partner.domain}</div>
                      )}
                      <div style={{ marginTop: 'auto', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {partner.website && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--atlas-navy)' }}>
                            <Globe size={11} style={{ flexShrink: 0, color: 'var(--atlas-text-muted)' }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{partner.website.replace(/^https?:\/\//i, '')}</span>
                          </div>
                        )}
                        {partner.professionalsCount !== null && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--atlas-text-secondary)' }}>
                            <Users size={11} style={{ flexShrink: 0, color: 'var(--atlas-text-muted)' }} />
                            <span>{partner.professionalsCount.toLocaleString()} professional{partner.professionalsCount === 1 ? '' : 's'}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <PartnershipFormModal isOpen={formOpen} onClose={() => setFormOpen(false)} onCreated={async () => { setFormOpen(false); await loadPartners(); }} />
      </div>
    </div>
  );
};
