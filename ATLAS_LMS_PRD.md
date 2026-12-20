# Atlas OS — Learning Management System (LMS) PRD (`ATLAS_LMS_PRD.md`)

**Add-on ID:** `atlas_learn` · **Route:** `/lms` · **Migrations:** `047`, `052`  
**Registry:** Reuses existing `atlas_learn` entry (zero duplicate add-on).

## 1. Product Purpose
Manages employee courses, modules, lessons, mandatory onboarding/role learning paths, server-graded assessments, completion certificates, skill-gap training assignments, and department training analytics.

## 2. Implemented Capabilities
- **Catalog & Content:** `lms_courses`, `lms_modules`, `lms_lessons` (`video`/`pdf`/`presentation`/`text`/`external_link`), `lms_learning_paths` (`all`/`new_hire`/`department`/`manager`/`compliance`/`technical`), mandatory onboarding flag.
- **Server-Graded Assessments:** `lms_assessments`, `lms_questions`, `lms_assessment_attempts` — answer keys never leave PostgreSQL; `submit_lms_assessment` enforces passing scores & `max_attempts`.
- **Internal Certificates (`lms_certificates`):** Auto-issued on completion/pass (`ATLAS-XXXXXXXX`), explicitly noted as internal completion certificates (not external accreditation).
- **Cross-Add-on Integrations (`052`):**
  - `assign_lms_course_for_gap`: HR/Managers assign recommended courses for Performance competency gaps with notifications & `course.assigned` Integration Hub event.
  - `sync_lms_certificate_to_documents`: registers certificates in Core `hr_documents` + submits a `doc_intel_jobs` entry (`source_module='lms'`) when `document_intelligence` is enabled + emits `course.completed` Integration Hub event.
- **Training Analytics (`get_lms_training_analytics`, `052`):** Total enrollments, completion rate %, mandatory pending, learning hours completed, avg assessment score, expiring certs (30d), department breakdown.
