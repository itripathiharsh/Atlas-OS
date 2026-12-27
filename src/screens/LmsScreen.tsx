import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Plus,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { LmsCertificate, LmsCourse, LmsDashboard, certificateDetails, lmsService } from '../services/lmsService';
import { perfOkrsService } from '../services/perfOkrsService';
import { AtlasDialog } from '../components/AtlasDialog';
import { LessonList } from '../components/lms/LessonList';
import { CertificateArt } from '../components/lms/CertificateArt';
import { CertificateDialog } from '../components/lms/CertificateDialog';
import { AssignCourseDialog } from '../components/lms/AssignCourseDialog';
import { formatDay, getLocalDateString } from '../lib/dateUtils';
import { isCourseLate } from '../lib/courseAssign';

interface LmsScreenProps {
  navigate: (path: string) => void;
}

export const LmsScreen: React.FC<LmsScreenProps> = () => {
  const { user } = useAuth();
  const isHR = accessControlService.isHR(user);
  const canAdd = accessControlService.canAddCourses(user);
  const canAssign = accessControlService.canAssignCourses(user);
  const [assigning, setAssigning] = useState<{ id: string; title: string } | null>(null);
  const today = getLocalDateString();
  const [dash, setDash] = useState<LmsDashboard | null>(null);
  const [tab, setTab] = useState<'courses' | 'paths' | 'certificates' | 'analytics'>(window.location.pathname.endsWith('/certificates') ? 'certificates' : 'courses');
  const [analytics, setAnalytics] = useState<Awaited<ReturnType<typeof lmsService.getTrainingAnalytics>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [courseOpen, setCourseOpen] = useState(false);
  // Skills come from the Performance add-on. Without it a course is simply not tied to one.
  const [skills, setSkills] = useState<Array<{ id: string; code: string; name: string }>>([]);
  useEffect(() => { perfOkrsService.getSkills().then(setSkills).catch(() => {}); }, []);
  const skillName = (code: string) => skills.find((s) => s.code.toLowerCase() === code.toLowerCase())?.name || code;
  const [courseForm, setCourseForm] = useState({ title: '', description: '', category: '', competencyCode: '', durationMins: 30, status: 'published' as 'draft' | 'published', isMandatoryOnboarding: false });
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeCourse = dash?.courses.find((c) => c.id === activeId) ?? null;
  const mustDo = (c: LmsCourse) => Boolean(c.my_enrollment && c.my_enrollment.assignment_type !== 'optional' && c.my_enrollment.status !== 'completed');
  // Suggestions are for courses still open to do, that nobody has asked you to do yet.
  const suggested = (dash?.recommendations || []).filter((x) => { const c = dash?.courses.find((o) => o.id === x.course_id); return !c || (c.my_enrollment?.status !== 'completed' && !mustDo(c)); });
  // What was asked of you comes first, the earliest date on top.
  const courses = [...(dash?.courses || [])].sort((a, b) => Number(mustDo(b)) - Number(mustDo(a))
    || (mustDo(a) ? (a.my_enrollment!.due_date || '9999').localeCompare(b.my_enrollment!.due_date || '9999') : 0));

  const [done, setDone] = useState<Set<string>>(new Set());
  const [openCert, setOpenCert] = useState<LmsCertificate | null>(null);
  const certs = dash?.my_certificates || [];
  const mine = certs.filter((c) => c.user_id === user?.id);
  const others = certs.filter((c) => c.user_id !== user?.id);
  const certFor = (courseId: string) => mine.find((c) => c.course_id === courseId) ?? null;

  const [quizState, setQuizState] = useState<{ id: string; title: string; questions: Array<{ id: string; prompt: string; options: string[] }>; answers: Record<string, string> } | null>(null);

  const load = useCallback(async (): Promise<LmsDashboard | null> => {
    setErr(null);
    try {
      const [next, finished] = await Promise.all([lmsService.getDashboard(), user?.id ? lmsService.getDoneLessons(user.id) : new Set<string>()]);
      setDash(next);
      setDone(finished);
      if (isHR || user?.role === 'manager' || user?.role === 'ceo') {
        setAnalytics(await lmsService.getTrainingAnalytics().catch(() => null));
      }
      return next;
    } catch (e: any) {
      setErr(e?.message || 'Could not load your courses.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.role, isHR]);

  /** Refreshes the page and, when a course was just finished, shows its certificate. */
  const loadAndShow = async (courseId: string) => {
    const next = await load();
    const earned = next?.my_certificates.find((c) => c.course_id === courseId && c.user_id === user?.id);
    if (earned) {
      setActiveId(null);
      setOpenCert(earned);
    }
  };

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
            <span className="badge badge-yellow" style={{ marginBottom: 6 }}><GraduationCap size={11} /> Learning</span>
            <h1 className="hero-title">Learn &amp; <em>advance</em></h1>
            <p className="hero-subtitle">
              Short courses from your company, with a certificate when you finish.
            </p>
          </div>
          {canAdd && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => { setErr(null); setCourseOpen(true); }}>
              <Plus size={14} /> New course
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
            ['Courses', s?.published_courses ?? 0],
            ['Your courses', s?.my_enrolled ?? 0],
            ['You finished', s?.my_completed ?? 0],
            isHR ? ['Certificates given', certs.length] : ['Your certificates', mine.length],
          ].map(([label, val]) => (
            <div key={String(label)} className="atlas-card card-body">
              <div className="card-sub" style={{ fontSize: '0.72rem' }}>{label}</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700, marginTop: 4 }} className="tabular-nums">{val}</div>
            </div>
          ))}
        </div>

        {suggested.length > 0 && (
          <div className="atlas-card card-body stack" style={{ borderLeft: '3px solid var(--kesar-500)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Sparkles size={14} color="var(--kesar-500)" />
              <strong>Suggested for you</strong>
            </div>
            {suggested.map((r) => (
              <div key={r.course_id + r.competency_code} className="card-sub"><strong>{r.course_title}</strong> helps with {r.competency_name.toLowerCase()}, a skill you are building.</div>
            ))}
          </div>
        )}

        <div style={{ overflowX: 'auto' }}>
          <div className="seg" role="tablist" aria-label="Learning">
            {([
              ['courses', 'Courses', dash?.courses.length ?? 0],
              ['paths', 'Learning paths', dash?.paths.length ?? 0],
              ['certificates', 'Certificates', certs.length],
              ['analytics', 'Team progress', null],
            ] as const)
              .filter(([k]) => (k !== 'paths' || (dash?.paths.length ?? 0) > 0) && (k !== 'analytics' || isHR || user?.role === 'manager' || user?.role === 'ceo'))
              .map(([k, label, n]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} style={{ whiteSpace: 'nowrap' }} onClick={() => setTab(k)}>{label}{n === null ? '' : ` ${n}`}</button>
              ))}
          </div>
        </div>

        {loading ? (
          <div className="atlas-card card-body"><Loader2 size={15} className="animate-spin" /> Loading your courses…</div>
        ) : tab === 'courses' ? (
          <div className="panel-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))' }}>
            {courses.length === 0 ? (
              <div className="atlas-card card-body empty-state">No courses published yet. {canAdd ? 'Add the first one with New course.' : 'HR and managers add them.'}</div>
            ) : courses.map((c) => (
              <article key={c.id} className="atlas-card card-body stack">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                  <div>
                    <h3 style={{ margin: 0 }}>{c.title}</h3>
                    <div className="card-sub">{c.category} · {c.duration_mins} min · {c.lessons.length} lesson{c.lessons.length === 1 ? '' : 's'}</div>
                  </div>
                  {isHR && c.status !== 'published' && <span className="badge badge-outline">{c.status === 'draft' ? 'Draft' : 'Archived'}</span>}
                </div>
                {c.description && <p className="card-sub" style={{ margin: 0 }}>{c.description}</p>}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {c.my_enrollment && (c.my_enrollment.status === 'completed'
                    ? <span className="badge badge-success"><CheckCircle2 size={11} /> Finished</span>
                    : (c.my_enrollment.progress_pct > 0 || !mustDo(c)) && <span className="badge badge-indigo tabular-nums">{Math.round(c.my_enrollment.progress_pct)}% done</span>)}
                  {mustDo(c) && (isCourseLate(c.my_enrollment!.due_date, c.my_enrollment!.status, today)
                    ? <span className="badge badge-danger">Was due {formatDay(c.my_enrollment!.due_date)}</span>
                    : <span className="badge badge-yellow">{c.my_enrollment!.due_date ? `Finish by ${formatDay(c.my_enrollment!.due_date)}` : 'You were asked to do this'}</span>)}
                  {c.is_mandatory_onboarding && (canAssign || !c.my_enrollment) && <span className="badge badge-outline">Required for new joiners</span>}
                  {c.competency_code && <span className="badge badge-outline">Skill: {skillName(c.competency_code)}</span>}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 'auto' }}>
                  {certFor(c.id) && <button type="button" className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={() => setOpenCert(certFor(c.id))}><Award size={13} /> View certificate</button>}
                  <button type="button" className={`btn btn-sm ${certFor(c.id) ? 'btn-outline' : 'btn-primary'}`} style={{ flex: 1 }} onClick={() => { setNotice(null); setErr(null); setActiveId(c.id); }}>
                    {c.my_enrollment?.status === 'completed' ? 'Read again' : c.my_enrollment && (c.my_enrollment.progress_pct > 0 || !mustDo(c)) ? 'Continue' : mustDo(c) ? 'Start course' : 'Open course'}
                  </button>
                  {canAssign && c.status === 'published' && <button type="button" className="btn btn-outline btn-sm" aria-label={`Assign ${c.title}`} onClick={() => { setNotice(null); setErr(null); setAssigning({ id: c.id, title: c.title }); }}><UserPlus size={13} /> Assign</button>}
                </div>
              </article>
            ))}
          </div>
        ) : tab === 'paths' ? (
          <div className="atlas-card card-body stack">
            {(dash?.paths || []).length === 0 ? <div className="empty-state">No learning paths yet.</div> : dash!.paths.map((p) => (
              <div key={p.id} className="list-row">
                <div className="list-row-main">
                  <div className="list-row-title">{p.title}</div>
                  <div className="card-sub">For {({ all: 'everyone', new_hire: 'new joiners', department: 'a department', manager: 'managers' } as Record<string, string>)[p.audience] || p.audience} · {p.course_ids.length} course{p.course_ids.length === 1 ? '' : 's'}</div>
                </div>
                {p.is_mandatory && <span className="badge badge-yellow">Required</span>}
              </div>
            ))}
          </div>
        ) : tab === 'analytics' ? (
          <div className="atlas-card card-body stack">
            {!analytics ? <div className="empty-state">Nothing to show yet.</div> : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                  {[
                    ['Courses started', analytics.total_enrollments],
                    ['Finished', `${analytics.completion_rate_pct}%`],
                    ['Required, not finished', analytics.mandatory_pending],
                    ['Hours of learning', `${analytics.learning_hours_completed}h`],
                    ['Average quiz score', `${analytics.avg_assessment_score}%`],
                    ['Certificates ending in 30 days', analytics.expiring_certificates_30d],
                  ].map(([l, v]) => (
                    <div key={String(l)} className="atlas-card" style={{ padding: 10 }}>
                      <div className="card-sub" style={{ fontSize: '0.7rem' }}>{l}</div>
                      <div className="tabular-nums" style={{ fontWeight: 700, fontSize: '1.15rem' }}>{v}</div>
                    </div>
                  ))}
                </div>
                {analytics.by_department.map((d) => (
                  <div key={d.department} className="list-row">
                    <div className="list-row-main"><strong>{d.department}</strong> · {d.completed} of {d.enrolled} finished{d.mandatory_pending > 0 ? `, ${d.mandatory_pending} required still open` : ''}</div>
                    <span className="badge badge-outline tabular-nums">{d.completion_pct}%</span>
                  </div>
                ))}
              </>
            )}
          </div>
        ) : (
          <div className="stack">
            {mine.length === 0 && <div className="atlas-card card-body empty-state">Finish a course and your certificate will be here.</div>}
            {mine.length > 0 && (
              <div className="cert-grid">
                {mine.map((ct) => (
                  <button key={ct.id} type="button" className="cert-card" onClick={() => setOpenCert(ct)} aria-label={`View certificate for ${ct.course_title}`}>
                    <span className="cert-paper"><CertificateArt {...certificateDetails(ct)} /></span>
                    <span className="cert-card-foot">
                      <span><strong>{ct.course_title}</strong><small>{formatDay(ct.issued_at, { year: 'numeric' })}</small></span>
                      <span className="btn btn-outline btn-sm" aria-hidden="true">View</span>
                    </span>
                  </button>
                ))}
              </div>
            )}
            {others.length > 0 && (
              <div className="atlas-card card-body stack">
                <strong>Given to your people</strong>
                {others.map((ct) => (
                  <div key={ct.id} className="list-row">
                    <span className="tone-icon kesar"><Award size={15} /></span>
                    <div className="list-row-main">
                      <div className="list-row-title">{ct.recipient_name || 'Employee'}</div>
                      <div className="card-sub">{ct.course_title} · {formatDay(ct.issued_at, { year: 'numeric' })}</div>
                    </div>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => setOpenCert(ct)}>View</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {assigning && <AssignCourseDialog key={assigning.id} course={assigning} everyone={isHR || user?.role === 'ceo'} onClose={() => { setAssigning(null); void load(); }} onAssigned={(m) => { setAssigning(null); setNotice(m); void load(); }} />}

      <CertificateDialog key={openCert?.id} certificate={openCert} isMine={openCert?.user_id === user?.id} onClose={() => setOpenCert(null)} />

      <AtlasDialog isOpen={courseOpen} onClose={() => setCourseOpen(false)} title="New course" subtitle="Everyone in the company can see it once you add it" titleId="lms-course-dlg" maxWidth={480}>
        <form className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }} onSubmit={async (e) => {
          e.preventDefault();
          try {
            const id = await lmsService.createCourse(courseForm);
            setCourseOpen(false);
            setCourseForm({ ...courseForm, title: '', description: '', category: '', competencyCode: '', durationMins: 30, isMandatoryOnboarding: false });
            await load();
            setActiveId(id);
            setNotice('Course created. Now add its lessons.');
          } catch (err2: any) { setErr(err2?.message); }
        }}>
          {err && <div role="alert" className="list-row tone-danger"><span>{err}</span></div>}
          <label className="atlas-field"><span className="atlas-label">Course title</span><input className="atlas-input" required autoFocus maxLength={160} placeholder="Talking to CA firms" value={courseForm.title} onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })} /></label>
          <label className="atlas-field"><span className="atlas-label">What people will learn</span><textarea className="atlas-input" rows={2} value={courseForm.description} onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })} /></label>
          <div className="form-grid">
            <label className="atlas-field"><span className="atlas-label">Category</span><input className="atlas-input" required list="course-categories" placeholder="Sales" value={courseForm.category} onChange={(e) => setCourseForm({ ...courseForm, category: e.target.value })} /></label>
            <datalist id="course-categories">{[...new Set(['Compliance', 'Engineering', 'Leadership', 'Sales', 'Tools', ...(dash?.courses || []).map((c) => c.category)])].map((c) => <option key={c} value={c} />)}</datalist>
            <label className="atlas-field"><span className="atlas-label">Minutes to finish</span><input className="atlas-input" type="number" min={1} max={6000} required value={courseForm.durationMins || ''} onChange={(e) => setCourseForm({ ...courseForm, durationMins: Number(e.target.value) })} /></label>
          </div>
          {skills.length > 0 && (
            <label className="atlas-field"><span className="atlas-label">Skill it helps with, if any</span>
              <select className="atlas-select" value={courseForm.competencyCode} onChange={(e) => setCourseForm({ ...courseForm, competencyCode: e.target.value })}>
                <option value="">None</option>
                {skills.map((s) => <option key={s.id} value={s.code}>{s.name}</option>)}
              </select>
            </label>
          )}
          {isHR && <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: '0.8rem' }}>
            <input type="checkbox" checked={courseForm.isMandatoryOnboarding} onChange={(e) => setCourseForm({ ...courseForm, isMandatoryOnboarding: e.target.checked })} />
            Required for new joiners
          </label>}
          {!isHR && <p className="card-sub" style={{ margin: 0 }}>After you add its lessons you can assign it to your {user?.role === 'ceo' ? 'people' : 'team'}. HR decides which courses new joiners must do.</p>}
          {courseForm.isMandatoryOnboarding && <p className="card-sub" style={{ margin: 0 }}>New joiners get it when their onboarding starts, due 30 days after their first day. People joining right now get it too.</p>}
          <div className="form-actions"><button type="button" className="btn btn-outline" onClick={() => setCourseOpen(false)}>Cancel</button><button type="submit" className="btn btn-primary">Add course</button></div>
        </form>
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(activeCourse)} onClose={() => setActiveId(null)} title={activeCourse?.title || ''} subtitle={`${activeCourse?.category || ''} · ${activeCourse?.duration_mins || 0} mins`} titleId="lms-detail-dlg" maxWidth={540}>
        {activeCourse && (
          <div className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }}>
            {err && <div role="alert" className="list-row tone-danger"><span>{err}</span></div>}
            {!err && notice && <div role="status" className="list-row"><span>{notice}</span></div>}
            <LessonList key={activeCourse.id} course={activeCourse} canEdit={accessControlService.canEditCourse(user, activeCourse)} done={done} onChanged={async (m, finished) => { setNotice(m); await (finished ? loadAndShow(activeCourse.id) : load()); }} onError={setErr} />
            {activeCourse.assessments.length > 0 && (
              <>
                <h4 style={{ marginTop: 8 }}>Quiz</h4>
                {activeCourse.assessments.map((a) => (
                  <div key={a.id} className="list-row">
                    <div className="list-row-main">
                      <div className="list-row-title">{a.title}</div>
                      <div className="card-sub">Pass mark {a.passing_score}% · {a.max_attempts} tries</div>
                    </div>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => void openQuiz(a)}>Take the quiz</button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </AtlasDialog>

      <AtlasDialog isOpen={Boolean(quizState)} onClose={() => setQuizState(null)} title={quizState?.title || 'Quiz'} titleId="lms-quiz-dlg" maxWidth={520}>
        {quizState && (
          <form className="stack" style={{ padding: '1rem 1.3rem 1.3rem' }} onSubmit={async (e) => {
            e.preventDefault();
            try {
              const res = await lmsService.submitAssessment(quizState.id, quizState.answers);
              const courseId = activeId;
              setQuizState(null);
              setActiveId(null);
              setNotice(res.passed ? `You passed with ${res.score_pct}%. Your certificate is ready.` : `You got ${res.score_pct}%. You need ${res.passing_score}% to pass.`);
              await (res.passed && courseId ? loadAndShow(courseId) : load());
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
            <button type="submit" className="btn btn-primary btn-sm">Send answers</button>
          </form>
        )}
      </AtlasDialog>
    </div>
  );
};
