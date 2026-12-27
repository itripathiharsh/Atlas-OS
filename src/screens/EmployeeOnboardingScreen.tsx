import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Eye,
  FileCheck,
  FileUp,
  Laptop,
  LayoutTemplate,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hrms2026Service, type CandidateItem } from '../services/hrms2026Service';
import { ReadyToJoin } from '../components/hiring/HiringSummary';
import { readyToJoin } from '../lib/hiringPipeline';
import { supabase } from '../lib/supabase';
import { dayFromNow, formatDay, getLocalDateString } from '../lib/dateUtils';
import { AtlasDialog } from '../components/AtlasDialog';
import { hasSomethingToRead } from '../lib/reading';
import { documentsVaultService } from '../services/documentsVaultService';
import { DOC_STATUS_TEXT, DocumentProofPreview, ProofPreviewTarget } from '../components/onboarding/DocumentProofPreview';
import {
  CandidateInvite,
  ONBOARDING_STAGES,
  OnboardingDashboard,
  OnboardingTemplate,
  onboardingAddonService,
} from '../services/onboardingAddonService';

interface EmployeeOnboardingScreenProps {
  navigate: (path: string) => void;
}

type MainTab = 'journeys' | 'candidates' | 'templates';
type DetailTab = 'tasks' | 'documents' | 'assets' | 'probation' | 'welcome';

const PROBATION_TEXT: Record<string, string> = {
  not_started: 'Not started',
  in_probation: 'On probation',
  confirmed: 'Confirmed',
  extended: 'Extended',
  terminated: 'Ended',
};
const OWNER_TEXT: Record<string, string> = { hr: 'HR', admin: 'IT / Admin', manager: 'Manager', employee: 'New joiner' };
const REVIEW_TEXT: Record<string, string> = { confirm: 'Confirm employment', extend: 'Extend probation', terminate: 'End employment' };
const probationLength = (j: { probation_value?: number; probation_unit?: string }) => {
  const n = j.probation_value ?? 6;
  return n === 0 ? 'No probation' : `${n} ${(j.probation_unit || 'months').replace(/s$/, '')}${n === 1 ? '' : 's'}`;
};

const DEFAULT_AGENDA = [
  { time: '10:00 AM', title: 'Welcome & IT setup check', owner: 'IT / HR' },
  { time: '11:30 AM', title: 'Company overview & handbook walkthrough', owner: 'HR' },
  { time: '02:30 PM', title: 'Team introduction & 30-day goals', owner: 'Reporting Manager' },
];

export const EmployeeOnboardingScreen: React.FC<EmployeeOnboardingScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const isHrAdmin = ['hr', 'admin', 'super_admin'].includes(user?.role || '');
  // Everyone else sees only their own joining checklist.
  const managesOthers = isHrAdmin || ['team_lead', 'manager', 'ceo'].includes(user?.role || '');

  const [tab, setTab] = useState<MainTab>('journeys');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [dash, setDash] = useState<OnboardingDashboard | null>(null);
  const [templates, setTemplates] = useState<OnboardingTemplate[]>([]);
  const [invites, setInvites] = useState<CandidateInvite[]>([]);
  const [hires, setHires] = useState<CandidateItem[]>([]);
  const [stockAssets, setStockAssets] = useState<any[]>([]);
  const [depts, setDepts] = useState<Array<{ id: string; name: string }>>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [profiles, setProfiles] = useState<Array<{ id: string; name: string; email: string }>>([]);

  // Filters
  const [fDept, setFDept] = useState('');
  const [fBranch, setFBranch] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fFrom, setFFrom] = useState('');

  // Start journey modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newUserId, setNewUserId] = useState('');
  const [newStart, setNewStart] = useState(getLocalDateString());
  const [newTplId, setNewTplId] = useState('');
  const [newProbVal, setNewProbVal] = useState(6);
  const [newProbUnit, setNewProbUnit] = useState<'days' | 'months'>('months');
  const [newWelcome, setNewWelcome] = useState('Welcome to the team! Please upload your ID, address, and bank proofs before Day 1.');

  // Invite candidate modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invForm, setInvForm] = useState({
    candidateName: '',
    candidateEmail: '',
    jobTitle: '',
    joiningDate: dayFromNow(7),
    departmentId: '',
    branchId: '',
    templateId: '',
    probationValue: 3,
    probationUnit: 'months' as 'days' | 'months',
    welcomeMessage: 'Welcome! Please complete your pre-joining form and upload clear scans of your KYC, address, bank, and education proofs.',
    handbookSummary: 'Standard working hours: 9:30 AM – 6:30 PM IST. Leave policies, code of conduct, and privacy rules apply from Day 1.',
    orientationTime: '10:00 AM IST',
    orientationMeetingUrl: '',
  });
  const [lastInviteUrl, setLastInviteUrl] = useState<string | null>(null);

  // Candidate review modal
  const [activeInvite, setActiveInvite] = useState<CandidateInvite | null>(null);
  const [candPreview, setCandPreview] = useState<ProofPreviewTarget | null>(null);
  const [convertUserId, setConvertUserId] = useState('');

  // Template modal
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplCat, setTplCat] = useState('full_time');
  const [tplProbVal, setTplProbVal] = useState(6);
  const [tplProbUnit, setTplProbUnit] = useState<'days' | 'months'>('months');
  const [tplTaskText, setTplTaskText] = useState('Collect PAN, Aadhaar & address proofs\nProvision laptop & SSO\nSchedule manager welcome 1:1');

  // Journey detail modal
  const [selected, setSelected] = useState<OnboardingDashboard['journeys'][0] | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('tasks');
  const [details, setDetails] = useState<{ items: any[]; documents: any[]; assets: any[]; equipment: any[]; reviews: any[] }>({ items: [], documents: [], assets: [], equipment: [], reviews: [] });
  const [askTitle, setAskTitle] = useState('');
  const isMine = Boolean(selected && selected.user_id === user?.id);
  /** Must-read policies this person has not read yet. null until we know. */
  const [policiesLeft, setPoliciesLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!isMine) return undefined;
    let stopped = false;
    Promise.all([documentsVaultService.getCompanyDocuments(), documentsVaultService.getAcknowledgements()])
      .then(([docs, acks]) => {
        if (stopped) return;
        setPoliciesLeft(docs.filter((d) => d.active !== false && d.requires_ack && hasSomethingToRead({ body: d.body, fileId: d.file_id })
          && !acks.some((a) => a.company_doc_id === d.id && a.user_id === user?.id && a.version === d.version)).length);
      })
      .catch(() => undefined); // The line then just asks them to read the policies.
    return () => {
      stopped = true;
    };
  }, [isMine, user?.id]);

  // Document upload & preview state
  const [uploadingDocId, setUploadingDocId] = useState<string | null>(null);
  const [uploadMeta, setUploadMeta] = useState<{ file: File | null; ref: string; authority: string; issue: string; expiry: string; notes: string }>({ file: null, ref: '', authority: '', issue: '', expiry: '', notes: '' });
  const [docPreview, setDocPreview] = useState<{ doc: any; target: ProofPreviewTarget } | null>(null);
  const [docReviewComment, setDocReviewComment] = useState('');

  // Dynamic asset form
  const [assetStockId, setAssetStockId] = useState('');
  const [assetCat, setAssetCat] = useState('laptop');
  const [assetLabel, setAssetLabel] = useState('');
  const [assetSerial, setAssetSerial] = useState('');
  const [assetCondition, setAssetCondition] = useState<'new' | 'good' | 'refurbished'>('new');
  const [assetReturnDate, setAssetReturnDate] = useState('');
  const [assetSpecs, setAssetSpecs] = useState<Record<string, string>>({});

  // Editable probation state
  const [probStart, setProbStart] = useState('');
  const [probVal, setProbVal] = useState(6);
  const [probUnit, setProbUnit] = useState<'days' | 'months'>('months');
  const [probCustomEnd, setProbCustomEnd] = useState('');
  const [probFeedback, setProbFeedback] = useState('');
  const [probRec, setProbRec] = useState<'confirm' | 'extend' | 'terminate'>('confirm');
  const [probApply, setProbApply] = useState(false);

  // Welcome state
  const [welForm, setWelForm] = useState({
    message: '',
    orientationDate: '',
    orientationTime: '10:00 AM IST',
    meetingUrl: '',
    hostId: '',
    handbook: '',
    agendaText: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, tRes, depRes, brRes, prRes, invRes, stockRes, hireRes] = await Promise.allSettled([
        onboardingAddonService.getDashboard({ deptId: fDept || undefined, branchId: fBranch || undefined, status: fStatus || undefined, fromDate: fFrom || undefined }),
        onboardingAddonService.getTemplates(),
        supabase.from('departments').select('id, name').order('name'),
        supabase.from('branches').select('id, name').order('name'),
        isHrAdmin ? supabase.from('profiles').select('id, name, email').eq('account_status', 'active').order('name') : Promise.resolve({ data: [] }),
        isHrAdmin ? onboardingAddonService.getCandidateInvites() : Promise.resolve([]),
        isHrAdmin ? onboardingAddonService.getInStockAssets() : Promise.resolve([]),
        isHrAdmin ? hrms2026Service.getCandidates() : Promise.resolve([]),
      ]);
      if (dRes.status === 'fulfilled') setDash(dRes.value);
      else throw dRes.reason;
      if (tRes.status === 'fulfilled') setTemplates(tRes.value);
      if (depRes.status === 'fulfilled') setDepts((depRes.value as any).data || []);
      if (brRes.status === 'fulfilled') setBranches((brRes.value as any).data || []);
      if (prRes.status === 'fulfilled') setProfiles((prRes.value as any).data || []);
      if (invRes.status === 'fulfilled') setInvites(invRes.value as CandidateInvite[]);
      if (stockRes.status === 'fulfilled') setStockAssets(stockRes.value as any[]);
      if (hireRes.status === 'fulfilled') setHires(hireRes.value);
    } catch (e: any) {
      setError(e?.message || 'Could not load Employee Onboarding data.');
    } finally {
      setLoading(false);
    }
  }, [fDept, fBranch, fStatus, fFrom, isHrAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const hydrateSelectedFields = (j: OnboardingDashboard['journeys'][0]) => {
    setProbStart(j.probation_start_date || j.start_date);
    setProbVal(j.probation_value ?? 6);
    setProbUnit((j.probation_unit as 'days' | 'months') || 'months');
    setProbCustomEnd(j.probation_end_date || '');
    const agenda = Array.isArray(j.day_one_agenda) && j.day_one_agenda.length > 0 ? j.day_one_agenda : DEFAULT_AGENDA;
    setWelForm({
      message: j.welcome_message || 'Welcome to the team! Please finish your pre-joining checklist before Day 1.',
      orientationDate: j.orientation_date || j.start_date,
      orientationTime: j.orientation_time || '10:00 AM IST',
      meetingUrl: j.orientation_meeting_url || '',
      hostId: j.orientation_host_id || '',
      handbook: j.handbook_summary || 'Standard working hours, leave policy, code of conduct, and privacy guidelines apply from Day 1.',
      agendaText: agenda.map((a) => `${a.time} | ${a.title} | ${a.owner}`).join('\n'),
    });
  };

  const openJourney = async (j: OnboardingDashboard['journeys'][0]) => {
    setNotice(null);
    setError(null);
    setDetails({ items: [], documents: [], assets: [], equipment: [], reviews: [] });
    setSelected(j);
    hydrateSelectedFields(j);
    setDocPreview(null);
    setUploadingDocId(null);
    setDetailTab('tasks');
    try {
      setDetails(await onboardingAddonService.getJourneyDetails(j.id, j.user_id));
    } catch (e: any) {
      setError(e?.message || 'Could not load journey details.');
    }
  };

  const refreshSelected = async (id: string) => {
    const det = await onboardingAddonService.getJourneyDetails(id, selected?.user_id || '');
    setDetails(det);
    const fresh = await onboardingAddonService.getDashboard({ deptId: fDept || undefined, branchId: fBranch || undefined, status: fStatus || undefined, fromDate: fFrom || undefined });
    setDash(fresh);
    const match = fresh.journeys.find((x) => x.id === id);
    if (match) {
      setSelected(match);
      hydrateSelectedFields(match);
    }
    if (isHrAdmin) {
      setStockAssets(await onboardingAddonService.getInStockAssets());
      setInvites(await onboardingAddonService.getCandidateInvites());
    }
  };

  /** Runs one change on the open checklist and always says how it went. */
  const act = async (change: () => Promise<unknown>, done?: string) => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await change();
      await refreshSelected(selected.id);
      if (done) setNotice(done);
    } catch (e: any) {
      setError(e?.message || 'That did not work. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const mayTick = (it: any) =>
    isHrAdmin || it.assignee_id === user?.id || (it.owner_role === 'employee' && isMine) || (it.owner_role === 'manager' && !isMine && managesOthers);

  const handleCreateJourney = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserId) return;
    setBusy(true);
    setError(null);
    try {
      await onboardingAddonService.createJourney({
        userId: newUserId,
        startDate: newStart,
        templateId: newTplId || null,
        probationValue: newProbVal,
        probationUnit: newProbUnit,
        welcomeMessage: newWelcome,
      });
      setCreateOpen(false);
      setNotice('Onboarding journey created, tasks assigned, documents queued, and welcome notification sent.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not start onboarding journey.');
    } finally {
      setBusy(false);
    }
  };

  // Someone who said yes in Hirewise: open the invite with their details filled in.
  const startFromHire = useCallback((hireId: string) => {
    void (async () => {
      try {
        const [candidates, jobs] = await Promise.all([hrms2026Service.getCandidates(), hrms2026Service.getJobOpenings()]);
        const hire = candidates.find((c) => c.id === hireId);
        if (!hire || hire.stage !== 'hired' || hire.applicant_id) {
          setError('Onboarding starts once the candidate has accepted an offer in Hirewise.');
          return;
        }
        setTab('candidates');
        if (invites.some((i) => i.candidate_email.toLowerCase() === hire.email.toLowerCase())) {
          setNotice(`${hire.name} already has a joining invite.`);
          return;
        }
        const department = jobs.find((j) => j.id === hire.job_id)?.department;
        setInvForm((f) => ({
          ...f,
          candidateName: hire.name,
          candidateEmail: hire.email,
          jobTitle: hire.role_title,
          joiningDate: hire.joining_date && hire.joining_date >= getLocalDateString() ? hire.joining_date : dayFromNow(7),
          departmentId: depts.find((d) => d.name === department)?.id || '',
        }));
        setInviteOpen(true);
      } catch (err: any) {
        setError(err?.message || 'Could not load the hire from Hirewise.');
      }
    })();
  }, [invites, depts]);

  // The link in the notification, and on the Hirewise page.
  useEffect(() => {
    const hireId = window.location.pathname.match(/^\/onboarding\/from-hire\/([^/]+)$/)?.[1];
    if (!hireId || loading || !isHrAdmin) return;
    window.history.replaceState(window.history.state, '', '/onboarding');
    startFromHire(hireId);
  }, [loading, isHrAdmin, startFromHire]);

  const handleInviteCandidate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await onboardingAddonService.createCandidateInvite({
        candidateName: invForm.candidateName,
        candidateEmail: invForm.candidateEmail,
        jobTitle: invForm.jobTitle,
        joiningDate: invForm.joiningDate,
        departmentId: invForm.departmentId || null,
        branchId: invForm.branchId || null,
        templateId: invForm.templateId || null,
        probationValue: invForm.probationValue,
        probationUnit: invForm.probationUnit,
        welcomeMessage: invForm.welcomeMessage,
        handbookSummary: invForm.handbookSummary,
        orientationTime: invForm.orientationTime,
        orientationMeetingUrl: invForm.orientationMeetingUrl,
      });
      setLastInviteUrl(res.portalUrl);
      setNotice(`Invite generated for ${invForm.candidateName}. Share the link below — no Atlas account needed to fill it.`);
      setTab('candidates');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not create candidate invite.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim()) return;
    setBusy(true);
    try {
      const items = tplTaskText.split('\n').map((s) => s.trim()).filter(Boolean).map((title) => ({ title, owner_role: 'hr', due_offset_days: 2 }));
      await onboardingAddonService.createTemplate({
        name: tplName.trim(),
        employee_category: tplCat,
        default_probation_value: tplProbVal,
        default_probation_unit: tplProbUnit,
        items,
      });
      setTplOpen(false);
      setTplName('');
      setNotice('Reusable onboarding template created.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to create template.');
    } finally {
      setBusy(false);
    }
  };

  const specFieldsForCategory = (cat: string): Array<{ key: string; label: string; placeholder: string }> => {
    if (cat === 'laptop' || cat === 'desktop') return [
      { key: 'ram', label: 'RAM', placeholder: 'e.g. 16 GB' },
      { key: 'storage', label: 'Storage', placeholder: 'e.g. 512 GB SSD' },
      { key: 'charger', label: 'Charger / Accessories', placeholder: 'e.g. 67W USB-C + bag' },
    ];
    if (cat === 'mobile') return [
      { key: 'imei', label: 'IMEI', placeholder: 'Last 6 or full IMEI' },
      { key: 'carrier', label: 'SIM / Carrier', placeholder: 'e.g. Airtel Corporate' },
    ];
    if (cat === 'id_card') return [
      { key: 'badge_number', label: 'Badge #', placeholder: 'e.g. BLR-042' },
      { key: 'access_zones', label: 'Access Zones', placeholder: 'e.g. Floor 4, Lab' },
    ];
    if (cat === 'access_credentials') return [
      { key: 'accounts', label: 'Provisioned Systems', placeholder: 'e.g. Email, SSO, VPN, GitHub' },
      { key: 'mfa', label: 'MFA Enforced', placeholder: 'e.g. Yes (TOTP)' },
    ];
    return [{ key: 'details', label: 'Asset Details', placeholder: 'Specs / notes' }];
  };

  const k = dash?.kpis;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
          <div style={{ flex: '1 1 420px' }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow"><UserPlus size={11} /> Onboarding</span>
            </div>
            <h1 className="hero-title">{managesOthers ? <>Employee <em>onboarding</em></> : <>Your first <em>weeks</em></>}</h1>
            <p className="hero-subtitle">
              {isHrAdmin
                ? 'Invite new hires, check their documents, hand out laptops and follow everyone through to the end of probation.'
                : managesOthers
                ? 'New joiners on your team, what is left on their checklist and when their probation ends.'
                : 'What is left to do before you are fully set up: your tasks, documents, laptop and probation.'}
            </p>
          </div>
          {isHrAdmin && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => { setLastInviteUrl(null); setInviteOpen(true); }}>
                <Mail size={14} /> Invite Candidate
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setTplOpen(true)}>
                <LayoutTemplate size={14} /> New Template
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}>
                <Plus size={14} /> Start Journey
              </button>
            </div>
          )}
        </div>
      </section>

      <div className="page-container">
        {(notice || error) && (
          <div role="status" className={`list-row ${error ? 'tone-danger' : ''}`} style={{ marginBottom: 14 }}>
            <span className={`tone-icon ${error ? 'danger' : 'teal'}`}>{error ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}</span>
            <span className="list-row-main" style={{ whiteSpace: 'normal' }}>{error || notice}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setNotice(null); setError(null); }}>Dismiss</button>
          </div>
        )}

        {lastInviteUrl && (
          <div className="atlas-card card-body" style={{ marginBottom: 14, borderLeft: '3px solid var(--kesar-500)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ fontSize: '0.8rem' }}>
              <strong>Candidate Pre-Joining Link (shown once — copy &amp; send):</strong>
              <div style={{ marginTop: 4, fontFamily: 'monospace', fontSize: '0.75rem', wordBreak: 'break-all' }}>{lastInviteUrl}</div>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { navigator.clipboard?.writeText(lastInviteUrl); setNotice('Invite link copied to clipboard.'); }}>
              <Copy size={12} /> Copy Link
            </button>
          </div>
        )}

        {/* KPIs */}
        {managesOthers && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 18 }}>
          {[
            ['Total Onboarding', k?.total ?? 0],
            ['Upcoming Joiners', k?.upcoming ?? 0],
            ['In Progress', k?.in_progress ?? 0],
            ['Completed', k?.completed ?? 0],
            ['Overdue Tasks', k?.overdue_tasks ?? 0],
            ['Pending Proofs', k?.pending_documents ?? 0],
            ...(isHrAdmin ? [['Open Invites', k?.candidate_invites_open ?? invites.filter((i) => i.status !== 'converted').length]] : []),
            ['Completion', `${k?.completion_pct ?? 0}%`],
          ].map(([label, val]) => (
            <div key={String(label)} className="atlas-card" style={{ padding: '0.9rem 1rem' }}>
              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{label}</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 700, marginTop: 4 }} className="tabular-nums">{val}</div>
            </div>
          ))}
        </div>}

        {isHrAdmin && !loading && <ReadyToJoin people={readyToJoin(hires, invites, profiles)} onStart={startFromHire} />}

        {/* Tabs */}
        {managesOthers && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className={`btn btn-sm ${tab === 'journeys' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('journeys')}>
              <ClipboardList size={13} /> Journeys ({dash?.journeys.length ?? 0})
            </button>
            {isHrAdmin && (
              <button type="button" className={`btn btn-sm ${tab === 'candidates' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('candidates')}>
                <Users size={13} /> Candidate Invites ({invites.length})
              </button>
            )}
            <button type="button" className={`btn btn-sm ${tab === 'templates' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('templates')}>
              <LayoutTemplate size={13} /> Templates ({templates.length})
            </button>
          </div>
          {tab === 'journeys' && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <select className="atlas-input" style={{ width: 'auto' }} value={fDept} onChange={(e) => setFDept(e.target.value)}>
                <option value="">All Departments</option>
                {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select className="atlas-input" style={{ width: 'auto' }} value={fBranch} onChange={(e) => setFBranch(e.target.value)}>
                <option value="">All Branches</option>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <select className="atlas-input" style={{ width: 'auto' }} value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
                <option value="">All Status</option>
                <option value="upcoming">Upcoming</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
              <input className="atlas-input" style={{ width: 'auto' }} type="date" value={fFrom} onChange={(e) => setFFrom(e.target.value)} />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => void loadAll()} aria-label="Refresh"><RefreshCw size={12} /></button>
            </div>
          )}
        </div>}

        {loading ? (
          <div className="skeleton" style={{ height: 220, borderRadius: 'var(--radius-xl)' }} />
        ) : tab === 'journeys' ? (
          <div className="atlas-card" style={{ padding: '0.75rem' }}>
            {!dash?.journeys.length ? (
              <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
                {isHrAdmin
                  ? <>Nobody is joining right now. Use <strong>Invite Candidate</strong> for a new hire, or <strong>Start Journey</strong> for someone who already has an account.</>
                  : managesOthers ? 'Nobody on your team is joining right now.' : 'You are all set. There is nothing left on your joining checklist.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {dash.journeys.map((j) => (
                  <div key={j.id} className="list-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                    <div className="list-row-main">
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>{j.employee_name}</strong>
                        <span className="badge badge-outline" style={{ fontSize: '0.62rem' }}>{j.status.replace(/_/g, ' ')}</span>
                        {managesOthers && <span className="badge badge-yellow" style={{ fontSize: '0.62rem' }}>{ONBOARDING_STAGES.find((st) => st.key === j.stage)?.label || j.stage}</span>}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        {[j.department_name, j.branch_name].filter(Boolean).join(' · ')}{j.department_name || j.branch_name ? ' · ' : ''}Joined {formatDay(j.start_date)} · {j.done_tasks} of {j.total_tasks} tasks done{j.total_docs ? ` · ${j.verified_docs} of ${j.total_docs} documents checked` : ''} · {j.probation_end_date ? `Probation until ${formatDay(j.probation_end_date)}` : 'Probation dates not set'}
                      </div>
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void openJourney(j)}>{isHrAdmin ? 'Manage' : 'Open checklist'}</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : tab === 'candidates' ? (
          <div className="atlas-card card-body stack">
            {invites.length === 0 ? (
              <div className="empty-state">No candidates invited yet. Click <strong>Invite Candidate</strong> to generate a secure pre-joining portal link (no login required for the candidate).</div>
            ) : invites.map((inv) => (
              <div key={inv.id} className="list-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div className="list-row-main">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong>{inv.candidate_name}</strong>
                    <span className="badge badge-outline" style={{ fontSize: '0.62rem' }}>{inv.job_title}</span>
                    <span className={`badge ${inv.status === 'converted' ? 'badge-success' : inv.status === 'submitted' ? 'badge-yellow' : inv.status === 'changes_requested' ? 'badge-danger' : 'badge-outline'}`} style={{ fontSize: '0.62rem' }}>
                      {inv.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="card-sub">
                    {inv.candidate_email} · Joining {inv.joining_date} · Probation: {inv.probation_value === 0 ? 'None' : `${inv.probation_value} ${inv.probation_unit}`} · Proofs uploaded: {inv.proofs?.length ?? 0} · Link ends `…{inv.token_hint}`
                  </div>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => { setActiveInvite(inv); setCandPreview(null); }}>
                  <Eye size={12} /> Review Submission
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))' }}>
            {templates.map((t) => (
              <div key={t.id} className="atlas-card" style={{ padding: '1rem 1.2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: '0.96rem' }}>{t.name}</strong>
                  {t.is_default && <span className="badge badge-yellow" style={{ fontSize: '0.62rem' }}>Default</span>}
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  {t.employee_category} · Default probation: {t.default_probation_value === 0 ? 'None' : `${t.default_probation_value ?? t.default_probation_months} ${t.default_probation_unit || 'months'}`}
                </div>
                <ul style={{ margin: '10px 0 0', paddingLeft: 16, fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {(t.items || []).map((i) => <li key={i.id}>{i.title} <span style={{ opacity: 0.65 }}>({i.owner_role})</span></li>)}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Invite Candidate Modal */}
      <AtlasDialog isOpen={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite Candidate to Pre-Joining Portal" subtitle="Creates a secure expiring link — candidate fills details & uploads proofs without needing an Atlas login" titleId="onb-invite-title" maxWidth={560}>
        <form onSubmit={handleInviteCandidate} className="stack" style={{ padding: '1rem 1.35rem 1.35rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label className="atlas-field"><span className="atlas-label">Candidate Name</span><input className="atlas-input" required value={invForm.candidateName} onChange={(e) => setInvForm({ ...invForm, candidateName: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">Candidate Email</span><input className="atlas-input" type="email" required value={invForm.candidateEmail} onChange={(e) => setInvForm({ ...invForm, candidateEmail: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">Job Title / Role</span><input className="atlas-input" required value={invForm.jobTitle} onChange={(e) => setInvForm({ ...invForm, jobTitle: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">Expected Joining Date</span><input className="atlas-input" type="date" required value={invForm.joiningDate} onChange={(e) => setInvForm({ ...invForm, joiningDate: e.target.value })} /></label>
            <label className="atlas-field"><span className="atlas-label">Department</span><select className="atlas-input" value={invForm.departmentId} onChange={(e) => setInvForm({ ...invForm, departmentId: e.target.value })}><option value="">Select…</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label className="atlas-field"><span className="atlas-label">Branch</span><select className="atlas-input" value={invForm.branchId} onChange={(e) => setInvForm({ ...invForm, branchId: e.target.value })}><option value="">Select…</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 2fr', gap: 8 }}>
            <label className="atlas-field"><span className="atlas-label">Probation</span><input className="atlas-input" type="number" min={0} max={730} value={invForm.probationValue} onChange={(e) => setInvForm({ ...invForm, probationValue: Number(e.target.value) })} /></label>
            <label className="atlas-field"><span className="atlas-label">Unit</span><select className="atlas-input" value={invForm.probationUnit} onChange={(e) => setInvForm({ ...invForm, probationUnit: e.target.value as any })}><option value="months">Months</option><option value="days">Days</option></select></label>
            <label className="atlas-field"><span className="atlas-label">Template</span><select className="atlas-input" value={invForm.templateId} onChange={(e) => setInvForm({ ...invForm, templateId: e.target.value })}><option value="">Default checklist</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          </div>
          <label className="atlas-field"><span className="atlas-label">Welcome Message</span><textarea className="atlas-input" rows={2} value={invForm.welcomeMessage} onChange={(e) => setInvForm({ ...invForm, welcomeMessage: e.target.value })} /></label>
          <label className="atlas-field"><span className="atlas-label">Handbook Summary (shown to candidate)</span><textarea className="atlas-input" rows={2} value={invForm.handbookSummary} onChange={(e) => setInvForm({ ...invForm, handbookSummary: e.target.value })} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setInviteOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Generate Invite Link</button>
          </div>
        </form>
      </AtlasDialog>

      {/* Candidate Submission Review Modal */}
      <AtlasDialog isOpen={Boolean(activeInvite)} onClose={() => setActiveInvite(null)} title={activeInvite ? `Candidate · ${activeInvite.candidate_name}` : ''} subtitle={activeInvite ? `${activeInvite.job_title} · ${activeInvite.status.replace(/_/g, ' ')}` : ''} titleId="onb-cand-review" maxWidth={860}>
        {activeInvite && (
          <div className="stack" style={{ padding: '1rem 1.35rem 1.35rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, fontSize: '0.8rem' }}>
              <div className="list-row"><div className="stack" style={{ gap: 2 }}><strong>Personal &amp; Address</strong><span>Phone: {activeInvite.personal_data?.phone || '—'}</span><span>DOB: {activeInvite.personal_data?.dob || '—'}</span><span>Current: {activeInvite.personal_data?.current_address || '—'}</span><span>Emergency: {activeInvite.personal_data?.emergency_name || '—'} ({activeInvite.personal_data?.emergency_phone || '—'})</span></div></div>
              <div className="list-row"><div className="stack" style={{ gap: 2 }}><strong>KYC &amp; Bank (masked)</strong><span>PAN: {activeInvite.kyc_data?.pan_masked || '—'}</span><span>Aadhaar: {activeInvite.kyc_data?.aadhaar_masked || '—'}</span><span>Bank: {activeInvite.kyc_data?.bank_name || '—'} ({activeInvite.kyc_data?.ifsc || '—'})</span><span>Acct: {activeInvite.kyc_data?.account_masked || '—'}</span></div></div>
              <div className="list-row"><div className="stack" style={{ gap: 2 }}><strong>Education &amp; Prior Role</strong><span>Degree: {activeInvite.education_data?.highest_degree || '—'}</span><span>College: {activeInvite.education_data?.institution || '—'}</span><span>Prev: {activeInvite.education_data?.previous_employer || '—'}</span><span>Consent: {activeInvite.dpdp_consent_at ? 'Signed' : 'Pending'}</span></div></div>
            </div>

            <h4 style={{ margin: '6px 0 0' }}>Uploaded Proofs ({activeInvite.proofs?.length ?? 0})</h4>
            {!(activeInvite.proofs?.length) ? (
              <div className="empty-state">Candidate has not uploaded any proof scans yet.</div>
            ) : (activeInvite.proofs || []).map((pf) => (
              <div key={pf.id} className="list-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div className="list-row-main">
                  <div className="list-row-title">{pf.title} <span className={`badge ${pf.review_status === 'verified' ? 'badge-success' : pf.review_status === 'rejected' ? 'badge-danger' : 'badge-yellow'}`} style={{ fontSize: '0.62rem' }}>{pf.review_status}</span></div>
                  <div className="card-sub">{pf.file_name} · {Math.max(1, Math.round(pf.file_size_bytes / 1024))} KB {pf.doc_number_masked ? `· Ref: ${pf.doc_number_masked}` : ''}</div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setCandPreview({ title: pf.title, fileName: pf.file_name, mimeType: pf.mime_type, fileSizeBytes: pf.file_size_bytes, storagePath: pf.storage_path, referenceMasked: pf.doc_number_masked, issuingAuthority: pf.issuing_authority, expiryDate: pf.expiry_date, status: pf.review_status, reviewComment: pf.review_comment })}><Eye size={12} /> Preview Proof</button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={async () => { await onboardingAddonService.reviewCandidateProof(pf.id, 'verified', 'Proof verified visually by HR'); const fresh = await onboardingAddonService.getCandidateInvites(); setInvites(fresh); setActiveInvite(fresh.find((x) => x.id === activeInvite.id) || null); }}>Verify</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={async () => { const c = window.prompt('Reason for resubmission?') || 'Please upload a clearer scan'; await onboardingAddonService.reviewCandidateProof(pf.id, 'resubmission_requested', c); const fresh = await onboardingAddonService.getCandidateInvites(); setInvites(fresh); setActiveInvite(fresh.find((x) => x.id === activeInvite.id) || null); }}>Resubmit</button>
                </div>
              </div>
            ))}

            {candPreview && <DocumentProofPreview proof={candPreview} onClose={() => setCandPreview(null)} />}

            {activeInvite.status !== 'converted' && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                <select className="atlas-input" style={{ flex: 1, minWidth: 220 }} value={convertUserId} onChange={(e) => setConvertUserId(e.target.value)}>
                  <option value="">Select Atlas profile to attach &amp; convert…</option>
                  {profiles.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.email})</option>)}
                </select>
                <button type="button" className="btn btn-primary btn-sm" disabled={!convertUserId} onClick={async () => {
                  try {
                    await onboardingAddonService.convertCandidateInvite(activeInvite.id, convertUserId);
                    setNotice('Candidate converted to active Onboarding Journey with all uploaded proofs & custom probation!');
                    setActiveInvite(null);
                    await loadAll();
                  } catch (err2: any) { setError(err2?.message); }
                }}>Convert to Journey</button>
              </div>
            )}
          </div>
        )}
      </AtlasDialog>

      {/* Start Journey Modal */}
      <AtlasDialog isOpen={createOpen} onClose={() => setCreateOpen(false)} title="Start Onboarding Journey" subtitle="Assigns template tasks, seeds proofs, sets custom probation & notifies employee" titleId="onb-create-title" maxWidth={500}>
        <form onSubmit={handleCreateJourney} style={{ display: 'grid', gap: 12, padding: '1.1rem 1.35rem 1.35rem' }}>
          <label className="atlas-field"><span className="atlas-label">Employee</span><select className="atlas-input" required value={newUserId} onChange={(e) => setNewUserId(e.target.value)}><option value="">Select employee…</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.email})</option>)}</select></label>
          <label className="atlas-field"><span className="atlas-label">Joining date</span><input className="atlas-input" type="date" required value={newStart} onChange={(e) => setNewStart(e.target.value)} /></label>
          <label className="atlas-field"><span className="atlas-label">Template</span><select className="atlas-input" value={newTplId} onChange={(e) => setNewTplId(e.target.value)}><option value="">Default checklist</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label className="atlas-field"><span className="atlas-label">Probation Duration (0 = none)</span><input className="atlas-input" type="number" min={0} max={730} value={newProbVal} onChange={(e) => setNewProbVal(Number(e.target.value))} /></label>
            <label className="atlas-field"><span className="atlas-label">Unit</span><select className="atlas-input" value={newProbUnit} onChange={(e) => setNewProbUnit(e.target.value as any)}><option value="months">Months</option><option value="days">Days</option></select></label>
          </div>
          <label className="atlas-field"><span className="atlas-label">Welcome message</span><textarea className="atlas-input" rows={2} value={newWelcome} onChange={(e) => setNewWelcome(e.target.value)} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Create Journey</button>
          </div>
        </form>
      </AtlasDialog>

      {/* Template Modal */}
      <AtlasDialog isOpen={tplOpen} onClose={() => setTplOpen(false)} title="New Onboarding Template" titleId="onb-tpl-title" maxWidth={480}>
        <form onSubmit={handleCreateTemplate} style={{ display: 'grid', gap: 12, padding: '1.1rem 1.35rem 1.35rem' }}>
          <label className="atlas-field"><span className="atlas-label">Template name</span><input className="atlas-input" required value={tplName} onChange={(e) => setTplName(e.target.value)} placeholder="e.g. Engineering Senior Hire" /></label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <label className="atlas-field"><span className="atlas-label">Category</span><input className="atlas-input" value={tplCat} onChange={(e) => setTplCat(e.target.value)} /></label>
            <label className="atlas-field"><span className="atlas-label">Probation</span><input className="atlas-input" type="number" min={0} max={730} value={tplProbVal} onChange={(e) => setTplProbVal(Number(e.target.value))} /></label>
            <label className="atlas-field"><span className="atlas-label">Unit</span><select className="atlas-input" value={tplProbUnit} onChange={(e) => setTplProbUnit(e.target.value as any)}><option value="months">Months</option><option value="days">Days</option></select></label>
          </div>
          <label className="atlas-field"><span className="atlas-label">Checklist tasks (one per line)</span><textarea className="atlas-input" rows={4} value={tplTaskText} onChange={(e) => setTplTaskText(e.target.value)} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setTplOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Save Template</button>
          </div>
        </form>
      </AtlasDialog>

      {/* Journey Detail Modal (5 Upgraded Tabs) */}
      <AtlasDialog isOpen={Boolean(selected)} onClose={() => setSelected(null)} title={selected ? (isMine ? 'Your joining checklist' : `Onboarding · ${selected.employee_name}`) : ''} subtitle={selected ? `${selected.status === 'upcoming' ? 'Joining' : 'Joined'} ${formatDay(selected.start_date)}${managesOthers ? ` · ${ONBOARDING_STAGES.find((st) => st.key === selected.stage)?.label || selected.stage}` : ''}` : ''} titleId="onb-detail-title" maxWidth={920}>
        {selected && (
          <div style={{ padding: '1rem 1.35rem 1.35rem', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="onb-tabs">
              <div className="seg" role="tablist" aria-label="Joining checklist">
                {([['tasks', 'Checklist'], ['documents', 'Documents'], ['assets', 'Equipment'], ['probation', 'Probation'], ['welcome', 'Welcome']] as Array<[DetailTab, string]>)
                  // Documents are between the new joiner and HR.
                  .filter(([k2]) => k2 !== 'documents' || isMine || isHrAdmin)
                  .map(([k2, l]) => (
                    <button key={k2} type="button" role="tab" aria-selected={detailTab === k2} onClick={() => { setDetailTab(k2); setNotice(null); setError(null); }}>{l}</button>
                  ))}
              </div>
            </div>

            {(notice || error) && (
              <div role={error ? 'alert' : 'status'} className={`list-row ${error ? 'tone-danger' : ''}`}>
                <span className={`tone-icon ${error ? 'danger' : 'teal'}`}>{error ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}</span>
                <span className="list-row-main" style={{ whiteSpace: 'normal' }}>{error || notice}</span>
              </div>
            )}

            {detailTab === 'tasks' && (
              <div className="stack" style={{ gap: 10 }}>
                {isHrAdmin && (
                  <label className="atlas-field">
                    <span className="atlas-label">Where they are now</span>
                    <select className="atlas-input" value={selected.stage} onChange={(e) => {
                      const next = e.target.value;
                      void act(() => onboardingAddonService.updateStage(selected.id, next));
                    }}>
                      {ONBOARDING_STAGES.map((st) => <option key={st.key} value={st.key}>{st.label}</option>)}
                    </select>
                  </label>
                )}
                {details.items.length === 0 && <div className="empty-state">Nothing on this checklist yet.</div>}
                {details.items.map((it) => (
                  <label key={it.id} className="list-row" style={{ cursor: mayTick(it) ? 'pointer' : 'default' }} title={mayTick(it) ? undefined : `${OWNER_TEXT[it.owner_role] || 'Someone else'} ticks this one`}>
                    <input type="checkbox" checked={Boolean(it.completed)} disabled={busy || !mayTick(it)} onChange={(e) => { const done = e.target.checked; void act(() => onboardingAddonService.toggleTaskItem(it.id, done)); }} />
                    <span style={{ flex: 1, textDecoration: it.completed ? 'line-through' : 'none', fontSize: '0.82rem' }}>{it.title}</span>
                    <span className="badge badge-outline" style={{ fontSize: '0.62rem' }}>{it.owner_role === 'employee' && isMine ? 'You' : OWNER_TEXT[it.owner_role] || it.owner_role}</span>
                    {it.due_date && <span className="card-sub">Due {formatDay(it.due_date)}</span>}
                  </label>
                ))}
              </div>
            )}

            {detailTab === 'documents' && (
              <div className="stack">
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', gap: 6, alignItems: 'center' }}>
                  <ShieldCheck size={14} color="var(--kesar-500)" /> {isMine ? 'Add a clear PDF or photo of each document. Only you and HR can open them.' : 'Only this person and HR can open these. Check each file, then mark it as checked or ask for it again.'}
                </div>

                {isHrAdmin && (
                  <form className="onb-ask" onSubmit={(e) => { e.preventDefault(); const title = askTitle.trim(); if (title) void act(async () => { if (!(await onboardingAddonService.requestDocuments(selected.id, title))) throw new Error('That document is already on the list.'); setAskTitle(''); }, `Asked for “${title}”.`); }}>
                    <input className="atlas-input" aria-label="Document to ask for" placeholder="Ask for another document, e.g. Passport" maxLength={120} value={askTitle} onChange={(e) => setAskTitle(e.target.value)} />
                    <button type="submit" className="btn btn-outline btn-sm" disabled={busy || !askTitle.trim()}><Plus size={12} /> Ask</button>
                  </form>
                )}

                {details.documents.length === 0 && (
                  <div className="empty-state">
                    <div>{isHrAdmin ? 'No documents asked for yet.' : 'HR has not asked you for any documents yet. They will show up here, and you will get a notification.'}</div>
                    {isHrAdmin && (
                      <button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 10 }} disabled={busy} onClick={() => void act(() => onboardingAddonService.requestDocuments(selected.id), 'Asked for the usual joining documents.')}>
                        Ask for PAN, Aadhaar, bank proof and certificates
                      </button>
                    )}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: docPreview ? 'minmax(260px, 1fr) minmax(320px, 1.3fr)' : '1fr', gap: 12, alignItems: 'start' }}>
                  <div className="stack" style={{ gap: 8 }}>
                    {details.documents.map((doc) => (
                      <div key={doc.id} style={{ padding: 10, borderRadius: 9, border: docPreview?.doc.id === doc.id ? '1px solid var(--kesar-500)' : '1px solid var(--border-subtle)', background: 'var(--surface-subtle)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <FileCheck size={13} /> <strong>{doc.title}</strong>
                              <span className={`badge ${doc.status === 'verified' ? 'badge-success' : doc.status === 'rejected' ? 'badge-danger' : 'badge-yellow'}`} style={{ fontSize: '0.62rem' }}>{DOC_STATUS_TEXT[doc.status] || doc.status}</span>
                            </div>
                            <div className="card-sub" style={{ marginTop: 2 }}>
                              {[doc.file_name || 'No file yet', doc.reference_masked && `No. ${doc.reference_masked}`, doc.issuing_authority, doc.submitted_at && `sent ${formatDay(doc.submitted_at)}`].filter(Boolean).join(' · ')}
                            </div>
                            {doc.review_comment && ['rejected', 'resubmission_requested'].includes(doc.status) && (
                              <div style={{ marginTop: 4, fontSize: '0.76rem', color: 'var(--status-danger)' }}>HR says: {doc.review_comment}</div>
                            )}
                          </div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {(doc.storage_path || isHrAdmin) && <button type="button" className="btn btn-outline btn-sm" onClick={() => {
                              setDocReviewComment(doc.review_comment || '');
                              setDocPreview({
                                doc,
                                target: {
                                  title: doc.title,
                                  docType: doc.doc_type,
                                  fileName: doc.file_name,
                                  mimeType: doc.mime_type,
                                  fileSizeBytes: doc.file_size_bytes,
                                  storagePath: doc.storage_path,
                                  referenceMasked: doc.reference_masked,
                                  issuingAuthority: doc.issuing_authority,
                                  issueDate: doc.issue_date,
                                  expiryDate: doc.expiry_date,
                                  proofNotes: doc.proof_notes,
                                  status: doc.status,
                                  reviewComment: doc.review_comment,
                                },
                              });
                            }}><Eye size={12} /> {doc.storage_path ? 'View' : 'Details'}</button>}
                            {(doc.user_id === user?.id || isHrAdmin) && doc.status !== 'verified' && (
                              <button type="button" className="btn btn-primary btn-sm" onClick={() => { setUploadingDocId(uploadingDocId === doc.id ? null : doc.id); setUploadMeta({ file: null, ref: doc.reference_masked || '', authority: doc.issuing_authority || '', issue: doc.issue_date || '', expiry: doc.expiry_date || '', notes: '' }); }}>
                                <FileUp size={12} /> {doc.storage_path ? 'Replace' : 'Upload'}
                              </button>
                            )}
                          </div>
                        </div>

                        {uploadingDocId === doc.id && (
                          <form
                            style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}
                            onSubmit={(e) => {
                              e.preventDefault();
                              void act(async () => {
                                await onboardingAddonService.submitDocumentProof({
                                  docId: doc.id,
                                  file: uploadMeta.file,
                                  referenceMasked: uploadMeta.ref,
                                  issuingAuthority: uploadMeta.authority,
                                  issueDate: uploadMeta.issue,
                                  expiryDate: uploadMeta.expiry,
                                  proofNotes: uploadMeta.notes,
                                });
                                setUploadingDocId(null);
                                setDocPreview(null);
                              }, isMine ? `${doc.title} sent to HR.` : `${doc.title} added.`);
                            }}
                          >
                            <label className="atlas-field" style={{ gridColumn: '1 / -1' }}><span className="atlas-label">File (PDF or photo, up to 10 MB)</span><input className="atlas-input" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setUploadMeta((p) => ({ ...p, file: e.target.files?.[0] || null }))} /></label>
                            <label className="atlas-field"><span className="atlas-label">Last 4 digits of the number</span><input className="atlas-input" placeholder="e.g. 1234" value={uploadMeta.ref} onChange={(e) => setUploadMeta((p) => ({ ...p, ref: e.target.value }))} /></label>
                            <label className="atlas-field"><span className="atlas-label">Issued by</span><input className="atlas-input" placeholder="e.g. UIDAI, Income Tax, bank" value={uploadMeta.authority} onChange={(e) => setUploadMeta((p) => ({ ...p, authority: e.target.value }))} /></label>
                            <label className="atlas-field"><span className="atlas-label">Issued on (optional)</span><input className="atlas-input" type="date" value={uploadMeta.issue} onChange={(e) => setUploadMeta((p) => ({ ...p, issue: e.target.value }))} /></label>
                            <label className="atlas-field"><span className="atlas-label">Expires on (optional)</span><input className="atlas-input" type="date" value={uploadMeta.expiry} onChange={(e) => setUploadMeta((p) => ({ ...p, expiry: e.target.value }))} /></label>
                            <label className="atlas-field" style={{ gridColumn: '1 / -1' }}><span className="atlas-label">Note for HR (optional)</span><input className="atlas-input" placeholder="Anything HR should know" value={uploadMeta.notes} onChange={(e) => setUploadMeta((p) => ({ ...p, notes: e.target.value }))} /></label>
                            <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                              <button type="button" className="btn btn-outline btn-sm" onClick={() => setUploadingDocId(null)}>Cancel</button>
                              <button type="submit" className="btn btn-primary btn-sm" disabled={busy || (!uploadMeta.file && !doc.storage_path)}>{busy ? 'Sending…' : isMine ? 'Send to HR' : 'Save'}</button>
                            </div>
                          </form>
                        )}
                      </div>
                    ))}
                  </div>

                  {docPreview && (
                    <DocumentProofPreview
                      proof={docPreview.target}
                      onClose={() => setDocPreview(null)}
                      footer={isHrAdmin ? (
                        <div className="stack" style={{ gap: 8, paddingTop: 8, borderTop: '1px solid var(--border-subtle)' }}>
                          <textarea className="atlas-input" rows={2} placeholder="Note, or what they should fix…" value={docReviewComment} onChange={(e) => setDocReviewComment(e.target.value)} />
                          <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                            <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void act(async () => { await onboardingAddonService.reviewDocument(docPreview.doc.id, 'resubmission_requested', docReviewComment || 'Please upload a clearer copy'); setDocPreview(null); }, 'Asked them to send it again.')}>Ask again</button>
                            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void act(async () => { await onboardingAddonService.reviewDocument(docPreview.doc.id, 'rejected', docReviewComment || 'This document was not accepted'); setDocPreview(null); }, 'Marked as not accepted.')}>Not accepted</button>
                            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !docPreview.doc.storage_path} onClick={() => void act(async () => { await onboardingAddonService.reviewDocument(docPreview.doc.id, 'verified', docReviewComment || undefined); setDocPreview(null); }, 'Marked as checked.')}><Check size={12} /> Mark as checked</button>
                          </div>
                        </div>
                      ) : undefined}
                    />
                  )}
                </div>
              </div>
            )}

            {detailTab === 'assets' && (
              <div className="stack">
                {isHrAdmin && (
                  <form
                    className="atlas-card card-body stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!assetLabel.trim() && !assetStockId) return;
                      void act(async () => {
                      await onboardingAddonService.allocateAssetV2({
                        onboardingId: selected.id,
                        category: assetCat,
                        label: assetLabel.trim(),
                        serial: assetSerial.trim() || undefined,
                        itAssetId: assetStockId || null,
                        specs: assetSpecs,
                        condition: assetCondition,
                        expectedReturnDate: assetReturnDate || null,
                      });
                      setAssetStockId(''); setAssetLabel(''); setAssetSerial(''); setAssetSpecs({}); setAssetReturnDate('');
                      }, 'Handed over. They will be asked to confirm they got it.');
                    }}
                  >
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                      <label className="atlas-field">
                        <span className="atlas-label">Pick from IT stock (optional)</span>
                        <select className="atlas-input" value={assetStockId} onChange={(e) => {
                          const id = e.target.value;
                          setAssetStockId(id);
                          const st = stockAssets.find((x) => x.id === id);
                          if (st) {
                            setAssetLabel(st.name);
                            setAssetSerial(st.serial || '');
                            setAssetCat(['laptop', 'desktop', 'mobile', 'id_card', 'access_credentials'].includes(String(st.category).toLowerCase()) ? String(st.category).toLowerCase() : 'other');
                          }
                        }}>
                          <option value="">Manual entry…</option>
                          {stockAssets.map((a) => <option key={a.id} value={a.id}>{a.tag} — {a.name} ({a.serial || 'no SN'})</option>)}
                        </select>
                      </label>
                      <label className="atlas-field"><span className="atlas-label">Category</span><select className="atlas-input" value={assetCat} onChange={(e) => { setAssetCat(e.target.value); setAssetSpecs({}); }}><option value="laptop">Laptop</option><option value="desktop">Desktop</option><option value="mobile">Mobile</option><option value="id_card">ID Card</option><option value="access_credentials">Access Credentials</option><option value="other">Other</option></select></label>
                      <label className="atlas-field"><span className="atlas-label">What is it?</span><input className="atlas-input" required={!assetStockId} placeholder="e.g. MacBook Pro 14" value={assetLabel} onChange={(e) => setAssetLabel(e.target.value)} /></label>
                      <label className="atlas-field"><span className="atlas-label">Serial / Tag #</span><input className="atlas-input" value={assetSerial} onChange={(e) => setAssetSerial(e.target.value)} /></label>
                      <label className="atlas-field"><span className="atlas-label">Condition</span><select className="atlas-input" value={assetCondition} onChange={(e) => setAssetCondition(e.target.value as any)}><option value="new">New</option><option value="good">Good</option><option value="refurbished">Refurbished</option></select></label>
                      <label className="atlas-field"><span className="atlas-label">Expected Return (optional)</span><input className="atlas-input" type="date" value={assetReturnDate} onChange={(e) => setAssetReturnDate(e.target.value)} /></label>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                      {specFieldsForCategory(assetCat).map((sf) => (
                        <label key={sf.key} className="atlas-field">
                          <span className="atlas-label">{sf.label}</span>
                          <input className="atlas-input" placeholder={sf.placeholder} value={assetSpecs[sf.key] || ''} onChange={(e) => setAssetSpecs((p) => ({ ...p, [sf.key]: e.target.value }))} />
                        </label>
                      ))}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button type="submit" className="btn btn-primary btn-sm"><Laptop size={12} /> Hand over</button>
                    </div>
                  </form>
                )}

                {isMine && <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>The laptop, phone, ID card and logins the company has given you.</div>}
                {details.assets.length + details.equipment.length === 0 && (
                  <div className="empty-state">{isMine ? 'Nothing has been given to you yet.' : 'Nothing has been handed over yet.'}</div>
                )}
                {details.equipment.map((a) => (
                  <div key={a.id} className="list-row">
                    <span className="tone-icon indigo"><Laptop size={15} /></span>
                    <div className="list-row-main">
                      <strong style={{ fontSize: '0.84rem' }}>{a.name}</strong>
                      <div className="card-sub">{[a.category, a.tag && `Tag ${a.tag}`, a.serial && `Serial ${a.serial}`].filter(Boolean).join(' · ')}</div>
                    </div>
                    <span className="badge badge-success">{isMine ? 'With you' : 'Handed over'}</span>
                  </div>
                ))}
                {details.assets.map((a) => (
                  <div key={a.id} className="list-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <div className="list-row-main">
                      <div style={{ fontSize: '0.84rem' }}>
                        <strong>{a.asset_label}</strong> <span className="badge badge-outline">{String(a.asset_category).replace(/_/g, ' ')}</span>{' '}
                        <span className="badge badge-outline">{a.condition_on_issue || 'new'}</span>{' '}
                        {a.serial_number && <span className="card-sub">· SN: {a.serial_number}</span>}
                      </div>
                      {a.specs && Object.keys(a.specs).length > 0 && (
                        <div className="card-sub">{Object.entries(a.specs).filter(([, v]) => v).map(([k2, v]) => `${k2}: ${v}`).join(' · ')}</div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {a.status === 'allocated' && a.user_id === user?.id && (
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void act(() => onboardingAddonService.acknowledgeAsset(a.id), 'Thanks, HR can see you have it.')}>Yes, I got it</button>
                      )}
                      <span className={`badge ${a.status === 'acknowledged' ? 'badge-success' : a.status === 'returned' ? 'badge-outline' : 'badge-yellow'}`}>{a.status === 'acknowledged' ? 'Received' : a.status === 'returned' ? 'Returned' : isMine ? 'Did you get it?' : 'Not confirmed yet'}</span>
                      {isHrAdmin && a.status !== 'returned' && (
                        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void act(() => onboardingAddonService.returnAsset(a.id), 'Marked as returned.')}><RotateCcw size={11} /> Return</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {detailTab === 'probation' && (
              <div className="stack">
                {selected.probation_end_date && selected.probation_value !== 0 ? (
                  <div className="onb-facts">
                    <div className="list-row"><div><div className="card-sub">Starts</div><strong>{formatDay(selected.probation_start_date || selected.start_date, { year: 'numeric' })}</strong></div></div>
                    <div className="list-row"><div><div className="card-sub">Ends</div><strong>{formatDay(selected.probation_end_date, { year: 'numeric' })}</strong></div></div>
                    <div className="list-row"><div><div className="card-sub">Length</div><strong>{probationLength(selected)}</strong></div></div>
                    <div className="list-row"><div><div className="card-sub">Status</div><strong>{PROBATION_TEXT[selected.probation_status] || selected.probation_status}</strong></div></div>
                  </div>
                ) : (
                  <div className="empty-state">
                    {selected.probation_end_date ? 'There is no probation period.' : isHrAdmin ? 'No probation dates yet. Set them below.' : 'HR has not set the probation dates yet.'}
                  </div>
                )}
                {isMine && !isHrAdmin && selected.probation_end_date && ['in_probation', 'extended'].includes(selected.probation_status) && (
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>HR and your manager set these dates. You will see the decision here when it is made.</div>
                )}

                {isHrAdmin && (
                  <form
                    className="atlas-card card-body stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void act(async () => {
                        await onboardingAddonService.updateProbation({
                          onboardingId: selected.id,
                          startDate: probStart,
                          value: probVal,
                          unit: probUnit,
                          customEndDate: probCustomEnd || null,
                          // Saving dates for someone who has already joined starts their probation.
                          status: selected.probation_status === 'not_started' && probVal > 0 && selected.status !== 'upcoming' ? 'in_probation' : null,
                        });
                      }, 'Probation dates saved.');
                    }}
                  >
                    <strong style={{ fontSize: '0.84rem' }}>Change the dates</strong>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                      <label className="atlas-field"><span className="atlas-label">Start Date</span><input className="atlas-input" type="date" value={probStart} onChange={(e) => setProbStart(e.target.value)} /></label>
                      <label className="atlas-field"><span className="atlas-label">Duration</span><input className="atlas-input" type="number" min={0} max={730} value={probVal} onChange={(e) => { setProbVal(Number(e.target.value)); setProbCustomEnd(''); }} /></label>
                      <label className="atlas-field"><span className="atlas-label">Unit</span><select className="atlas-input" value={probUnit} onChange={(e) => { setProbUnit(e.target.value as any); setProbCustomEnd(''); }}><option value="months">Months</option><option value="days">Days</option></select></label>
                      <label className="atlas-field"><span className="atlas-label">Or pick the last day</span><input className="atlas-input" type="date" value={probCustomEnd} onChange={(e) => setProbCustomEnd(e.target.value)} /></label>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {([[0, 'months', 'None'], [1, 'months', '1 mo'], [2, 'months', '2 mo'], [3, 'months', '3 mo'], [6, 'months', '6 mo'], [45, 'days', '45 d'], [90, 'days', '90 d']] as const).map(([v, u, l]) => (
                          <button key={l} type="button" className="btn btn-outline btn-sm" onClick={() => { setProbVal(v); setProbUnit(u); setProbCustomEnd(''); }}>{l}</button>
                        ))}
                      </div>
                      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Save dates</button>
                    </div>
                  </form>
                )}

                {managesOthers && !isMine && (
                  <form onSubmit={(e) => {
                    e.preventDefault();
                    if (!probFeedback.trim()) return;
                    void act(async () => {
                      await onboardingAddonService.submitProbationReview({ onboardingId: selected.id, feedback: probFeedback.trim(), recommendation: probRec, applyToCore: probApply });
                      setProbFeedback('');
                    }, probApply && isHrAdmin ? 'Decision saved and applied.' : 'Review saved. The employee does not see it until HR applies a decision.');
                  }} className="atlas-card card-body stack">
                    <strong style={{ fontSize: '0.84rem' }}>Review and recommendation</strong>
                    <textarea className="atlas-input" rows={2} placeholder="How is it going?" value={probFeedback} onChange={(e) => setProbFeedback(e.target.value)} />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <select className="atlas-input" style={{ width: 'auto' }} value={probRec} onChange={(e) => setProbRec(e.target.value as any)}>
                        <option value="confirm">Confirm employment</option><option value="extend">Extend probation</option><option value="terminate">Terminate / exit</option>
                      </select>
                      {isHrAdmin && <label style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: 5 }}><input type="checkbox" checked={probApply} onChange={(e) => setProbApply(e.target.checked)} /> Make this the final decision</label>}
                      <button type="submit" className="btn btn-primary btn-sm">Submit Review</button>
                    </div>
                  </form>
                )}

                {details.reviews.map((r) => (
                  <div key={r.id} className="list-row">
                    <div className="list-row-main">
                      <div><strong>{REVIEW_TEXT[r.recommendation] || r.recommendation}</strong> · {OWNER_TEXT[r.reviewer_role] || r.reviewer_role.replace(/_/g, ' ')} {r.applied_to_core && <span className="badge badge-success">Final</span>}</div>
                      <div className="card-sub">{r.feedback}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {detailTab === 'welcome' && (
              <div className="stack">
                {!isHrAdmin && selected.welcome_message && (
                  <p className="onb-hello">{selected.welcome_message}</p>
                )}
                <div className="onb-facts">
                  <div className="list-row"><div><div className="card-sub">{isMine ? 'Your manager' : 'Manager'}</div><strong>{selected.manager_name || 'Not set'}</strong></div></div>
                  <div className="list-row"><div><div className="card-sub">Who runs your orientation</div><strong>{selected.orientation_host_name || 'HR team'}</strong></div></div>
                  <div className="list-row"><div><div className="card-sub">Orientation</div><strong>{selected.orientation_date ? [formatDay(selected.orientation_date), selected.orientation_time].filter(Boolean).join(', ') : 'Date not set yet'}</strong></div></div>
                  {isHrAdmin && (
                    <div className="list-row"><div><div className="card-sub">Welcome message</div><strong>{selected.welcome_sent_at ? `Sent ${formatDay(selected.welcome_sent_at)}` : 'Not sent yet'}</strong></div></div>
                  )}
                </div>

                <div className="list-row" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <span className={`tone-icon ${selected.policy_acknowledged_at ? 'teal' : 'kesar'}`}><FileCheck size={15} /></span>
                  <div className="list-row-main" style={{ whiteSpace: 'normal', flex: '1 1 180px' }}>
                    <strong style={{ fontSize: '0.84rem' }}>Company handbook</strong>
                    <div className="card-sub">
                      {selected.policy_acknowledged_at
                        ? `${isMine ? 'You' : selected.employee_name} confirmed reading it on ${formatDay(selected.policy_acknowledged_at)}.`
                        : isMine ? (policiesLeft === null ? 'Read the company policies. This ticks itself when you finish the last one.' : policiesLeft ? `${policiesLeft} ${policiesLeft === 1 ? 'policy' : 'policies'} left to read. This ticks itself when you finish the last one.` : 'You have read every policy. Confirm it here for HR.') : `${selected.employee_name} has not confirmed reading it yet.`}
                    </div>
                    {selected.handbook_summary && !isHrAdmin && <div style={{ marginTop: 6, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{selected.handbook_summary}</div>}
                  </div>
                  {isMine && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button type="button" className={`btn btn-sm ${policiesLeft && !selected.policy_acknowledged_at ? 'btn-primary' : 'btn-outline'}`} onClick={() => navigate('/documents')}>{policiesLeft === 0 ? 'See the policies' : 'Read the policies'}</button>
                      {!selected.policy_acknowledged_at && policiesLeft === 0 && (
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void act(() => onboardingAddonService.acknowledgePolicy(selected.id), 'Thank you. HR can see that you have read the handbook.')}>
                          <Check size={12} /> I have read it
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isHrAdmin ? (
                  <form
                    className="atlas-card card-body stack"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const agenda = welForm.agendaText.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
                        const [time, title, owner] = line.split('|').map((s) => s.trim());
                        return { time: time || 'TBD', title: title || line, owner: owner || 'HR' };
                      });
                      void act(() => onboardingAddonService.updateWelcome({
                        onboardingId: selected.id,
                        welcomeMessage: welForm.message,
                        orientationDate: welForm.orientationDate || null,
                        orientationTime: welForm.orientationTime,
                        orientationMeetingUrl: welForm.meetingUrl || null,
                        orientationHostId: welForm.hostId || null,
                        handbookSummary: welForm.handbook,
                        dayOneAgenda: agenda,
                        resendNotification: true,
                      }), `Saved, and ${selected.employee_name} got a notification.`);
                    }}
                  >
                    <label className="atlas-field"><span className="atlas-label">Welcome Message</span><textarea className="atlas-input" rows={2} value={welForm.message} onChange={(e) => setWelForm({ ...welForm, message: e.target.value })} /></label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                      <label className="atlas-field"><span className="atlas-label">Orientation Date</span><input className="atlas-input" type="date" value={welForm.orientationDate} onChange={(e) => setWelForm({ ...welForm, orientationDate: e.target.value })} /></label>
                      <label className="atlas-field"><span className="atlas-label">Time</span><input className="atlas-input" value={welForm.orientationTime} onChange={(e) => setWelForm({ ...welForm, orientationTime: e.target.value })} /></label>
                      <label className="atlas-field"><span className="atlas-label">Meeting Link</span><input className="atlas-input" placeholder="https://meet.google.com/…" value={welForm.meetingUrl} onChange={(e) => setWelForm({ ...welForm, meetingUrl: e.target.value })} /></label>
                      <label className="atlas-field"><span className="atlas-label">Orientation Host</span><select className="atlas-input" value={welForm.hostId} onChange={(e) => setWelForm({ ...welForm, hostId: e.target.value })}><option value="">HR Team</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                    </div>
                    <label className="atlas-field"><span className="atlas-label">Handbook in short</span><textarea className="atlas-input" rows={2} value={welForm.handbook} onChange={(e) => setWelForm({ ...welForm, handbook: e.target.value })} /></label>
                    <label className="atlas-field"><span className="atlas-label">Day-one plan (one per line: time | what | who)</span><textarea className="atlas-input" rows={3} value={welForm.agendaText} onChange={(e) => setWelForm({ ...welForm, agendaText: e.target.value })} /></label>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button type="submit" className="btn btn-primary btn-sm"><Send size={12} /> {selected.welcome_sent_at ? 'Save and send again' : 'Save and send welcome'}</button>
                    </div>
                  </form>
                ) : (
                  // The day-one plan starts out as a sample for HR to edit, so it is shown once HR has sent it.
                  selected.welcome_sent_at && (selected.day_one_agenda || []).length > 0 ? (
                    <div className="stack" style={{ gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: '0.84rem' }}>Day one, {formatDay(selected.orientation_date || selected.start_date)}</strong>
                        {selected.orientation_meeting_url && (selected.orientation_date || selected.start_date) >= getLocalDateString() && (
                          <a href={selected.orientation_meeting_url} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">Join the orientation call</a>
                        )}
                      </div>
                      {(selected.day_one_agenda || []).map((a, i) => (
                        <div key={i} className="list-row"><strong className="tabular-nums" style={{ minWidth: 74, fontSize: '0.8rem' }}>{a.time}</strong><span className="list-row-main" style={{ whiteSpace: 'normal', fontSize: '0.84rem' }}>{a.title}</span><span className="badge badge-outline">{a.owner}</span></div>
                      ))}
                    </div>
                  ) : (
                    <div className="empty-state">HR has not shared a day-one plan.</div>
                  )
                )}
              </div>
            )}
          </div>
        )}
      </AtlasDialog>
    </div>
  );
};
