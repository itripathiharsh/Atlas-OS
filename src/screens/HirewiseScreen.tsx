import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ExtensionLogo } from '../components/extensions/ExtensionLogo';
import { RoleDialog } from '../components/hiring/HireForms';
import { ConnectHirewise, DisconnectHirewise } from '../components/hiring/HirewiseLink';
import { HiringSummary, ReadyToJoin } from '../components/hiring/HiringSummary';
import { JobDialog } from '../components/hiring/JobDialog';
import { MyReferral } from '../components/hiring/MyReferral';
import { CandidateItem, hrms2026Service, JobOpening, MyHiringItem } from '../services/hrms2026Service';
import { hirewiseService, HirewiseState } from '../services/hirewiseService';
import { CandidateInvite, onboardingAddonService } from '../services/onboardingAddonService';
import { accessControlService } from '../services/accessControlService';
import { canOpenPage } from '../lib/pageAccess';
import { CandidateStage, isClosed, isRunning, readyToJoin } from '../lib/hiringPipeline';

interface HirewiseScreenProps {
  navigate: (path: string) => void;
  /** Employee Onboarding takes over once an offer is accepted. */
  onboardingEnabled: boolean;
}

const MINE_SHOWN = 6;
const isOver = (stage: CandidateStage) => isClosed(stage) || stage === 'hired';

export const HirewiseScreen: React.FC<HirewiseScreenProps> = ({ navigate, onboardingEnabled }) => {
  const { user } = useAuth();
  const isHR = accessControlService.isHR(user);
  const seesAll = isHR || accessControlService.isManagerOrAbove(user?.role);

  const [state, setState] = useState<HirewiseState | null>(null);
  const [jobs, setJobs] = useState<JobOpening[]>([]);
  const [mine, setMine] = useState<MyHiringItem[]>([]);
  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [invites, setInvites] = useState<CandidateInvite[] | null>(null);
  const [openJob, setOpenJob] = useState<string | null>(null);
  const [editJob, setEditJob] = useState<string | null>(null);
  const [addingJob, setAddingJob] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [allMine, setAllMine] = useState(false);

  const read = useCallback(async () => {
    // The database only returns candidates this person may see: all of them, their own jobs', or none.
    const [s, j, c, m, i] = await Promise.all([
      hirewiseService.getState(),
      hrms2026Service.getJobOpenings(),
      hrms2026Service.getCandidates(),
      hrms2026Service.getMyHiring(),
      isHR && onboardingEnabled ? onboardingAddonService.getCandidateInvites().catch(() => null) : Promise.resolve(null),
    ]);
    setState(s);
    setJobs(j);
    setCandidates(c);
    setMine(m);
    setInvites(i);
    return s;
  }, [isHR, onboardingEnabled]);

  // Show what Atlas knows at once, then fetch the latest from Hirewise.
  const load = useCallback(async () => {
    try {
      const s = await read();
      setLoading(false);
      if (s.connected) {
        await hirewiseService.sync();
        await read();
      }
    } catch (err: any) {
      setError(err?.message || 'Could not load hiring.');
      setLoading(false);
    }
  }, [read]);

  useEffect(() => { void load(); }, [load]);

  // Coming back to this browser tab shows the latest steps. Not while a form is open, so nothing typed is lost.
  const formOpen = !!openJob || !!editJob || addingJob;
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible' && !formOpen) void load(); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [load, formOpen]);

  const takeBack = async (m: MyHiringItem) => {
    setBusyId(m.id);
    setError(null);
    try {
      await hrms2026Service.withdrawMyApplication(m.id);
      setNotice(`Your application for ${m.job_title} was taken back.`);
    } catch (err: any) {
      setError(err?.message || 'Could not take it back.');
    }
    await load();
    setBusyId(null);
  };

  const openHirewise = async (path?: string) => {
    setOpening(true);
    setError(null);
    try {
      await hirewiseService.open(path);
    } catch (err: any) {
      setError(err?.message || 'Could not open Hirewise.');
    } finally {
      setOpening(false);
    }
  };

  const connected = !!state?.connected;
  const isFilling = useCallback((job: JobOpening) => !!user?.id && job.hiring_manager_id === user.id, [user?.id]);
  const openJobs = useMemo(() => jobs.filter((j) => j.status === 'open'), [jobs]);
  const closedJobs = useMemo(() => jobs.filter((j) => j.status !== 'open'), [jobs]);
  const summaryJobs = useMemo(() => (seesAll ? jobs : jobs.filter(isFilling)), [jobs, seesAll, isFilling]);
  // People still in the running come first.
  const mineSorted = useMemo(() => [...mine].sort((a, b) => Number(isOver(a.stage)) - Number(isOver(b.stage))), [mine]);
  const departments = useMemo(() => [...new Set(jobs.map((j) => j.department))].sort(), [jobs]);
  const ready = useMemo(() => (isHR && invites ? readyToJoin(candidates, invites) : []), [isHR, invites, candidates]);
  const hiredWithoutOnboarding = isHR && !onboardingEnabled && candidates.some((c) => c.stage === 'hired' && !c.applicant_id);
  const activeFor = (id: string) => candidates.filter((c) => c.job_id === id && isRunning(c.stage)).length;
  const saved = async (message: string) => { setNotice(message); await load(); };
  const shownJob = jobs.find((j) => j.id === openJob) || null;

  const renderJob = (job: JobOpening) => (
    <button key={job.id} type="button" className="hire-role-card" aria-haspopup="dialog" onClick={() => setOpenJob(job.id)}>
      <strong>{job.title}</strong>
      <span>{job.department} · {job.location}</span>
      <span>{[job.type, job.pay_range].filter(Boolean).join(' · ')}</span>
      {job.hiring_manager && <span>Hiring manager: {isFilling(job) ? 'You' : job.hiring_manager}</span>}
    </button>
  );

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 18 }}>
          <ExtensionLogo id="hirewise" />
          <div style={{ flex: '1 1 360px' }}>
            <h1 className="hero-title" style={{ marginTop: 0 }}>Hire<em>wise</em></h1>
            <p className="hero-subtitle">See who we are hiring. Refer someone good, or put your own hand up.</p>
          </div>
        </div>
      </section>

      <div className="page-container" style={{ paddingBottom: 112 }}>
        {error && (
          <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
            <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{error}</span></span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setError(null)}>Dismiss</button>
          </div>
        )}

        {notice && (
          <div role="status" className="list-row" style={{ marginBottom: 14 }}>
            <span className="list-row-main" style={{ fontSize: '0.86rem' }}>{notice}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNotice(null)}>Dismiss</button>
          </div>
        )}

        {state && !connected && <ConnectHirewise canConnect={state.can_connect} isHR={isHR} waiting={candidates.filter((c) => isRunning(c.stage)).length} onDone={saved} />}

        <ReadyToJoin people={ready} onStart={(id) => navigate(`/onboarding/from-hire/${id}`)} />
        {hiredWithoutOnboarding && (
          <div className="list-row" style={{ marginBottom: 18 }}>
            <span className="list-row-main" style={{ fontSize: '0.86rem' }}>Someone said yes. {canOpenPage(user, '/add-ons') ? 'Turn on Employee Onboarding to send their joining form.' : 'Ask an admin to turn on Employee Onboarding, so you can send their joining form.'}</span>
            {canOpenPage(user, '/add-ons') && <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/add-ons')}>Open Add-ons</button>}
          </div>
        )}

        {connected && state && summaryJobs.length > 0 && (
          <HiringSummary state={state} jobs={summaryJobs} candidates={candidates} userId={user?.id} busy={opening} onOpen={(path) => void openHirewise(path)} />
        )}

        <section className="addons-section" style={connected && summaryJobs.length > 0 ? undefined : { marginTop: 8 }} aria-labelledby="hire-roles">
          <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'end', gap: 12 }}>
            <div>
              <h2 id="hire-roles">Open jobs</h2>
              {openJobs.length > 0 && <p>Open a job to read about it, refer a friend or say you’re interested.</p>}
            </div>
            {isHR && state && (connected
              ? <button type="button" className="btn btn-outline btn-sm" disabled={opening} onClick={() => void openHirewise('/app/jobs/new')}>New job in Hirewise <ArrowUpRight size={13} /></button>
              : <button type="button" className="btn btn-outline btn-sm" onClick={() => setAddingJob(true)}><Plus size={13} /> Add job</button>)}
          </header>
          {!loading && openJobs.length === 0 && <p className="hire-note">{isHR ? 'No open jobs yet. Add the first one to start hiring.' : 'We are not hiring right now. New jobs will show up here.'}</p>}
          <div className="hire-roles">{openJobs.map(renderJob)}</div>
          {isHR && closedJobs.length > 0 && (
            <details className="hire-closed">
              <summary>Closed jobs ({closedJobs.length})</summary>
              <div className="hire-roles">{closedJobs.map(renderJob)}</div>
            </details>
          )}
        </section>

        {mine.length > 0 && (
          <section className="addons-section" aria-labelledby="hire-mine">
            <header><h2 id="hire-mine">Your referrals and applications</h2></header>
            <div className="hire-mine">
              {(allMine ? mineSorted : mineSorted.slice(0, MINE_SHOWN)).map((m) => <MyReferral key={m.id} item={m} busy={busyId === m.id} onTakeBack={() => void takeBack(m)} />)}
            </div>
            {mine.length > MINE_SHOWN && (
              <button type="button" className="btn btn-ghost btn-sm hire-more" aria-expanded={allMine} onClick={() => setAllMine(!allMine)}>{allMine ? 'Show fewer' : `Show all ${mine.length}`}</button>
            )}
          </section>
        )}

        {connected && state?.can_connect && <DisconnectHirewise onDone={saved} />}
      </div>

      <JobDialog
        job={shownJob}
        userId={user?.id}
        isHR={isHR}
        connected={connected}
        mine={mine.find((m) => m.kind === 'application' && m.job_id === openJob)}
        candidateCount={connected && shownJob && (state?.all_jobs || isFilling(shownJob)) ? activeFor(shownJob.id) : undefined}
        onClose={() => setOpenJob(null)}
        onSaved={saved}
        onOpenInHirewise={(path) => { setOpenJob(null); void openHirewise(path); }}
        onEdit={() => { setEditJob(openJob); setOpenJob(null); }}
      />
      <RoleDialog isOpen={addingJob || !!editJob} onClose={() => { setAddingJob(false); setEditJob(null); }} onSaved={saved} departments={departments} job={jobs.find((j) => j.id === editJob) || null} />
    </div>
  );
};
