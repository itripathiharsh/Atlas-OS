import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, Gift, Laptop, LifeBuoy, Loader2, Paperclip, Receipt } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hrms2026Service, ITAsset } from '../services/hrms2026Service';
import { documentsVaultService, CompanyDocument } from '../services/documentsVaultService';
import { filesService } from '../services/filesService';
import { usersService } from '../services/usersService';
import { accessControlService } from '../services/accessControlService';
import { Person } from '../data/atlasData';
import { canOpenPage } from '../lib/pageAccess';
import { formatDay } from '../lib/dateUtils';
import { ExtensionLogo } from '../components/extensions/ExtensionLogo';

interface TalentAssetsScreenProps {
  navigate: (path: string) => void;
  /** Hiring lives in the Hirewise add-on; this page only points there. */
  hirewiseEnabled: boolean;
}

const ASSET_STATUS: Record<string, { text: string; badge: string }> = {
  assigned: { text: 'In use', badge: 'badge-success' },
  in_stock: { text: 'In the cupboard', badge: 'badge-outline' },
  maintenance: { text: 'Being repaired', badge: 'badge-yellow' },
};

export const TalentAssetsScreen: React.FC<TalentAssetsScreenProps> = ({ navigate, hirewiseEnabled }) => {
  const { user } = useAuth();
  const isHR = accessControlService.isHR(user);
  const [assets, setAssets] = useState<ITAsset[]>([]);
  const [benefits, setBenefits] = useState<CompanyDocument[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      hrms2026Service.getITAssets(),
      documentsVaultService.getCategories(),
      documentsVaultService.getCompanyDocuments(),
      isHR ? usersService.getStaffDirectory().catch(() => [] as Person[]) : Promise.resolve([] as Person[]),
    ])
      .then(([a, cats, docs, p]) => {
        const id = cats.find((c) => c.code === 'benefits')?.id;
        setAssets(a);
        setBenefits(docs.filter((d) => d.category_id === id && d.active !== false));
        setPeople(p);
      })
      .catch((e) => setErr(e?.message || 'Could not load this page.'))
      .finally(() => setLoading(false));
  }, [user?.id, isHR]);

  const mine = assets.filter((a) => a.assigned_to === user?.id);
  const hires = isHR || accessControlService.isManagerOrAbove(user?.role);

  const openFile = async (fileId: string) => {
    const res = await filesService.downloadFile(fileId);
    if (res.url) window.open(res.url, '_blank', 'noopener');
    else setErr(res.error || 'The file could not be opened.');
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <span className="badge badge-yellow"><Gift size={11} /> Benefits and devices</span>
          <h1 className="hero-title">What you <em>get</em></h1>
          <p className="hero-subtitle">The benefits the company offers, and the laptop and other devices in your name.</p>
        </div>
      </section>

      <div className="page-container">
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}
        {loading ? <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading…</div> : (
          <>
            <div className="panel-grid">
              <div className="atlas-card">
                <div className="card-header">
                  <h2>Benefits</h2>
                  {isHR && <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/documents')}>Add in Documents</button>}
                </div>
                <div className="card-body stack">
                  {benefits.length === 0 ? <div className="empty-state">{isHR ? 'Publish insurance, allowances and other benefits from Documents, under “Employee Benefits”.' : 'HR has not published any benefits yet.'}</div> : benefits.map((b) => (
                    <div key={b.id} className="doc-row">
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{b.title}</div>
                        <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '3px 0 0' }}>{b.summary}</p>
                        {b.file_id && <button type="button" className="link-btn" style={{ marginLeft: 0, fontSize: '0.78rem' }} onClick={() => openFile(b.file_id!)}><Paperclip size={11} /> Open file</button>}
                      </div>
                    </div>
                  ))}
                  <button type="button" className="list-row" onClick={() => navigate('/expenses')}>
                    <span className="tone-icon kesar"><Receipt size={15} /></span>
                    <span className="list-row-main"><span className="list-row-title" style={{ display: 'block' }}>Claim money back</span><span className="list-row-meta" style={{ display: 'block' }}>Send bills from the Expenses page</span></span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>

              <div className="atlas-card">
                <div className="card-header"><h2>My devices</h2></div>
                <div className="card-body stack">
                  {mine.length === 0 ? <div className="empty-state">No devices are in your name.</div> : mine.map((a) => (
                    <div key={a.id} className="list-row">
                      <span className="tone-icon indigo"><Laptop size={15} /></span>
                      <span className="list-row-main"><span className="list-row-title" style={{ display: 'block' }}>{a.name}</span><span className="list-row-meta" style={{ display: 'block' }}>{a.tag}{a.warranty_end ? ` · warranty until ${formatDay(a.warranty_end, { year: 'numeric' })}` : ''}</span></span>
                    </div>
                  ))}
                  <button type="button" className="list-row" onClick={() => navigate('/requests')}>
                    <span className="tone-icon"><LifeBuoy size={15} /></span>
                    <span className="list-row-main"><span className="list-row-title" style={{ display: 'block' }}>Broken, lost or need something?</span><span className="list-row-meta" style={{ display: 'block' }}>Ask from HR requests</span></span>
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </div>

            {isHR && (
              <div className="atlas-card" style={{ marginBottom: '1.25rem' }}>
                <div className="card-header"><div><h2>All company devices ({assets.length})</h2><p className="card-sub">Only HR and admins see this list.</p></div></div>
                <div className="table-scroll" tabIndex={0} role="region" aria-label="All company devices">
                  <table className="atlas-table">
                    <thead><tr><th scope="col">Device</th><th scope="col">With</th><th scope="col">Warranty until</th><th scope="col">Status</th></tr></thead>
                    <tbody>
                      {assets.map((a) => (
                        <tr key={a.id}>
                          <td><strong>{a.name}</strong><div className="card-sub">{a.tag} · {a.category}</div></td>
                          <td>{a.assigned_to ? people.find((p) => p.id === a.assigned_to)?.name || 'Former colleague' : 'Nobody'}</td>
                          <td>{formatDay(a.warranty_end, { year: 'numeric' }) || 'Not recorded'}</td>
                          <td><span className={`badge ${ASSET_STATUS[a.status]?.badge || 'badge-outline'}`}>{ASSET_STATUS[a.status]?.text || a.status}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {hires && (hirewiseEnabled || canOpenPage(user, '/add-ons')) && (
              <div className="list-row">
                <ExtensionLogo id="hirewise" size="sm" />
                <span className="list-row-main">
                  <span className="list-row-title" style={{ display: 'block', whiteSpace: 'normal' }}>{hirewiseEnabled ? 'Hiring is in Hirewise' : 'Hire with Hirewise'}</span>
                  <span className="list-row-meta" style={{ display: 'block', whiteSpace: 'normal' }}>{hirewiseEnabled ? 'Your open roles and candidates are there.' : 'Open roles, candidates, interviews and offers, in one add-on. Any hiring data you already have is kept.'}</span>
                </span>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate(hirewiseEnabled ? '/add-ons/hirewise' : '/add-ons')}>{hirewiseEnabled ? 'Open Hirewise' : 'See add-on'} <ArrowRight size={12} /></button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
