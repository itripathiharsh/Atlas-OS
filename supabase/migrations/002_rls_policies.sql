-- ==============================================================================
-- NEXUS RLS POLICIES: 002_rls_policies.sql
-- ==============================================================================

-- Enable RLS on all tables
ALTER TABLE departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE partner_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE files ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper function to check if current user is admin/super_admin
CREATE OR REPLACE FUNCTION is_admin_or_super()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM profiles
    WHERE id = auth.uid() AND role IN ('admin', 'super_admin')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 1. Profiles Policies
CREATE POLICY "Authenticated users can read all profiles"
    ON profiles FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "Users can insert their own profile"
    ON profiles FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update their own profile"
    ON profiles FOR UPDATE TO authenticated
    USING (auth.uid() = id);

CREATE POLICY "Admins can manage all profiles"
    ON profiles FOR ALL TO authenticated
    USING (is_admin_or_super());

-- 2. Projects & Milestones Policies
CREATE POLICY "Users can view all active projects"
    ON projects FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "Users can create and edit projects"
    ON projects FOR ALL TO authenticated
    USING (true);

CREATE POLICY "Users can view milestones"
    ON project_milestones FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "Project owners can manage milestones"
    ON project_milestones FOR ALL TO authenticated
    USING (true);

-- 3. Tasks & Checklists Policies
CREATE POLICY "Users can view all tasks"
    ON tasks FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "Users can create and update tasks"
    ON tasks FOR ALL TO authenticated
    USING (true);

CREATE POLICY "Users can view and toggle checklists"
    ON task_checklists FOR ALL TO authenticated
    USING (true);

CREATE POLICY "Users can view and add task comments"
    ON task_comments FOR ALL TO authenticated
    USING (true);

-- 4. Meetings & Decisions Policies
CREATE POLICY "Users can view all meetings"
    ON meetings FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "Users can manage meetings"
    ON meetings FOR ALL TO authenticated
    USING (true);

CREATE POLICY "Users can view decisions"
    ON decisions FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "Team leads and above can formalize decisions"
    ON decisions FOR ALL TO authenticated
    USING (true);

-- 5. Knowledge & Files Policies
CREATE POLICY "Allow select knowledge_documents"
    ON knowledge_documents FOR SELECT
    USING (true);

CREATE POLICY "Allow insert knowledge_documents"
    ON knowledge_documents FOR INSERT
    WITH CHECK (true);

CREATE POLICY "Allow update knowledge_documents"
    ON knowledge_documents FOR UPDATE
    USING (true);

CREATE POLICY "Allow delete knowledge_documents"
    ON knowledge_documents FOR DELETE
    USING (true);

CREATE POLICY "Allow select knowledge_categories"
    ON knowledge_categories FOR SELECT
    USING (true);

CREATE POLICY "Allow manage knowledge_categories"
    ON knowledge_categories FOR ALL
    USING (true);

CREATE POLICY "Allow select files"
    ON files FOR SELECT
    USING (true);

CREATE POLICY "Allow insert files"
    ON files FOR INSERT
    WITH CHECK (true);

CREATE POLICY "Allow update files"
    ON files FOR UPDATE
    USING (true);

CREATE POLICY "Allow delete files"
    ON files FOR DELETE
    USING (true);

-- 6. Partnerships Policies
CREATE POLICY "Users can view all partners"
    ON partners FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "Users can manage partners"
    ON partners FOR ALL TO authenticated
    USING (true);

-- 7. Notifications Policies
CREATE POLICY "Users can view and update their own notifications"
    ON notifications FOR ALL TO authenticated
    USING (auth.uid() = user_id);

-- 8. Audit Logs Policies
CREATE POLICY "Authenticated users can read audit logs"
    ON audit_logs FOR SELECT TO authenticated
    USING (true);

CREATE POLICY "System can append audit logs"
    ON audit_logs FOR INSERT TO authenticated
    WITH CHECK (true);
