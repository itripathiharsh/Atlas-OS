// The activity log stores codes such as LEAVE_BALANCE_ADJUSTED. These turn one into words that follow a person's name.
import { changeText } from './taskLabels';

const REQUEST: Record<string, string> = {
  leave_request: 'a leave request',
  expense_claim: 'an expense',
  attendance_regularisation: 'an attendance correction',
  overtime_request: 'an overtime request',
};

const PLAIN: Record<string, string> = {
  PAYROLL_RUN_DISBURSED: 'marked a payroll run as paid',
  YEARLY_LEAVE_SET: 'changed the yearly leave days',
  LEAVE_BALANCE_ADJUSTED: 'changed a leave balance',
  WORK_WEEK_CHANGED: 'changed the working days',
  USER_APPROVED_AND_ASSIGNED: 'approved a new account',
  USER_ACCOUNT_UPDATED: 'changed an account',
  PROFILE_PRIVILEGE_CHANGED: 'changed what someone can access',
  HR_PROFILE_UPDATED: 'updated an employee record',
  SENSITIVE_PII_VIEWED: 'viewed private employee details',
  LEAVE_REQUESTED: 'asked for leave',
  TASK_ASSIGNEE_CHANGED: 'gave a task to someone else',
  TASK_STATUS_CHANGED: 'moved a task',
  SKILL_LEVEL_SET: 'set a skill level',
  ECHO_ADDON_ENABLED: 'turned on Atlas Echo',
  ECHO_ADDON_DISABLED: 'turned off Atlas Echo',
  ECHO_KEY_SAVED: 'saved an API key for Atlas Echo',
  ECHO_KEY_REMOVED: 'removed the API key of Atlas Echo',
  TASK_OWNER: 'gave a task to someone else',
  TASK_STATUS: 'moved a task',
  TASK_ADDED: 'added a task',
  TASK_CREATED: 'added a task',
  MEMBER_ADDED: 'added someone to a project',
  LMS_COURSE_ASSIGNED: 'assigned a course',
  LMS_COURSE_UNASSIGNED: 'took back an assigned course',
  LMS_CERT_SYNCED_TO_DOCS: 'saved a course certificate to documents',
  ONBOARDING_STARTED: 'started an onboarding',
  HR_ONBOARDING_STARTED: 'started an onboarding',
  ONBOARDING_COMPLETED: 'finished an onboarding',
  ONBOARDING_JOURNEY_CREATED: 'started an onboarding',
  ONBOARDING_DOC_SUBMITTED: 'handed in a joining document',
  ONBOARDING_DOCS_REQUESTED: 'asked for joining documents',
  ONBOARDING_HANDBOOK_ACKNOWLEDGED: 'confirmed reading the handbook',
  ONBOARDING_WELCOME_UPDATED: 'updated a welcome message',
  ONBOARDING_ASSET_ALLOCATED: 'gave out equipment',
  ONBOARDING_ASSET_RETURNED: 'took back equipment',
  OFFBOARDING_STARTED: 'started an exit',
  OFFBOARDING_COMPLETED: 'finished an exit',
  PROBATION_SCHEDULE_UPDATED: 'changed a probation period',
  PROBATION_DECISION_APPLIED: 'decided on a probation',
  HR_DOCUMENT_ACKNOWLEDGED: 'confirmed reading a document',
  HR_LEAVE_APPROVED: 'approved leave',
  LEAVE_APPROVED: 'approved leave',
  LEAVE_REJECTED: 'declined leave',
  LEAVE_CANCELLED: 'cancelled leave',
  EXPENSE_APPROVED: 'approved an expense',
  EXPENSE_REJECTED: 'declined an expense',
  PAYROLL_CALCULATED: 'worked out a payroll run',
  WORKSPACE_INITIALIZED: 'set up the workspace',
  PARTNER_CREATED: 'added a partner',
  PARTNER_UPDATED: 'updated a partner',
  PARTNER_STAGE_UPDATED: 'moved a partner to another stage',
  PARTNER_DELETED: 'deleted a partner',
  MEETING_SCHEDULED: 'planned a meeting',
  DECISION_PROPOSED: 'proposed a decision',
  DECISION_FORMALIZED: 'recorded a decision',
  ANNOUNCEMENT_PUBLISHED: 'posted an announcement',
};

const PROJECT_CHANGE = /^(TASK|MILESTONE|MEMBER)_(ADDED|STATUS|OWNER|EDITED|REMOVED)$/;

export function activityText(action?: string | null, entityType?: string | null, details?: { title?: string; person?: string; status?: string } | null): string {
  const code = String(action || '').toUpperCase();
  // Changes in a project carry the name of the task, milestone or person.
  if (PROJECT_CHANGE.test(code) && (code.startsWith('MEMBER') ? details?.person : details?.title)) return changeText({ action: code, details: details! });
  if (PLAIN[code]) return PLAIN[code];
  const request = REQUEST[String(entityType || '').toLowerCase()] ?? 'a request';
  if (code === 'WORKFLOW_STARTED') return `sent ${request}`;
  if (code === 'WORKFLOW_STEP_APPROVED' || code === 'WORKFLOW_APPROVED') return `approved ${request}`;
  if (code === 'WORKFLOW_REJECTED') return `declined ${request}`;
  const words = code.toLowerCase().split('_').filter(Boolean);
  const verb = words[words.length - 1] ?? '';
  // "task_created" reads as "created task".
  return words.length > 1 && /ed$/.test(verb) ? [verb, ...words.slice(0, -1)].join(' ') : words.join(' ');
}
