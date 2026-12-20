import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  BookOpen,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Plus,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { LmsCourse, LmsDashboard, lmsService } from '../services/lmsService';
import { AtlasDialog } from '../components/AtlasDialog';

interface LmsScreenProps {
  navigate: (path: string) => void;
}

export const LmsScreen: React.FC<LmsScreenProps> = () => {
  const { user } = useAuth();
  const isHR = accessControlService.isHR(user);
  const [dash, setDash] = useState<LmsDashboard | null>(null);
  const [tab, setTab] = useState<'courses' | 'paths' | 'certificates' | 'analytics'>('courses');
  const [analytics, setAnalytics] = useState<Awaited<ReturnType<typeof lmsService.getTrainingAnalytics>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [courseOpen, setCourseOpen] = useState(false);
  const [courseForm, setCourseForm] = useState({ title: '', description: '', category: 'Compliance', competencyCode: '', durationMins: 30, status: 'published' as 'draft' | 'published', isMandatoryOnboarding: false });
  const [activeCourse, setActiveCourse] = useState<LmsCourse | null>(null);

  const [quizState, setQuizState] = useState<{ id: string; title: string; questions: Array<{ id: string; prompt: string; options: string[] }>; answers: Record<string, string> } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      setDash(await lmsService.getDashboard());
      if (isHR || user?.role === 'manager' || user?.role === 'ceo') {
        setAnalytics(await lmsService.getTrainingAnalytics().catch(() => null));
      }
    } catch (e: any) {
      setErr(e?.message || 'Could not load LMS.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const openQuiz = async (asmt: { id: string; title: string }) => {
    try {
      const qs = await lmsService.getQuizQuestions(asmt.id);
      setQuizState({ id: asmt.id, title: asmt.title, questions: qs, answers: {} });
    } catch (e: any) { setErr(e?.message); }
  };

  const s = dash?.stats;

  return (
    <div>
      <section className="hero-band">
        <div style={{ maxWidth: 1400, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
              <span className="badge badge-yellow"><GraduationCap size={11} /> Learning Management (LMS)</span>
              <span className="badge badge-outline">
                {dash?.performance_okrs_enabled ? 'Skill-gap sync active' : 'Performance & OKRs disabled'}
              </span>
            </div>
            <h1 className="hero-title">Learn &amp; <em>advance</em></h1>
            <p className="hero-subtitle">
              Structured courses, onboarding learning paths, server-graded quizzes, internal completion certificates, and explainable skill-gap recommendations.
            </p>
          </div>
          {isHR && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setCourseOpen(true)}>
              <Plus size={14} /> New Course
            </button>
          )}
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

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          {[
            ['Published Courses', s?.published_courses ?? 0],
            ['My Enrolled', s?.my_enrolled ?? 0],
            ['My Completed', s?.my_completed ?? 0],
            ['Certificates', s?.total_certificates ?? 0],
          ].map(([label, val]) => (
            <div key={String(label)} className="atlas-card card-body">
              <div className="card-sub" style={{ fontSize: '0.72rem' }}>{label}</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: 4 }} className="tabular-nums">{val}</div>
            </div>
          ))}
        </div>

        {(dash?.recommendations || []).length > 0 && (
          <div className="atlas-card card-body stack" style={{ borderLeft: '3px solid var(--kesar-500)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={14} color="var(--kesar-500)" />
              <strong>Recommended From Your Skill Gaps</strong>
            </div>
            {dash!.recommendations.map((r, i) => (
              <div key={i} className="card-sub">• <strong>{r.course_title}</strong> — {r.reason}</div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className={`btn btn-sm ${tab === 'courses' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('courses')}>
            <BookOpen size={13} /> Courses ({dash?.courses.length ?? 0})
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'paths' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('paths')}>
            Learning Paths ({dash?.paths.length ?? 0})
          </button>
          <button type="button" className={`btn btn-sm ${tab === 'certificates' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('certificates')}>
            <Award size={13} /> Certificates ({dash?.my_certificates.length ?? 0})
          </button>
          {(isHR || user?.role === 'manager' || user?.role === 'ceo') && (
            <button type="button" className={`btn btn-sm ${tab === 'analytics' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab('analytics')}>
              Training Analytics
            </button>
          )}
        </div>

        {loading ? (
          <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading LMS…</div>
        ) : tab === 'courses' ? (
          <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))' }}>
            {(dash?.courses || []).length === 0 ? (
              <div className="atlas-card card-body empty-state">No courses published yet. HR/Admin can create courses with lessons and server-graded quizzes.</div>
            ) : dash!.courses.map((c) => (
              <article key={c.id} className="atlas-card card-body stack">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>{c.title}</h3>
                    <div className="card-sub">{c.category} · {c.duration_mins} min · {c.lessons.length} lesson(s)</div>
                  </div>
                  <span className={`badge ${c.status === 'published' ? 'badge-success' : 'badge-outline'}`}>{c.status}</span>
                </div>
                {c.description && <p className="card-sub" style={{ margin: 0 }}>{c.description}</p>}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {c.is_mandatory_onboarding && <span className="badge badge-yellow">Onboarding Mandatory</span>}
                  {c.competency_code && <span className="badge badge-outline">Skill: {c.competency_code}</span>}
                  {c.my_enrollment && <span className="badge badge-indigo tabular-nums">{c.my_enrollment.progress_pct}% ({c.my_enrollment.status})</span>}
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveCourse(c)}>Open Course</button>
              </article>
            ))}
          </div>
        ) : tab === 'paths' ? (
          <div className="atlas-card card-body stack">
            {(dash?.paths || []).length === 0 ? <div className="empty-state">No learning paths configured yet.</div> : dash!.paths.map((p) => (
              <div key={p.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{p.title}</div>
                  <div className="card-sub">Audience: {p.audience} · {p.course_ids.length} course(s)</div>
                </div>
                {p.is_mandatory && <span className="badge badge-yellow">Mandatory</span>}
              </div>
            ))}
          </div>
        ) : tab === 'analytics' ? (
          <div className="atlas-card card-body stack">
            {!analytics ? <div className="empty-state">Training analytics unavailable.</div> : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                  {[
                    ['Total Enrollments', analytics.total_enrollments],
                    ['Completion Rate', `${analytics.completion_rate_pct}%`],
                    ['Mandatory Pending', analytics.mandatory_pending],
                    ['Learning Hours', `${analytics.learning_hours_completed}h`],
                    ['Avg Quiz Score', `${analytics.avg_assessment_score}%`],
                    ['Expiring Certs (30d)', analytics.expiring_certificates_30d],
                  ].map(([l, v]) => (
                    <div key={String(l)} className="atlas-card" style={{ padding: 10 }}>
                      <div className="card-sub" style={{ fontSize: '0.7rem' }}>{l}</div>
                      <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '1.15rem' }}>{v}</div>
                    </div>
                  ))}
                </div>
                {analytics.by_department.map((d) => (
                  <div key={d.department} className="list-row">
                    <div className="list-row-main"><strong>{d.department}</strong> · {d.completed}/{d.enrolled} completed ({d.mandatory_pending} mandatory pending)</div>
                    <span className="badge badge-outline tabular-nums">{d.completion_pct}%</span>
                  </div>
                ))}
              </>
            )}
          </div>
        ) : (
          <div className="atlas-card card-body stack">
            {(dash?.my_certificates || []).length === 0 ? <div className="empty-state">Complete a course or pass its assessment to earn an internal certificate.</div> : dash!.my_certificates.map((ct) => (
              <div key={ct.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{ct.course_title} · <code>{ct.certificate_code}</code></div>
                  <div className="card-sub">Issued {ct.issued_at} · {ct.accreditation_note}</div>
                </div>
                <button type="button" className="btn btn-outline btn-sm" onClick={async () => {
                  try {
                    const out = await lmsService.syncCertificateToDocs(ct.id);
                    setNotice(`Synced certificate to Core Documents${out.doc_intel_enabled ? ' & Document Intelligence queue' : ''}.`);
                  } catch (e2: any) { setErr(e2?.message); }
                }}>Sync to Docs</button>
                <span className="badge badge-success">Earned</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <AtlasDialog isOpen={courseOpen} onClose={() => setCourseOpen(false)} title="Create Course" subtitle="Visible across the organisation once published" titleId="lms-course-dlg" maxWidth={480}>
        <form className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }} onSubmit={async (e) => {
          e.preventDefault();
          try {
            await lmsService.createCourse(courseForm);
            setCourseOpen(false);
            setNotice('Course created.');
            await load();
          } catch (err2: any) { setErr(err2?.message); }
        }}>
          <input className="atlas-input" required placeholder="Course title" value={courseForm.title} onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })} />
          <textarea className="atlas-input" rows={2} placeholder="Description" value={courseForm.description} onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <input className="atlas-input" placeholder="Category" value={courseForm.category} onChange={(e) => setCourseForm({ ...courseForm, category: e.target.value })} />
            <input className="atlas-input" placeholder="Competency code (optional)" value={courseForm.competencyCode} onChange={(e) => setCourseForm({ ...courseForm, competencyCode: e.target.value })} />
          </div>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: '0.8rem' }}>
            <input type="checkbox" checked={courseForm.isMandatoryOnboarding} onChange={(e) => setCourseForm({ ...courseForm, isMandatoryOnboarding: e.target.checked })} />
            Mandatory for Employee Onboarding
          </label>
          <button type="submit" className="btn btn-primary btn-sm">Create Course</button>
        </form>
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(activeCourse)} onClose={() => setActiveCourse(null)} title={activeCourse?.title || ''} subtitle={`${activeCourse?.category || ''} · ${activeCourse?.duration_mins || 0} mins`} titleId="lms-detail-dlg" maxWidth={540}>
        {activeCourse && (
          <div className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }}>
            <h4>Lessons</h4>
            {activeCourse.lessons.length === 0 ? <div className="card-sub">No lessons added yet.</div> : activeCourse.lessons.map((l) => (
              <div key={l.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{l.title}</div>
                  <div className="card-sub">{l.content_type} · {l.duration_mins}m</div>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={async () => {
                  try {
                    const r = await lmsService.completeLesson(l.id);
                    setNotice(`Progress updated: ${r.progress_pct}%${r.completed ? ' — Certificate issued!' : ''}`);
                    await load();
                  } catch (err2: any) { setErr(err2?.message); }
                }}>Complete</button>
              </div>
            ))}
            {activeCourse.assessments.length > 0 && (
              <>
                <h4 style={{ marginTop: 8 }}>Assessments (Server-Graded)</h4>
                {activeCourse.assessments.map((a) => (
                  <div key={a.id} className="list-row">
                    <div className="list-row-main">
                      <div className="list-row-title">{a.title}</div>
                      <div className="card-sub">Pass: {a.passing_score}% · Max attempts: {a.max_attempts}</div>
                    </div>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => void openQuiz(a)}>Take Quiz</button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(quizState)} onClose={() => setQuizState(null)} title={quizState?.title || 'Quiz'} subtitle="Graded server-side; answer key never leaves Postgres" titleId="lms-quiz-dlg" maxWidth={520}>
        {quizState && (
          <form className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }} onSubmit={async (e) => {
            e.preventDefault();
            try {
              const res = await lmsService.submitAssessment(quizState.id, quizState.answers);
              setQuizState(null);
              setActiveCourse(null);
              setNotice(`Attempt #${res.attempt}: ${res.score_pct}% (${res.passed ? 'PASSED — Certificate issued!' : `Need ${res.passing_score}%`})`);
              await load();
            } catch (err2: any) { setErr(err2?.message); }
          }}>
            {quizState.questions.map((q) => (
              <div key={q.id} className="stack" style={{ gap: 4 }}>
                <strong style={{ fontSize: '0.84rem' }}>{q.prompt}</strong>
                {(q.options || []).map((opt) => (
                  <label key={opt} style={{ display: 'flex', gap: 6, fontSize: '0.8rem' }}>
                    <input type="radio" name={q.id} checked={quizState.answers[q.id] === opt} onChange={() => setQuizState((p) => p ? { ...p, answers: { ...p.answers, [q.id]: opt } } : null)} />
                    {opt}
                  </label>
                ))}
              </div>
            ))}
            <button type="submit" className="btn btn-primary btn-sm">Submit Answers</button>
          </form>
        )}
      </AtlasDialog>
    </div>
  );
};
