/**
 * ==========================================================================
 * persistentStore — DEPRECATED (P0-3)
 * ==========================================================================
 * Supabase is the single authoritative datastore.
 * This module is retained only to avoid breaking legacy imports.
 * It no longer reads or writes business data to localStorage `nexus_db_*`.
 * All production reads/writes must go through `src/services/*` → Supabase.
 * UI-only preferences (sidebar collapsed, theme) are handled separately and
 * are not stored here.
 */

import { Task, Project, Meeting, Decision, KnowledgeDoc, Partner, Announcement } from './atlasData';

function warnDeprecated(caller: string): void {
  if (typeof console !== 'undefined') {
    console.warn(`[persistentStore] ${caller} is deprecated — use Supabase services instead. No localStorage business data will be read or written (P0-3).`);
  }
}

export const persistentStore = {
  // ---- Tasks (deprecated) ----
  getTasks(): Task[] {
    warnDeprecated('getTasks');
    return [];
  },
  async createTask(taskInput: Partial<Task>): Promise<Task> {
    warnDeprecated('createTask');
    throw new Error('persistentStore.createTask is disabled — use tasksService.createTask → Supabase (P0-3).');
  },
  async updateTaskStatus(): Promise<void> {
    warnDeprecated('updateTaskStatus');
    throw new Error('Use tasksService.updateTaskStatus');
  },
  async toggleChecklist(): Promise<void> {
    warnDeprecated('toggleChecklist');
    throw new Error('Use tasksService.toggleChecklist');
  },
  async addTaskComment(): Promise<void> {
    warnDeprecated('addTaskComment');
    throw new Error('Use tasksService.addTaskComment');
  },

  // ---- Projects (deprecated) ----
  getProjects(): Project[] {
    warnDeprecated('getProjects');
    return [];
  },
  async createProject(): Promise<Project> {
    warnDeprecated('createProject');
    throw new Error('Use projectsService.createProject');
  },

  // ---- Meetings (deprecated) ----
  getMeetings(): Meeting[] {
    warnDeprecated('getMeetings');
    return [];
  },
  async createMeeting(): Promise<Meeting> {
    warnDeprecated('createMeeting');
    throw new Error('Use meetingsService.createMeeting');
  },

  // ---- Decisions (deprecated) ----
  getDecisions(): Decision[] {
    warnDeprecated('getDecisions');
    return [];
  },
  async formalizeDecision(): Promise<Decision> {
    warnDeprecated('formalizeDecision');
    throw new Error('Use meetingsService.formalizeDecision');
  },

  // ---- Knowledge (deprecated) ----
  getKnowledgeDocs(): KnowledgeDoc[] {
    warnDeprecated('getKnowledgeDocs');
    return [];
  },

  // ---- Partners (deprecated) ----
  getPartners(): Partner[] {
    warnDeprecated('getPartners');
    return [];
  },
  async createPartner(): Promise<Partner> {
    warnDeprecated('createPartner');
    throw new Error('Use partnershipsService.createPartner');
  },

  // ---- Announcements (deprecated) ----
  getAnnouncements(): Announcement[] {
    warnDeprecated('getAnnouncements');
    return [];
  },
  async publishAnnouncement(): Promise<Announcement> {
    warnDeprecated('publishAnnouncement');
    throw new Error('Use announcementsService.publishAnnouncement');
  },

  // ---- Audit / Notifications (deprecated — use services) ----
  getAuditLogs(): { id: string; action: string; actor: string; target: string; timestamp: string }[] {
    warnDeprecated('getAuditLogs');
    return [];
  },
  logAudit(): void {
    warnDeprecated('logAudit');
  },
  getNotifications(): { id: string; title: string; subtitle: string; time: string; path: string; unread: boolean; type: string }[] {
    warnDeprecated('getNotifications');
    return [];
  },
  markNotificationRead(): void { warnDeprecated('markNotificationRead'); },
  markAllNotificationsRead(): void { warnDeprecated('markAllNotificationsRead'); },
  addNotification(): void { warnDeprecated('addNotification'); },
  async updatePartnerStage(): Promise<void> { warnDeprecated('updatePartnerStage'); },

  // ---- Availability (deprecated — use profiles.status) ----
  // Retained as no-op to avoid breaking legacy callers; real availability
  // is `profiles.status/status_text` via `usersService` / `authService`.
  updateUserStatus(): void { warnDeprecated('updateUserStatus — use usersService / profiles'); },
  getUserStatus(): { status: string; statusText: string } {
    warnDeprecated('getUserStatus');
    return { status: 'available', statusText: 'Available' };
  },
};
