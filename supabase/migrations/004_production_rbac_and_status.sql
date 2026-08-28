-- ==============================================================================
-- ATLAS PRODUCTION RBAC & ONBOARDING SCHEMA MIGRATION: 004_production_rbac_and_status.sql
-- ==============================================================================

-- 1. Create account_status enum if not exists
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'account_status') THEN
    CREATE TYPE account_status AS ENUM ('pending', 'active', 'rejected', 'deactivated');
  END IF;
END $$;

-- 2. Add account_status column to profiles if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'profiles' AND column_name = 'account_status'
  ) THEN
    ALTER TABLE profiles ADD COLUMN account_status account_status NOT NULL DEFAULT 'pending';
  END IF;
END $$;

-- 3. Mark existing demo/admin users as 'active'
UPDATE profiles SET account_status = 'active' WHERE email LIKE '%@atlasorg.internal' OR email LIKE '%@sentiosystems.io';

-- 4. Helper Security Functions (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND account_status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_admin_or_super()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() 
      AND role IN ('admin', 'super_admin') 
      AND account_status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_manager_or_above()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() 
      AND role IN ('manager', 'admin', 'super_admin') 
      AND account_status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_team_lead_or_above()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() 
      AND role IN ('team_lead', 'manager', 'admin', 'super_admin') 
      AND account_status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 5. Update handle_new_user() trigger for strict onboarding
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  initial_role public.user_role := 'employee';
  initial_status public.account_status := 'pending';
BEGIN
  -- If official internal super-admin bootstrap
  IF NEW.email = 'alex.vance@atlasorg.internal' THEN
    initial_role := 'super_admin';
    initial_status := 'active';
  ELSIF NEW.email = 'marcus.brody@atlasorg.internal' THEN
    initial_role := 'admin';
    initial_status := 'active';
  END IF;

  INSERT INTO public.profiles (
    id, email, name, role, account_status, timezone, location, status, status_text
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    initial_role,
    initial_status,
    'UTC',
    'Remote',
    'available',
    'Available'
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      name = COALESCE(EXCLUDED.name, profiles.name);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 6. Granular Row Level Security Policies

-- Drop all previous loose policies
DROP POLICY IF EXISTS "Authenticated users can read all profiles" ON profiles;
DROP POLICY IF EXISTS "Users can insert their own profile" ON profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON profiles;
DROP POLICY IF EXISTS "Admins can manage all profiles" ON profiles;

DROP POLICY IF EXISTS "Users can view all active projects" ON projects;
DROP POLICY IF EXISTS "Users can create and edit projects" ON projects;
DROP POLICY IF EXISTS "Users can view milestones" ON project_milestones;
DROP POLICY IF EXISTS "Project owners can manage milestones" ON project_milestones;

DROP POLICY IF EXISTS "Users can view all tasks" ON tasks;
DROP POLICY IF EXISTS "Users can create and update tasks" ON tasks;
DROP POLICY IF EXISTS "Users can view and toggle checklists" ON task_checklists;
DROP POLICY IF EXISTS "Users can view and add task comments" ON task_comments;

DROP POLICY IF EXISTS "Users can view all meetings" ON meetings;
DROP POLICY IF EXISTS "Users can manage meetings" ON meetings;
DROP POLICY IF EXISTS "Users can view decisions" ON decisions;
DROP POLICY IF EXISTS "Team leads and above can formalize decisions" ON decisions;

DROP POLICY IF EXISTS "Users can read all knowledge documents" ON knowledge_documents;
DROP POLICY IF EXISTS "Users can author and edit knowledge documents" ON knowledge_documents;
DROP POLICY IF EXISTS "Users can view all files" ON files;
DROP POLICY IF EXISTS "Users can upload and manage files" ON files;

DROP POLICY IF EXISTS "Users can view all partners" ON partners;
DROP POLICY IF EXISTS "Users can manage partners" ON partners;

DROP POLICY IF EXISTS "Users can view and update their own notifications" ON notifications;
DROP POLICY IF EXISTS "Authenticated users can read audit logs" ON audit_logs;
DROP POLICY IF EXISTS "System can append audit logs" ON audit_logs;

-- --- PROFILES POLICIES ---
CREATE POLICY "Active users can view all profiles and pending can view self"
  ON profiles FOR SELECT TO authenticated
  USING (public.is_active_user() OR auth.uid() = id);

CREATE POLICY "Users can insert self profile"
  ON profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own basic profile"
  ON profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id OR public.is_admin_or_super())
  WITH CHECK (auth.uid() = id OR public.is_admin_or_super());

CREATE POLICY "Admins can manage any profile"
  ON profiles FOR ALL TO authenticated
  USING (public.is_admin_or_super());

-- --- DEPARTMENTS & TEAMS POLICIES ---
CREATE POLICY "Active users can view departments"
  ON departments FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Admins can manage departments"
  ON departments FOR ALL TO authenticated
  USING (public.is_admin_or_super());

CREATE POLICY "Active users can view teams"
  ON teams FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Admins can manage teams"
  ON teams FOR ALL TO authenticated
  USING (public.is_admin_or_super());

-- --- PROJECTS POLICIES ---
CREATE POLICY "Active users can view projects"
  ON projects FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Leads and managers can create/update projects"
  ON projects FOR INSERT TO authenticated
  WITH CHECK (public.is_team_lead_or_above() OR public.is_admin_or_super());

CREATE POLICY "Leads and managers can edit projects"
  ON projects FOR UPDATE TO authenticated
  USING (public.is_team_lead_or_above() OR public.is_admin_or_super());

CREATE POLICY "Admins can delete projects"
  ON projects FOR DELETE TO authenticated
  USING (public.is_admin_or_super());

-- --- PROJECT MILESTONES ---
CREATE POLICY "Active users can view project milestones"
  ON project_milestones FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Leads can manage milestones"
  ON project_milestones FOR ALL TO authenticated
  USING (public.is_team_lead_or_above() OR public.is_admin_or_super());

-- --- TASKS & CHECKLISTS ---
CREATE POLICY "Active users can view tasks"
  ON tasks FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Active users can create tasks"
  ON tasks FOR INSERT TO authenticated
  WITH CHECK (public.is_active_user());

CREATE POLICY "Active users can update tasks"
  ON tasks FOR UPDATE TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Leads and admins can delete tasks"
  ON tasks FOR DELETE TO authenticated
  USING (public.is_team_lead_or_above() OR public.is_admin_or_super());

CREATE POLICY "Active users can view and toggle checklists"
  ON task_checklists FOR ALL TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Active users can view and write task comments"
  ON task_comments FOR ALL TO authenticated
  USING (public.is_active_user());

-- --- MEETINGS & DECISIONS ---
CREATE POLICY "Active users can view meetings"
  ON meetings FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Active users can create and manage meetings"
  ON meetings FOR ALL TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Active users can view decisions"
  ON decisions FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Team leads and above can formalize decisions"
  ON decisions FOR ALL TO authenticated
  USING (public.is_team_lead_or_above() OR public.is_admin_or_super());

-- --- KNOWLEDGE POLICIES ---
CREATE POLICY "Active users can view knowledge categories"
  ON knowledge_categories FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Admins can manage knowledge categories"
  ON knowledge_categories FOR ALL TO authenticated
  USING (public.is_admin_or_super());

CREATE POLICY "Active users can view knowledge documents"
  ON knowledge_documents FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Active users can create and edit knowledge documents"
  ON knowledge_documents FOR ALL TO authenticated
  USING (public.is_active_user());

-- --- PARTNERSHIPS POLICIES (RESTRICTED CRM) ---
CREATE POLICY "Managers and admins can view partners"
  ON partners FOR SELECT TO authenticated
  USING (public.is_manager_or_above() OR owner_id = auth.uid());

CREATE POLICY "Managers and admins can manage partners"
  ON partners FOR ALL TO authenticated
  USING (public.is_manager_or_above());

CREATE POLICY "Managers and admins can view partner contacts"
  ON partner_contacts FOR SELECT TO authenticated
  USING (public.is_manager_or_above());

CREATE POLICY "Managers and admins can manage partner contacts"
  ON partner_contacts FOR ALL TO authenticated
  USING (public.is_manager_or_above());

-- --- FILES POLICIES ---
CREATE POLICY "Active users can view files"
  ON files FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Active users can upload and manage files"
  ON files FOR ALL TO authenticated
  USING (public.is_active_user());

-- --- ANNOUNCEMENTS POLICIES ---
CREATE POLICY "Active users can view announcements"
  ON announcements FOR SELECT TO authenticated
  USING (public.is_active_user());

CREATE POLICY "Leads and admins can create announcements"
  ON announcements FOR ALL TO authenticated
  USING (public.is_team_lead_or_above() OR public.is_admin_or_super());

-- --- NOTIFICATIONS POLICIES ---
CREATE POLICY "Users can only view and manage own notifications"
  ON notifications FOR ALL TO authenticated
  USING (auth.uid() = user_id);

-- --- AUDIT LOGS POLICIES (STRICT ADMIN ONLY) ---
CREATE POLICY "Admins and Super Admins only can read audit logs"
  ON audit_logs FOR SELECT TO authenticated
  USING (public.is_admin_or_super());

CREATE POLICY "Any authenticated user/system can insert audit log"
  ON audit_logs FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL);
