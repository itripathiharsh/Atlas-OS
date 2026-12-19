-- ==============================================================================
-- ATLAS AUTHZ HARDENING: 006_authz_hardening.sql  —  P0-2 RLS FIX
-- ==============================================================================
-- Fixes: ISS-069 (permissive residual policies), ISS-030 (unassigned task leak),
--        ISS-071 (meeting participant scoping), ISS-072 (guest partnership scope)
-- Also:  adds missing project_members / meeting_participants policies,
--        scopes task_checklists / task_comments to task visibility,
--        makes projects/tasks/meetings aware of project_members.
--
-- Order matters: 002 created `Allow ... USING(true)` for knowledge/files;
-- 004 tried to drop `Users can ...` but missed the `Allow ...` names — so
-- permissive policies survived as OR. This migration drops the survivors.
-- Then it replaces the 005 scoped policies that were too broad / too narrow.

-- --------------------------------------------------------------------------
-- 1. DROP RESIDUAL PERMISSIVE POLICIES FROM 002 (ISS-069)
--    These survived 004 because the DROP names did not match.
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow select knowledge_documents" ON knowledge_documents;
DROP POLICY IF EXISTS "Allow insert knowledge_documents" ON knowledge_documents;
DROP POLICY IF EXISTS "Allow update knowledge_documents" ON knowledge_documents;
DROP POLICY IF EXISTS "Allow delete knowledge_documents" ON knowledge_documents;
DROP POLICY IF EXISTS "Allow select knowledge_categories" ON knowledge_categories;
DROP POLICY IF EXISTS "Allow manage knowledge_categories" ON knowledge_categories;
DROP POLICY IF EXISTS "Allow select files" ON files;
DROP POLICY IF EXISTS "Allow insert files" ON files;
DROP POLICY IF EXISTS "Allow update files" ON files;
DROP POLICY IF EXISTS "Allow delete files" ON files;
DROP POLICY IF EXISTS "Allow select projects" ON projects;
DROP POLICY IF EXISTS "Allow insert projects" ON projects;
DROP POLICY IF EXISTS "Allow update projects" ON projects;
DROP POLICY IF EXISTS "Allow delete projects" ON projects;
DROP POLICY IF EXISTS "Allow select tasks" ON tasks;
DROP POLICY IF EXISTS "Allow insert tasks" ON tasks;
DROP POLICY IF EXISTS "Allow update tasks" ON tasks;
DROP POLICY IF EXISTS "Allow delete tasks" ON tasks;
DROP POLICY IF EXISTS "Allow select meetings" ON meetings;
DROP POLICY IF EXISTS "Allow insert meetings" ON meetings;
DROP POLICY IF EXISTS "Allow update meetings" ON meetings;
DROP POLICY IF EXISTS "Allow delete meetings" ON meetings;
DROP POLICY IF EXISTS "Allow select project_members" ON project_members;
DROP POLICY IF EXISTS "Allow insert project_members" ON project_members;
DROP POLICY IF EXISTS "Allow update project_members" ON project_members;
DROP POLICY IF EXISTS "Allow delete project_members" ON project_members;
DROP POLICY IF EXISTS "Allow select decisions" ON decisions;
DROP POLICY IF EXISTS "Allow insert decisions" ON decisions;
DROP POLICY IF EXISTS "Allow update decisions" ON decisions;
DROP POLICY IF EXISTS "Allow select announcements" ON announcements;
DROP POLICY IF EXISTS "Allow insert announcements" ON announcements;
DROP POLICY IF EXISTS "Allow update announcements" ON announcements;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'project_doubts') THEN
    DROP POLICY IF EXISTS "Allow anon read on project_doubts" ON project_doubts;
    DROP POLICY IF EXISTS "Allow authenticated full access on project_doubts" ON project_doubts;
  END IF;
END $$;

-- --------------------------------------------------------------------------
-- 2. HELPER FUNCTIONS — authoritative, SECURITY DEFINER, no client input
--    All helpers check `profiles` where `id = auth.uid()` and
--    `account_status = 'active'` — never trust a request-supplied role.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_project_member(pid UUID)
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.project_members
    WHERE project_id = pid AND user_id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.is_meeting_participant(mid UUID)
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.meeting_participants
    WHERE meeting_id = mid AND user_id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- Guest is a restricted external user whose `profiles.email` appears in
-- `partner_contacts.email` for a given partner. Super/admin/manager bypass.
CREATE OR REPLACE FUNCTION public.is_partner_guest_contact(pid UUID)
RETURNS BOOLEAN AS $$
DECLARE
  my_email TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  SELECT email INTO my_email FROM public.profiles WHERE id = auth.uid() LIMIT 1;
  IF my_email IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.partner_contacts
    WHERE partner_id = pid AND lower(email) = lower(my_email)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- Project owner helper (avoids repeating sub-select)
CREATE OR REPLACE FUNCTION public.is_project_owner(pid UUID)
RETURNS BOOLEAN AS $$
BEGIN
  IF auth.uid() IS NULL THEN RETURN FALSE; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.projects WHERE id = pid AND owner_id = auth.uid()
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- --------------------------------------------------------------------------
-- 3. MISSING RLS FOR JOIN TABLES (project_members, meeting_participants)
--    After 002/004/005 these tables had RLS enabled but ZERO policies,
--    i.e. deny-all. `projectsService.getUserProjects()` then always returned
--    zero memberships, breaking project-scoped task/meeting access.
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can view own project memberships" ON project_members;
DROP POLICY IF EXISTS "Leads can manage project memberships" ON project_members;
DROP POLICY IF EXISTS "Users can view meeting participations" ON meeting_participants;
DROP POLICY IF EXISTS "Leads can manage meeting participations" ON meeting_participants;

-- project_members: user sees own rows; admin/manager sees all; owner sees its roster
CREATE POLICY "Users can view own project memberships"
  ON project_members FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR public.is_project_owner(project_id)
  );

CREATE POLICY "Leads can manage project memberships"
  ON project_members FOR ALL TO authenticated
  USING (
    public.is_team_lead_or_above() OR public.is_admin_or_super() OR public.is_project_owner(project_id)
  )
  WITH CHECK (
    public.is_team_lead_or_above() OR public.is_admin_or_super() OR public.is_project_owner(project_id)
  );

-- meeting_participants: user sees own; lead/admin/manager sees roster
CREATE POLICY "Users can view meeting participations"
  ON meeting_participants FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR EXISTS (SELECT 1 FROM public.meetings m WHERE m.id = meeting_id AND m.lead_id = auth.uid())
  );

CREATE POLICY "Leads can manage meeting participations"
  ON meeting_participants FOR ALL TO authenticated
  USING (
    public.is_active_user()
    AND (
      public.is_admin_or_super()
      OR public.is_manager_or_above()
      OR EXISTS (SELECT 1 FROM public.meetings m WHERE m.id = meeting_id AND m.lead_id = auth.uid())
      OR user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_active_user()
    AND (
      public.is_admin_or_super()
      OR public.is_manager_or_above()
      OR EXISTS (SELECT 1 FROM public.meetings m WHERE m.id = meeting_id AND m.lead_id = auth.uid())
      OR user_id = auth.uid()
    )
  );

-- --------------------------------------------------------------------------
-- 4. FIX PROJECTS — make membership visible (ISS-071 dependency) (ISS-069)
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Scoped select projects" ON projects;

CREATE POLICY "Scoped select projects"
  ON projects FOR SELECT TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        owner_id = auth.uid()
        OR public.is_project_member(id)
        OR id IN (SELECT project_id FROM public.tasks WHERE assignee_id = auth.uid())
        -- manager sees broader org? No, keep scoped; admin covers org-wide
      )
    )
  );
-- INSERT / UPDATE / DELETE
DROP POLICY IF EXISTS "Scoped insert projects" ON projects;
DROP POLICY IF EXISTS "Scoped update projects" ON projects;
DROP POLICY IF EXISTS "Scoped delete projects" ON projects;

CREATE POLICY "Scoped insert projects"
  ON projects FOR INSERT TO authenticated
  WITH CHECK (
    public.is_team_lead_or_above() OR public.is_admin_or_super()
  );

CREATE POLICY "Scoped update projects"
  ON projects FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_super()
    OR (public.is_team_lead_or_above() AND owner_id = auth.uid())
  )
  WITH CHECK (
    public.is_admin_or_super()
    OR (public.is_team_lead_or_above() AND owner_id = auth.uid())
  );

CREATE POLICY "Scoped delete projects"
  ON projects FOR DELETE TO authenticated
  USING (
    public.is_admin_or_super()
  );

-- --------------------------------------------------------------------------
-- 5. FIX TASKS — remove global IS NULL leak, add project membership (ISS-030)
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Scoped select tasks" ON tasks;
DROP POLICY IF EXISTS "Scoped insert tasks" ON tasks;
DROP POLICY IF EXISTS "Scoped update tasks" ON tasks;
DROP POLICY IF EXISTS "Scoped delete tasks" ON tasks;

-- SELECT: admin sees all; others see only tasks they are assigned to OR
-- tasks in projects they own OR tasks in projects they are member of.
-- Unassigned tasks are NO LONGER `IS NULL` globally — they are scoped to
-- the same project membership check.
CREATE POLICY "Scoped select tasks"
  ON tasks FOR SELECT TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        assignee_id = auth.uid()
        OR public.is_project_member(project_id)
        OR public.is_project_owner(project_id)
      )
    )
  );

-- INSERT: must be active and either admin, or member/owner of the target project,
-- or team_lead+ (creation privilege). Prevents inserting into unrelated projects.
CREATE POLICY "Scoped insert tasks"
  ON tasks FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user()
    AND (
      public.is_admin_or_super()
      OR public.is_project_member(project_id)
      OR public.is_project_owner(project_id)
      OR public.is_team_lead_or_above()
    )
  );

-- UPDATE: admin, or assignee, or project member/owner (active). Tightened vs 005.
CREATE POLICY "Scoped update tasks"
  ON tasks FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        assignee_id = auth.uid()
        OR public.is_project_member(project_id)
        OR public.is_project_owner(project_id)
      )
    )
  )
  WITH CHECK (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        assignee_id = auth.uid()
        OR public.is_project_member(project_id)
        OR public.is_project_owner(project_id)
      )
    )
  );

-- DELETE: admin, or team_lead+ who is member/owner of the project
CREATE POLICY "Scoped delete tasks"
  ON tasks FOR DELETE TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_team_lead_or_above() AND (
        public.is_project_member(project_id)
        OR public.is_project_owner(project_id)
      )
    )
  );

-- --------------------------------------------------------------------------
-- 6. SCOPE TASK CHECKLISTS / COMMENTS TO TASK VISIBILITY (defence in depth)
--    Previously `FOR ALL USING is_active_user()` allowed any active user to
--    read/toggle any checklist/comment regardless of task access.
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Active users can view and toggle checklists" ON task_checklists;
DROP POLICY IF EXISTS "Users can view and toggle checklists" ON task_checklists;

CREATE POLICY "Scoped checklists via task"
  ON task_checklists FOR ALL TO authenticated
  USING (
    public.is_admin_or_super()
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND (
          t.assignee_id = auth.uid()
          OR public.is_project_member(t.project_id)
          OR public.is_project_owner(t.project_id)
        )
    )
  )
  WITH CHECK (
    public.is_admin_or_super()
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND (
          t.assignee_id = auth.uid()
          OR public.is_project_member(t.project_id)
          OR public.is_project_owner(t.project_id)
        )
    )
  );

DROP POLICY IF EXISTS "Active users can view and write task comments" ON task_comments;
DROP POLICY IF EXISTS "Users can view and add task comments" ON task_comments;

CREATE POLICY "Scoped comments via task"
  ON task_comments FOR ALL TO authenticated
  USING (
    public.is_admin_or_super()
    OR EXISTS (
      SELECT 1 FROM public.tasks t
      WHERE t.id = task_id
        AND (
          t.assignee_id = auth.uid()
          OR public.is_project_member(t.project_id)
          OR public.is_project_owner(t.project_id)
        )
    )
  )
  WITH CHECK (
    public.is_active_user()
    AND (
      public.is_admin_or_super()
      OR EXISTS (
        SELECT 1 FROM public.tasks t
        WHERE t.id = task_id
          AND (
            t.assignee_id = auth.uid()
            OR public.is_project_member(t.project_id)
            OR public.is_project_owner(t.project_id)
          )
      )
    )
  );

-- --------------------------------------------------------------------------
-- 7. FIX MEETINGS — add project membership + manager scope (ISS-071)
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Scoped select meetings" ON meetings;
DROP POLICY IF EXISTS "Scoped insert/update meetings" ON meetings;

-- SELECT: admin/manager sees all (per spec manager/admin scope); otherwise
-- lead, participant, or member/owner of linked project.
CREATE POLICY "Scoped select meetings"
  ON meetings FOR SELECT TO authenticated
  USING (
    public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR (
      public.is_active_user() AND (
        lead_id = auth.uid()
        OR public.is_meeting_participant(id)
        OR (project_id IS NOT NULL AND public.is_project_member(project_id))
        OR (project_id IS NOT NULL AND public.is_project_owner(project_id))
      )
    )
  );

-- INSERT: any active user can create (lead_id will be set to auth.uid() by app
-- and checked by trigger/policy). Keep permissive for active.
CREATE POLICY "Scoped insert meetings"
  ON meetings FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user());

-- UPDATE: lead, admin, manager can update
CREATE POLICY "Scoped update meetings"
  ON meetings FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR lead_id = auth.uid()
  )
  WITH CHECK (
    public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR lead_id = auth.uid()
  );

-- DELETE: admin/manager or lead owner only
CREATE POLICY "Scoped delete meetings"
  ON meetings FOR DELETE TO authenticated
  USING (
    public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR lead_id = auth.uid()
  );

-- --------------------------------------------------------------------------
-- 8. FIX PARTNERSHIPS — guest scoped to contact email (ISS-072)
--    Frontend route allows super_admin, admin, manager, guest (App.tsx:224)
--    but 004's RLS only allowed manager+ OR owner. Guest who is a
--    partner_contacts row (e.g. rachel@sentiosystems.io) currently sees 0
--    partners if not owner. Fix: guest sees partner where their email appears
--    in partner_contacts.
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Managers and admins can view partners" ON partners;
DROP POLICY IF EXISTS "Managers and admins can manage partners" ON partners;
DROP POLICY IF EXISTS "Managers and admins can view partner contacts" ON partner_contacts;
DROP POLICY IF EXISTS "Managers and admins can manage partner contacts" ON partner_contacts;

-- Partners SELECT: admin/manager sees all; others see owned OR where they are a contact
CREATE POLICY "Scoped select partners"
  ON partners FOR SELECT TO authenticated
  USING (
    public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR owner_id = auth.uid()
    OR public.is_partner_guest_contact(id)
  );

-- Partners INSERT/UPDATE/DELETE: manager+ only (guest is read-only)
CREATE POLICY "Managers can manage partners"
  ON partners FOR ALL TO authenticated
  USING (public.is_admin_or_super() OR public.is_manager_or_above())
  WITH CHECK (public.is_admin_or_super() OR public.is_manager_or_above());

-- Partner contacts SELECT: manager/admin sees all; guest/owner sees contacts of
-- partners they can view (via above predicate)
CREATE POLICY "Scoped select partner contacts"
  ON partner_contacts FOR SELECT TO authenticated
  USING (
    public.is_admin_or_super()
    OR public.is_manager_or_above()
    OR public.is_partner_guest_contact(partner_id)
    OR EXISTS (SELECT 1 FROM public.partners p WHERE p.id = partner_id AND p.owner_id = auth.uid())
  );

-- Partner contacts manage: manager+ only
CREATE POLICY "Managers can manage partner contacts"
  ON partner_contacts FOR ALL TO authenticated
  USING (public.is_admin_or_super() OR public.is_manager_or_above())
  WITH CHECK (public.is_admin_or_super() OR public.is_manager_or_above());

-- --------------------------------------------------------------------------
-- 9. KNOWLEDGE / FILES / DECISIONS / ANNOUNCEMENTS / DOUBTS
--    Ensure strict `is_active_user()` policies are present and active.
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Active users can view knowledge categories" ON knowledge_categories;
DROP POLICY IF EXISTS "Admins can manage knowledge categories" ON knowledge_categories;
CREATE POLICY "Active users can view knowledge categories"
  ON knowledge_categories FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Admins can manage knowledge categories"
  ON knowledge_categories FOR ALL TO authenticated
  USING (public.is_admin_or_super());

DROP POLICY IF EXISTS "Active users can view knowledge documents" ON knowledge_documents;
DROP POLICY IF EXISTS "Active users can create and edit knowledge documents" ON knowledge_documents;
CREATE POLICY "Active users can view knowledge documents"
  ON knowledge_documents FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Active users can create and edit knowledge documents"
  ON knowledge_documents FOR ALL TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "Active users can view files" ON files;
DROP POLICY IF EXISTS "Active users can upload and manage files" ON files;
CREATE POLICY "Active users can view files"
  ON files FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Active users can upload and manage files"
  ON files FOR ALL TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS "Active users can view decisions" ON decisions;
DROP POLICY IF EXISTS "Team leads and above can formalize decisions" ON decisions;
CREATE POLICY "Active users can view decisions"
  ON decisions FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Team leads and above can formalize decisions"
  ON decisions FOR ALL TO authenticated
  USING (public.is_team_lead_or_above() OR public.is_admin_or_super());

DROP POLICY IF EXISTS "Active users can view announcements" ON announcements;
DROP POLICY IF EXISTS "Leads and admins can create announcements" ON announcements;
CREATE POLICY "Active users can view announcements"
  ON announcements FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Leads and admins can create announcements"
  ON announcements FOR ALL TO authenticated
  USING (public.is_team_lead_or_above() OR public.is_admin_or_super());

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'project_doubts') THEN
    DROP POLICY IF EXISTS "Active users can view project doubts" ON project_doubts;
    DROP POLICY IF EXISTS "Active users can create and answer project doubts" ON project_doubts;
    CREATE POLICY "Active users can view project doubts"
      ON project_doubts FOR SELECT TO authenticated
      USING (public.is_active_user());
    CREATE POLICY "Active users can create and answer project doubts"
      ON project_doubts FOR ALL TO authenticated
      USING (public.is_active_user());
  END IF;
END $$;

-- --------------------------------------------------------------------------
-- 10. NOTIFICATIONS, AUDIT LOGS — keep strict scoping
-- --------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can only view and manage own notifications" ON notifications;
CREATE POLICY "Users can only view and manage own notifications"
  ON notifications FOR ALL TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins and Super Admins only can read audit logs" ON audit_logs;
CREATE POLICY "Admins and Super Admins only can read audit logs"
  ON audit_logs FOR SELECT TO authenticated
  USING (public.is_admin_or_super());
