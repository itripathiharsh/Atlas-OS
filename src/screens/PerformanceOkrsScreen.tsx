import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Award, CheckCircle2, ClipboardList, GraduationCap, Heart, Lock, MessageSquare, Plus, Target } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { Feedback360, FeedbackNote, PerfOkrsDashboard, perfOkrsService, SkillGap } from '../services/perfOkrsService';
import { hrms2026Service } from '../services/hrms2026Service';
import { LmsCourse, lmsService } from '../services/lmsService';
import { organisationService } from '../services/organisationService';
import { usersService } from '../services/usersService';
import { allowedGoalLevels, averageProgress, quarterDates } from '../lib/goals';
import { fiscalQuarter } from '../lib/dateUtils';
import { OkrGoal, OkrGoalCard } from '../components/performance/OkrGoalCard';
import { Ask, ConfirmDialog, GoalDialog, ResultDialog, RoundDialog } from '../components/performance/GoalDialogs';
import { managerDone, myPartWaiting, ReviewsPanel, reviewSummary, selfDone } from '../components/performance/ReviewsPanel';
import { FeedbackPanel } from '../components/performance/FeedbackPanel';
import { SkillsPanel } from '../components/performance/SkillsPanel';
import { openPlans, PlansPanel } from '../components/performance/PlansPanel';
import { PersonOption, Run, Section } from '../components/performance/shared';

interface PerformanceOkrsScreenProps {
  navigate: (path: string) => void;
}

const TABS = ['goals', 'reviews', 'feedback', 'skills', 'plans'] as const;
type Tab = (typeof TABS)[number];
const tabInUrl = (): Tab => TABS.find((t) => window.location.pathname.endsWith(`/${t}`)) || 'goals';
const SHOW_FIRST = 6;

export const PerformanceOkrsScreen: React.FC<PerformanceOkrsScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const me = user?.id || '';
  const isHR = accessControlService.isHR(user);
  const isMgr = accessControlService.isManagerOrAbove(user?.role);
  const seesAll = isHR || user?.role === 'ceo';

  // Notifications link straight to a tab, also while this page is already open.
  const linked = tabInUrl();
  const [tab, setTab] = useState<Tab>(linked);
  useEffect(() => setTab(linked), [linked]);
  const tabBar = useRef<HTMLDivElement>(null);

  const [dash, setDash] = useState<PerfOkrsDashboard | null>(null);
  const [gaps, setGaps] = useState<SkillGap[]>([]);
  const [about, setAbout] = useState<Feedback360[]>([]);
  const [notes, setNotes] = useState<FeedbackNote[]>([]);
  const [courses, setCourses] = useState<LmsCourse[]>([]);
  const [people, setPeople] = useState<PersonOption[]>([]);
  const [below, setBelow] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [goalForm, setGoalForm] = useState<{ goal: OkrGoal | null } | null>(null);
  const [resultFor, setResultFor] = useState<OkrGoal | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [roundOpen, setRoundOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const load = useCallback(async () => {
    try {
      const [d, g, f, n] = await Promise.all([perfOkrsService.getDashboard(), perfOkrsService.getCompetencyGaps(), perfOkrsService.get360Aggregated(), perfOkrsService.getContinuousFeedback()]);
      setDash(d);
      setGaps(g);
      setAbout(f);
      setNotes(n);
    } catch (e: any) {
      setErr(e?.message || 'Could not load this page.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  // On a phone the tabs scroll sideways: keep the chosen one in sight.
  useEffect(() => {
    const bar = tabBar.current;
    const on = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (bar && on) bar.scrollLeft = on.offsetLeft - bar.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  }, [tab, loading]);
  useEffect(() => {
    usersService.getStaffDirectory().then(setPeople).catch(() => {});
    organisationService.getReportingSubtree().then((t) => setBelow(new Set(t.filter((x) => x.depth > 0).map((x) => x.user_id)))).catch(() => {});
    // The learning add-on may be off. The page works without it.
    lmsService.getDashboard().then((l) => setCourses(l?.courses || [])).catch(() => {});
  }, []);

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const nameOf = (id: string) => byId.get(id)?.name || 'Former colleague';
  const avatarOf = (id: string) => byId.get(id)?.avatar;
  /** People I look after: my reporting line, or everyone for HR. */
  const team = useMemo(() => people.filter((p) => p.id !== me && (isHR || below.has(p.id))), [people, me, isHR, below]);

  const closeAll = () => { setGoalForm(null); setResultFor(null); setAsk(null); setRoundOpen(false); setErr(null); };
  const open = (show: () => void) => { setErr(null); setNotice(null); show(); };
  const attempt = async (change: () => Promise<string>): Promise<boolean> => {
    setBusy(true);
    setErr(null);
    setNotice(null);
    try {
      const said = await change();
      await load();
      setNotice(said);
      return true;
    } catch (e: any) {
      setErr(e?.message || 'That was not saved.');
      return false;
    } finally {
      setBusy(false);
    }
  };
  const run: Run = (change, done) => attempt(async () => { await change(); return done; });

  const goals = dash?.goals || [];
  const shared = goals.filter((g) => g.goal_level !== 'individual');
  const mine = goals.filter((g) => g.goal_level === 'individual' && g.owner_id === me);
  const others = goals.filter((g) => g.goal_level === 'individual' && g.owner_id !== me);
  const avg = averageProgress(mine);
  const finished = mine.filter((g) => g.progress >= 100).length;
  const review = reviewSummary(dash?.reviews || [], me);
  // Only the ones whose first part is in, so the number means "your turn".
  const toWrite = (dash?.reviews || []).filter((r) => r.reviewer_id === me && r.employee_id !== me && selfDone(r) && !managerDone(r)).length;
  const asked = dash?.my_360_pending.length || 0;
  const myGaps = gaps.filter((g) => g.user_id === me).length;
  const teamGaps = gaps.length - myGaps;
  // Improvement plans are private: only people who have one, their manager and HR know about this tab.
  const showPlans = seesAll || isMgr || (dash?.pips.length ?? 0) > 0;
  const quarter = fiscalQuarter();
  const rounds = [...new Set((dash?.reviews || []).map((r) => r.cycle))].map((name) => {
    const all = dash!.reviews.filter((r) => r.cycle === name);
    return { name, total: all.length, done: all.filter(managerDone).length };
  });

  const card = (g: OkrGoal) => (
    <OkrGoalCard
      key={g.id}
      goal={g}
      mine={g.owner_id === me}
      avatar={avatarOf(g.owner_id)}
      canEdit={isHR || g.owner_id === me || below.has(g.owner_id)}
      canRemove={isHR || (g.owner_id === me && g.progress === 0)}
      onProgress={(v) => run(() => hrms2026Service.updateGoalProgress(g.id, v), 'Progress saved.')}
      onAddResult={() => open(() => setResultFor(g))}
      onEdit={() => open(() => setGoalForm({ goal: g }))}
      onRemove={() => open(() => setAsk({ title: 'Remove this goal?', text: `“${g.title}” and its results will be gone for good.`, button: 'Remove goal', change: () => perfOkrsService.removeGoal(g.id), done: 'Goal removed.' }))}
      onResult={(id, patch) => run(() => perfOkrsService.updateKeyResult(id, patch), 'Saved.')}
      onRemoveResult={(kr) => open(() => setAsk({ title: 'Remove this result?', text: `“${kr.title}” will be gone for good, and the progress of “${g.title}” is worked out again without it.`, button: 'Remove result', change: () => perfOkrsService.removeKeyResult(kr.id), done: 'Result removed.' }))}
    />
  );

  const tiles: Array<{ tab: Tab; label: string; Icon: typeof Target; value: string; meta: string; small?: boolean }> = [
    { tab: 'goals', label: 'My goals', Icon: Target, value: avg === null ? 'None yet' : `${avg}%`, meta: avg === null ? 'Add one to get started' : mine.length === 1 ? 'progress of your one goal' : `average of your ${mine.length} goals${finished ? `, ${finished} done` : ''}`, small: avg === null },
    { tab: 'reviews', label: 'My review', Icon: Award, value: review.value, meta: toWrite ? `and ${toWrite} for you to write` : review.meta, small: true },
    { tab: 'feedback', label: 'Feedback to give', Icon: MessageSquare, value: asked ? String(asked) : 'None', meta: asked ? 'someone is waiting for your view' : 'nobody is waiting for you', small: !asked },
    { tab: 'skills', label: 'Skills to work on', Icon: GraduationCap, value: myGaps ? String(myGaps) : 'None', meta: teamGaps ? `and ${teamGaps} in ${isHR ? 'the company' : 'your team'}` : myGaps ? 'below the level needed' : 'nothing is marked for you', small: !myGaps },
  ];
  const tabs: Array<[Tab, string, typeof Target, number]> = [
    ['goals', 'Goals', Target, 0],
    ['reviews', 'Reviews', ClipboardList, toWrite + myPartWaiting(dash?.reviews || [], me).length],
    ['feedback', 'Feedback', MessageSquare, asked],
    ['skills', 'Skills', GraduationCap, 0],
    ...(showPlans ? [['plans', 'Improvement plans', Lock, openPlans(dash?.pips || [])] as [Tab, string, typeof Target, number]] : []),
  ];
  const common = { run, busy, err };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span className="badge badge-yellow"><Target size={11} /> Performance and OKRs</span>
              <span className="badge">{quarter}</span>
            </div>
            <h1 className="hero-title">Goals you can <em>measure</em></h1>
            <p className="hero-subtitle">Set a goal, tick off its steps, and the progress counts itself. Your reviews, feedback and skills are here too.</p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/performance/kudos')}><Heart size={14} /> Give kudos</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => open(() => setGoalForm({ goal: null }))}><Plus size={14} /> New goal</button>
          </div>
        </div>
      </section>

      <div className="page-container">
        {notice && <div role="status" className="list-row" style={{ marginBottom: 12 }}><span className="tone-icon teal"><CheckCircle2 size={15} /></span><span className="list-row-main">{notice}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setNotice(null)}>Dismiss</button></div>}
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 12 }}><span className="tone-icon danger"><AlertCircle size={15} /></span><span className="list-row-main">{err}</span></div>}

        {loading ? <div className="skeleton" style={{ height: 260, borderRadius: 'var(--radius-lg)' }} /> : dash && (
          <>
            <div className="kpi-grid perf-tiles">
              {tiles.map((t) => (
                <button key={t.tab} type="button" className="kpi-card" onClick={() => setTab(t.tab)}>
                  <span className="kpi-label"><span>{t.label}</span><t.Icon size={15} /></span>
                  <span className={`kpi-value ${t.small ? 'is-words' : ''}`}>{t.value}</span>
                  <span className="kpi-meta">{t.meta}</span>
                </button>
              ))}
            </div>

            <div ref={tabBar} className="atlas-tabs" role="tablist" aria-label="Performance sections">
              {tabs.map(([id, label, Icon, waiting]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} className="atlas-tab" onClick={() => setTab(id)}><Icon size={15} /> {label}{waiting > 0 && <span className="nav-badge">{waiting}</span>}</button>
              ))}
            </div>

            {tab === 'goals' && (
              <div style={{ display: 'grid', gap: 26 }}>
                <Section title="My goals" note="Only you, your managers and HR can see these.">
                  {mine.length === 0 ? <div className="empty-state">You have no goals yet.<button type="button" className="btn btn-primary btn-sm" onClick={() => open(() => setGoalForm({ goal: null }))}><Plus size={13} /> New goal</button></div> : <div className="perf-goals">{mine.map(card)}</div>}
                </Section>
                {others.length > 0 && (
                  <Section title={seesAll ? 'Everyone else’s goals' : 'My team’s goals'} note={`${others.length} goal${others.length === 1 ? '' : 's'}, ${averageProgress(others)}% on average. ${seesAll ? 'You see these because of your role.' : 'From people who report to you.'}`}>
                    <div className="perf-goals">{(showAll ? others : others.slice(0, SHOW_FIRST)).map(card)}</div>
                    {others.length > SHOW_FIRST && <button type="button" className="btn btn-outline btn-sm perf-more" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${others.length}`}</button>}
                  </Section>
                )}
                {shared.length > 0 && <Section title="Company and team goals" note="What everyone is working towards. They do not count in your own average."><div className="perf-goals">{shared.map(card)}</div></Section>}
              </div>
            )}

            {tab === 'reviews' && (
              <div style={{ display: 'grid', gap: 24 }}>
                {isHR && (
                  <Section title="Review rounds" note="Start one when it is time, usually every quarter or half year." action={<button type="button" className="btn btn-primary btn-sm" onClick={() => open(() => setRoundOpen(true))}><Plus size={14} /> Start reviews</button>}>
                    {rounds.length === 0 ? <div className="empty-state">No reviews have been started yet.</div> : rounds.map((r) => (
                      <div key={r.name} className="list-row"><span className="tone-icon kesar"><ClipboardList size={15} /></span><div className="list-row-main"><div className="list-row-title">{r.name}</div><div className="card-sub">{r.done} of {r.total} finished</div></div><div className="meter ok" style={{ width: 120 }}><span style={{ width: `${(r.done / r.total) * 100}%` }} /></div></div>
                    ))}
                  </Section>
                )}
                <ReviewsPanel reviews={dash.reviews} me={me} seesAll={seesAll} nameOf={nameOf} avatarOf={avatarOf} {...common} />
              </div>
            )}

            {tab === 'feedback' && <FeedbackPanel me={me} dash={dash} about={about} notes={notes} people={people} team={team} nameOf={nameOf} avatarOf={avatarOf} {...common} />}
            {tab === 'skills' && <SkillsPanel me={me} isHR={isHR} canAssign={accessControlService.canAssignCourses(user)} skills={dash.competencies} gaps={gaps} courses={courses} team={team} avatarOf={avatarOf} navigate={navigate} {...common} />}
            {tab === 'plans' && showPlans && <PlansPanel me={me} isHR={isHR} canStart={isHR || isMgr} plans={dash.pips} team={team} nameOf={nameOf} avatarOf={avatarOf} {...common} />}
          </>
        )}
      </div>

      {goalForm && <GoalDialog me={me} goal={goalForm.goal} levels={allowedGoalLevels(user?.role)} team={team} onClose={closeAll} {...common} />}
      {resultFor && <ResultDialog goal={resultFor} onClose={closeAll} {...common} />}
      {ask && <ConfirmDialog ask={ask} onClose={closeAll} {...common} />}
      {roundOpen && (
        <RoundDialog quarter={{ name: quarter, ...quarterDates(quarter)! }} busy={busy} err={err} onClose={closeAll}
          run={(name, startDate, endDate, dueDate) => attempt(async () => {
            const r = await perfOkrsService.startReviewRound({ name, startDate, endDate, dueDate });
            return `${r.started} ${r.started === 1 ? 'review' : 'reviews'} started and everyone was told.${r.without_manager ? ` ${r.without_manager} ${r.without_manager === 1 ? 'person has' : 'people have'} no manager set, so they were left out.` : ''}`;
          })} />
      )}
    </div>
  );
};
