# Atlas Learning Management System (LMS) — Implementation Summary

**Add-on ID:** `atlas_learn` (upgraded existing registry entry — zero duplicate add-on!) · **Route:** `/lms` (also handles `/add-ons/lms`) · **Migration:** `047_lms_learning_management.sql`

## Capabilities Implemented
- **Course Catalog & Structure:** `lms_courses` (`draft`/`published`/`archived`, `competency_code`, `is_mandatory_onboarding`), `lms_modules`, `lms_lessons` (`video`, `pdf`, `presentation`, `text`, `external_link`).
- **Learning Paths:** `lms_learning_paths` (`all`, `new_hire`, `department`, `manager`, `compliance`, `technical`, mandatory toggle).
- **Progress & Certificates:** `lms_enrollments`, `lms_lesson_progress`, `complete_lms_lesson()` RPC, `lms_certificates` with unique `ATLAS-*` verification codes (explicitly labeled as internal completion certificates, never falsely claiming external accreditation).
- **Server-Graded Assessments:** `lms_assessments`, `lms_questions` (HR/Admin only — `correct_option` NEVER exposed to learners!), `get_lms_quiz_questions()` strips answers, `submit_lms_assessment()` grades server-side, enforces `max_attempts`, and auto-issues certificate on passing score.
- **Performance & OKRs Skill-Gap Sync:** When `performance_okrs` is enabled, `get_lms_dashboard()` matches `perf_competency_assessments` gaps to published courses by `competency_code` with explainable reasons.

## Files
- Migration: `supabase/migrations/047_lms_learning_management.sql`
- Service: `src/services/lmsService.ts`
- Screen: `src/screens/LmsScreen.tsx`
