import React, { useEffect, useState } from 'react';
import { FileText, Check, Plus, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { documentsVaultService, CompanyDocument, DocumentAcknowledgement, DocumentCategory } from '../services/documentsVaultService';
import { hrms2026Service, HRDocumentItem } from '../services/hrms2026Service';
import { getLocalDateString } from '../lib/dateUtils';

interface DocumentsScreenProps {
  navigate: (path: string) => void;
}

export const DocumentsScreen: React.FC<DocumentsScreenProps> = () => {
  const { user } = useAuth();
  const [cats, setCats] = useState<DocumentCategory[]>([]);
  const [policies, setPolicies] = useState<CompanyDocument[]>([]);
  const [acks, setAcks] = useState<DocumentAcknowledgement[]>([]);
  const [myDocs, setMyDocs] = useState<HRDocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newPolicy, setNewPolicy] = useState({ title: '', summary: '', requires_ack: true, effective_date: getLocalDateString() });

  const isHR = accessControlService.isHR(user);

  const load = async () => {
    if (!user?.id) return;
    setLoading(true);
    try {
      const [c, p, a, d] = await Promise.all([
        documentsVaultService.getCategories(),
        documentsVaultService.getCompanyDocuments(),
        documentsVaultService.getAcknowledgements(),
        hrms2026Service.getHRDocuments(user.id),
      ]);
      setCats(c); setPolicies(p); setAcks(a); setMyDocs(d);
    } catch (e: any) {
      setErr(e?.message || 'Failed to load document vault');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [user?.id]);

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto' }}>
          <span className="badge badge-yellow"><FileText size={11} /> Document Vault</span>
          <h1 className="hero-title">HR documents &amp; <em>policies</em></h1>
          <p className="hero-subtitle">Manage employee letters, document categories, expiry tracking, and immutable policy acknowledgements.</p>
        </div>
      </section>

      <div className="page-container stack">
        {msg && <div role="status" className="list-row"><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger"><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        {loading ? <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading documents…</div> : (
          <div className="panel-grid-2">
            <div className="atlas-card card-body stack">
              <h3><ShieldCheck size={15} /> Company Handbook &amp; Policies ({policies.length})</h3>
              {isHR && (
                <div className="stack">
                  <input className="atlas-input" placeholder="Policy title" value={newPolicy.title} onChange={(e) => setNewPolicy({ ...newPolicy, title: e.target.value })} />
                  <input className="atlas-input" placeholder="Summary" value={newPolicy.summary} onChange={(e) => setNewPolicy({ ...newPolicy, summary: e.target.value })} />
                  <button type="button" className="btn btn-primary btn-sm" disabled={!newPolicy.title.trim()} onClick={async () => {
                    try {
                      await documentsVaultService.createCompanyDocument(newPolicy);
                      setNewPolicy({ title: '', summary: '', requires_ack: true, effective_date: getLocalDateString() });
                      setMsg('Policy published.'); await load();
                    } catch (e: any) { setErr(e?.message); }
                  }}><Plus size={13} /> Publish Policy</button>
                </div>
              )}
              {policies.length === 0 ? <div className="empty-state">No company policies published yet.</div> : policies.map((pol) => {
                const signed = acks.some((a) => a.company_doc_id === pol.id && a.user_id === user?.id && a.version === pol.version);
                const totalAcks = acks.filter((a) => a.company_doc_id === pol.id && a.version === pol.version).length;
                return (
                  <div key={pol.id} className="list-row">
                    <div className="list-row-main">
                      <div className="list-row-title">{pol.title} (v{pol.version})</div>
                      <div className="card-sub">{pol.summary || pol.effective_date} {isHR ? `· ${totalAcks} acknowledged` : ''}</div>
                    </div>
                    {signed ? (
                      <span className="badge badge-success"><Check size={11} /> Signed</span>
                    ) : pol.requires_ack ? (
                      <button type="button" className="btn btn-primary btn-sm" onClick={async () => {
                        try {
                          await documentsVaultService.acknowledgePolicy(pol.id, user!.id, pol.version);
                          setMsg(`Acknowledged ${pol.title}.`); await load();
                        } catch (e: any) { setErr(e?.message); }
                      }}>Acknowledge</button>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="atlas-card card-body stack">
              <h3><FileText size={15} /> My Employee Documents ({myDocs.length})</h3>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {cats.map((c) => <span key={c.id} className="badge badge-outline">{c.name}</span>)}
              </div>
              {myDocs.length === 0 ? <div className="empty-state">No employee documents issued yet.</div> : myDocs.map((d) => (
                <div key={d.id} className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">{d.title}</div>
                    <div className="card-sub">{d.category} · {d.updated_at}</div>
                  </div>
                  {d.status === 'acknowledged' ? <span className="badge badge-success">Acknowledged</span> : (
                    <button type="button" className="btn btn-primary btn-sm" onClick={async () => {
                      try { await hrms2026Service.acknowledgeHRDocument(d.id); setMsg('Document acknowledged.'); await load(); } catch (e: any) { setErr(e?.message); }
                    }}>Sign</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
