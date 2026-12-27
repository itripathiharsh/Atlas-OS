export type UserRole =
  | 'super_admin'
  | 'ceo'
  | 'admin'
  | 'hr'
  | 'manager'
  | 'team_lead'
  | 'employee'
  | 'intern'
  | 'guest';

export type UserStatus =
  | 'available'
  | 'focus'
  | 'meeting'
  | 'away'
  | 'leave'
  | 'offline';

export type EmployeeLifecycleStatus =
  | 'joined'
  | 'onboarding'
  | 'active'
  | 'on_leave'
  | 'offboarding'
  | 'exited';

export type ProjectStatus = 'on_track' | 'at_risk' | 'delayed' | 'completed';
export type TaskPriority = 'urgent' | 'high' | 'medium' | 'low';
export type TaskStatus = 'backlog' | 'todo' | 'in_progress' | 'blocked' | 'review' | 'completed';
export type MeetingStatus = 'upcoming' | 'live' | 'completed';
export type DecisionStatus = 'proposed' | 'review' | 'formalized';
export type DocStatus = 'draft' | 'review' | 'approved';
export type PartnerStage =
  | 'Prospect'
  | 'Talking'
  | 'Proposal'
  | 'Negotiation'
  | 'Active'
  | 'Ended';

export type AccountStatus = 'pending' | 'active' | 'rejected' | 'deactivated';

export interface NotificationPreferences {
  email_alerts: boolean;
  task_assigned: boolean;
  mention_alerts: boolean;
  daily_digest: boolean;
  desktop_push: boolean;
}

export interface ProfileRow {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  account_status: AccountStatus;
  lifecycle_status?: EmployeeLifecycleStatus;
  title?: string;
  phone?: string;
  work_hours?: string;
  joined_date?: string;
  notification_preferences?: NotificationPreferences;
  department_id?: string | null;
  team_id?: string | null;
  timezone: string;
  location: string;
  avatar_url?: string | null;
  status: UserStatus;
  status_text: string;
  bio?: string | null;
  skills: string[];
  manager_id?: string | null;
  /** Runs payroll and pays people. Comes from the finance role, not from the profile. */
  is_finance?: boolean;
  created_at: string;
  updated_at: string;
}

export interface DepartmentRow {
  id: string;
  name: string;
  description?: string | null;
  lead_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface TeamRow {
  id: string;
  department_id: string;
  name: string;
  lead_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectRow {
  id: string;
  name: string;
  category: string;
  description: string;
  status: ProjectStatus;
  progress: number;
  owner_id: string;
  deadline: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectMilestoneRow {
  id: string;
  project_id: string;
  title: string;
  date: string;
  status: 'upcoming' | 'active' | 'done';
  created_at: string;
}

export interface TaskRow {
  id: string;
  project_id: string;
  assignee_id?: string | null;
  title: string;
  description?: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  due_date: string | null;
  meeting_id?: string | null;
  partner_id?: string | null;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface TaskChecklistItemRow {
  id: string;
  task_id: string;
  text: string;
  completed: boolean;
  position: number;
  created_at: string;
}

export interface TaskCommentRow {
  id: string;
  task_id: string;
  author_id: string;
  content: string;
  created_at: string;
}

export interface ProjectDoubtRow {
  id: string;
  project_id: string;
  task_id?: string | null;
  asked_by: string;
  question: string;
  answer?: string | null;
  answered_by?: string | null;
  answered_at?: string | null;
  status: 'open' | 'answered';
  created_at: string;
  updated_at: string;
}

export type MeetingIntegrationStatus = 'none' | 'pending' | 'synced' | 'failed';

export interface MeetingRow {
  id: string;
  project_id?: string | null;
  lead_id: string;
  title: string;
  date: string;
  time: string;
  duration: string;
  status: MeetingStatus;
  recording_url?: string | null;
  meeting_link?: string | null;
  summary?: string | null;
  agenda: string[];
  /** Canonical start instant (UTC). Backfilled from date+time in migration 013. */
  starts_at?: string | null;
  duration_minutes?: number | null;
  google_calendar_event_id?: string | null;
  google_meet_conference_id?: string | null;
  integration_status?: MeetingIntegrationStatus;
  last_synced_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface DecisionRow {
  id: string;
  code: string;
  meeting_id?: string | null;
  project_id?: string | null;
  author_id: string;
  title: string;
  context: string;
  impact: string;
  status: DecisionStatus;
  formalized_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeCategoryRow {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  created_at: string;
}

export interface KnowledgeDocRow {
  id: string;
  category_id?: string | null;
  project_id?: string | null;
  author_id: string;
  code: string;
  title: string;
  version: string;
  status: DocStatus;
  content: string;
  table_of_contents: string[];
  created_at: string;
  updated_at: string;
}

export interface FileItemRow {
  id: string;
  name: string;
  storage_path: string;
  file_type: string;
  size_bytes: number;
  owner_id: string;
  project_id?: string | null;
  meeting_id?: string | null;
  partner_id?: string | null;
  folder: string;
  permissions: 'Internal' | 'Confidential' | 'Public';
  created_at: string;
  updated_at: string;
}

export interface AnnouncementRow {
  id: string;
  author_id: string;
  title: string;
  content: string;
  category: string;
  priority: 'normal' | 'high' | 'urgent';
  project_id?: string | null;
  doc_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PartnerRow {
  id: string;
  name: string;
  tier: string;
  stage: PartnerStage;
  owner_id: string;
  scope: string;
  status_text?: string | null;
  next_action?: string | null;
  next_action_date?: string | null;
  project_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PartnerContactRow {
  id: string;
  partner_id: string;
  name: string;
  role: string;
  email: string;
  phone?: string | null;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  user_id: string;
  title: string;
  subtitle?: string | null;
  link_url?: string | null;
  type: string;
  is_read: boolean;
  created_at: string;
}

export interface AuditLogRow {
  id: string;
  actor_id?: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  details?: Record<string, any> | null;
  ip_address?: string | null;
  created_at: string;
}

export interface ChannelRow {
  id: string;
  name: string;
  description: string;
  category: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MessageRow {
  id: string;
  channel_id: string;
  author_id: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export type CalendarEventType = 'deadline' | 'personal' | 'company';
export type LeaveType = 'annual' | 'sick' | 'casual' | 'unpaid' | 'comp_off' | 'maternity' | 'paternity' | 'bereavement';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface CalendarEventRow {
  id: string;
  title: string;
  description?: string | null;
  event_type: CalendarEventType;
  start_date: string;
  end_date?: string | null;
  owner_id: string;
  project_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeaveRequestRow {
  id: string;
  user_id: string;
  /** Working days, counted by the database. */
  working_days_count?: number | null;
  leave_type: LeaveType;
  reason: string;
  start_date: string;
  end_date: string;
  total_days: number;
  status: LeaveStatus;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  review_comment?: string | null;
  created_at: string;
  updated_at: string;
}

export interface HolidayRow {
  id: string;
  name: string;
  holiday_date: string;
  description?: string | null;
  region?: string | null;
  created_at: string;
}

export type HROnboardingStatus = 'upcoming' | 'in_progress' | 'completed';
export type HROffboardingStatus = 'upcoming' | 'in_progress' | 'completed';

export interface HROnboardingRow {
  id: string;
  user_id: string;
  start_date: string;
  status: HROnboardingStatus;
  notes?: string | null;
  completed_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface HROnboardingItemRow {
  id: string;
  onboarding_id: string;
  title: string;
  completed: boolean;
  completed_at?: string | null;
  completed_by?: string | null;
  created_at: string;
}

export interface HROffboardingRow {
  id: string;
  user_id: string;
  last_working_date: string;
  status: HROffboardingStatus;
  reason?: string | null;
  notes?: string | null;
  completed_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface HROffboardingItemRow {
  id: string;
  offboarding_id: string;
  title: string;
  completed: boolean;
  completed_at?: string | null;
  completed_by?: string | null;
  created_at: string;
}

