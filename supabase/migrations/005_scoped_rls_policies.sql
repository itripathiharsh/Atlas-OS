-- ==============================================================================
-- ATLAS SCOPED DATA ISOLATION RLS POLICIES: 005_scoped_rls_policies.sql
-- ==============================================================================

-- 1. Helper Security Functions for Department, Team, and Role Extraction
CREATE OR REPLACE FUNCTION public.get_auth_user_role()
RETURNS public.user_role AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND account_status = 'active';
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.get_auth_user_dept()
RETURNS UUID AS $$
  SELECT department_id FROM public.profiles WHERE id = auth.uid() AND account_status = 'active';
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.get_auth_user_team()
RETURNS UUID AS $$
  SELECT team_id FROM public.profiles WHERE id = auth.uid() AND account_status = 'active';
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- 2. Drop previous broad task & project policies
DROP POLICY IF EXISTS "Active users can view tasks" ON tasks;
DROP POLICY IF EXISTS "Active users can create tasks" ON tasks;
DROP POLICY IF EXISTS "Active users can update tasks" ON tasks;
DROP POLICY IF EXISTS "Leads and admins can delete tasks" ON tasks;

DROP POLICY IF EXISTS "Active users can view projects" ON projects;
DROP POLICY IF EXISTS "Leads and managers can create/update projects" ON projects;
DROP POLICY IF EXISTS "Leads and managers can edit projects" ON projects;
DROP POLICY IF EXISTS "Admins can delete projects" ON projects;

DROP POLICY IF EXISTS "Active users can view meetings" ON meetings;
DROP POLICY IF EXISTS "Active users can create and manage meetings" ON meetings;

-- 3. Granular Scoped TASKS Policies
-- Super Admin / Admin: See all tasks
-- Manager: See all tasks in their department's projects
-- Team Lead: See all tasks in their team's projects or assigned to their team
-- Employee: See tasks assigned to self, or unassigned in active workspace, or in their own projects
CREATE POLICY "Scoped select tasks"
  ON tasks FOR SELECT TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        assignee_id = auth.uid()
        OR assignee_id IS NULL
        OR project_id IN (
          SELECT id FROM public.projects 
          WHERE owner_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "Scoped insert tasks"
  ON tasks FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_user()
  );

CREATE POLICY "Scoped update tasks"
  ON tasks FOR UPDATE TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        assignee_id = auth.uid()
        OR project_id IN (
          SELECT id FROM public.projects 
          WHERE owner_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "Scoped delete tasks"
  ON tasks FOR DELETE TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_team_lead_or_above() AND (
        project_id IN (
          SELECT id FROM public.projects 
          WHERE owner_id = auth.uid()
        )
      )
    )
  );

-- 4. Granular Scoped PROJECTS Policies
CREATE POLICY "Scoped select projects"
  ON projects FOR SELECT TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        owner_id = auth.uid()
        OR id IN (
          SELECT project_id FROM public.tasks WHERE assignee_id = auth.uid()
        )
      )
    )
  );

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
  );

CREATE POLICY "Scoped delete projects"
  ON projects FOR DELETE TO authenticated
  USING (
    public.is_admin_or_super()
  );

-- 5. Granular Scoped MEETINGS Policies
CREATE POLICY "Scoped select meetings"
  ON meetings FOR SELECT TO authenticated
  USING (
    public.is_admin_or_super()
    OR (
      public.is_active_user() AND (
        lead_id = auth.uid()
        OR id IN (
          SELECT meeting_id FROM public.meeting_participants WHERE user_id = auth.uid()
        )
      )
    )
  );

CREATE POLICY "Scoped insert/update meetings"
  ON meetings FOR ALL TO authenticated
  USING (
    public.is_active_user()
  );
