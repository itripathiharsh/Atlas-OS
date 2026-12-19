# Atlas OS — Core Feature Gap Matrix (`ATLAS_CORE_GAP_MATRIX.md`)

**Baseline Audited:** Branch `redesign-india-hrms-addons` · Commit `c714a98` · `2026-12-19`  
**Status Legend:**
- `IMPLEMENTED` — End-to-end UI, service, DB migration, and RLS verified statically for real Supabase (runtime note still respected).
- `PARTIAL` — Exists in code/DB, but missing key capabilities, validations, UI, or production wiring.
- `MISSING` — Not implemented (even if mentioned in marketing copy, specs, or mock checklists).
- `BROKEN` — Exists in code, but contains a verified bug/schema mismatch/auth defect preventing proper or secure operation on real Supabase.
- `NEEDS VERIFICATION` — Code exists for an external service/live OAuth/API flow that cannot be verified without live credentials or execution.

> **Important:** Mock seed data in `mockSeedIndia.ts` / `mockSupabase.ts` is **never** counted as `IMPLEMENTED`.

---

## Roll-Up Summary

*(Exact counts derived from all 186 tracked requirement rows across 20 PRD sections below.)*

| Module | Total | IMPLEMENTED | PARTIAL | MISSING | BROKEN | NEEDS VERIFICATION |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| 2. Organisation (`ORG`) | 45 | 0 | 11 | 33 | 1 | 0 |
| 3. Employee Mgmt (`EMP`) | 18 | 2 | 5 | 10 | 1 | 0 |
| 4. Attendance (`ATT`) | 13 | 0 | 4 | 8 | 1 | 0 |
| 5. Leave (`LEV`) | 14 | 2 | 5 | 6 | 1 | 0 |
| 6. Payroll (`PAY`) | 13 | 0 | 4 | 8 | 1 | 0 |
| 7. Employee Self-Service (`ESS`) | 8 | 0 | 4 | 3 | 1 | 0 |
| 8. Document Mgmt (`DOC`) | 8 | 1 | 2 | 4 | 1 | 0 |
| 9. Expense Mgmt (`EXP`) | 5 | 0 | 1 | 3 | 1 | 0 |
| 10. Workflow & Tasks (`WFL`) | 9 | 2 | 1 | 6 | 0 | 0 |
| 11. HR Helpdesk (`HLP`) | 4 | 0 | 0 | 4 | 0 | 0 |
| 12. Notifications (`NTF`) | 7 | 1 | 2 | 3 | 1 | 0 |
| 13. Reporting & Analytics (`RPT`) | 6 | 0 | 1 | 4 | 1 | 0 |
| 14. Access Control & Security (`SEC`) | 12 | 1 | 3 | 4 | 4 | 0 |
| 15. Admin & Settings (`ADM`) | 1 | 0 | 1 | 0 | 0 | 0 |
| 16. Calendar & Scheduling (`CAL`) | 3 | 0 | 2 | 0 | 0 | 1 |
| 17. Import / Export (`IMP`) | 3 | 0 | 1 | 2 | 0 | 0 |
| 18. Integration Framework (`INT`) | 4 | 0 | 0 | 3 | 0 | 1 |
| 19. Multi-Tenancy (`MTN`) | 4 | 0 | 0 | 4 | 0 | 0 |
| 20. Core UI & UX (`UIR`) | 3 | 0 | 3 | 0 | 0 | 0 |
| 22. Non-Functional (`NFR`) | 6 | 0 | 3 | 2 | 1 | 0 |
| **Total** | **186** | **9 (4.8%)** | **53 (28.5%)** | **107 (57.5%)** | **15 (8.1%)** | **2 (1.1%)** |

---

## Detailed Feature-by-Feature Matrix

### 2. Organisation Management (`ORG`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ORG-2.1-01` | Org registration & setup | `MISSING` | — | — | — | None | No `organisations` table or setup wizard. | P0 |
| `ORG-2.1-02` | Company name, logo, address, contact | `MISSING` | Hardcoded in `PayrollScreen:449` | — | — | None | Hardcoded `"Atlas Technologies Pvt. Ltd."`. | P0 |
| `ORG-2.1-03` | Industry & org size | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `ORG-2.1-04` | Country, state, city, timezone | `PARTIAL` | `SystemScreens` (`/settings`) | `authService` | `profiles.timezone/location` | User-level only | No org/branch geo fields. | P1 |
| `ORG-2.1-05` | Currency & regional settings | `PARTIAL` | `indiaLocale.ts` | — | Hardcoded `INR`/`en-IN` | Code-only | Not configurable per org. | P1 |
| `ORG-2.1-06` | Financial year configuration | `PARTIAL` | `indiaLocale.ts:87` | — | Hardcoded April–March | Code-only | Not stored/editable per org. | P1 |
| `ORG-2.1-07` | Working days & weekly off config | `MISSING` | Hardcoded Sat/Sun | `calendarLeaveService` | — | None | No org/branch weekly-off config. | P1 |
| `ORG-2.1-08` | Default working hours | `MISSING` | Hardcoded `9h`/`09:30` | — | — | None | Only free-text `profiles.work_hours`. | P1 |
| `ORG-2.1-09` | Organisation-wide settings | `MISSING` | — | — | — | None | No `org_settings` table. | P0 |
| `ORG-2.2-01` | Multiple legal entities | `MISSING` | — | — | — | None | No `legal_entities` table/UI. | P1 |
| `ORG-2.2-02` | Entity statutory details (CIN/TAN/GST) | `MISSING` | — | — | — | None | Not modeled. | P1 |
| `ORG-2.2-03` | Entity-specific employee assignment | `MISSING` | — | — | — | None | Not modeled. | P1 |
| `ORG-2.2-04` | Entity-specific policies | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `ORG-2.2-05` | Entity-specific payroll config | `MISSING` | — | — | — | None | Not modeled. | P1 |
| `ORG-2.2-06` | Legal entity-level reporting | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `ORG-2.3-01` | Branches CRUD & deactivation | `MISSING` | — | — | — | None | Free-text `profiles.location` only. | P0 |
| `ORG-2.3-02` | Branch address/geo/timezone/state | `MISSING` | — | — | — | None | Needed for PT state & holidays. | P1 |
| `ORG-2.3-03` | Branch administrators | `MISSING` | — | — | — | None | Not modeled. | P1 |
| `ORG-2.3-04` | Branch-specific working hours | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `ORG-2.3-05` | Branch-specific holidays | `MISSING` | — | — | — | None | `holidays` lacks `branch_id`/`region` (`011`). | P1 |
| `ORG-2.3-06` | Branch-specific attendance rules | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `ORG-2.3-07` | Employee branch assignment | `MISSING` | — | — | — | None | Not modeled. | P0 |
| `ORG-2.3-08` | Branch-level reports | `MISSING` | `InsightsScreen` (city string) | — | — | None | Splits free-text `location` string. | P2 |
| `ORG-2.4-01` | Department CRUD | `PARTIAL` | Read-only dropdowns | `usersService.getDepartments` | `departments` (`001`) | RLS admin write | **Zero** create/edit/delete UI or service. | P0 |
| `ORG-2.4-02` | Team CRUD | `PARTIAL` | Read-only dropdowns | `usersService.getTeams` | `teams` (`001`) | RLS admin write | **Zero** create/edit/delete UI or service. | P0 |
| `ORG-2.4-03` | Department heads | `PARTIAL` | — | — | `departments.lead_id` (`001`) | No UI | Column exists, unused in UI/approvals. | P1 |
| `ORG-2.4-04` | Team managers / leads | `PARTIAL` | — | — | `teams.lead_id` (`001`) | No UI | Column exists, unused in UI/approvals. | P1 |
| `ORG-2.4-05` | Employee dept/team assignment | `PARTIAL` | `AdminScreen`, `HROperationsScreen` | `usersService`, `hrService` | `profiles.department_id/team_id` | Vulnerable (**BUG-07**) | UI assignment works, but DB trigger doesn't block direct self-edit (**BUG-07** + **BUG-05** escalation). | P0 |
| `ORG-2.4-06` | Department hierarchy (parent/child) | `MISSING` | — | — | — | None | No `parent_id` on `departments`. | P2 |
| `ORG-2.4-07` | Department-level reporting | `PARTIAL` | `InsightsScreen` | Client aggregation | — | Real DB | Headcount bar only; no export/filters. | P2 |
| `ORG-2.4-08` | Department transfers (history) | `MISSING` | — | — | — | None | Overwrites `department_id` in place. | P1 |
| `ORG-2.5-01` | Designation master | `MISSING` | — | — | — | None | Free-text `profiles.title` only. | P0 |
| `ORG-2.5-02` | Job titles & descriptions | `MISSING` | Free-text `title` | — | — | None | No descriptions catalog. | P2 |
| `ORG-2.5-03` | Job grades & levels | `MISSING` | — | — | — | None | Not modeled. | P1 |
| `ORG-2.5-04` | Salary bands | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `ORG-2.5-05` | Job categories | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `ORG-2.5-06` | Employment classifications | `MISSING` | — | — | — | None | Not modeled. | P1 |
| `ORG-2.5-07` | Designation history | `MISSING` | — | — | — | None | Overwrites `profiles.title`. | P1 |
| `ORG-2.6-01` | Reporting manager assignment | `PARTIAL` | `AdminScreen`, `HROperationsScreen` | `usersService`, `hrService` | `profiles.manager_id` | No cycle check | Vulnerable to self-edit (**BUG-07**). | P0 |
| `ORG-2.6-02` | Multi-level reporting | `MISSING` | — | — | — | None | No recursive hierarchy RPC/queries. | P1 |
| `ORG-2.6-03` | Dynamic org chart | `BROKEN` | `PeopleScreen:629-737` | — | Ignores `manager_id` | Real DB UI bug | Groups by role buckets, nearest X edge (**BUG-14**). | P0 |
| `ORG-2.6-04` | Dept-wise hierarchy view | `PARTIAL` | `PeopleScreen` dept filter | — | — | Same bug | Filtered view still ignores `manager_id`. | P1 |
| `ORG-2.6-05` | Manager changes history | `MISSING` | — | — | — | None | Overwrites `manager_id`. | P1 |
| `ORG-2.6-06` | Temporary/dotted reporting | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `ORG-2.6-07` | Vacancy & position tracking | `MISSING` | — | — | — | None | Not modeled. | P3 |

### 3. Employee Management (`EMP`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `EMP-3.1-01` | Centralised employee directory | `IMPLEMENTED` | `PeopleScreen` (`/people`) | `usersService.getPeopleDirectory` | `profiles` (`001`) | Real DB / active RLS | Works (single-tenant). | — |
| `EMP-3.1-02` | Search & filters (dept/branch/desig/status) | `PARTIAL` | `PeopleScreen`, `HROperationsScreen` | `usersService`, `hrService` | `profiles` | Client search | No branch or designation filters; no pagination. | P1 |
| `EMP-3.1-03` | Bulk employee import | `MISSING` | — | — | — | None | Zero import tooling. | P1 |
| `EMP-3.1-04` | Bulk employee export | `MISSING` | — | — | — | None | Zero directory export. | P1 |
| `EMP-3.1-05` | Employee profile mgmt (CRUD/deactivate) | `BROKEN` | `HROperationsScreen:1126`, `AdminScreen` | `hrService`, `usersService` | `profiles` (`006`) | DB rejects HR | HR drawer edits `account_status`, blocked by trigger (**BUG-16**). | P0 |
| `EMP-3.2-01` | Full name & photo | `IMPLEMENTED` | `SystemScreens`, `PeopleScreen` | `authService` | `profiles.name/avatar_url` | Real DB | Base64 data URLs stored directly in `profiles` (move to Storage). | P2 |
| `EMP-3.2-02` | DOB & gender | `MISSING` | — | — | — | None | Not in schema. | P1 |
| `EMP-3.2-03` | Contact info (work/personal email, phone) | `PARTIAL` | `SystemScreens`, `HROperationsScreen` | `authService`, `hrService` | `profiles.email/phone` | Real DB | No personal email field. | P2 |
| `EMP-3.2-04` | Residential address | `MISSING` | — | — | — | None | Not in schema. | P1 |
| `EMP-3.2-05` | Emergency contacts | `MISSING` | — | — | — | None | Not in schema. | P1 |
| `EMP-3.2-06` | Auto Employee ID (`emp_code`) | `MISSING` | — | — | — | None | Uses UUID only. | P1 |
| `EMP-3.2-07` | Joining, probation, confirmation, type | `PARTIAL` | `SystemScreens`, `HROperationsScreen` | `hrService` | `profiles.joined_date/lifecycle_status` | Self-editable (**BUG-07**) | Missing probation, confirmation date, employment type. | P1 |
| `EMP-3.2-08` | Salary structure & bank details | `MISSING` | Linked in `PayrollScreen:233` (dead hint) | — | — | None | No bank/salary form or table. | P0 |
| `EMP-3.2-09` | Indian statutory IDs (PAN, UAN, ESIC, PF) | `MISSING` | Text in onboarding checklist only | — | — | None | Zero schema/UI/encryption/masking. | P0 |
| `EMP-3.2-10` | Sensitive field masking & access audit | `MISSING` | — | — | — | None | `profiles` SELECT exposes all cols to active users. | P0 |
| `EMP-3.3-01` | Onboarding workflow & checklists | `PARTIAL` | `HROperationsScreen` | `hrService` | `hr_onboarding` (`025`) | `is_hr()` only | Hardcoded items; employees cannot view own checklist. | P1 |
| `EMP-3.3-02` | Offboarding / exit workflow | `PARTIAL` | `HROperationsScreen` | `hrService` | `hr_offboarding` (`025`) | `is_hr()` only | No resignation self-service, notice period, or F&F handoff. | P1 |
| `EMP-3.3-03` | Lifecycle events (promo/transfer/rev/rejoin) | `MISSING` | — | — | — | None | In-place updates only; no `employment_history` ledger. | P1 |

### 4. Attendance Management (`ATT`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ATT-4.1-01` | Check-in / check-out | `BROKEN` | `AttendanceScreen`, `TodayPulse` | `hrms2026Service` | `attendance_logs` (`030`) | Tamperable (**BUG-09**) | Errors swallowed (**BUG-08**), client clock, unrestricted employee UPDATE. | P0 |
| `ATT-4.1-02` | Break tracking | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `ATT-4.1-03` | Working hours calculation | `PARTIAL` | `AttendanceScreen` | `hoursBetween()` | `attendance_logs.hours_worked` | Client-computed | No breaks; trusts client value. | P1 |
| `ATT-4.1-04` | Daily/weekly/monthly views & history | `PARTIAL` | `AttendanceScreen` | `hrms2026Service` | `attendance_logs` | Real DB | Weekly bar + 5-week heatmap; no monthly summary or filters. | P2 |
| `ATT-4.1-05` | Late arrival detection | `PARTIAL` | `AttendanceScreen:34` | UI-only | Hardcoded `09:30`+`30m` | Code-only | Not persisted or shift-driven. | P1 |
| `ATT-4.1-06` | Early departure / missing punch / half-day / absent | `MISSING` | — | — | — | None | Not implemented. | P1 |
| `ATT-4.2-01` | Office / WFH / Focus modes (+ Field) | `PARTIAL` | `AttendanceScreen` | `hrms2026Service` | `work_mode` CHECK (`030`) | Real DB | Missing `field` mode, geofence, IP, GPS, biometric hooks. | P2 |
| `ATT-4.3-01` | Attendance regularisation workflow | `MISSING` | — | — | — | None | No request table, UI, or approvals. | P1 |
| `ATT-4.4-01` | Shift management (multiple/rotating/night/flex) | `MISSING` | Hardcoded general shift | — | — | None | No `shifts` or `shift_assignments` tables. | P1 |
| `ATT-4.4-02` | Shift calendars & shift swaps | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `ATT-4.5-01` | Overtime rules & auto-calculation | `MISSING` | — | — | — | None | Zero OT code/schema. | P1 |
| `ATT-4.5-02` | Overtime requests & approvals | `MISSING` | — | — | — | None | Not modeled. | P1 |
| `ATT-4.5-03` | Overtime reports & payroll sync | `MISSING` | — | — | — | None | Not modeled. | P2 |

### 5. Leave Management (`LEV`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `LEV-5.1-01` | Standard leave types | `PARTIAL` | `LeaveScreen`, `HROperationsScreen` | `calendarLeaveService` | `leave_type` enum (`011`) | Real DB | Only EL/SL/CL/LOP; missing Comp-off, Maternity, Paternity, Bereavement. | P1 |
| `LEV-5.1-02` | Custom leave types | `MISSING` | — | — | — | None | Hardcoded enum. | P1 |
| `LEV-5.2-01` | Leave policies (accrual/carry-fwd/encash/probation/neg) | `MISSING` | — | — | — | None | Zero `leave_policies` table or rules engine. | P1 |
| `LEV-5.2-02` | Holiday & weekend exclusion (incl. sandwich rule) | `MISSING` | Preview excludes weekends | `computeWorkingDays()` | Stores calendar days | Not enforced | Holidays never subtracted (`calendarLeaveService:26-30`). | P1 |
| `LEV-5.3-01` | Apply for leave (incl. half-day/attachment) | `PARTIAL` | `LeaveScreen`, `AvailabilityScreen` | `calendarLeaveService.submitLeave` | `leave_requests` (`011`,`028`) | Real DB / overlap guard | Missing half-day & attachments; duplicate UI on `/availability`. | P2 |
| `LEV-5.3-02` | Leave balance ledger & history | `PARTIAL` | `LeaveScreen` | `hrms2026Service.getLeaveBalances` | `leave_balances` (`030`) | Real DB (own/HR) | Hardcoded fallback `22/12/8/10`; not auto-debited on approval. | P1 |
| `LEV-5.3-03` | Cancel leave | `IMPLEMENTED` | `LeaveScreen` | `calendarLeaveService.cancelLeave` | `leave_requests` (`011`,`029`) | Real DB | Pending cancel works; post-approval cancel workflow missing. | P2 |
| `LEV-5.3-04` | Single-step manager/HR approvals | `PARTIAL` | `HROperationsScreen`, `AvailabilityScreen` | `hrService`, `calendarLeaveService` | `leave_requests` (`025`,`029`) | Strong trigger | **No multi-level** or `manager_id` routing; `hr` login broken (**BUG-01**). | P1 |
| `LEV-5.3-05` | HR balance adjustments | `MISSING` | — | — | — | None | No admin/HR adjustment UI or audit ledger. | P1 |
| `LEV-5.3-06` | Team leave calendar (privacy-safe) | `PARTIAL` | `CalendarScreen` | `leaveService` | `leave_requests` | Mgr/HR only | Non-managers cannot see teammates' availability. | P2 |
| `LEV-5.3-07` | Overlapping leave detection | `IMPLEMENTED` | `LeaveScreen` | `calendarLeaveService` | GiST exclusion (`028`) | Real DB | Works at both UI and DB constraint level. | — |
| `LEV-5.3-08` | Leave reports & exports | `MISSING` | — | — | — | None | Zero leave utilisation/trend reports or CSV exports. | P2 |
| `LEV-5.4-01` | Org holiday calendar CRUD | `BROKEN` | `HROperationsScreen:827-880` | `holidaysService` | `holidays` (`011`) | Missing `region` col | Fails insert on real DB + HR blocked by RLS (**BUG-03**); static array in Attendance (**BUG-17**). | P0 |
| `LEV-5.4-02` | Branch/regional/optional/recurring holidays & import | `MISSING` | — | — | — | None | Single flat org table; no CSV import. | P1 |

### 6. Payroll Management (`PAY`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `PAY-6.1-01` | Configurable salary structures & components | `MISSING` | — | — | — | None | Hardcoded `57%` Basic split in UI (`PayrollScreen:18`). | P0 |
| `PAY-6.1-02` | Salary revisions & effective dates | `MISSING` | — | — | — | None | Not modeled. | P1 |
| `PAY-6.2-01` | Create monthly payroll runs & calculation engine | `MISSING` | — | `hrms2026Service` (read/disburse only) | `payroll_runs` (`030`) | Empty on real DB | No run creation or server-side calc engine. | P0 |
| `PAY-6.2-02` | Attendance/LOP/OT/arrears integration | `MISSING` | — | — | — | None | Not connected. | P1 |
| `PAY-6.2-03` | Payroll review, approval, locking & audit | `BROKEN` | `PayrollScreen:371` | `disbursePayrollRun` | `payroll_runs`, `payslips` (`030`) | No FK / no lock / no audit | Updates by `period` string, no self-approval check, no audit log (**BUG-17**). | P0 |
| `PAY-6.3-01` | Employee payslip view | `PARTIAL` | `PayrollScreen` | `getMyPayslips` | `payslips` (`030`) | Strict own/HR RLS | Hardcoded company name/address & PT=200 (**BUG-17**). | P1 |
| `PAY-6.3-02` | Payslip PDF download | `PARTIAL` | `PayrollScreen:515` | `window.print()` + CSV | — | Client-only | No generated downloadable PDF. | P2 |
| `PAY-6.3-03` | YTD/annual summaries & revision history | `PARTIAL` | `PayrollScreen:94-108` | Client calc | — | Real DB | Has FY summary KPIs; no revision history. | P2 |
| `PAY-6.4-01` | Payroll register export | `MISSING` | — | — | — | None | Not implemented. | P1 |
| `PAY-6.4-02` | Bank transfer export (NEFT/RTGS) | `MISSING` | — | — | — | None | Not implemented. | P1 |
| `PAY-6.4-03` | Reconciliation & payment tracking | `PARTIAL` | `PayrollScreen` | — | `status` col only | Minimal | Scheduled/paid only; no UTR/failure tracking. | P2 |
| `PAY-6.4-04` | Full & Final (F&F) settlement | `MISSING` | — | — | — | None | Not implemented. | P1 |
| `PAY-6.5-01` | Versioned Indian PF/ESI/PT/TDS config | `MISSING` | Hardcoded `PT=200` | — | — | None | Zero statutory rule tables or ESI support. | P0 |

### 7. Employee Self-Service (`ESS`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ESS-7.1-01` | Employee dashboard (all-in-one) | `PARTIAL` | `MyWorkScreen` + `TodayPulse` | Multiple | — | Real DB | Shows tasks/meetings/clock/leave/holiday; missing pending requests, announcements, payslip card. | P2 |
| `ESS-7.2-01` | Update permitted personal info only | `BROKEN` | `SystemScreens` (`/settings`) | `authService.updateProfile` | `profiles` (`006`) | Over-permissive | Allows self-edit of `title`, `joined_date`, `work_hours`, plus DB allows `dept`/`manager` (**BUG-07**). | P0 |
| `ESS-7.2-02` | Apply leave / view attendance / download payslips | `PARTIAL` | `/leave`, `/attendance`, `/payroll` | Multiple | Core tables | Real DB | Missing attendance regularisation & HR tickets. | P1 |
| `ESS-7.2-03` | Track requests & approvals | `MISSING` | — | — | — | None | Scattered across tabs; no unified tracker. | P1 |
| `ESS-7.3-01` | Manager team attendance | `PARTIAL` | `AttendanceScreen` ("Who's in today") | `getAttendanceLogs` | `attendance_logs` | Org-wide today | No direct-report scoping or historical team view. | P2 |
| `ESS-7.3-02` | Manager team leave calendar | `PARTIAL` | `CalendarScreen` | `leaveService` | `leave_requests` | Mgr sees all | Not scoped strictly to `manager_id` subtree. | P2 |
| `ESS-7.3-03` | Manager unified approvals inbox | `MISSING` | — | — | — | None | Separate screens for leave vs expenses. | P1 |
| `ESS-7.3-04` | Manager direct report management | `MISSING` | — | — | — | None | No "My Team" workspace view. | P2 |

### 8. Document Management (`DOC`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `DOC-8.1-01` | Structured employee doc types (ID/contract/letters) | `MISSING` | `TalentAssetsScreen` | `hrms2026Service` | `hr_documents` (`030`) | No file col | Metadata ack rows only; no Storage attachment. | P1 |
| `DOC-8.2-01` | Private file upload / signed download | `IMPLEMENTED` | `FilesScreen`, `TaskDetailScreen` | `filesService` | `files` (`022`), `storage` (`009`,`023`) | Confidential RLS | Enforce `ALLOWED_MIME_PREFIXES` (`filesService:20` unused!). | P1 |
| `DOC-8.2-02` | Configurable doc categories | `MISSING` | — | — | Free-text `category` | None | No `document_categories` master. | P2 |
| `DOC-8.2-03` | Expiry dates & expiry alerts | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `DOC-8.2-04` | Document version history | `PARTIAL` | `KnowledgeScreen` (`/document/:id/history`) | `knowledgeService` | `knowledge_document_versions` (`018`) | Real DB | Exists for Knowledge docs only, not `files`/`hr_documents`. | P2 |
| `DOC-8.2-05` | Document acknowledgement & e-sign hook | `BROKEN` | `TalentAssetsScreen:340-388` | `acknowledgeHRDocument` | `hr_documents` (`030`) | Any-col UPDATE | Employee can overwrite any col (**BUG-11**); errors swallowed (**BUG-08**); no e-sign. | P0 |
| `DOC-8.3-01` | Company policies / handbook | `PARTIAL` | `KnowledgeScreen` | `knowledgeService` | `knowledge_documents` (`001`,`018`) | Real DB | Good wiki/SOP hub; missing policy ack tracking across workforce. | P2 |
| `DOC-8.3-02` | Workforce policy ack compliance tracker | `MISSING` | — | — | — | None | No HR view of pending/signed employees. | P2 |

### 9. Expense Management (`EXP`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `EXP-9.1-01` | Claim submission + receipt upload | `PARTIAL` | `TalentAssetsScreen` | `hrms2026Service.submitExpense` | `expense_claims` (`030`) | Silent errors | Random `REC-xxxx` string only; **no receipt file upload**. | P1 |
| `EXP-9.1-02` | Configurable categories & caps | `MISSING` | Hardcoded `<select>` | — | — | None | `LEARNING_BUDGET=50000` hardcoded (`TalentAssetsScreen:29`). | P2 |
| `EXP-9.1-03` | Expense approval workflow | `BROKEN` | `TalentAssetsScreen:66,273` | `decideExpense` | `expense_claims` (`030`) | No self-approval block | No `WITH CHECK`, allows self-approval & re-decision; UI hides mgr actions (**BUG-10**). | P0 |
| `EXP-9.1-04` | Reimbursement tracking & rejection reasons | `MISSING` | — | — | — | None | Only `pending`/`approved`/`rejected`; no paid/UTR/reason. | P1 |
| `EXP-9.1-05` | Expense reports & finance exports | `MISSING` | — | — | — | None | Not implemented. | P2 |

### 10. Workflow & Approval Engine (`WFL`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `WFL-10.1-01` | Configurable multi-level workflows | `MISSING` | — | — | — | None | All approvals hardcoded single-step. | P0 |
| `WFL-10.1-02` | Manager/dept/role/HR/Finance routing | `MISSING` | — | — | — | None | Not modeled. | P0 |
| `WFL-10.1-03` | Conditional approval rules | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `WFL-10.1-04` | Delegated approvals | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `WFL-10.1-05` | Escalation rules & SLA reminders | `MISSING` | — | — | — | None | Not modeled. | P2 |
| `WFL-10.2-01` | Unified coverage (9 workflow types) | `MISSING` | — | — | — | None | None share an engine. | P0 |
| `WFL-10.3-01` | Task assignment, priority, status, due date | `PARTIAL` | `MyWorkScreen`, `ProjectsScreen`, `TaskDetailScreen` | `tasksService` | `tasks` (`001`,`007`) | Real DB / scoped | `project_id NOT NULL` prevents standalone HR tasks; UTC date split (`tasksService:90`). | P2 |
| `WFL-10.3-02` | Subtasks, dependencies, comments, attachments | `IMPLEMENTED` | `TaskDetailScreen` | `tasksService`, `filesService` | `task_checklists`, `task_dependencies`, `task_comments` (`019`) | Scoped RLS | Verified end-to-end schema + services. | — |
| `WFL-10.3-03` | Overdue task reminders | `IMPLEMENTED` | `MyWorkScreen` trigger | `tasksService` | `process_overdue_tasks()` (`019`) | `pg_cron` optional | Exists; verify `pg_cron` enabled in live Supabase. | — |

### 11. HR Helpdesk & Employee Requests (`HLP`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `HLP-11.1-01` | Raise HR requests (letters/certs/assets/queries) | `MISSING` | — | — | — | None | Not implemented. | P2 |
| `HLP-11.1-02` | Categories & owner assignment | `MISSING` | — | — | — | None | Not implemented. | P2 |
| `HLP-11.1-03` | Priority, SLA & escalation | `MISSING` | — | — | — | None | Not implemented. | P2 |
| `HLP-11.1-04` | Status lifecycle & resolution history | `MISSING` | — | — | — | None | Not implemented. | P2 |

### 12. Notification & Communication System (`NTF`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `NTF-12.1-01` | In-app realtime inbox | `IMPLEMENTED` | `NotificationsScreen` | `notificationsService` | `notifications` (`016`,`017`) | Own-row RLS | Works; fix mock seed field names (`mockSeedIndia:375`). | — |
| `NTF-12.1-02` | Browser push notifications | `PARTIAL` | `NotificationsScreen` | `webPushService` + `public/sw.js` | — | Tab-open only | No server VAPID Web Push subscription/sender. | P2 |
| `NTF-12.1-03` | Email notifications & daily digest | `MISSING` | Toggles in `/settings` | — | Stored in JSONB only | Dead toggles | Zero email worker/SMTP/provider integration. | P1 |
| `NTF-12.1-04` | Optional SMS / WhatsApp adapters | `MISSING` | — | — | — | None | Not implemented. | P3 |
| `NTF-12.2-01` | Authorized event producers | `BROKEN` | — | `notificationsService` | `send_notification` (`016`,`021`) | Open generic path | `p_context_type IS NULL` allows any user to spam (**BUG-12**); missing payroll/att/doc events. | P0 |
| `NTF-12.3-01` | User & org preferences enforced server-side | `PARTIAL` | `SystemScreens` (`/settings`) | `authService` | `021` checks 2 types only | Partial | Only enforces `mention` & `task_assigned`; no org settings. | P1 |
| `NTF-12.3-02` | Delivery logs, retries & templates | `MISSING` | — | — | — | None | Not implemented. | P2 |

### 13. Reporting & Analytics (`RPT`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `RPT-13.1-01` | Employee reports (headcount/joiners/exits/history) | `MISSING` | `HROperationsScreen` KPIs only | `hrService` | — | None | No tabular reports or CSV/Excel exports. | P1 |
| `RPT-13.2-01` | Attendance reports (daily/monthly/late/absent/OT) | `MISSING` | — | — | — | None | Not implemented. | P1 |
| `RPT-13.3-01` | Leave reports (utilisation/balances/trends) | `MISSING` | — | — | — | None | Not implemented. | P1 |
| `RPT-13.4-01` | Payroll reports (register/deductions/LOP/history) | `MISSING` | Single-slip CSV only | — | — | None | Not implemented. | P1 |
| `RPT-13.5-01` | Management dashboard | `BROKEN` | `CEOCommandCenterScreen` | `ceoService.ts:195` | `meetings` | Fails real DB | Queries non-existent `scheduled_at` (**BUG-02**); `ceo` blocked by RLS (**BUG-06**). | P0 |
| `RPT-13.6-01` | Filters, CSV/Excel/PDF, schedules, export perms | `PARTIAL` | `InsightsScreen` | Client CSV + `print()` | — | No export audit | 1 fixed CSV export; no filters/Excel/PDF/schedules. | P1 |

### 14. Access Control & Security (`SEC`)
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SEC-14.1-01` | Predefined RBAC roles | `BROKEN` | `AdminScreen` | `authService.ts:57` | `user_role` enum (`001`,`025`-`027`) | Role downgrade | `VALID_ROLES` drops `ceo`/`hr`/`intern` (**BUG-01**); SQL helpers drop `ceo` (**BUG-06**). | P0 |
| `SEC-14.2-01` | Custom roles & dynamic permissions | `MISSING` | Read-only matrix in `/admin` | `accessControlService` | Hardcoded | None | No `roles`/`permissions`/`role_permissions` tables. | P1 |
| `SEC-14.3-01` | Scoped data visibility (own/direct/dept/branch/org) | `PARTIAL` | — | `accessControlService` | `005`,`007`,`022`,`030` | Mixed | No `branch`/`entity`/`direct_reports` scoping; `is_hr()` overbroad (**BUG-05**). | P0 |
| `SEC-14.4-01` | Secure auth & session mgmt | `PARTIAL` | `AuthScreens` | `authService`, `AuthContext` | Supabase Auth | Real DB | Solid JWT resolution; lacks idle timeout/session list. | P1 |
| `SEC-14.4-02` | Forgot/reset password & invite acceptance | `BROKEN` | `AuthScreens:38,41` | — | — | Dead routes | `/forgot`, `/reset`, `/setup`, `/invite` render login form (**BUG-04**). | P0 |
| `SEC-14.4-03` | MFA (TOTP) | `MISSING` | — | — | — | None | Not implemented. | P1 |
| `SEC-14.4-04` | Optional SSO (SAML / OIDC) | `MISSING` | — | — | — | None | Not implemented. | P2 |
| `SEC-14.4-05` | DB-level RLS & API authorisation | `BROKEN` | — | — | `004`-`031` | Exploitable | **BUG-05**, **BUG-06**, **BUG-07**, **BUG-09**, **BUG-10**, **BUG-11**, **BUG-12**, **BUG-18**. | P0 |
| `SEC-14.4-06` | Tamper-proof audit logs | `BROKEN` | `AdminScreen`, `HROperationsScreen` | `auditService` | `audit_logs` (`001`,`006`) | Client INSERT open | Any user can forge rows; IP hardcoded `127.0.0.1` (**BUG-13**). | P0 |
| `SEC-14.4-07` | Sensitive data masking & encryption | `PARTIAL` | — | `extensions`/`google` Edge Fns | `extension_secrets`, `google_oauth_tokens` | Secrets good | Good AES-256-GCM for tokens; zero PII/bank/PAN encryption yet. | P1 |
| `SEC-14.4-08` | Private file storage & signed URLs | `IMPLEMENTED` | `FilesScreen` | `filesService` | `009`,`022`,`023` | Private bucket | Add tenant path prefix & server MIME check. | — |
| `SEC-14.4-09` | Rate limiting, backups, retention, export perms | `MISSING` | — | — | — | None | Not configured in app/Edge Functions. | P1 |

### 15–20 & 22. Admin, Calendar, Import/Export, Integrations, Multi-Tenancy, UI & NFR
| Req ID | Feature | Status | Frontend Screen(s) | Service / API | DB Table / Migration | Real DB / RLS | Key Gap / Defect | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ADM-15.1-01` | Unified admin settings hub | `PARTIAL` | `AdminScreen`, `ExtensionsScreen` | `usersService`, `auditService` | Partial | 3 tabs only | Missing org/branch/dept/desig/policy/shift/payroll/workflow/template tabs; dead `'org'` state. | P1 |
| `CAL-16.1-01` | Org/employee/leave/holiday/shift calendars | `PARTIAL` | `CalendarScreen` | `calendarLeaveService`, `meetingsService` | `calendar_events`, `holidays`, `meetings` | Real DB (minus **BUG-03**) | Missing shift calendar & HR lifecycle events. | P2 |
| `CAL-16.1-02` | HR milestone events (joining/probation/expiry) | `PARTIAL` | — | — | — | None | Not surfaced on `/calendar`. | P2 |
| `CAL-16.1-03` | Google Calendar/Meet + Outlook | `NEEDS VERIFICATION` | `MeetingsScreen`, `GoogleConnectionControl` | `google-integration` Edge Fn | `013`,`014` | Live OAuth needed | Google code complete (`Sentio Mind` string **BUG-18**); Outlook missing. | P2 |
| `IMP-17.1-01` | Bulk employee import (CSV/Excel, mapping, preview) | `MISSING` | — | — | — | None | Not implemented. | P1 |
| `IMP-17.1-02` | Bulk updates | `MISSING` | — | — | — | None | Not implemented. | P2 |
| `IMP-17.1-03` | Controlled exports & org backup export | `PARTIAL` | `InsightsScreen`, `PayrollScreen` | Client CSV | — | Unaudited | Only 2 narrow CSVs; no backup/portability export. | P1 |
| `INT-18.1-01` | Versioned REST API + OpenAPI docs | `MISSING` | — | — | — | None | Browser-to-Supabase direct queries only. | P2 |
| `INT-18.1-02` | Scoped API keys / OAuth apps | `MISSING` | — | — | — | None | Inbound keys missing (only outbound `extension_secrets`). | P2 |
| `INT-18.1-03` | Outbound webhooks (HMAC, retries, logs) | `MISSING` | — | — | — | None | Not implemented. | P2 |
| `INT-18.1-04` | Connector framework (Leadwise, Recap, etc.) | `NEEDS VERIFICATION` | `ExtensionsScreen`, `LeadwisePanel`, `RecapPanel` | `extensions` Edge Fn | `031_extensions.sql` | Hardcoded CHECK | Live Leadwise API untested; Recap link-only; `nexus-ai` broken (**BUG-15**). | P2 |
| `MTN-19.1-01` | `organisation_id` isolation on all tables/Storage | `MISSING` | — | — | `001`-`031` | None | Zero tenant columns in entire DB. | P0 |
| `MTN-19.1-02` | Per-org config/roles/policies/branding/workflows | `MISSING` | — | — | — | None | Not implemented. | P0 |
| `MTN-19.1-03` | Per-org plugin registry, quotas & subscriptions | `MISSING` | — | — | `031` hardcoded 2 rows | None | Needs data-driven `plugin_registry` + `org_plugins`. | P2 |
| `MTN-19.1-04` | Cross-tenant isolation automated tests | `MISSING` | — | — | — | None | No multi-tenant RLS tests exist. | P0 |
| `UIR-20.1-01` | Core navigation aligned with PRD | `PARTIAL` | `Sidebar.tsx` | `routeDirectory.ts` | — | Clean | Missing dedicated Expenses, Documents, Requests, Reports routes; `/availability` duplicates `/leave`. | P2 |
| `UIR-20.2-01` | Role-based dashboards | `PARTIAL` | `MyWorkScreen`, `CEOCommandCenterScreen`, `HROperationsScreen`, `InternWorkspaceScreen` | Multiple | — | **BUG-01/02** | Separate routes rather than adaptive dashboard; no Finance dashboard. | P2 |
| `UIR-20.3-01` | UX quality (errors, confirms, tables, a11y, mobile) | `PARTIAL` | All screens | — | — | **BUG-08** | Polished Kesar UI, responsive; fix silent errors, `window.confirm()`, pagination. | P1 |
| `NFR-22.1-01` | Reliability & zero silent failures | `BROKEN` | HRMS screens | `hrms2026Service.ts` | — | **BUG-08** | Swallows almost all Supabase errors. | P0 |
| `NFR-22.1-02` | Indexes & pagination | `PARTIAL` | — | Services fetch all rows | Basic indexes | No tenant idx | Add pagination + `(organisation_id, ...)` composite indexes. | P1 |
| `NFR-22.1-03` | Background jobs queue | `PARTIAL` | — | `019` overdue RPC | Optional `pg_cron` | Incomplete | No general queue for accruals/digests/webhooks/exports. | P1 |
| `NFR-22.1-04` | Error monitoring, backups & PITR | `MISSING` | `ErrorBoundary` only | — | — | None | No Sentry/telemetry or documented backup/PITR runbook. | P1 |
| `NFR-22.1-05` | Testing & CI gates (incl. DB/RLS/feature branches) | `PARTIAL` | — | 15 unit + 1 E2E | `.github/workflows/ci.yml` | **BUG-19** | CI skips feature branches, DB migrations & RLS tests. | P1 |
| `NFR-22.1-06` | Accessibility, privacy (DPDP/GDPR) & retention | `MISSING` | Good skip-link/ARIA basics | — | — | None | No consent records, retention jobs, or DSAR anonymisation. | P1 |


---

> **Implementation Update (`2026-12-19`, branch `feat/atlas-core-implementation`):** Phases 0–4 Core implementation completed (migrations `032`–`036`, Edge Functions `notifications-worker`, `api-v1`, `webhooks-dispatcher`, 36/36 real-PostgreSQL PGlite DB tests, 155/155 Vitest unit tests, `oxlint` 0 errors, `tsc -b && vite build` clean). See `ATLAS_CORE_IMPLEMENTATION_TRACKER.md`, `SECURITY_AND_RLS_REPORT.md`, `DEPLOYMENT_AND_ENV_GUIDE.md`, `DB_MIGRATION_AND_BACKUP_GUIDE.md`, and `PRODUCTION_READINESS_CHECKLIST.md` for exact verified vs. external-credential status.
