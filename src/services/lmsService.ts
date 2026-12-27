/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export interface LmsCourse {
  id: string;
  title: string;
  description: string | null;
  category: string;
  competency_code: string | null;
  duration_mins: number;
  status: 'draft' | 'published' | 'archived';
  passing_score: number;
  is_mandatory_onboarding: boolean;
  created_by: string | null;
  enrolled_count: number;
  lessons: Array<{ id: string; title: string; content_type: string; content_url: string | null; content_body: string | null; duration_mins: number; position: number }>;
  assessments: Array<{ id: string; title: string; passing_score: number; max_attempts: number }>;
  my_enrollment: { progress_pct: number; status: string; assignment_type: string; due_date: string | null } | null;
}

export interface LmsCertificate {
  id: string;
  user_id: string;
  course_id: string;
  certificate_code: string;
  course_title: string;
  issued_at: string;
  expires_at: string | null;
  recipient_name: string | null;
  company_name: string | null;
}

/** What is printed on a certificate. */
export const certificateDetails = (c: LmsCertificate) => ({
  recipient: c.recipient_name || 'Employee',
  company: c.company_name || 'Your Company',
  course: c.course_title,
  code: c.certificate_code,
  issuedAt: c.issued_at,
  expiresAt: c.expires_at,
});

/** Someone this course can be given to, and how far they are with it. */
export interface CoursePerson {
  id: string;
  name: string;
  title: string | null;
  avatar?: string;
  department: string | null;
  status: 'enrolled' | 'in_progress' | 'completed' | null;
  progress: number;
  /** Given by someone, or part of joining. False when they opened it themselves. */
  required: boolean;
  dueDate: string | null;
}

export interface CourseAssigned { course_title: string; given: number; date_changed: number; already_finished: number; already_had: number }

export interface LmsDashboard {
  courses: LmsCourse[];
  paths: Array<{ id: string; title: string; description: string | null; audience: string; is_mandatory: boolean; course_ids: string[] }>;
  /** Your own; HR also gets everyone else's. */
  my_certificates: LmsCertificate[];
  recommendations: Array<{ course_id: string; course_title: string; competency_code: string; competency_name: string; reason: string }>;
  performance_okrs_enabled: boolean;
  stats: { total_courses: number; published_courses: number; my_enrolled: number; my_completed: number; total_certificates: number };
}

function ensureDb() {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const lmsService = {
  async getDashboard(): Promise<LmsDashboard> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_lms_dashboard');
    if (error) throw error;
    return data as LmsDashboard;
  },

  async createCourse(input: { title: string; description?: string; category: string; competencyCode?: string; durationMins: number; status: 'draft' | 'published'; isMandatoryOnboarding?: boolean }): Promise<string> {
    ensureDb();
    const { data, error } = await supabase.from('lms_courses').insert({
      title: input.title,
      description: input.description || null,
      category: input.category,
      competency_code: input.competencyCode || null,
      duration_mins: input.durationMins,
      status: input.status,
      is_mandatory_onboarding: Boolean(input.isMandatoryOnboarding),
    }).select('id').single();
    if (error) throw error;
    return String(data.id);
  },

  async addLesson(input: { courseId: string; title: string; contentType: 'video' | 'pdf' | 'presentation' | 'text' | 'external_link'; contentUrl?: string; contentBody?: string; durationMins: number; position: number }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('lms_lessons').insert({
      course_id: input.courseId,
      title: input.title,
      content_type: input.contentType,
      content_url: input.contentUrl || null,
      content_body: input.contentBody || null,
      duration_mins: input.durationMins,
      position: input.position,
    });
    if (error) throw error;
  },

  async createAssessmentWithQuestions(input: { courseId: string; title: string; passingScore: number; maxAttempts: number; questions: Array<{ prompt: string; questionType: 'mcq' | 'true_false'; options: string[]; correctOption: string }> }): Promise<void> {
    ensureDb();
    const { data: asmt, error } = await supabase.from('lms_assessments').insert({
      course_id: input.courseId,
      title: input.title,
      passing_score: input.passingScore,
      max_attempts: input.maxAttempts,
    }).select('id').single();
    if (error) throw error;
    if (input.questions.length) {
      const { error: qErr } = await supabase.from('lms_questions').insert(
        input.questions.map((q) => ({
          assessment_id: asmt.id,
          question_type: q.questionType,
          prompt: q.prompt,
          options: q.options,
          correct_option: q.correctOption,
        }))
      );
      if (qErr) throw qErr;
    }
  },

  async completeLesson(lessonId: string): Promise<{ progress_pct: number; completed: boolean }> {
    ensureDb();
    const { data, error } = await supabase.rpc('complete_lms_lesson', { p_lesson_id: lessonId });
    if (error) throw error;
    return data as any;
  },

  /** Lessons this person has already marked done. */
  async getDoneLessons(userId: string): Promise<Set<string>> {
    ensureDb();
    const { data, error } = await supabase.from('lms_lesson_progress').select('lesson_id').eq('user_id', userId);
    if (error) throw error;
    return new Set((data || []).map((r: any) => r.lesson_id));
  },

  async getQuizQuestions(assessmentId: string): Promise<Array<{ id: string; question_type: string; prompt: string; options: string[]; points: number }>> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_lms_quiz_questions', { p_assessment_id: assessmentId });
    if (error) throw error;
    return (data || []) as any[];
  },

  async submitAssessment(assessmentId: string, answers: Record<string, string>): Promise<{ attempt: number; score_pct: number; passed: boolean; passing_score: number }> {
    ensureDb();
    const { data, error } = await supabase.rpc('submit_lms_assessment', { p_assessment_id: assessmentId, p_answers: answers });
    if (error) throw error;
    return data as any;
  },

  async syncCertificateToDocs(certificateId: string): Promise<{ hr_document_id: string; doc_intel_job_id: string | null; doc_intel_enabled: boolean }> {
    ensureDb();
    const { data, error } = await supabase.rpc('sync_lms_certificate_to_documents', { p_certificate_id: certificateId });
    if (error) throw error;
    return data as any;
  },

  /** The people the signed-in person may give this course to. The database decides (081). */
  async getPeopleForCourse(courseId: string): Promise<CoursePerson[]> {
    ensureDb();
    const { data, error } = await supabase.rpc('people_for_course', { p_course: courseId });
    if (error) throw error;
    return (data || []).map((p: any) => ({
      id: p.id, name: p.name, title: p.title, avatar: p.avatar_url || undefined, department: p.department,
      status: p.status, progress: Number(p.progress_pct || 0), required: Boolean(p.assignment_type && p.assignment_type !== 'optional'), dueDate: p.due_date,
    }));
  },

  async assignCourse(courseId: string, userIds: string[], dueDate: string | null): Promise<CourseAssigned> {
    ensureDb();
    const { data, error } = await supabase.rpc('assign_lms_course', { p_course_id: courseId, p_user_ids: userIds, p_due_date: dueDate, p_reason: null });
    if (error) throw error;
    return data as CourseAssigned;
  },

  async unassignCourse(courseId: string, userId: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('unassign_lms_course', { p_course_id: courseId, p_user_id: userId });
    if (error) throw error;
  },

  /** Who already has which course, for the people this person looks after. */
  async getCourseHolders(): Promise<Array<{ course_id: string; user_id: string; status: string }>> {
    ensureDb();
    const { data, error } = await supabase.from('lms_enrollments').select('course_id, user_id, status, assignment_type').neq('assignment_type', 'optional');
    if (error) throw error;
    return (data || []) as any[];
  },

  async assignCourseForGap(input: { userId: string; courseId: string; dueDate?: string | null; reason?: string }): Promise<{ enrollment_id: string; course_title: string }> {
    ensureDb();
    const { data, error } = await supabase.rpc('assign_lms_course_for_gap', {
      p_user_id: input.userId,
      p_course_id: input.courseId,
      p_due_date: input.dueDate || null,
      p_reason: input.reason || null,
    });
    if (error) throw error;
    return data as any;
  },

  async createLearningPath(input: { title: string; description?: string; audience: 'all' | 'new_hire' | 'department' | 'manager' | 'compliance' | 'technical'; isMandatory: boolean; courseIds: string[] }): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('lms_learning_paths').insert({
      title: input.title,
      description: input.description || null,
      audience: input.audience,
      is_mandatory: input.isMandatory,
      course_ids: input.courseIds,
    });
    if (error) throw error;
  },

  async getTrainingAnalytics(): Promise<{
    total_enrollments: number;
    completed_enrollments: number;
    mandatory_pending: number;
    completion_rate_pct: number;
    learning_hours_completed: number;
    avg_assessment_score: number;
    expiring_certificates_30d: number;
    by_department: Array<{ department: string; enrolled: number; completed: number; mandatory_pending: number; completion_pct: number }>;
  }> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_lms_training_analytics');
    if (error) throw error;
    return data as any;
  },
};
