import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  FileSearch,
  Loader2,
  ScanSearch,
  ShieldAlert,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { docIntelService, DocIntelDashboard, DocIntelJob, DocIntelType, sha256HexFile } from '../services/docIntelService';
import { usersService } from '../services/usersService';
import { AtlasDialog } from '../components/AtlasDialog';

interface DocumentIntelligenceScreenProps {
  navigate: (path: string) => void;
}

const DOC_TYPES: Array<{ key: DocIntelType; label: string }> = [
  { key: 'pan', label: 'PAN Card' },
  { key: 'aadhaar', label: 'Aadhaar / Address' },
  { key: 'passport', label: 'Passport' },
  { key: 'driving_licence', label: 'Driving Licence' },
  { key: 'bank', label: 'Bank Proof / Cheque' },
  { key: 'education', label: 'Education Certificate' },
  { key: 'employment', label: 'Employment Letter' },
  { key: 'certification', label: 'Professional Certification' },
  { key: 'contract', label: 'Employment Contract' },
  { key: 'custom', label: 'Other / Custom' },
];

export const DocumentIntelligenceScreen: React.FC<DocumentIntelligenceScreenProps> = () => {
  const { user } = useAuth();
  const isHR = accessControlService.isHR(user);
  const [dash, setDash] = useState<DocIntelDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filterType, setFilterType] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'queue' | 'expiry' | 'categories'>('queue');
  const [categories, setCategories] = useState<Array<{ id: string; doc_type: string; display_name: string; required_fields: string[]; default_expiry_reminder_days: number; requires_hr_verification: boolean }>>([]);
  const [catForm, setCatForm] = useState({ docType: '', displayName: '', requiredFields: 'name,document_number', reminderDays: 30 });

  const [submitOpen, setSubmitOpen] = useState(false);
  const [people, setPeople] = useState<Array<{ id: string; name: string }>>([]);
  const [formUserId, setFormUserId] = useState('');
  const [formType, setFormType] = useState<DocIntelType>('pan');
  const [formFile, setFormFile] = useState<File | null>(null);
  const [formText, setFormText] = useState('');
  const [formExpiry, setFormExpiry] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reviewJob, setReviewJob] = useState<DocIntelJob | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [corrections, setCorrections] = useState<Record<string, string>>({});
  const [reviewBusy, setReviewBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const data = await docIntelService.getDashboard({ docType: filterType, status: filterStatus, search });
      setDash(data);
      setCategories(await docIntelService.getCategories().catch(() => []));
    } catch (e: any) {
      setErr(e?.message || 'Could not load Document Intelligence queue.');
    } finally {
      setLoading(false);
    }
  }, [filterType, filterStatus, search]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (isHR) {
      usersService.getPeopleDirectory().then((p) => {
        setPeople(p.map((x) => ({ id: x.id, name: x.name })));
      }).catch(() => {});
    }
  }, [isHR]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    setSubmitting(true);
    setErr(null);
    setNotice(null);
    try {
      const fileName = formFile?.name || `${formType}-document.txt`;
      const mimeType = formFile?.type || 'text/plain';
      const size = formFile?.size || Math.max(12, formText.length);
      const hash = formFile ? await sha256HexFile(formFile) : await sha256HexFile(`${formType}:${formText}:${fileName}`);
      const autoText = formText.trim() || (mimeType === 'text/plain' && formFile ? await formFile.text() : '');
      const res = await docIntelService.submitAndProcess({
        userId: isHR && formUserId ? formUserId : user.id,
        docType: formType,
        fileName,
        mimeType,
        fileSizeBytes: size,
        fileHash: hash,
        extractedText: autoText,
        sourceModule: 'direct_upload',
        expiryDate: formExpiry || null,
      });
      setNotice(
        res.duplicate_skipped
          ? `Duplicate document skipped (existing job ${res.status}).`
          : `Processed "${fileName}" — status: ${res.status.replace('_', ' ')} (${res.confidence ?? 0}% confidence).`
      );
      setSubmitOpen(false);
      setFormFile(null);
      setFormText('');
      setFormExpiry('');
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Document processing failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (status: 'verified' | 'rejected' | 'requires_review') => {
    if (!reviewJob) return;
    setReviewBusy(true);
    setErr(null);
    try {
      await docIntelService.reviewJob(reviewJob.id, status, reviewNotes, corrections);
      setNotice(`Document marked ${status.replace('_', ' ')}.`);
      setReviewJob(null);
      setReviewNotes('');
      setCorrections({});
      await load();
    } catch (e: any) {
      setErr(e?.message || 'Verification failed.');
    } finally {
      setReviewBusy(false);
    }
  };

  const k = dash?.kpis;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span className="badge badge-yellow"><ScanSearch size={11} /> Shared Document Intelligence</span>
              <span className="badge badge-outline">Pattern OCR · Not govt-verified</span>
            </div>
            <h1 className="hero-title">Extract &amp; <em>verify</em></h1>
            <p className="hero-subtitle">
              Reusable classification, masked field extraction, validation, human review queue, and expiry tracking shared across Core Documents and Employee Onboarding.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {isHR && (
              <button type="button" className="btn btn-outline btn-sm" onClick={async () => {
                try {
                  const r = await docIntelService.scanExpiries();
                  setNotice(`Expiry scan done: ${r.reminders_sent} reminder(s), ${r.integration_events} Integration Hub event(s), ${r.workflows_started} Core workflow(s).`);
                  await load();
                } catch (e2: any) { setErr(e2?.message || 'Expiry scan failed.'); }
              }}>
                <Clock size={14} /> Run Expiry Scan
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={() => { setFormUserId(user?.id || ''); setSubmitOpen(true); }}>
              <Upload size={15} /> Submit Document
            </button>
          </div>
        </div>
      </section>

      <div className="page-container stack">
        {notice && (
          <div role="status" className="list-row">
            <span className="tone-icon teal"><CheckCircle2 size={15} /></span>
            <span className="list-row-main">{notice}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
          </div>
        )}
        {err && (
          <div role="alert" className="list-row tone-danger">
            <span className="tone-icon danger"><AlertCircle size={15} /></span>
            <span className="list-row-main">{err}</span>
          </div>
        )}

        <div className="list-row" style={{ borderLeft: '3px solid var(--kesar-500)' }}>
          <span className="tone-icon"><ShieldAlert size={15} /></span>
          <span className="list-row-main" style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            Sensitive identity numbers are masked in dashboards and never written to audit logs. Automated pattern matching assists HR review — it does not prove government authenticity.
          </span>
        </div>

        {/* KPIs */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          {[
            ['Total Processed', k?.total ?? 0],
            ['Needs Review', k?.requires_review ?? 0],
            ['Extracted', k?.extracted ?? 0],
            ['Verified', k?.verified ?? 0],
            ['Rejected', k?.rejected ?? 0],
            ['Expiring (30d)', k?.expiring_soon ?? 0],
            ['Expired', k?.expired ?? 0],
          ].map(([label, val]) => (
            <div key={String(label)} className="atlas-card card-body">
              <div className="card-sub" style={{ fontSize: '0.72rem' }}>{label}</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: 4 }} className="tabular-nums">{val}</div>
            </div>
          ))}
        </div>

        {/* Tabs & filters */}
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className={`btn btn-sm ${tab === 'queue' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('queue')}>
              <FileSearch size={13} /> Verification Queue ({dash?.jobs.length ?? 0})
            </button>
            <button type="button" className={`btn btn-sm ${tab === 'expiry' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('expiry')}>
              <Clock size={13} /> Expiry Tracker ({dash?.expiring.length ?? 0})
            </button>
            <button type="button" className={`btn btn-sm ${tab === 'categories' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('categories')}>
              Categories ({categories.length})
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input className="atlas-input" style={{ width: 180 }} placeholder="Search file or employee…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <select className="atlas-input" style={{ width: 150 }} value={filterType} onChange={(e) => setFilterType(e.target.value)}>
              <option value="">All types</option>
              {DOC_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
            <select className="atlas-input" style={{ width: 150 }} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
              <option value="">All statuses</option>
              {['extracted', 'requires_review', 'verified', 'rejected', 'expired', 'failed'].map((s) => (
                <option key={s} value={s}>{s.replace('_', ' ')}</option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading pipeline…</div>
        ) : tab === 'queue' ? (
          <div className="atlas-card card-body stack">
            {(dash?.jobs || []).length === 0 ? (
              <div className="empty-state">No processed documents yet. Submit a document to run classification, masked field extraction, and validation.</div>
            ) : (
              dash!.jobs.map((job) => (
                <div key={job.id} className="list-row" style={{ alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                  <div className="list-row-main" style={{ minWidth: 220 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span className="list-row-title">{job.file_name}</span>
                      <span className="badge badge-outline" style={{ fontSize: '0.64rem' }}>{job.doc_type.replace('_', ' ')}</span>
                      <span className={`badge ${job.status === 'verified' ? 'badge-success' : job.status === 'rejected' || job.status === 'expired' ? 'badge-danger' : 'badge-yellow'}`} style={{ fontSize: '0.64rem' }}>
                        {job.status.replace('_', ' ')}
                      </span>
                      <span className="badge badge-outline tabular-nums" style={{ fontSize: '0.62rem' }}>{job.confidence_score}% conf.</span>
                    </div>
                    <div className="card-sub" style={{ marginTop: 3 }}>
                      {job.employee_name} · Source: {job.source_module} · {job.expiry_date ? `Expires ${job.expiry_date}` : 'No expiry'}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                      {job.fields.map((f) => (
                        <span key={f.field_key} className="badge badge-outline" style={{ fontSize: '0.66rem' }}>
                          {f.field_label}: <strong>{f.value || '—'}</strong>{f.corrected ? ' (corrected)' : ''}
                        </span>
                      ))}
                    </div>
                    {job.validations.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, marginTop: 6, fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                        {job.validations.map((v, i) => (
                          <span key={i}>
                            {v.status === 'pass' ? '✓' : v.status === 'warn' ? '⚠' : '✕'} {v.message}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  {isHR && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={async () => {
                        try {
                          const rr = await docIntelService.reprocessJob(job.id);
                          setNotice(`Reprocessed (${rr.status}, retry #${rr.retry_count}).`);
                          await load();
                        } catch (e2: any) { setErr(e2?.message); }
                      }}>
                        Reprocess
                      </button>
                      <button type="button" className="btn btn-outline btn-sm" onClick={() => { setReviewJob(job); setReviewNotes(job.review_notes || ''); setCorrections({}); }}>
                        Review
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        ) : tab === 'categories' ? (
          <div className="atlas-card card-body stack">
            {isHR && (
              <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }} onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await docIntelService.upsertCategory({
                    docType: catForm.docType,
                    displayName: catForm.displayName,
                    requiredFields: catForm.requiredFields.split(',').map((s) => s.trim()).filter(Boolean),
                    reminderDays: catForm.reminderDays,
                  });
                  setNotice('Document category saved.');
                  setCatForm({ docType: '', displayName: '', requiredFields: 'name,document_number', reminderDays: 30 });
                  await load();
                } catch (e2: any) { setErr(e2?.message); }
              }}>
                <input className="atlas-input" style={{ width: 140 }} required placeholder="code (e.g. visa)" value={catForm.docType} onChange={(e) => setCatForm({ ...catForm, docType: e.target.value })} />
                <input className="atlas-input" style={{ width: 180 }} required placeholder="Display Name" value={catForm.displayName} onChange={(e) => setCatForm({ ...catForm, displayName: e.target.value })} />
                <input className="atlas-input" style={{ width: 200 }} placeholder="Required fields (csv)" value={catForm.requiredFields} onChange={(e) => setCatForm({ ...catForm, requiredFields: e.target.value })} />
                <input className="atlas-input" style={{ width: 90 }} type="number" min={1} max={365} value={catForm.reminderDays} onChange={(e) => setCatForm({ ...catForm, reminderDays: Number(e.target.value) })} />
                <button type="submit" className="btn btn-primary btn-sm">Save Category</button>
              </form>
            )}
            {categories.map((c) => (
              <div key={c.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{c.display_name} <code>{c.doc_type}</code></div>
                  <div className="card-sub">Required: {c.required_fields.join(', ')} · Reminder: {c.default_expiry_reminder_days}d before expiry</div>
                </div>
                <span className="badge badge-outline">{c.requires_hr_verification ? 'HR review' : 'Auto'}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="atlas-card card-body stack">
            {(dash?.expiring || []).length === 0 ? (
              <div className="empty-state">No documents expiring within the next 60 days.</div>
            ) : (
              dash!.expiring.map((ex) => (
                <div key={ex.id} className="list-row">
                  <div className="list-row-main">
                    <div className="list-row-title">{ex.file_name}</div>
                    <div className="card-sub">{ex.employee_name} · {ex.doc_type} · Expires {ex.expiry_date}</div>
                  </div>
                  <span className={`badge ${ex.status === 'expired' ? 'badge-danger' : 'badge-yellow'}`}>{ex.status}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Submit Modal */}
      <AtlasDialog isOpen={submitOpen} onClose={() => setSubmitOpen(false)} title="Submit Document to Intelligence Pipeline" subtitle="Accepted: PDF, JPG, PNG, WEBP, TXT (max 25 MB)" titleId="doc-intel-submit" maxWidth={500}>
        <form onSubmit={handleSubmit} className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }}>
          {isHR && (
            <label>
              <span className="atlas-label">Employee</span>
              <select className="atlas-input" value={formUserId} onChange={(e) => setFormUserId(e.target.value)} required>
                <option value="">Select employee…</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          )}
          <label>
            <span className="atlas-label">Document Category</span>
            <select className="atlas-input" value={formType} onChange={(e) => setFormType(e.target.value as DocIntelType)}>
              {DOC_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
            </select>
          </label>
          <label>
            <span className="atlas-label">File (optional if pasting OCR text)</span>
            <input className="atlas-input" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt" onChange={(e) => setFormFile(e.target.files?.[0] || null)} />
          </label>
          <label>
            <span className="atlas-label">Extracted Text / OCR Input</span>
            <textarea className="atlas-input" rows={4} placeholder="Paste text from document (e.g. name, PAN ABCDE1234F, IFSC, etc.) to run extraction & validation…" value={formText} onChange={(e) => setFormText(e.target.value)} />
          </label>
          <label>
            <span className="atlas-label">Expiry Date (optional)</span>
            <input className="atlas-input" type="date" value={formExpiry} onChange={(e) => setFormExpiry(e.target.value)} />
          </label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setSubmitOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              {submitting ? <Loader2 size={13} className="animate-spin" /> : <ScanSearch size={13} />} Run Extraction
            </button>
          </div>
        </form>
      </AtlasDialog>

      {/* Review Modal */}
      <AtlasDialog isOpen={Boolean(reviewJob)} onClose={() => setReviewJob(null)} title={`Verify: ${reviewJob?.file_name || ''}`} subtitle="Human verification syncs status to Onboarding when linked" titleId="doc-intel-review" maxWidth={520}>
        {reviewJob && (
          <div className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Employee: <strong>{reviewJob.employee_name}</strong> · Confidence: <strong>{reviewJob.confidence_score}%</strong>
            </div>
            {reviewJob.fields.map((f) => (
              <label key={f.field_key}>
                <span className="atlas-label">{f.field_label} (current: {f.value || 'empty'})</span>
                <input
                  className="atlas-input"
                  placeholder="Optional correction override…"
                  value={corrections[f.field_key] || ''}
                  onChange={(e) => setCorrections((prev) => ({ ...prev, [f.field_key]: e.target.value }))}
                />
              </label>
            ))}
            <label>
              <span className="atlas-label">Verification Notes</span>
              <textarea className="atlas-input" rows={3} value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="Notes visible to employee & audit history…" />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-outline btn-sm" disabled={reviewBusy} onClick={() => void handleReview('requires_review')}>Request Resubmission</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={reviewBusy} onClick={() => void handleReview('rejected')}><XCircle size={13} /> Reject</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={reviewBusy} onClick={() => void handleReview('verified')}><Check size={13} /> Verify</button>
            </div>
          </div>
        )}
      </AtlasDialog>
    </div>
  );
};
