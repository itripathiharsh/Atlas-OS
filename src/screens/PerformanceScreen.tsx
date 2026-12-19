import React, { useState, useEffect, useId } from 'react';
import { Target, Award, Heart, Plus, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  hrms2026Service,
  PerformanceGoal,
  PerformanceReview,
  KudosItem,
} from '../services/hrms2026Service';
import { usersService } from '../services/usersService';
import { Person } from '../data/atlasData';
import { UserAvatar } from '../components/UserAvatar';
import { AtlasDialog } from '../components/AtlasDialog';

interface PerformanceScreenProps {
  navigate: (path: string) => void;
}

export const PerformanceScreen: React.FC<PerformanceScreenProps> = () => {
  const { user } = useAuth();
  const baseId = useId();
  const [tab, setTab] = useState<'okrs' | 'reviews' | 'kudos'>('okrs');
  const [goals, setGoals] = useState<PerformanceGoal[]>([]);
  const [reviews, setReviews] = useState<PerformanceReview[]>([]);
  const [kudosList, setKudosList] = useState<KudosItem[]>([]);
  const [people, setPeople] = useState<Person[]>([]);

  const [newOkrOpen, setNewOkrOpen] = useState(false);
  const [okrTitle, setOkrTitle] = useState('');
  const [okrScope, setOkrScope] = useState('Engineering');
  const [okrKrs, setOkrKrs] = useState('');

  const [kudosTo, setKudosTo] = useState('');
  const [kudosBadge, setKudosBadge] = useState('Craftsmanship');
  const [kudosMsg, setKudosMsg] = useState('');
  const [perfError, setPerfError] = useState<string | null>(null);

  const loadData = async () => {
    setPerfError(null);
    try {
      const [g, r, k, p] = await Promise.all([
        hrms2026Service.getPerformanceGoals(),
        hrms2026Service.getPerformanceReviews(),
        hrms2026Service.getKudos(),
        usersService.getPeopleDirectory().catch(() => []),
      ]);
      setGoals(g);
      setReviews(r);
      setKudosList(k);
      setPeople(p);
      if (!kudosTo && p.length > 0) {
        const other = p.find((person) => person.id !== user?.id) || p[0];
        setKudosTo(other.id);
      }
    } catch (err: any) {
      setPerfError(err?.message || 'Failed to load performance data');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleProgressChange = async (goalId: string, progress: number) => {
    setPerfError(null);
    try {
      await hrms2026Service.updateGoalProgress(goalId, progress);
      await loadData();
    } catch (err: any) {
      setPerfError(err?.message || 'Could not update goal progress');
    }
  };

  const handleCreateOKR = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!okrTitle.trim() || !user?.id) return;
    setPerfError(null);
    try {
      await hrms2026Service.createPerformanceGoal({
        owner_id: user.id,
        title: okrTitle.trim(),
        cycle: 'Q4 2026',
        scope: okrScope,
        key_results: okrKrs
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setOkrTitle('');
      setOkrKrs('');
      setNewOkrOpen(false);
      await loadData();
    } catch (err: any) {
      setPerfError(err?.message || 'Could not create objective');
    }
  };

  const handleSendKudos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !kudosTo || !kudosMsg.trim()) return;
    setPerfError(null);
    try {
      await hrms2026Service.sendKudos(user.id, kudosTo, kudosBadge, kudosMsg.trim());
      setKudosMsg('');
      await loadData();
    } catch (err: any) {
      setPerfError(err?.message || 'Could not send kudos');
    }
  };

  const avgOKR = goals.length > 0 ? Math.round(goals.reduce((s, g) => s + g.progress, 0) / goals.length) : 0;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <span className="badge badge-yellow">PERFORMANCE &amp; OKRS</span>
              <span className="badge badge-indigo">Q4 2026 CYCLE ACTIVE</span>
            </div>
            <h1 className="hero-title">Goals &amp; <em>growth</em></h1>
            <p className="hero-subtitle">
              Quarterly OKRs, appraisal reviews and shout-outs from your peers.
            </p>
          </div>

          <button type="button" className="btn btn-primary" onClick={() => setNewOkrOpen(true)}>
            <Plus size={16} />
            <span>New Objective</span>
          </button>
        </div>
      </section>

      <div className="page-container">
        {perfError && (
          <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
            <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{perfError}</span></span>
          </div>
        )}
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">
              <span>OKR Attainment</span>
              <Target size={15} color="var(--accent-gold-bright)" />
            </div>
            <div className="kpi-value">{avgOKR}%</div>
            <div className="kpi-meta">{goals.length} active Q4 objectives</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">
              <span>Active Reviews</span>
              <Award size={15} color="var(--accent-indigo)" />
            </div>
            <div className="kpi-value">{reviews.length}</div>
            <div className="kpi-meta">H2 2026 calibration window</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">
              <span>Peer Kudos Shared</span>
              <Heart size={15} color="var(--status-danger)" />
            </div>
            <div className="kpi-value">{kudosList.length}</div>
            <div className="kpi-meta">Recognition wall highlights</div>
          </div>
        </div>

        <div className="atlas-tabs" role="tablist" aria-label="Performance sections">
          <button type="button" role="tab" aria-selected={tab === 'okrs'} className="atlas-tab" onClick={() => setTab('okrs')}>
            <Target size={15} />
            <span>Objectives &amp; Key Results</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'reviews'} className="atlas-tab" onClick={() => setTab('reviews')}>
            <Award size={15} />
            <span>Performance Reviews</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'kudos'} className="atlas-tab" onClick={() => setTab('kudos')}>
            <Heart size={15} />
            <span>Peer Kudos Wall</span>
          </button>
        </div>

        {tab === 'okrs' && (
          <div className="bento-grid">
            {goals.map((goal) => {
              const owner = people.find((p) => p.id === goal.owner_id);
              return (
                <div key={goal.id} className="atlas-card" style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className="badge badge-navy">{goal.scope}</span>
                      <span className={`badge ${goal.status === 'at_risk' ? 'badge-yellow' : 'badge-success'}`}>
                        {goal.status.replace('_', ' ')}
                      </span>
                    </div>
                    <span className="font-mono" style={{ fontSize: '1.15rem', fontWeight: 800 }}>
                      {goal.progress}%
                    </span>
                  </div>

                  <h2 style={{ fontSize: '0.98rem', margin: 0 }}>{goal.title}</h2>

                  <div className="progress-bar-container">
                    <div className="progress-fill" style={{ width: `${goal.progress}%` }} />
                  </div>

                  {goal.key_results.length > 0 && (
                    <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {goal.key_results.map((kr, idx) => (
                        <li key={idx} style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', gap: 6, alignItems: 'center' }}>
                          <CheckCircle2 size={13} color="var(--status-active)" style={{ flexShrink: 0 }} />
                          <span>{kr}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <UserAvatar name={owner?.name || 'Lead'} src={owner?.avatar} size={24} />
                      <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>{owner?.name || 'Owner'}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={goal.progress}
                      aria-label={`Update progress for ${goal.title}`}
                      onChange={(e) => handleProgressChange(goal.id, Number(e.target.value))}
                      style={{ width: 110 }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'reviews' && (
          <div className="atlas-card">
            <div className="table-scroll" tabIndex={0} role="region" aria-label="Performance reviews">
              <table className="atlas-table">
                <thead>
                  <tr>
                    <th scope="col">Employee</th>
                    <th scope="col">Cycle</th>
                    <th scope="col">Reviewer</th>
                    <th scope="col">Self Review</th>
                    <th scope="col">Manager Status</th>
                    <th scope="col">Calibration</th>
                    <th scope="col">Due Date</th>
                  </tr>
                </thead>
                <tbody>
                  {reviews.map((rev) => {
                    const emp = people.find((p) => p.id === rev.employee_id);
                    const reviewer = people.find((p) => p.id === rev.reviewer_id);
                    return (
                      <tr key={rev.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <UserAvatar name={emp?.name || 'Employee'} src={emp?.avatar} size={28} />
                            <span style={{ fontWeight: 700 }}>{emp?.name || 'Employee'}</span>
                          </div>
                        </td>
                        <td>{rev.cycle}</td>
                        <td>{reviewer?.name || 'Manager'}</td>
                        <td>
                          <span className={`badge ${rev.self_status === 'submitted' ? 'badge-success' : 'badge-yellow'}`}>
                            {rev.self_status}
                          </span>
                        </td>
                        <td>
                          <span className="badge badge-indigo">{rev.manager_status.replace('_', ' ')}</span>
                        </td>
                        <td style={{ fontWeight: 600 }}>{rev.rating}</td>
                        <td className="font-mono">{rev.due_date}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'kudos' && (
          <div className="bento-grid">
            <div className="atlas-card" style={{ padding: '1.25rem' }}>
              <h2 style={{ fontSize: '1rem', marginBottom: '0.85rem' }}>Send Peer Recognition</h2>
              <form onSubmit={handleSendKudos} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div>
                  <label htmlFor={`${baseId}-kudos-to`} className="atlas-label">
                    Teammate
                  </label>
                  <select id={`${baseId}-kudos-to`} className="atlas-select" value={kudosTo} onChange={(e) => setKudosTo(e.target.value)}>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {p.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor={`${baseId}-kudos-badge`} className="atlas-label">
                    Value Badge
                  </label>
                  <select id={`${baseId}-kudos-badge`} className="atlas-select" value={kudosBadge} onChange={(e) => setKudosBadge(e.target.value)}>
                    <option value="Craftsmanship">Craftsmanship</option>
                    <option value="Velocity">Velocity</option>
                    <option value="Mentorship">Mentorship</option>
                    <option value="Customer Obsession">Customer Obsession</option>
                  </select>
                </div>
                <div>
                  <label htmlFor={`${baseId}-kudos-msg`} className="atlas-label">
                    Appreciation Message
                  </label>
                  <textarea
                    id={`${baseId}-kudos-msg`}
                    rows={3}
                    required
                    className="atlas-textarea"
                    placeholder="Share specific impact they made this week..."
                    value={kudosMsg}
                    onChange={(e) => setKudosMsg(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Heart size={14} />
                  <span>Post Kudos</span>
                </button>
              </form>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {kudosList.map((k) => {
                const from = people.find((p) => p.id === k.from_id);
                const to = people.find((p) => p.id === k.to_id);
                return (
                  <div key={k.id} className="atlas-card" style={{ padding: '1rem 1.15rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <UserAvatar name={to?.name || 'Teammate'} src={to?.avatar} size={28} />
                        <div style={{ fontSize: '0.84rem' }}>
                          <strong>{to?.name || 'Teammate'}</strong>
                          <span style={{ color: 'var(--text-secondary)' }}> recognized by {from?.name || 'Peer'}</span>
                        </div>
                      </div>
                      <span className="badge badge-yellow">{k.badge}</span>
                    </div>
                    <p style={{ fontSize: '0.86rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>{k.message}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <AtlasDialog isOpen={newOkrOpen} onClose={() => setNewOkrOpen(false)} title="Create Q4 2026 Objective" maxWidth={480}>
        <form onSubmit={handleCreateOKR} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div>
            <label htmlFor={`${baseId}-okr-title`} className="atlas-label">
              Objective Title
            </label>
            <input
              id={`${baseId}-okr-title`}
              type="text"
              required
              className="atlas-input"
              placeholder="e.g. Reduce onboarding cycle time to < 24 hours"
              value={okrTitle}
              onChange={(e) => setOkrTitle(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor={`${baseId}-okr-scope`} className="atlas-label">
              Department / Scope
            </label>
            <select id={`${baseId}-okr-scope`} className="atlas-select" value={okrScope} onChange={(e) => setOkrScope(e.target.value)}>
              <option value="Company">Company</option>
              <option value="Engineering">Engineering</option>
              <option value="People Ops">People Ops</option>
              <option value="Product & Design">Product &amp; Design</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${baseId}-okr-krs`} className="atlas-label">
              Key Results (one per line)
            </label>
            <textarea
              id={`${baseId}-okr-krs`}
              rows={3}
              className="atlas-textarea"
              placeholder={'Automate laptop provisioning\nHit 98% Week-1 satisfaction'}
              value={okrKrs}
              onChange={(e) => setOkrKrs(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setNewOkrOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Save Objective
            </button>
          </div>
        </form>
      </AtlasDialog>
    </div>
  );
};
