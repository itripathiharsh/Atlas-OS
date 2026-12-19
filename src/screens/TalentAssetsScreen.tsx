import React, { useState, useEffect, useId } from 'react';
import {
  Briefcase,
  Receipt,
  Laptop,
  ArrowRight,
  Plus,
  CheckCircle2,
  ShieldCheck,
  FileCheck2,
  HeartPulse,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatINR } from '../lib/indiaLocale';
import {
  hrms2026Service,
  JobOpening,
  CandidateItem,
  CandidateStage,
  ExpenseClaim,
  ITAsset,
  HRDocumentItem,
} from '../services/hrms2026Service';
import { usersService } from '../services/usersService';
import { accessControlService } from '../services/accessControlService';
import { Person } from '../data/atlasData';
import { AtlasDialog } from '../components/AtlasDialog';

const LEARNING_BUDGET = 50000;

interface TalentAssetsScreenProps {
  navigate: (path: string) => void;
}

const STAGES: { id: CandidateStage; label: string }[] = [
  { id: 'applied', label: 'Applied' },
  { id: 'screening', label: 'Screening' },
  { id: 'technical', label: 'Technical' },
  { id: 'offer', label: 'Offer' },
  { id: 'hired', label: 'Hired' },
];

export const TalentAssetsScreen: React.FC<TalentAssetsScreenProps> = () => {
  const { user } = useAuth();
  const baseId = useId();
  const [tab, setTab] = useState<'ats' | 'expenses' | 'assets'>('ats');
  const [jobs, setJobs] = useState<JobOpening[]>([]);
  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseClaim[]>([]);
  const learningLeft = Math.max(
    0,
    LEARNING_BUDGET -
      expenses
        .filter((e) => e.user_id === user?.id && e.status === 'approved' && /learn/i.test(e.category))
        .reduce((sum, e) => sum + Number(e.amount || 0), 0)
  );
  const [assets, setAssets] = useState<ITAsset[]>([]);
  const [hrDocs, setHrDocs] = useState<HRDocumentItem[]>([]);
  const [people, setPeople] = useState<Person[]>([]);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCat, setExpCat] = useState('Travel');
  const [expAmount, setExpAmount] = useState('150');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isHR = accessControlService.isHR(user);
  const canDecideExpense = isHR || accessControlService.isManagerOrAbove(user?.role);

  const loadData = async () => {
    if (!user?.id) return;
    setErrorMsg(null);
    try {
      const [j, c, e, a, d, p] = await Promise.all([
        hrms2026Service.getJobOpenings().catch(() => []),
        hrms2026Service.getCandidates().catch(() => []),
        hrms2026Service.getExpenses(),
        hrms2026Service.getITAssets().catch(() => []),
        hrms2026Service.getHRDocuments(user.id),
        usersService.getPeopleDirectory().catch(() => []),
      ]);
      setJobs(j);
      setCandidates(c);
      setExpenses(e);
      setAssets(a);
      setHrDocs(d);
      setPeople(p);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load data');
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id]);

  const handleAdvanceCandidate = async (c: CandidateItem) => {
    const idx = STAGES.findIndex((s) => s.id === c.stage);
    const next = STAGES[Math.min(STAGES.length - 1, idx + 1)];
    if (next && next.id !== c.stage) {
      await hrms2026Service.moveCandidateStage(c.id, next.id);
      await loadData();
    }
  };

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || !expTitle.trim()) return;
    setErrorMsg(null);
    try {
      await hrms2026Service.submitExpense({
        user_id: user.id,
        title: expTitle.trim(),
        category: expCat,
        amount: Math.max(1, Number(expAmount) || 0),
      });
      setExpTitle('');
      setExpenseModalOpen(false);
      await loadData();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit expense claim');
    }
  };

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <span className="badge badge-yellow">TALENT, BENEFITS &amp; ASSETS</span>
            </div>
            <h1 className="hero-title">Hiring, claims &amp; <em>assets</em></h1>
            <p className="hero-subtitle">
              Open roles and candidates, expense reimbursements, laptops and HR documents.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setExpenseModalOpen(true)}>
            <Plus size={16} />
            <span>Submit Expense Claim</span>
          </button>
        </div>
      </section>

      <div className="page-container">
        {errorMsg && (
          <div role="alert" className="list-row tone-danger" style={{ marginBottom: 14 }}>
            <span className="list-row-main"><span className="list-row-title" style={{ whiteSpace: 'normal' }}>{errorMsg}</span></span>
          </div>
        )}
        <div className="atlas-tabs" role="tablist" aria-label="Talent and asset workflows">
          <button type="button" role="tab" aria-selected={tab === 'ats'} className="atlas-tab" onClick={() => setTab('ats')}>
            <Briefcase size={15} />
            <span>Recruiting ATS ({candidates.length})</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'expenses'} className="atlas-tab" onClick={() => setTab('expenses')}>
            <Receipt size={15} />
            <span>Benefits &amp; Expenses ({expenses.length})</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'assets'} className="atlas-tab" onClick={() => setTab('assets')}>
            <Laptop size={15} />
            <span>IT Assets &amp; HR Docs ({assets.length})</span>
          </button>
        </div>

        {tab === 'ats' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="bento-grid">
              {jobs.map((job) => (
                <div key={job.id} className="atlas-card" style={{ padding: '1rem 1.15rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span className="badge badge-indigo">{job.department}</span>
                    <span className="badge badge-success">{job.status}</span>
                  </div>
                  <h2 style={{ fontSize: '0.96rem', margin: '0 0 4px' }}>{job.title}</h2>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: 10 }}>
                    {job.location} · Lead: {job.hiring_manager}
                  </p>
                  <div className="font-mono" style={{ fontSize: '0.76rem', color: 'var(--accent-gold-bright)', fontWeight: 700 }}>
                    {job.applicants_count} active applicants
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.85rem' }}>
              {STAGES.map((stage) => {
                const list = candidates.filter((c) => c.stage === stage.id);
                return (
                  <div key={stage.id} className="kanban-column">
                    <div className="kanban-column-header">
                      <span>{stage.label}</span>
                      <span className="badge badge-navy">{list.length}</span>
                    </div>
                    <div className="kanban-cards-container">
                      {list.length === 0 ? (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', padding: '0.5rem 0.25rem' }}>No candidates</div>
                      ) : (
                        list.map((c) => (
                          <div key={c.id} className="kanban-card">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                              <strong style={{ fontSize: '0.84rem' }}>{c.name}</strong>
                              <span className="badge badge-yellow font-mono">{c.score}%</span>
                            </div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: 4 }}>{c.role_title}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: 8 }}>{c.experience}</div>
                            {stage.id !== 'hired' && (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                style={{ width: '100%' }}
                                onClick={() => handleAdvanceCandidate(c)}
                              >
                                <span>Advance Stage</span>
                                <ArrowRight size={12} />
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'expenses' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="bento-grid">
              <div className="atlas-card" style={{ padding: '1rem 1.15rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <HeartPulse size={18} color="var(--status-active)" />
                  <h2 style={{ fontSize: '0.96rem', margin: 0 }}>Group mediclaim</h2>
                </div>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>₹5 L family floater covering spouse, children and parents. Cashless at network hospitals.</p>
                <span className="badge badge-success" style={{ marginTop: 8 }}>Company policy</span>
              </div>
              <div className="atlas-card" style={{ padding: '1rem 1.15rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <ShieldCheck size={18} color="var(--accent-indigo)" />
                  <h2 style={{ fontSize: '0.96rem', margin: 0 }}>Learning budget</h2>
                </div>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{formatINR(LEARNING_BUDGET)} a year for courses, books and conferences.</p>
                <span className="badge badge-indigo" style={{ marginTop: 8 }}>{formatINR(learningLeft)} left this year</span>
              </div>
              <div className="atlas-card" style={{ padding: '1rem 1.15rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <Laptop size={18} color="var(--accent-gold-bright)" />
                  <h2 style={{ fontSize: '0.96rem', margin: 0 }}>Internet &amp; mobile</h2>
                </div>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Up to ₹1,500 broadband and ₹1,000 mobile reimbursed every month against bills.</p>
                <span className="badge badge-yellow" style={{ marginTop: 8 }}>Claim monthly</span>
              </div>
            </div>

            <div className="atlas-card">
              <div className="card-header">
                <h2 style={{ fontSize: '1rem', margin: 0 }}>Expense Claims Queue</h2>
              </div>
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Expense claims">
                <table className="atlas-table">
                  <thead>
                    <tr>
                      <th scope="col">Claimant</th>
                      <th scope="col">Expense</th>
                      <th scope="col">Category</th>
                      <th scope="col">Receipt</th>
                      <th scope="col">Amount</th>
                      <th scope="col">Status</th>
                      {canDecideExpense && <th scope="col">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {expenses.map((exp) => {
                      const claimant = people.find((p) => p.id === exp.user_id);
                      return (
                        <tr key={exp.id}>
                          <td style={{ fontWeight: 600 }}>{claimant?.name || user?.name || 'Employee'}</td>
                          <td>{exp.title}</td>
                          <td><span className="badge badge-navy">{exp.category}</span></td>
                          <td className="font-mono">{exp.receipt_ref}</td>
                          <td className="tabular-nums" style={{ fontWeight: 600 }}>{formatINR(exp.amount)}</td>
                          <td>
                            <span className={`badge ${exp.status === 'approved' ? 'badge-success' : exp.status === 'rejected' ? 'badge-danger' : 'badge-yellow'}`}>
                              {exp.status}
                            </span>
                          </td>
                          {canDecideExpense && (
                            <td>
                              {exp.status === 'pending' && exp.user_id !== user?.id ? (
                                <div style={{ display: 'flex', gap: 6 }}>
                                  <button type="button" className="btn btn-primary btn-sm" onClick={async () => { try { setErrorMsg(null); await hrms2026Service.decideExpense(exp.id, 'approved'); await loadData(); } catch (err: any) { setErrorMsg(err?.message || 'Could not approve claim'); } }}>
                                    Approve
                                  </button>
                                  <button type="button" className="btn btn-outline btn-sm" onClick={async () => { const reason = window.prompt('Rejection reason (optional):') ?? undefined; try { setErrorMsg(null); await hrms2026Service.decideExpense(exp.id, 'rejected', reason); await loadData(); } catch (err: any) { setErrorMsg(err?.message || 'Could not reject claim'); } }}>
                                    Reject
                                  </button>
                                </div>
                              ) : exp.status === 'pending' ? (
                                <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>Self (awaiting review)</span>
                              ) : (
                                <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>Settled</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {tab === 'assets' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div className="atlas-card">
              <div className="card-header">
                <h2 style={{ fontSize: '1rem', margin: 0 }}>IT Hardware &amp; Security Keys</h2>
              </div>
              <div className="table-scroll" tabIndex={0} role="region" aria-label="IT Assets">
                <table className="atlas-table">
                  <thead>
                    <tr>
                      <th scope="col">Asset Tag</th>
                      <th scope="col">Hardware</th>
                      <th scope="col">Category</th>
                      <th scope="col">Assigned To</th>
                      <th scope="col">Warranty</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {assets.map((asset) => {
                      const assignee = people.find((p) => p.id === asset.assigned_to);
                      return (
                        <tr key={asset.id}>
                          <td className="font-mono" style={{ fontWeight: 700 }}>{asset.tag}</td>
                          <td>{asset.name}</td>
                          <td><span className="badge badge-navy">{asset.category}</span></td>
                          <td>{assignee?.name || 'Unassigned (Vault)'}</td>
                          <td className="font-mono">{asset.warranty_end}</td>
                          <td>
                            <span className={`badge ${asset.status === 'assigned' ? 'badge-success' : 'badge-yellow'}`}>
                              {asset.status.replace('_', ' ')}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="atlas-card">
              <div className="card-header">
                <h2 style={{ fontSize: '1rem', margin: 0 }}>Self-Service HR Documents &amp; Policies</h2>
              </div>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {hrDocs.map((doc) => (
                  <div
                    key={doc.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 10,
                      padding: '0.75rem 1rem',
                      borderRadius: 10,
                      background: 'var(--surface-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <FileCheck2 size={18} color={doc.status === 'acknowledged' ? 'var(--status-active)' : 'var(--accent-gold-bright)'} />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{doc.title}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {doc.category} · Updated <span className="font-mono">{doc.updated_at}</span>
                        </div>
                      </div>
                    </div>
                    {doc.status === 'acknowledged' ? (
                      <span className="badge badge-success">
                        <CheckCircle2 size={12} />
                        <span>Signed</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={async () => {
                          try {
                            setErrorMsg(null);
                            await hrms2026Service.acknowledgeHRDocument(doc.id);
                            await loadData();
                          } catch (err: any) {
                            setErrorMsg(err?.message || 'Could not acknowledge document');
                          }
                        }}
                      >
                        Acknowledge &amp; Sign
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <AtlasDialog isOpen={expenseModalOpen} onClose={() => setExpenseModalOpen(false)} title="Submit Expense Claim" maxWidth={460}>
        <form onSubmit={handleSubmitExpense} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div>
            <label htmlFor={`${baseId}-exp-title`} className="atlas-label">
              Expense Description
            </label>
            <input
              id={`${baseId}-exp-title`}
              type="text"
              required
              className="atlas-input"
              placeholder="e.g. Ergonomic Keyboard or Conference Ticket"
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label htmlFor={`${baseId}-exp-cat`} className="atlas-label">
                Category
              </label>
              <select id={`${baseId}-exp-cat`} className="atlas-select" value={expCat} onChange={(e) => setExpCat(e.target.value)}>
                <option value="Travel">Travel</option>
                <option value="Learning">Learning</option>
                <option value="Internet">Internet</option>
                <option value="Client meals">Client meals</option>
                <option value="WFH setup">WFH setup</option>
              </select>
            </div>
            <div>
              <label htmlFor={`${baseId}-exp-amt`} className="atlas-label">
                Amount (₹)
              </label>
              <input
                id={`${baseId}-exp-amt`}
                type="number"
                min={1}
                required
                className="atlas-input"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
              />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setExpenseModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-sm">
              Submit Claim
            </button>
          </div>
        </form>
      </AtlasDialog>
    </div>
  );
};
