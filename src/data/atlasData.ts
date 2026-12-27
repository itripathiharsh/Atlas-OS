export interface Person {
  id: string;
  name: string;
  role: string;
  title?: string;
  phone?: string;
  workHours?: string;
  joinedDate?: string;
  department: string;
  team: string;
  email: string;
  timezone: string;
  location: string;
  localTime: string;
  status: 'available' | 'focus' | 'meeting' | 'away' | 'leave' | 'offline';
  statusText: string;
  avatar: string;
  bio: string;
  skills: string[];
  activeProjects: string[];
  authoredDocs: string[];
  decisionsOwned: string[];
  directReports?: string[];
  managerId?: string;
}

export interface TaskSubtask {
  id: string;
  text: string;
  completed: boolean;
  assigneeId?: string;
  assigneeName?: string;
  assigneeAvatar?: string;
  dueDate?: string;
  isOverdue?: boolean;
}

export interface TaskDependency {
  id: string;
  taskId: string;
  dependsOnTaskId: string;
  dependsOnTaskTitle: string;
  dependsOnTaskStatus: Task['status'];
  dependsOnTaskAssigneeName?: string;
  isResolved: boolean;
}

export interface Task {
  id: string;
  title: string;
  projectId: string;
  projectName: string;
  assigneeId: string;
  assigneeName: string;
  assigneeAvatar: string;
  priority: 'urgent' | 'high' | 'medium' | 'low';
  status: 'backlog' | 'todo' | 'in_progress' | 'blocked' | 'review' | 'completed';
  dueDate: string;
  tags: string[];
  description: string;
  checklist: TaskSubtask[];
  commentsCount: number;
  meetingId?: string;
  partnerId?: string;
  blockersCount?: number;
  isBlocked?: boolean;
}

export interface ProjectMilestone {
  id?: string;
  projectId?: string;
  title: string;
  description?: string;
  date: string;
  status: 'done' | 'active' | 'upcoming';
  completed?: boolean;
}

export interface Project {
  id: string;
  name: string;
  category: string;
  description: string;
  status: 'on_track' | 'at_risk' | 'delayed' | 'completed';
  progress: number;
  ownerId: string;
  ownerName: string;
  teamCount: number;
  deadline: string;
  milestones: ProjectMilestone[];
  connectedDecisions: string[];
  connectedDocs: string[];
  connectedMeetings: string[];
  overdueTasksCount?: number;
  blockersCount?: number;
  /** The day it was added to Atlas. */
  createdAt?: string;
}

export interface ProjectDoubt {
  id: string;
  projectId: string;
  taskId?: string;
  taskTitle?: string;
  askedById: string;
  askedByName: string;
  askedByAvatar?: string;
  question: string;
  answer?: string;
  answeredById?: string;
  answeredByName?: string;
  answeredAt?: string;
  status: 'open' | 'answered';
  createdAt: string;
}

export interface Decision {
  id: string;
  code: string;
  title: string;
  context: string;
  impact: string;
  status: 'formalized' | 'proposed' | 'review';
  date: string;
  authorId: string;
  authorName: string;
  projectId: string;
  projectName: string;
  meetingId: string;
}

export interface Meeting {
  id: string;
  title: string;
  date: string;
  time: string;
  duration: string;
  status: 'completed' | 'upcoming' | 'live';
  projectId?: string;
  projectName?: string;
  leadId: string;
  leadName: string;
  attendees: string[];
  agenda: string[];
  decisionsMade: string[];
  actionItemIds: string[];
  recordingUrl?: string;
  meetingLink?: string;
  summary: string;
  /** Canonical UTC start instant; falls back to undefined for legacy rows. */
  startsAt?: string;
  durationMinutes?: number | null;
  /** Honest Google-integration state: none | pending | synced | failed. */
  integrationStatus?: 'none' | 'pending' | 'synced' | 'failed';
}

export interface KnowledgeDoc {
  id: string;
  code: string;
  title: string;
  category: string;
  version: string;
  status: 'approved' | 'draft' | 'review';
  authorId: string;
  authorName: string;
  lastUpdated: string;
  projectId?: string;
  projectName?: string;
  tableOfContents: string[];
  content: string;
  relatedDocIds: string[];
}

export interface FileItem {
  id: string;
  name: string;
  type: 'pdf' | 'doc' | 'figma' | 'sheet' | 'code' | 'archive' | 'image';
  size: string;
  rawBytes?: number;
  fileType?: string;
  storagePath?: string;
  modified: string;
  ownerId?: string;
  ownerName: string;
  projectId?: string;
  projectName?: string;
  taskId?: string;
  meetingId?: string;
  partnerId?: string;
  folder: string;
  permissions: 'Internal' | 'Confidential' | 'Public';
}

export interface Announcement {
  id: string;
  title: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  date: string;
  priority: 'urgent' | 'high' | 'normal';
  category: string;
  content: string;
  reactions: { emoji: string; count: number; active: boolean }[];
  commentsCount: number;
  connectedProjectId?: string;
  connectedDocId?: string;
}

export interface PartnerRequirement {
  id: string;
  kind: 'requirement' | 'change';
  title: string;
  details: string;
  status: 'open' | 'agreed' | 'done' | 'dropped';
  dueDate: string | null;
  createdBy: string | null;
  createdByName: string;
  createdAt: string;
}

export interface PartnerComment {
  id: string;
  kind: 'comment' | 'stage';
  body: string;
  authorId: string | null;
  authorName: string;
  createdAt: string;
}

export interface Partner {
  id: string;
  name: string;
  tier: string | null;
  stage: 'Prospect' | 'Talking' | 'Proposal' | 'Negotiation' | 'Active' | 'Ended';
  /** Why it is over. Empty unless the stage is Ended. */
  endedReason: string;
  requirements: PartnerRequirement[];
  /** Newest first. Includes a line for every move to another stage. */
  comments: PartnerComment[];
  domain: string;
  website: string;
  partnershipPriority: string;
  professionalsCount: number | null;
  contactPerson: string;
  contactRole: string;
  contactEmail: string;
  ownerId: string;
  ownerName: string;
  scope: string;
  statusText: string;
  nextAction: string;
  nextActionDate: string;
  connectedProjectId?: string;
}

// Pure Empty Real Data Store
export const ATLAS_DATA = {
  currentUser: {
    id: '',
    name: '',
    role: '',
    department: '',
    avatar: '',
    email: '',
    status: 'available' as const,
    statusText: 'Available',
    timezone: 'UTC',
    localTime: ''
  },

  people: [] as Person[],
  tasks: [] as Task[],
  projects: [] as Project[],
  meetings: [] as Meeting[],
  decisions: [] as Decision[],
  knowledgeDocs: [] as KnowledgeDoc[],
  files: [] as FileItem[],
  announcements: [] as Announcement[],
  partners: [] as Partner[],

  insights: {
    activeProjectsCount: 0,
    projectsOnTrackPct: 0,
    sprintVelocityPct: 0,
    decisionsFormalizedCount: 0,
    avgMeetingHoursPerWeek: 0,
    sopFreshnessPct: 0,
    activeIntegrations: 0,
    departmentWorkload: [] as { name: string; load: number; capacity: string; lead: string }[]
  }
};

// --------------------------------------------------------------------------
// P0-3: Supabase is the single source of truth.
// ATLAS_DATA is retained ONLY for TypeScript interfaces above and an empty
// typed container for legacy imports. It no longer hydrates from
// localStorage `nexus_db_*` and never provides business data. All screens
// must read through services → Supabase. See docs/P0-3.
// --------------------------------------------------------------------------
