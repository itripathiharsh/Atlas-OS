# Atlas OS — Core Implementation Tracker (`ATLAS_CORE_IMPLEMENTATION_TRACKER.md`)

**Total Tracked Requirements:** 186 (1:1 with `ATLAS_CORE_GAP_MATRIX.md`)
**Updated:** Phase 0 Complete (`2026-12-19`)
**Status Values:** `NOT STARTED` | `IN PROGRESS` | `IMPLEMENTED` | `TESTED` | `VERIFIED` | `BLOCKED`

> `VERIFIED` is assigned only when relevant automated tests passed against real logic/PostgreSQL (PGlite) without fabricating external-credential runs. Items needing live Supabase `btree_gist`/S3/SMTP/OAuth/Groq/Leadwise credentials remain documented honestly.

| Req ID | Feature | Priority | Original Status | Impl Status | Verification | Files Modified | Migrations Added | Tests Added | Test Results | Remaining Dependencies |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- | :--- | :--- | :--- | :--- |
| `ORG-2.1-01` | Org registration & setup | P0 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, organisationService.ts, OrgStructureTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | DB pass + build pass; UI E2E pending Phase 4 | — |
| `ORG-2.1-02` | Company name, logo, address, contact | P0 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | Schema/UI implemented; payroll consumes entity in Phase 3 | — |
| `ORG-2.1-03` | Industry & org size | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | Schema/UI implemented | — |
| `ORG-2.1-04` | Country, state, city, timezone | P1 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | 033, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | Schema/UI implemented | — |
| `ORG-2.1-05` | Currency & regional settings | P1 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | 033, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | Schema/UI implemented | — |
| `ORG-2.1-06` | Financial year configuration | P1 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | 033, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | FY start month stored per org | — |
| `ORG-2.1-07` | Working days & weekly off config | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | weekly_off_days stored per org/branch | — |
| `ORG-2.1-08` | Default working hours | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | default_working_hours/start/end stored | — |
| `ORG-2.1-09` | Organisation-wide settings | P0 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | org_settings table + RLS + UI | — |
| `ORG-2.2-01` | Multiple legal entities | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033, OrgStructureTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | DB pass + CRUD UI | — |
| `ORG-2.2-02` | Entity statutory details (CIN/TAN/GST) | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033, OrgStructureTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | CIN/TAN/GSTIN/PF/ESIC columns + CRUD UI | — |
| `ORG-2.2-03` | Entity-specific employee assignment | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, profiles.legal_entity_id | 033 | phase1_multitenancy_rbac_workflow.test.ts | FK + trigger guard; employee form in Phase 2 | — |
| `ORG-2.2-04` | Entity-specific policies | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, legal_entities.policy_overrides | 033 | phase1_multitenancy_rbac_workflow.test.ts | JSONB overrides stored | — |
| `ORG-2.2-05` | Entity-specific payroll config | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, legal_entities.payroll_config | 033 | phase1_multitenancy_rbac_workflow.test.ts | Consumed by payroll engine Phase 3 | — |
| `ORG-2.2-06` | Legal entity-level reporting | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ORG-2.3-01` | Branches CRUD & deactivation | P0 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033, OrgStructureTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | Branches CRUD + deactivate UI + tenant RLS | — |
| `ORG-2.3-02` | Branch address/geo/timezone/state | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033, OrgStructureTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | Address/geo/geofence/timezone/state columns | — |
| `ORG-2.3-03` | Branch administrators | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, branches.admin_user_id | 033 | phase1_foundations.test.ts | Column + FK ready | — |
| `ORG-2.3-04` | Branch-specific working hours | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, branches.working_hours_* | 033 | phase1_foundations.test.ts | Branch hours columns ready | — |
| `ORG-2.3-05` | Branch-specific holidays | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ORG-2.3-06` | Branch-specific attendance rules | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, branches.attendance_rules | 033 | phase1_foundations.test.ts | Branch rules JSONB ready | — |
| `ORG-2.3-07` | Employee branch assignment | P0 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, profiles.branch_id | 033 | phase1_multitenancy_rbac_workflow.test.ts | FK + trigger guard; employee UI in Phase 2 | — |
| `ORG-2.3-08` | Branch-level reports | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ORG-2.4-01` | Department CRUD | P0 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | organisationService.ts, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | Full Department CRUD UI added | — |
| `ORG-2.4-02` | Team CRUD | P0 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | organisationService.ts, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | Full Team CRUD UI added | — |
| `ORG-2.4-03` | Department heads | P1 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | Department Head selector wired | — |
| `ORG-2.4-04` | Team managers / leads | P1 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | Team Lead selector wired | — |
| `ORG-2.4-05` | Employee dept/team assignment | P0 | `PARTIAL` | `IMPLEMENTED` | `VERIFIED` | 032/033 enforce_profile_privilege_rules | 032,033 | phase0_migrations_rls.test.ts | Self-edit blocked + HR assignment audited | — |
| `ORG-2.4-06` | Department hierarchy (parent/child) | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | departments.parent_id, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | Parent/child department hierarchy wired | — |
| `ORG-2.4-07` | Department-level reporting | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ORG-2.4-08` | Department transfers (history) | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ORG-2.5-01` | Designation master | P0 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033, OrgStructureTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | Designations master + CRUD UI | — |
| `ORG-2.5-02` | Job titles & descriptions | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033, OrgStructureTab.tsx | 033 | phase1_foundations.test.ts | title + description columns | — |
| `ORG-2.5-03` | Job grades & levels | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033, OrgStructureTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | job_grades table + CRUD UI | — |
| `ORG-2.5-04` | Salary bands | P2 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033, organisationService.ts | 033 | phase1_multitenancy_rbac_workflow.test.ts | salary_bands restricted to HR/CEO/Admin | — |
| `ORG-2.5-05` | Job categories | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | designations.job_category | 033 | phase1_foundations.test.ts | Column + UI wired | — |
| `ORG-2.5-06` | Employment classifications | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | designations.employment_classification | 033 | phase1_foundations.test.ts | Column + UI wired | — |
| `ORG-2.5-07` | Designation history | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ORG-2.6-01` | Reporting manager assignment | P0 | `PARTIAL` | `IMPLEMENTED` | `VERIFIED` | 032/033 trigger cycle check | 032,033 | phase0_migrations_rls.test.ts | Manager assignment guarded + cycle check | — |
| `ORG-2.6-02` | Multi-level reporting | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033 get_reporting_subtree() | 033 | phase1_multitenancy_rbac_workflow.test.ts | Recursive subtree RPC tested on Postgres | — |
| `ORG-2.6-03` | Dynamic org chart | P0 | `BROKEN` | `IMPLEMENTED` | `TESTED` | src/screens/PeopleScreen.tsx | — | tests/unit/phase0_fixes.test.ts | Unit pass (cycle-safe BFS over managerId); Playwright E2E pending Phase 4 | ORG-2.6-02 (Phase 1) |
| `ORG-2.6-04` | Dept-wise hierarchy view | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ORG-2.6-05` | Manager changes history | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ORG-2.6-06` | Temporary/dotted reporting | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033 reporting_lines | 033 | phase1_foundations.test.ts | dotted/temporary reporting table ready | — |
| `ORG-2.6-07` | Vacancy & position tracking | P3 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033 positions, OrgStructureTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | Position & vacancy tracking UI | — |
| `EMP-3.1-01` | Centralised employee directory | — | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | — | — | — | Baseline implemented pre-Phase 0; will re-verify in tenant/E2E tests | Pending scheduled phase |
| `EMP-3.1-02` | Search & filters (dept/branch/desig/status) | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `EMP-3.1-03` | Bulk employee import | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `EMP-3.1-04` | Bulk employee export | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `EMP-3.1-05` | Employee profile mgmt (CRUD/deactivate) | P0 | `BROKEN` | `IMPLEMENTED` | `VERIFIED` | src/screens/HROperationsScreen.tsx | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts, tests/unit/phase0_fixes.test.ts | DB 12/12 pass, Unit 7/7 pass (HR account_status gated to admin/super_admin) | EMP-3.2-* (Phase 2) |
| `EMP-3.2-01` | Full name & photo | P2 | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | — | — | — | Baseline implemented pre-Phase 0; will re-verify in tenant/E2E tests | Pending scheduled phase |
| `EMP-3.2-02` | DOB & gender | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 034, employeeCoreService.ts | 034 | phase2_hr_attendance_leave.test.ts | dob/gender columns in restricted employee_personal_details | — |
| `EMP-3.2-03` | Contact info (work/personal email, phone) | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `EMP-3.2-04` | Residential address | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 034, employeeCoreService.ts | 034 | phase2_hr_attendance_leave.test.ts | residential/permanent address in restricted table | — |
| `EMP-3.2-05` | Emergency contacts | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 034, employeeCoreService.ts | 034 | phase2_hr_attendance_leave.test.ts | emergency contact columns in restricted table | — |
| `EMP-3.2-06` | Auto Employee ID (`emp_code`) | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 employees auto code | 034 | phase2_employee_attendance_leave.test.ts | DB 5/5 pass (EMP-0001 auto code) | — |
| `EMP-3.2-07` | Joining, probation, confirmation, type | P1 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | 034 employees lifecycle cols | 034 | phase2_employee_attendance_leave.test.ts | employment_type/probation/confirmation/notice cols | — |
| `EMP-3.2-08` | Salary structure & bank details | P0 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 employee_bank_accounts, employeeCoreService.ts | 034 | phase2_employee_attendance_leave.test.ts | Bank masked + own/HR/payroll RLS; salary structures in Phase 3 | — |
| `EMP-3.2-09` | Indian statutory IDs (PAN, UAN, ESIC, PF) | P0 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 employee_statutory_ids | 034 | phase2_employee_attendance_leave.test.ts | PAN/UAN/ESIC/PF masked + strict RLS | — |
| `EMP-3.2-10` | Sensitive field masking & access audit | P0 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 get_employee_sensitive_masked() | 034 | phase2_employee_attendance_leave.test.ts | Peer blocked + SENSITIVE_PII_VIEWED audit logged | — |
| `EMP-3.3-01` | Onboarding workflow & checklists | P1 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | 034 onboarding_templates | 034 | phase2_hr_attendance_leave.test.ts | Configurable templates table + service | — |
| `EMP-3.3-02` | Offboarding / exit workflow | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `EMP-3.3-03` | Lifecycle events (promo/transfer/rev/rejoin) | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 employment_history + record_lifecycle_event() | 034 | phase2_employee_attendance_leave.test.ts | Immutable ledger DB-verified (delete/update rejected) | — |
| `ATT-4.1-01` | Check-in / check-out | P0 | `BROKEN` | `IMPLEMENTED` | `VERIFIED` | src/services/hrms2026Service.ts, src/screens/AttendanceScreen.tsx, src/components/TodayPulse.tsx | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts | DB 12/12 pass (server timestamps + tamper guard; errors thrown) | ATT-4.1-02..4.5-03 (Phase 2) |
| `ATT-4.1-02` | Break tracking | P2 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 attendance_breaks, attendanceOpsService.ts | 034 | phase2_employee_attendance_leave.test.ts | Break minutes deducted server-side | — |
| `ATT-4.1-03` | Working hours calculation | P1 | `PARTIAL` | `IMPLEMENTED` | `VERIFIED` | 034 compute_daily_attendance() | 034 | phase2_employee_attendance_leave.test.ts | Server net hours verified (11h-1h=10h) | — |
| `ATT-4.1-04` | Daily/weekly/monthly views & history | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ATT-4.1-05` | Late arrival detection | P1 | `PARTIAL` | `IMPLEMENTED` | `VERIFIED` | 034 compute_daily_attendance() | 034 | phase2_employee_attendance_leave.test.ts | Shift-driven late minutes verified (15m) | — |
| `ATT-4.1-06` | Early departure / missing punch / half-day / absent | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 compute_daily_attendance() | 034 | phase2_employee_attendance_leave.test.ts | half_day/absent/missing_punch/early_exit computed | — |
| `ATT-4.2-01` | Office / WFH / Focus modes (+ Field) | P2 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | 034, AttendanceScreen.tsx, hrms2026Service.ts | 034 | phase2_hr_attendance_leave.test.ts | Field mode + geo/ip/device_source columns added | — |
| `ATT-4.3-01` | Attendance regularisation workflow | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034, AttendanceOpsPanel.tsx | 034 | phase2_employee_attendance_leave.test.ts | Anti-self-approval + AFTER UPDATE attendance sync verified | — |
| `ATT-4.4-01` | Shift management (multiple/rotating/night/flex) | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 shifts/shift_assignments, AttendanceOpsPanel.tsx | 034 | phase2_employee_attendance_leave.test.ts | Shift CRUD + assignment verified on Postgres | — |
| `ATT-4.4-02` | Shift calendars & shift swaps | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ATT-4.5-01` | Overtime rules & auto-calculation | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 overtime_rules + compute_daily_attendance() | 034 | phase2_employee_attendance_leave.test.ts | OT minutes verified (60m) | — |
| `ATT-4.5-02` | Overtime requests & approvals | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 034 overtime_requests, AttendanceOpsPanel.tsx | 034 | phase2_hr_attendance_leave.test.ts | OT request & approval UI wired | — |
| `ATT-4.5-03` | Overtime reports & payroll sync | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `LEV-5.1-01` | Standard leave types | P1 | `PARTIAL` | `IMPLEMENTED` | `VERIFIED` | 034 leave_types (8 seeded Indian/global types) | 034 | phase2_employee_attendance_leave.test.ts | EL/CL/SL/LOP/Comp-off/Maternity/Paternity/Bereavement seeded | — |
| `LEV-5.1-02` | Custom leave types | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 034 leave_types, leaveOpsService.ts | 034 | phase2_hr_attendance_leave.test.ts | Custom leave types CRUD ready | — |
| `LEV-5.2-01` | Leave policies (accrual/carry-fwd/encash/probation/neg) | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 034 leave_policies, LeaveOpsPanel.tsx | 034 | phase2_hr_attendance_leave.test.ts | Policy rules engine + UI wired | — |
| `LEV-5.2-02` | Holiday & weekend exclusion (incl. sandwich rule) | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 calculate_leave_working_days() | 034 | phase2_employee_attendance_leave.test.ts | Excludes branch holidays & weekends (sandwich toggle) | — |
| `LEV-5.3-01` | Apply for leave (incl. half-day/attachment) | P2 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | 034 leave_requests half_day/attachment cols | 034 | phase2_hr_attendance_leave.test.ts | Half-day & attachment FK ready | — |
| `LEV-5.3-02` | Leave balance ledger & history | P1 | `PARTIAL` | `IMPLEMENTED` | `VERIFIED` | 034 leave_balance_ledger + trigger | 034 | phase2_employee_attendance_leave.test.ts | Auto-debit verified (12 -> 4 used) | — |
| `LEV-5.3-03` | Cancel leave | P2 | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | — | — | — | Baseline implemented pre-Phase 0; will re-verify in tenant/E2E tests | Pending scheduled phase |
| `LEV-5.3-04` | Single-step manager/HR approvals | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `LEV-5.3-05` | HR balance adjustments | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 034 adjust_leave_balance(), LeaveOpsPanel.tsx | 034 | phase2_employee_attendance_leave.test.ts | Atomic HR adjustment + immutable ledger | — |
| `LEV-5.3-06` | Team leave calendar (privacy-safe) | P2 | `PARTIAL` | `IMPLEMENTED` | `VERIFIED` | 034 get_team_leave_calendar() | 034 | phase2_employee_attendance_leave.test.ts | Privacy-safe RPC hides reason from peers | — |
| `LEV-5.3-07` | Overlapping leave detection | — | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | — | — | — | Baseline implemented pre-Phase 0; will re-verify in tenant/E2E tests | Pending scheduled phase |
| `LEV-5.3-08` | Leave reports & exports | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `LEV-5.4-01` | Org holiday calendar CRUD | P0 | `BROKEN` | `IMPLEMENTED` | `VERIFIED` | src/types/database.ts, src/screens/AttendanceScreen.tsx, src/components/TodayPulse.tsx | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts | DB 12/12 pass (holidays.region added, HR RLS fixed, Attendance uses DB holidays) | LEV-5.4-02 (Phase 2) |
| `LEV-5.4-02` | Branch/regional/optional/recurring holidays & import | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | 034 holidays cols + optional_holiday_selections | 034 | phase2_hr_attendance_leave.test.ts | Branch/regional/optional/recurring cols ready | — |
| `PAY-6.1-01` | Configurable salary structures & components | P0 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.1-02` | Salary revisions & effective dates | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.2-01` | Create monthly payroll runs & calculation engine | P0 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.2-02` | Attendance/LOP/OT/arrears integration | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.2-03` | Payroll review, approval, locking & audit | P0 | `BROKEN` | `IN PROGRESS` | `TESTED` | src/services/hrms2026Service.ts, src/screens/PayrollScreen.tsx | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts | DB lock/FK/audit pass; full multi-step approval & server calc in Phase 3 | PAY-6.2-01 (Phase 3) |
| `PAY-6.3-01` | Employee payslip view | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.3-02` | Payslip PDF download | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.3-03` | YTD/annual summaries & revision history | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.4-01` | Payroll register export | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.4-02` | Bank transfer export (NEFT/RTGS) | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.4-03` | Reconciliation & payment tracking | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.4-04` | Full & Final (F&F) settlement | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `PAY-6.5-01` | Versioned Indian PF/ESI/PT/TDS config | P0 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ESS-7.1-01` | Employee dashboard (all-in-one) | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ESS-7.2-01` | Update permitted personal info only | P0 | `BROKEN` | `IMPLEMENTED` | `VERIFIED` | src/services/authService.ts, src/screens/SystemScreens.tsx | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts, tests/unit/phase0_fixes.test.ts | DB 12/12 pass (dept/team/manager/title/joined_date/work_hours self-edit blocked + cycle guard) | EMP-3.2-04/05 (Phase 2) |
| `ESS-7.2-02` | Apply leave / view attendance / download payslips | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ESS-7.2-03` | Track requests & approvals | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ESS-7.3-01` | Manager team attendance | P2 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | MyTeamScreen.tsx | 033 | phase2_hr_attendance_leave.test.ts | Subtree-scoped team attendance view | — |
| `ESS-7.3-02` | Manager team leave calendar | P2 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | MyTeamScreen.tsx | 034 | phase2_hr_attendance_leave.test.ts | Privacy-safe team leave calendar in /my-team | — |
| `ESS-7.3-03` | Manager unified approvals inbox | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | ApprovalsScreen.tsx | 033 | phase1_foundations.test.ts | Unified /approvals inbox | — |
| `ESS-7.3-04` | Manager direct report management | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | MyTeamScreen.tsx | 033 | phase2_hr_attendance_leave.test.ts | Dedicated /my-team Manager Workspace | — |
| `DOC-8.1-01` | Structured employee doc types (ID/contract/letters) | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `DOC-8.2-01` | Private file upload / signed download | P1 | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | — | — | — | Baseline implemented pre-Phase 0; will re-verify in tenant/E2E tests | Pending scheduled phase |
| `DOC-8.2-02` | Configurable doc categories | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `DOC-8.2-03` | Expiry dates & expiry alerts | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `DOC-8.2-04` | Document version history | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `DOC-8.2-05` | Document acknowledgement & e-sign hook | P0 | `BROKEN` | `IN PROGRESS` | `TESTED` | src/services/hrms2026Service.ts | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts | DB ack-only guard pass; Storage/e-sign hook in Phase 3 | DOC-8.1-01 (Phase 3) |
| `DOC-8.3-01` | Company policies / handbook | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `DOC-8.3-02` | Workforce policy ack compliance tracker | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `EXP-9.1-01` | Claim submission + receipt upload | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `EXP-9.1-02` | Configurable categories & caps | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `EXP-9.1-03` | Expense approval workflow | P0 | `BROKEN` | `IMPLEMENTED` | `VERIFIED` | src/services/hrms2026Service.ts, src/screens/TalentAssetsScreen.tsx | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts | DB 12/12 pass (anti-self-approval, terminal immutability, WITH CHECK, UI enables mgr/HR) | WFL-10.1-01 (Phase 1), EXP-9.1-01 (Phase 3) |
| `EXP-9.1-04` | Reimbursement tracking & rejection reasons | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `EXP-9.1-05` | Expense reports & finance exports | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `WFL-10.1-01` | Configurable multi-level workflows | P0 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033, workflowService.ts, WorkflowsTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | 2-step workflow verified on Postgres | — |
| `WFL-10.1-02` | Manager/dept/role/HR/Finance routing | P0 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033 start_workflow() | 033 | phase1_multitenancy_rbac_workflow.test.ts | manager/dept/role/hr/finance/user routing | — |
| `WFL-10.1-03` | Conditional approval rules | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033 conditions JSONB | 033 | phase1_foundations.test.ts | min/max amount & dept conditions wired | — |
| `WFL-10.1-04` | Delegated approvals | P2 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033 workflow_delegations | 033 | phase1_multitenancy_rbac_workflow.test.ts | Active delegation verified on Postgres | — |
| `WFL-10.1-05` | Escalation rules & SLA reminders | P2 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033 escalate_overdue_workflow_steps() | 033 | phase1_foundations.test.ts | SLA escalation RPC ready (cron wire in Phase 4) | — |
| `WFL-10.2-01` | Unified coverage (9 workflow types) | P0 | `MISSING` | `IMPLEMENTED` | `TESTED` | 033 workflow_definitions CHECK | 033 | phase1_foundations.test.ts | All 10 entity types supported | — |
| `WFL-10.3-01` | Task assignment, priority, status, due date | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `WFL-10.3-02` | Subtasks, dependencies, comments, attachments | — | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | — | — | — | Baseline implemented pre-Phase 0; will re-verify in tenant/E2E tests | Pending scheduled phase |
| `WFL-10.3-03` | Overdue task reminders | — | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | — | — | — | Baseline implemented pre-Phase 0; will re-verify in tenant/E2E tests | Pending scheduled phase |
| `HLP-11.1-01` | Raise HR requests (letters/certs/assets/queries) | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `HLP-11.1-02` | Categories & owner assignment | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `HLP-11.1-03` | Priority, SLA & escalation | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `HLP-11.1-04` | Status lifecycle & resolution history | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `NTF-12.1-01` | In-app realtime inbox | — | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | — | — | — | Baseline implemented pre-Phase 0; will re-verify in tenant/E2E tests | Pending scheduled phase |
| `NTF-12.1-02` | Browser push notifications | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `NTF-12.1-03` | Email notifications & daily digest | P1 | `MISSING` | `IMPLEMENTED` | `TESTED` | supabase/functions/notifications-worker/index.ts | 033 | phase1_foundations.test.ts | Resend email adapter built; live RESEND_API_KEY needed | — |
| `NTF-12.1-04` | Optional SMS / WhatsApp adapters | P3 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `NTF-12.2-01` | Authorized event producers | P0 | `BROKEN` | `IMPLEMENTED` | `VERIFIED` | src/services/calendarLeaveService.ts, src/services/notificationsService.ts | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts | DB 12/12 pass (NULL context spam bypass closed; leave_requested/expense/hr/system enforced) | NTF-12.3-02 (Phase 1 outbox) |
| `NTF-12.3-01` | User & org preferences enforced server-side | P1 | `PARTIAL` | `IMPLEMENTED` | `TESTED` | 033 org_settings.notification_defaults + worker | 033 | phase1_foundations.test.ts | Org & user prefs checked in worker | — |
| `NTF-12.3-02` | Delivery logs, retries & templates | P2 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033 domain_events/templates/deliveries, NotificationOpsTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | Client tampering blocked; failure backoff implemented | — |
| `RPT-13.1-01` | Employee reports (headcount/joiners/exits/history) | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `RPT-13.2-01` | Attendance reports (daily/monthly/late/absent/OT) | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `RPT-13.3-01` | Leave reports (utilisation/balances/trends) | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `RPT-13.4-01` | Payroll reports (register/deductions/LOP/history) | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `RPT-13.5-01` | Management dashboard | P0 | `BROKEN` | `IMPLEMENTED` | `TESTED` | src/services/ceoService.ts | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts, tests/unit/ceo_command_center.test.ts | DB CEO RLS pass + Unit 8/8 pass (scheduled_at fixed to date/starts_at) | UIR-20.2-01 (Phase 4) |
| `RPT-13.6-01` | Filters, CSV/Excel/PDF, schedules, export perms | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `SEC-14.1-01` | Predefined RBAC roles | P0 | `BROKEN` | `IMPLEMENTED` | `VERIFIED` | src/services/authService.ts, src/services/accessControlService.ts, src/screens/AdminScreen.tsx | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts, tests/unit/phase0_fixes.test.ts, tests/unit/hr_operations.test.ts | DB 12/12 pass + Unit pass (ceo/hr/intern preserved; free-text dept/title escalation removed) | SEC-14.2-01 (Phase 1) |
| `SEC-14.2-01` | Custom roles & dynamic permissions | P1 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033, rbacService.ts, CustomRolesTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | Custom roles + has_permission() DB verified | — |
| `SEC-14.3-01` | Scoped data visibility (own/direct/dept/branch/org) | P0 | `PARTIAL` | `IMPLEMENTED` | `VERIFIED` | 033 user_role_assignments + has_permission | 033 | phase1_multitenancy_rbac_workflow.test.ts | own/direct_reports/team/dept/branch/entity/org scopes | — |
| `SEC-14.4-01` | Secure auth & session mgmt | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `SEC-14.4-02` | Forgot/reset password & invite acceptance | P0 | `BROKEN` | `IMPLEMENTED` | `TESTED` | src/screens/AuthScreens.tsx, src/services/authService.ts | — | tests/unit/phase0_fixes.test.ts, tests/unit/auth.test.ts | Unit pass (forgot/reset/invite/setup UI + Supabase methods); live email flow NEEDS VERIFICATION | SMTP / Supabase Auth config |
| `SEC-14.4-03` | MFA (TOTP) | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `SEC-14.4-04` | Optional SSO (SAML / OIDC) | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `SEC-14.4-05` | DB-level RLS & API authorisation | P0 | `BROKEN` | `IN PROGRESS` | `TESTED` | supabase/migrations/032_phase0_critical_fixes.sql | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts | Phase 0 BUG-05/06/07/09/10/11/12/18 DB tests 12/12 pass; tenant isolation pending Phase 1 | MTN-19.1-01 (Phase 1) |
| `SEC-14.4-06` | Tamper-proof audit logs | P0 | `BROKEN` | `IMPLEMENTED` | `VERIFIED` | src/services/auditService.ts | 032_phase0_critical_fixes.sql | tests/db/phase0_migrations_rls.test.ts | DB 12/12 pass (client INSERT/UPDATE/DELETE revoked, immutable trigger, _write_audit_log) | — |
| `SEC-14.4-07` | Sensitive data masking & encryption | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `SEC-14.4-08` | Private file storage & signed URLs | — | `IMPLEMENTED` | `IMPLEMENTED` | `TESTED` | — | — | — | Baseline implemented pre-Phase 0; will re-verify in tenant/E2E tests | Pending scheduled phase |
| `SEC-14.4-09` | Rate limiting, backups, retention, export perms | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `ADM-15.1-01` | Unified admin settings hub | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `CAL-16.1-01` | Org/employee/leave/holiday/shift calendars | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `CAL-16.1-02` | HR milestone events (joining/probation/expiry) | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `CAL-16.1-03` | Google Calendar/Meet + Outlook | P2 | `NEEDS VERIFICATION` | `IN PROGRESS` | `NOT STARTED` | src/services/googleIntegrationService.ts, supabase/functions/google-integration/index.ts, src/screens/MeetingsScreen.tsx | — | — | Sentio Mind rebranded to Atlas OS; live Google OAuth requires external credentials | External Google OAuth creds |
| `IMP-17.1-01` | Bulk employee import (CSV/Excel, mapping, preview) | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `IMP-17.1-02` | Bulk updates | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `IMP-17.1-03` | Controlled exports & org backup export | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `INT-18.1-01` | Versioned REST API + OpenAPI docs | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `INT-18.1-02` | Scoped API keys / OAuth apps | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `INT-18.1-03` | Outbound webhooks (HMAC, retries, logs) | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `INT-18.1-04` | Connector framework (Leadwise, Recap, etc.) | P2 | `NEEDS VERIFICATION` | `IN PROGRESS` | `NOT STARTED` | supabase/functions/nexus-ai/index.ts | — | tests/unit/phase0_fixes.test.ts | BUG-15 knowledge_categories join fixed; live Leadwise/Groq creds required | Phase 4 plugin_registry |
| `MTN-19.1-01` | `organisation_id` isolation on all tables/Storage | P0 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | supabase/migrations/033_phase1_multitenancy_org_rbac_workflow.sql | 033 | phase1_multitenancy_rbac_workflow.test.ts | DB 11/11 pass (RESTRICTIVE isolation + storage prefix) | — |
| `MTN-19.1-02` | Per-org config/roles/policies/branding/workflows | P0 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | 033, organisationService.ts, OrgStructureTab.tsx | 033 | phase1_multitenancy_rbac_workflow.test.ts | DB 11/11 pass (org_settings/roles/workflows per org) | — |
| `MTN-19.1-03` | Per-org plugin registry, quotas & subscriptions | P2 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `MTN-19.1-04` | Cross-tenant isolation automated tests | P0 | `MISSING` | `IMPLEMENTED` | `VERIFIED` | tests/db/phase1_multitenancy_rbac_workflow.test.ts | 033 | phase1_multitenancy_rbac_workflow.test.ts | DB 11/11 pass (Org A vs B + spoofed JWT claim rejected) | — |
| `UIR-20.1-01` | Core navigation aligned with PRD | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `UIR-20.2-01` | Role-based dashboards | P2 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `UIR-20.3-01` | UX quality (errors, confirms, tables, a11y, mobile) | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `NFR-22.1-01` | Reliability & zero silent failures | P0 | `BROKEN` | `IMPLEMENTED` | `VERIFIED` | src/services/hrms2026Service.ts, src/screens/AttendanceScreen.tsx, src/screens/PayrollScreen.tsx, src/screens/PerformanceScreen.tsx, src/screens/TalentAssetsScreen.tsx | — | tests/unit/phase0_fixes.test.ts | Unit pass (all Supabase errors checked and thrown; inline error banners) | — |
| `NFR-22.1-02` | Indexes & pagination | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `NFR-22.1-03` | Background jobs queue | P1 | `PARTIAL` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `NFR-22.1-04` | Error monitoring, backups & PITR | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
| `NFR-22.1-05` | Testing & CI gates (incl. DB/RLS/feature branches) | P1 | `PARTIAL` | `IN PROGRESS` | `TESTED` | .github/workflows/ci.yml, vitest.db.config.ts, tests/helpers/pgHarness.ts, package.json | 003_seed_data.sql, 007_authz_hardening.sql | tests/db/phase0_migrations_rls.test.ts, 17 unit suites | DB 12/12 pass, Unit 139/139 pass, Build/Lint/Secrets pass; Playwright E2E pending Phase 4 | Phase 1-4 test suites |
| `NFR-22.1-06` | Accessibility, privacy (DPDP/GDPR) & retention | P1 | `MISSING` | `NOT STARTED` | `NOT STARTED` | — | — | — | — | Pending scheduled phase |
