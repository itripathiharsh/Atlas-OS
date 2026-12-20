import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Eye,
  FileUp,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { AtlasLogo } from '../components/AtlasLogo';
import { CandidateProof, onboardingAddonService, SUPABASE_URL } from '../services/onboardingAddonService';
import { DocumentProofPreview, ProofPreviewTarget } from '../components/onboarding/DocumentProofPreview';

interface CandidateOnboardingPortalProps {
  token: string;
}

const REQUIRED_PROOFS = [
  { docType: 'pan', title: 'PAN Card Copy', hint: 'Upload clear PDF/JPG/PNG scan' },
  { docType: 'aadhaar', title: 'Aadhaar / Government ID', hint: 'Front & back clear copy' },
  { docType: 'address_proof', title: 'Address Proof', hint: 'Utility bill, passport, lease, or Aadhaar address side' },
  { docType: 'bank_proof', title: 'Cancelled Cheque / Passbook', hint: 'Account holder name & IFSC clearly visible' },
  { docType: 'education', title: 'Highest Degree Certificate', hint: 'Final marksheet or degree certificate' },
  { docType: 'previous_employment', title: 'Relieving / Experience Letter (Optional)', hint: 'If previously employed' },
];

const STEPS = ['Welcome', 'Personal & Address', 'IDs, Bank & Proofs', 'Education', 'Review & Submit'];

export const CandidateOnboardingPortal: React.FC<CandidateOnboardingPortalProps> = ({ token }) => {
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadingType, setUploadingType] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [invite, setInvite] = useState<any>(null);
  const [proofs, setProofs] = useState<CandidateProof[]>([]);
  const [preview, setPreview] = useState<ProofPreviewTarget | null>(null);

  const [personal, setPersonal] = useState({
    full_name: '',
    dob: '',
    phone: '',
    current_address: '',
    permanent_address: '',
    emergency_name: '',
    emergency_relation: '',
    emergency_phone: '',
  });
  const [kyc, setKyc] = useState({
    pan: '',
    aadhaar: '',
    bank_name: '',
    account_holder: '',
    account_number: '',
    ifsc: '',
  });
  const [edu, setEdu] = useState({
    highest_degree: '',
    institution: '',
    passing_year: '',
    previous_employer: '',
    last_designation: '',
  });
  const [consent, setConsent] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await onboardingAddonService.fetchPublicInvite(token);
      setInvite(res.invite);
      setProofs(res.proofs || []);
      const p = res.invite.personal_data || {};
      setPersonal((prev) => ({
        ...prev,
        full_name: p.full_name || res.invite.candidate_name || '',
        dob: p.dob || '',
        phone: p.phone || '',
        current_address: p.current_address || '',
        permanent_address: p.permanent_address || '',
        emergency_name: p.emergency_name || '',
        emergency_relation: p.emergency_relation || '',
        emergency_phone: p.emergency_phone || '',
      }));
      const k = res.invite.kyc_data || {};
      setKyc((prev) => ({
        ...prev,
        bank_name: k.bank_name || '',
        account_holder: k.account_holder || res.invite.candidate_name || '',
        ifsc: k.ifsc || '',
      }));
      const e = res.invite.education_data || {};
      setEdu((prev) => ({ ...prev, ...e }));
      if (res.invite.dpdp_consent_at) setConsent(true);
    } catch (err: any) {
      setError(err?.message || 'Invite link is invalid or expired.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token]);

  const handleUpload = async (docType: string, title: string, file: File) => {
    setUploadingType(docType);
    setError(null);
    setNotice(null);
    try {
      const docNumber = docType === 'pan' ? kyc.pan : docType === 'aadhaar' ? kyc.aadhaar : docType === 'bank_proof' ? kyc.account_number : undefined;
      const saved = await onboardingAddonService.uploadPublicCandidateProof({
        token,
        docType,
        title,
        file,
        docNumber,
      });
      setProofs((prev) => [saved, ...prev]);
      setNotice(`Uploaded "${saved.file_name}" for ${title}.`);
    } catch (err: any) {
      setError(err?.message || 'Upload failed.');
    } finally {
      setUploadingType(null);
    }
  };

  const handleSave = async (submit: boolean) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await onboardingAddonService.savePublicCandidateForm({
        token,
        personalData: personal,
        kycData: kyc,
        educationData: edu,
        dpdpConsent: consent,
        submit,
      });
      setNotice(submit ? 'Submitted! HR has been notified to review your proofs.' : 'Draft saved securely.');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not save form.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--surface-canvas)', gap: 10 }}>
        <Loader2 size={18} className="animate-spin" /> Loading your pre-joining portal…
      </div>
    );
  }

  if (!invite) {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--surface-canvas)', padding: 20 }}>
        <div className="atlas-card card-body stack" style={{ maxWidth: 460, textAlign: 'center', alignItems: 'center' }}>
          <AtlasLogo size="md" theme="auto" showWordmark />
          <AlertCircle size={26} color="var(--kesar-500)" />
          <h2 style={{ margin: 0 }}>Pre-Joining Link Unavailable</h2>
          <p className="card-sub">{error || 'This link may have expired or been revoked. Please contact HR.'}</p>
        </div>
      </div>
    );
  }

  const fmtDate = (d: unknown) => (d ? String(d).slice(0, 10) : '—');
  const submitted = invite.status === 'submitted' || invite.status === 'converted';
  const probLabel = invite.probation_value === 0 ? 'No probation period' : `${invite.probation_value} ${invite.probation_unit}`;

  return (
    <div style={{ minHeight: '100dvh', background: 'var(--surface-canvas)', padding: '24px 16px 60px' }}>
      <div style={{ maxWidth: 860, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <AtlasLogo size="sm" theme="auto" showWordmark />
          <span className="badge badge-yellow"><Sparkles size={11} /> {invite.org_name} · Pre-Joining Portal</span>
        </div>

        {/* Stepper */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {STEPS.map((label, idx) => (
            <button
              key={label}
              type="button"
              className={`btn btn-sm ${step === idx ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setStep(idx)}
            >
              {idx + 1}. {label}
            </button>
          ))}
        </div>

        {notice && (
          <div role="status" className="list-row">
            <span className="tone-icon teal"><CheckCircle2 size={15} /></span>
            <span className="list-row-main">{notice}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="list-row tone-danger">
            <span className="tone-icon danger"><AlertCircle size={15} /></span>
            <span className="list-row-main">{error}</span>
          </div>
        )}
        {invite.status === 'changes_requested' && invite.hr_review_notes && (
          <div className="list-row" style={{ borderLeft: '3px solid var(--kesar-500)' }}>
            <AlertCircle size={15} color="var(--kesar-500)" />
            <span className="list-row-main"><strong>HR requested an update:</strong> {invite.hr_review_notes}</span>
          </div>
        )}

        <div className="atlas-card card-body stack">
          {step === 0 && (
            <>
              <span className="badge badge-indigo" style={{ alignSelf: 'flex-start' }}>{invite.status.replace(/_/g, ' ')}</span>
              <h1 style={{ margin: 0, fontSize: '1.6rem' }}>Welcome, {invite.candidate_name}!</h1>
              <p className="card-sub" style={{ fontSize: '0.9rem', lineHeight: 1.6 }}>{invite.welcome_message}</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                <div className="list-row"><div><div className="card-sub">Role</div><strong>{invite.job_title}</strong></div></div>
                <div className="list-row"><div><div className="card-sub">Joining Date</div><strong>{fmtDate(invite.joining_date)}</strong></div></div>
                <div className="list-row"><div><div className="card-sub">Probation</div><strong>{probLabel}</strong></div></div>
                {invite.branch_name && <div className="list-row"><div><div className="card-sub">Location</div><strong>{invite.branch_name}</strong></div></div>}
              </div>
              {invite.handbook_summary && (
                <div style={{ padding: 12, borderRadius: 10, background: 'var(--surface-subtle)', fontSize: '0.82rem', lineHeight: 1.55 }}>
                  <strong>Company Handbook Summary</strong>
                  <div style={{ marginTop: 4, color: 'var(--text-secondary)' }}>{invite.handbook_summary}</div>
                </div>
              )}
              {invite.orientation_date && (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Orientation: <strong>{fmtDate(invite.orientation_date)}</strong>{invite.orientation_time ? ` at ${invite.orientation_time}` : ''}
                  {invite.orientation_meeting_url && <> · <a href={invite.orientation_meeting_url} target="_blank" rel="noreferrer" style={{ color: 'var(--kesar-500)' }}>Meeting Link</a></>}
                </div>
              )}
            </>
          )}

          {step === 1 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <label className="atlas-field"><span className="atlas-label">Full name</span><input className="atlas-input" disabled={submitted} value={personal.full_name} onChange={(e) => setPersonal({ ...personal, full_name: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Date of birth</span><input className="atlas-input" type="date" disabled={submitted} value={personal.dob} onChange={(e) => setPersonal({ ...personal, dob: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Phone number</span><input className="atlas-input" disabled={submitted} placeholder="+91…" value={personal.phone} onChange={(e) => setPersonal({ ...personal, phone: e.target.value })} /></label>
              <label className="atlas-field" style={{ gridColumn: '1 / -1' }}><span className="atlas-label">Current residential address</span><textarea className="atlas-input" rows={2} disabled={submitted} value={personal.current_address} onChange={(e) => setPersonal({ ...personal, current_address: e.target.value })} /></label>
              <label className="atlas-field" style={{ gridColumn: '1 / -1' }}><span className="atlas-label">Permanent address</span><textarea className="atlas-input" rows={2} disabled={submitted} value={personal.permanent_address} onChange={(e) => setPersonal({ ...personal, permanent_address: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Emergency contact name</span><input className="atlas-input" disabled={submitted} value={personal.emergency_name} onChange={(e) => setPersonal({ ...personal, emergency_name: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Relation</span><input className="atlas-input" disabled={submitted} value={personal.emergency_relation} onChange={(e) => setPersonal({ ...personal, emergency_relation: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Emergency phone</span><input className="atlas-input" disabled={submitted} value={personal.emergency_phone} onChange={(e) => setPersonal({ ...personal, emergency_phone: e.target.value })} /></label>
            </div>
          )}

          {step === 2 && (
            <div className="stack">
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'flex', gap: 6, alignItems: 'center' }}>
                <ShieldCheck size={14} color="var(--kesar-500)" /> ID numbers are masked immediately on save. Upload clear PDF, JPG, PNG, or WEBP scans (max 8 MB each) so HR can visually inspect your proof.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                <label className="atlas-field"><span className="atlas-label">PAN Number {invite.kyc_data?.pan_masked ? `(saved: ${invite.kyc_data.pan_masked})` : ''}</span><input className="atlas-input" disabled={submitted} placeholder="ABCDE1234F" value={kyc.pan} onChange={(e) => setKyc({ ...kyc, pan: e.target.value.toUpperCase() })} /></label>
                <label className="atlas-field"><span className="atlas-label">Aadhaar Number {invite.kyc_data?.aadhaar_masked ? `(saved: ${invite.kyc_data.aadhaar_masked})` : ''}</span><input className="atlas-input" disabled={submitted} placeholder="XXXX-XXXX-XXXX" value={kyc.aadhaar} onChange={(e) => setKyc({ ...kyc, aadhaar: e.target.value })} /></label>
                <label className="atlas-field"><span className="atlas-label">Bank Name</span><input className="atlas-input" disabled={submitted} value={kyc.bank_name} onChange={(e) => setKyc({ ...kyc, bank_name: e.target.value })} /></label>
                <label className="atlas-field"><span className="atlas-label">Account Holder Name</span><input className="atlas-input" disabled={submitted} value={kyc.account_holder} onChange={(e) => setKyc({ ...kyc, account_holder: e.target.value })} /></label>
                <label className="atlas-field"><span className="atlas-label">Account Number {invite.kyc_data?.account_masked ? `(saved: ${invite.kyc_data.account_masked})` : ''}</span><input className="atlas-input" disabled={submitted} value={kyc.account_number} onChange={(e) => setKyc({ ...kyc, account_number: e.target.value })} /></label>
                <label className="atlas-field"><span className="atlas-label">IFSC Code</span><input className="atlas-input" disabled={submitted} value={kyc.ifsc} onChange={(e) => setKyc({ ...kyc, ifsc: e.target.value.toUpperCase() })} /></label>
              </div>

              <h3 style={{ margin: '8px 0 0' }}>Upload Document Proofs</h3>
              {REQUIRED_PROOFS.map((slot) => {
                const uploaded = proofs.find((p) => p.doc_type === slot.docType);
                return (
                  <div key={slot.docType} className="list-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                    <div className="list-row-main">
                      <div className="list-row-title">{slot.title} {uploaded && <span className={`badge ${uploaded.review_status === 'verified' ? 'badge-success' : uploaded.review_status === 'rejected' ? 'badge-danger' : 'badge-yellow'}`} style={{ marginLeft: 6, fontSize: '0.62rem' }}>{uploaded.review_status}</span>}</div>
                      <div className="card-sub">{uploaded ? `${uploaded.file_name} (${Math.max(1, Math.round(uploaded.file_size_bytes / 1024))} KB)` : slot.hint}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {uploaded && (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => setPreview({
                            title: uploaded.title,
                            fileName: uploaded.file_name,
                            mimeType: uploaded.mime_type,
                            fileSizeBytes: uploaded.file_size_bytes,
                            directUrl: `${SUPABASE_URL}/functions/v1/onboarding-invite/proof/${uploaded.id}?token=${encodeURIComponent(token)}`,
                            referenceMasked: uploaded.doc_number_masked,
                            status: uploaded.review_status,
                            reviewComment: uploaded.review_comment,
                          })}
                        >
                          <Eye size={12} /> Preview
                        </button>
                      )}
                      {!submitted && (
                        <label className="btn btn-primary btn-sm" style={{ cursor: 'pointer' }}>
                          {uploadingType === slot.docType ? <Loader2 size={12} className="animate-spin" /> : <FileUp size={12} />}
                          {uploaded ? 'Replace' : 'Upload'}
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.webp"
                            style={{ display: 'none' }}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleUpload(slot.docType, slot.title, f);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}

              {preview && <DocumentProofPreview proof={preview} onClose={() => setPreview(null)} />}
            </div>
          )}

          {step === 3 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <label className="atlas-field"><span className="atlas-label">Highest degree</span><input className="atlas-input" disabled={submitted} value={edu.highest_degree} onChange={(e) => setEdu({ ...edu, highest_degree: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Institution / University</span><input className="atlas-input" disabled={submitted} value={edu.institution} onChange={(e) => setEdu({ ...edu, institution: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Passing year</span><input className="atlas-input" disabled={submitted} value={edu.passing_year} onChange={(e) => setEdu({ ...edu, passing_year: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Previous employer (optional)</span><input className="atlas-input" disabled={submitted} value={edu.previous_employer} onChange={(e) => setEdu({ ...edu, previous_employer: e.target.value })} /></label>
              <label className="atlas-field"><span className="atlas-label">Last designation (optional)</span><input className="atlas-input" disabled={submitted} value={edu.last_designation} onChange={(e) => setEdu({ ...edu, last_designation: e.target.value })} /></label>
            </div>
          )}

          {step === 4 && (
            <div className="stack">
              <div style={{ fontSize: '0.84rem', lineHeight: 1.6 }}>
                <strong>Summary:</strong> {personal.full_name} · {invite.job_title} · Joining {fmtDate(invite.joining_date)} · Probation: {probLabel}
                <br />
                <strong>Uploaded Proofs:</strong> {proofs.length} file(s) ready for HR visual verification.
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.82rem', cursor: 'pointer' }}>
                <input type="checkbox" disabled={submitted} checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>I confirm the details and proofs uploaded above are accurate, acknowledge the company handbook summary, and consent to HR processing my onboarding data under applicable privacy regulations.</span>
              </label>
              {submitted && (
                <div className="list-row">
                  <CheckCircle2 size={16} color="var(--kesar-500)" />
                  <span className="list-row-main">Your onboarding form has been submitted ({invite.status}). HR will review your proofs and follow up before your joining date.</span>
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
            <button type="button" className="btn btn-outline btn-sm" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>Back</button>
            <div style={{ display: 'flex', gap: 8 }}>
              {!submitted && (
                <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void handleSave(false)}>Save Draft</button>
              )}
              {step < STEPS.length - 1 ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setStep((s) => s + 1)}>Next</button>
              ) : !submitted ? (
                <button type="button" className="btn btn-primary btn-sm" disabled={busy || !consent} onClick={() => void handleSave(true)}>
                  {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Submit to HR
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
