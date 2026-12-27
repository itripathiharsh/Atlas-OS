import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Award, Check, CheckCircle2, Globe2, Heart, Plus, Target, User, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hrms2026Service, GoalLevel, KudosItem, PerformanceGoal, PerformanceReview } from '../services/hrms2026Service';
import { organisationService } from '../services/organisationService';
import { usersService } from '../services/usersService';
import { accessControlService } from '../services/accessControlService';
import { Person } from '../data/atlasData';
import { AtlasDialog } from '../components/AtlasDialog';
import { UserAvatar } from '../components/UserAvatar';
import { GoalProgress } from '../components/performance/GoalProgress';
import { ReviewsPanel, reviewSummary } from '../components/performance/ReviewsPanel';
import { allowedGoalLevels, averageProgress, GOAL_LEVEL_LABEL, goalState } from '../lib/goals';
import { fiscalQuarter } from '../lib/dateUtils';

interface PerformanceScreenProps {
  navigate: (path: string) => void;
}

const KUDOS_FOR = ['Craftsmanship', 'Velocity', 'Mentorship', 'Customer Obsession'];
const isShared = (g: PerformanceGoal) => (g.goal_level || 'individual') !== 'individual';

export const PerformanceScreen: React.FC<PerformanceScreenProps> = ({ navigate }) => {
  const { user } = useAuth();
  const [tab, setTab] = useState<'goals' | 'reviews' | 'kudos'>(window.location.pathname.endsWith('/kudos') ? 'kudos' : 'goals');
  const [goals, setGoals] = useState<PerformanceGoal[]>([]);
  const [reviews, setReviews] = useState<PerformanceReview[]>([]);
  const [kudos, setKudos] = useState<KudosItem[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [team, setTeam] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const levels = allowedGoalLevels(user?.role);
  const seesAll = accessControlService.isHR(user) || user?.role === 'ceo';
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalForm, setGoalForm] = useState({ title: '', level: 'individual' as GoalLevel, results: '' });
  const [kudosForm, setKudosForm] = useState({ to: '', badge: KUDOS_FOR[0], message: '' });

  const load = async () => {
    try {
      const [g, r, k, p, t] = await Promise.all([
        hrms2026Service.getPerformanceGoals(),
        hrms2026Service.getPerformanceReviews(),
        hrms2026Service.getKudos(),
        usersService.getStaffDirectory(),
        organisationService.getReportingSubtree().catch(() => []),
      ]);
      setGoals(g);
      setReviews(r);
      setKudos(k);
      setPeople(p);
      setTeam(new Set(t.map((x) => x.user_id)));
    } catch (e: any) {
      setErr(e?.message || 'Could not load this page.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const nameOf = (id: string) => byId.get(id)?.name || 'Former colleague';

  const run = async (fn: () => Promise<unknown>, ok: string): Promise<boolean> => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      await load();
      return true;
    } catch (e: any) {
      setErr(e?.message || 'That was not saved.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const mine = goals.filter((g) => !isShared(g) && g.owner_id === user?.id);
  const shared = goals.filter(isShared);
  const others = goals.filter((g) => !isShared(g) && g.owner_id !== user?.id);
  const myAverage = averageProgress(mine);
  const received = kudos.filter((k) => k.to_id === user?.id).length;
  const review = reviewSummary(reviews, user?.id);

  const createGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    const dept = byId.get(user.id)?.department;
    const scope = goalForm.level === 'organisation' ? 'Company' : goalForm.level === 'individual' ? 'Personal' : (goalForm.level === 'team' && byId.get(user.id)?.team) || dept || GOAL_LEVEL_LABEL[goalForm.level];
    const ok = await run(
      () => hrms2026Service.createPerformanceGoal({ owner_id: user.id, title: goalForm.title.trim(), cycle: fiscalQuarter(), scope, goal_level: goalForm.level, key_results: goalForm.results.split('\n').map((s) => s.trim()).filter(Boolean) }),
      'Goal added.'
    );
    setGoalOpen(false);
    if (ok) setGoalForm({ title: '', level: 'individual', results: '' });
  };

  const sendKudos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) return;
    const ok = await run(() => hrms2026Service.sendKudos(user.id, kudosForm.to, kudosForm.badge, kudosForm.message.trim()), `Kudos sent to ${nameOf(kudosForm.to)}.`);
    if (ok) setKudosForm({ to: '', badge: KUDOS_FOR[0], message: '' });
  };

  const goalCard = (g: PerformanceGoal, showOwner: boolean) => (
    <GoalCard
      key={g.id}
      goal={g}
      owner={showOwner ? byId.get(g.owner_id) : undefined}
      editable={seesAll || g.owner_id === user?.id || team.has(g.owner_id)}
      onProgress={(v) => run(() => hrms2026Service.updateGoalProgress(g.id, v), 'Progress saved.')}
      onOpenResults={() => navigate('/performance-okrs')}
    />
  );

  const goalGroup = (title: string, note: string, Icon: typeof User, list: PerformanceGoal[], showOwner: boolean, empty?: React.ReactNode) =>
    list.length === 0 && !empty ? null : (
      <section style={{ marginBottom: 26 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
          <Icon size={16} />
          <h2 style={{ fontSize: '1rem', margin: 0 }}>{title}</h2>
          <span className="card-sub" style={{ marginTop: 0 }}>{note}</span>
        </div>
        {list.length ? <div className="bento-grid">{list.map((g) => goalCard(g, showOwner))}</div> : empty}
      </section>
    );

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-yellow">Performance</span>
              <span className="badge">{fiscalQuarter()}</span>
            </div>
            <h1 className="hero-title">Goals and <em>growth</em></h1>
            <p className="hero-subtitle">
              {others.length ? 'Your own goals and reviews, those of the people you look after, and the goals the whole company shares.' : 'Your own goals and reviews, and the goals the whole company shares. Only you, your managers and HR can see yours.'}
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setGoalOpen(true)}><Plus size={16} /> New goal</button>
        </div>
      </section>

      <div className="page-container">
        {msg && <div role="status" className="list-row" style={{ marginBottom: 12 }}><span className="tone-icon teal"><Check size={14} /></span><span>{msg}</span></div>}
        {err && <div role="alert" className="list-row tone-danger" style={{ marginBottom: 12 }}><span className="tone-icon danger"><AlertCircle size={14} /></span><span>{err}</span></div>}

        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label"><span>My goals</span><Target size={15} /></div>
            <div className="kpi-value">{myAverage === null ? 'None yet' : `${myAverage}%`}</div>
            <div className="kpi-meta">{myAverage === null ? 'Add one to get started' : `average over ${mine.length} goal${mine.length === 1 ? '' : 's'}`}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><span>My review</span><Award size={15} /></div>
            <div className="kpi-value" style={{ fontSize: '1.3rem', lineHeight: 1.5 }}>{review.value}</div>
            <div className="kpi-meta">{review.meta}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label"><span>Kudos for me</span><Heart size={15} /></div>
            <div className="kpi-value">{received}</div>
            <div className="kpi-meta">{kudos.length} sent across the company</div>
          </div>
        </div>

        <div className="atlas-tabs" role="tablist" aria-label="Performance sections">
          <button type="button" role="tab" aria-selected={tab === 'goals'} className="atlas-tab" onClick={() => setTab('goals')}><Target size={15} /> Goals</button>
          <button type="button" role="tab" aria-selected={tab === 'reviews'} className="atlas-tab" onClick={() => setTab('reviews')}><Award size={15} /> Reviews</button>
          <button type="button" role="tab" aria-selected={tab === 'kudos'} className="atlas-tab" onClick={() => setTab('kudos')}><Heart size={15} /> Kudos</button>
        </div>

        {loading ? <div className="skeleton" style={{ height: 180, borderRadius: 'var(--radius-lg)' }} /> : tab === 'goals' ? (
          <>
            {goalGroup('My goals', 'private to you, your managers and HR', User, mine, false, <div className="empty-state">You have no goals yet.<button type="button" className="btn btn-primary btn-sm" onClick={() => setGoalOpen(true)}><Plus size={13} /> New goal</button></div>)}
            {goalGroup('Shared goals', 'everyone in the company can see these', Globe2, shared, true)}
            {goalGroup(seesAll ? 'Everyone else’s goals' : 'My team’s goals', seesAll ? 'you see these because of your role' : 'people who report to you', Users, others, true)}
          </>
        ) : tab === 'reviews' ? (
          <ReviewsPanel reviews={reviews} me={user?.id} seesAll={seesAll} nameOf={nameOf} avatarOf={(id) => byId.get(id)?.avatar} run={run} busy={busy} err={err} />
        ) : (
          <div className="panel-grid">
            <div className="atlas-card">
              <div className="card-header"><div><h2>Thank a colleague</h2><p className="card-sub">Everyone can see it.</p></div></div>
              <form onSubmit={sendKudos} className="card-body stack" style={{ gap: 14 }}>
                <label className="atlas-field"><span className="atlas-label">Who</span>
                  <select className="atlas-select" required value={kudosForm.to} onChange={(e) => setKudosForm({ ...kudosForm, to: e.target.value })}>
                    <option value="">Choose someone</option>
                    {people.filter((p) => p.id !== user?.id).map((p) => <option key={p.id} value={p.id}>{p.name}, {p.title}</option>)}
                  </select>
                </label>
                <label className="atlas-field"><span className="atlas-label">For</span>
                  <select className="atlas-select" value={kudosForm.badge} onChange={(e) => setKudosForm({ ...kudosForm, badge: e.target.value })}>{KUDOS_FOR.map((b) => <option key={b}>{b}</option>)}</select>
                </label>
                <label className="atlas-field"><span className="atlas-label">What did they do?</span><textarea className="atlas-textarea" required rows={3} value={kudosForm.message} onChange={(e) => setKudosForm({ ...kudosForm, message: e.target.value })} /></label>
                <div className="form-actions"><button type="submit" className="btn btn-primary btn-sm" disabled={busy}><Heart size={14} /> Send kudos</button></div>
              </form>
            </div>
            <div className="stack">
              {kudos.length === 0 && <div className="empty-state">No kudos yet. Be the first.</div>}
              {kudos.map((k) => (
                <article key={k.id} className="atlas-card request-card">
                  <UserAvatar name={nameOf(k.to_id)} src={byId.get(k.to_id)?.avatar} size={36} />
                  <div style={{ flex: '1 1 200px' }}>
                    <div style={{ fontSize: '0.86rem' }}><strong>{k.to_id === user?.id ? 'You' : nameOf(k.to_id)}</strong> <span style={{ color: 'var(--text-secondary)' }}>from {k.from_id === user?.id ? 'you' : nameOf(k.from_id)}</span></div>
                    <p style={{ fontSize: '0.88rem', margin: '4px 0 0' }}>{k.message}</p>
                  </div>
                  <span className="badge badge-yellow">{k.badge}</span>
                </article>
              ))}
            </div>
          </div>
        )}
      </div>

      <AtlasDialog isOpen={goalOpen} onClose={() => setGoalOpen(false)} title={`New goal for ${fiscalQuarter()}`} maxWidth={480} titleId="goal-dialog">
        <form onSubmit={createGoal} className="stack" style={{ gap: 14 }}>
          <label className="atlas-field"><span className="atlas-label">Goal</span><input className="atlas-input" required maxLength={200} placeholder="Finish the payslip PDF export" value={goalForm.title} onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })} /></label>
          {levels.length > 1 && (
            <label className="atlas-field"><span className="atlas-label">Whose goal is it?</span>
              <select className="atlas-select" value={goalForm.level} onChange={(e) => setGoalForm({ ...goalForm, level: e.target.value as GoalLevel })}>{levels.map((l) => <option key={l} value={l}>{l === 'individual' ? 'Mine' : GOAL_LEVEL_LABEL[l]}</option>)}</select>
              <span className="card-sub">{goalForm.level === 'individual' ? 'Only you, your managers and HR will see it.' : 'Everyone in the company will see it.'}</span>
            </label>
          )}
          <label className="atlas-field"><span className="atlas-label">How will you know it is done? One line each</span><textarea className="atlas-textarea" rows={3} placeholder={'PDF matches the salary register\nPriya has tested it'} value={goalForm.results} onChange={(e) => setGoalForm({ ...goalForm, results: e.target.value })} /></label>
          <div className="form-actions">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setGoalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>Add goal</button>
          </div>
        </form>
      </AtlasDialog>

    </div>
  );
};

const GoalCard: React.FC<{ goal: PerformanceGoal; owner?: Person; editable: boolean; onProgress: (value: number) => void; onOpenResults: () => void }> = ({ goal, owner, editable, onProgress, onOpenResults }) => {
  // A goal with measured results moves when they do, not by hand.
  const measured = (goal.perf_key_results || []).length > 0;
  return (
    <article className="atlas-card" style={{ padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: 11 }}>
      <GoalProgress title={goal.title} progress={goal.progress} editable={editable && !measured} onSave={onProgress}>
        {(value) => {
          const state = goalState({ ...goal, progress: value });
          return (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className={`badge ${state.badge}`}>{state.text}</span>
                  {isShared(goal) && <span className="badge badge-outline">{goal.scope && !['organisation', 'department', 'team'].includes(goal.scope) ? goal.scope : GOAL_LEVEL_LABEL[goal.goal_level!]}</span>}
                </span>
                <span className="tabular-nums" style={{ fontSize: '1.1rem', fontWeight: 700 }}>{value}%</span>
              </div>
              <h3 style={{ fontSize: '0.96rem', margin: 0 }}>{goal.title}</h3>
            </>
          );
        }}
      </GoalProgress>
      {(goal.key_results || []).length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 5 }}>
          {goal.key_results.map((kr, i) => <li key={i} style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', gap: 6 }}><CheckCircle2 size={13} style={{ flexShrink: 0, marginTop: 3, color: 'var(--text-muted)' }} />{kr}</li>)}
        </ul>
      )}
      {measured && editable && <a className="link-btn" style={{ marginLeft: 0, fontSize: '0.8rem' }} href="/performance-okrs" onClick={(e) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); onOpenResults(); }}>Tick off its results to move it</a>}
      <div className="card-sub" style={{ marginTop: 'auto', display: 'flex', alignItems: 'center', gap: 7 }}>
        {owner && <><UserAvatar name={owner.name} src={owner.avatar} size={22} /> {owner.name} ·</>} {goal.cycle}
      </div>
    </article>
  );
};
