# Atlas OS — Performance & OKRs PRD (`ATLAS_PERFORMANCE_OKR_PRD.md`)

**Add-on ID:** `performance_okrs` · **Route:** `/performance-okrs` · **Migrations:** `046`, `049`, `052`  
**Core Reuse:** Extends `performance_goals`, `performance_reviews`; zero duplicate employee records.

## 1. Product Purpose
Connect organisational, department, team, and individual objectives with measurable Key Results, review cycles, anonymous 360° feedback, continuous feedback, competency gap tracking, and restricted PIPs.

## 2. Implemented Capabilities
- **Goals & OKRs:** `perf_cycles`, `performance_goals` (`organisation`/`department`/`team`/`individual`), `perf_key_results` (`percentage`, `numeric`, `milestone`, `binary` with server-side progress triggers `compute_kr_progress_trigger` and `sync_goal_progress_from_krs`).
- **Performance Reviews:** Quarterly/half-yearly/annual/custom cycles, self & manager assessments, templates (`perf_review_templates`), historical review records.
- **360° Feedback:** Nomination/assignment workflow (`perf_feedback_360_requests`, `perf_feedback_360_assignments`) with anonymous responses isolated in `perf_feedback_360_responses` (direct client SELECT/INSERT/UPDATE/DELETE **revoked**; reads only aggregated via `get_360_aggregated_feedback`).
- **Continuous Feedback (`perf_continuous_feedback`, `052`):** `appreciation`, `recognition`, `development`, `suggestion` with visibility RLS (`private`, `manager_and_employee`, `public`).
- **Competencies & Skill-Gap → LMS (`get_employee_dev_progress`, `052`):** Maps competency gaps to matching published LMS courses and enrollment progress, with one-click `Assign Course` for HR/Managers. **Never alters performance ratings automatically.**
- **PIPs (`perf_pips`):** Restricted strictly to subject employee, assigned manager, HR, and Admin.
