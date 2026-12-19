-- ==============================================================================
-- 030_hrms_core_suite.sql
-- Core HRMS tables used by the Attendance, Payroll, Performance and Talent screens
-- (src/services/hrms2026Service.ts). Previously these tables only existed in the
-- local mock backend, so every HRMS screen silently rendered empty against a real
-- Supabase project. Indian payroll conventions: INR, PF/PT/TDS deductions.
-- ==============================================================================

BEGIN;

-- ---------------------------------------------------------------- Attendance
CREATE TABLE IF NOT EXISTS public.attendance_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  clock_in VARCHAR(5) NOT NULL,
  clock_out VARCHAR(5),
  work_mode VARCHAR(10) NOT NULL DEFAULT 'office' CHECK (work_mode IN ('remote', 'office', 'focus')),
  hours_worked NUMERIC(4,1) NOT NULL DEFAULT 0,
  status VARCHAR(12) NOT NULL DEFAULT 'clocked_in' CHECK (status IN ('clocked_in', 'completed')),
  location TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, work_date)
);

-- ---------------------------------------------------------------- Leave ledger
CREATE TABLE IF NOT EXISTS public.leave_balances (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  leave_type VARCHAR(12) NOT NULL CHECK (leave_type IN ('annual', 'sick', 'casual', 'unpaid')),
  total_days NUMERIC(4,1) NOT NULL DEFAULT 0,
  used_days NUMERIC(4,1) NOT NULL DEFAULT 0,
  pending_days NUMERIC(4,1) NOT NULL DEFAULT 0,
  UNIQUE (user_id, leave_type)
);

-- ---------------------------------------------------------------- Payroll (INR)
CREATE TABLE IF NOT EXISTS public.payroll_runs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  period TEXT NOT NULL UNIQUE,
  pay_date DATE NOT NULL,
  employees_count INT NOT NULL DEFAULT 0,
  gross_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  net_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'ready_for_approval', 'disbursed')),
  approved_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.payslips (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period TEXT NOT NULL,
  pay_date DATE NOT NULL,
  base_salary NUMERIC(12,2) NOT NULL DEFAULT 0,   -- Basic + HRA
  bonus NUMERIC(12,2) NOT NULL DEFAULT 0,
  allowances NUMERIC(12,2) NOT NULL DEFAULT 0,    -- Special / LTA / internet
  tax_deduction NUMERIC(12,2) NOT NULL DEFAULT 0, -- TDS
  benefits_deduction NUMERIC(12,2) NOT NULL DEFAULT 0, -- EPF (12%) + Professional Tax
  net_pay NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  status VARCHAR(10) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'paid')),
  bank_last4 CHAR(4),
  UNIQUE (user_id, period)
);

-- ---------------------------------------------------------------- Performance
CREATE TABLE IF NOT EXISTS public.performance_goals (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  cycle TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'Individual',
  progress INT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  status VARCHAR(10) NOT NULL DEFAULT 'on_track' CHECK (status IN ('on_track', 'at_risk', 'completed')),
  key_results TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.performance_reviews (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  employee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  cycle TEXT NOT NULL,
  self_status TEXT NOT NULL DEFAULT 'pending',
  manager_status TEXT NOT NULL DEFAULT 'scheduled',
  rating TEXT,
  due_date DATE
);

CREATE TABLE IF NOT EXISTS public.kudos (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  from_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  to_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  badge TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (from_id <> to_id)
);

-- ---------------------------------------------------------------- Talent & assets
CREATE TABLE IF NOT EXISTS public.job_openings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  department TEXT NOT NULL,
  location TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'Full-time',
  applicants_count INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  hiring_manager TEXT
);

CREATE TABLE IF NOT EXISTS public.candidates (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role_title TEXT NOT NULL,
  job_id UUID REFERENCES public.job_openings(id) ON DELETE SET NULL,
  stage VARCHAR(12) NOT NULL DEFAULT 'applied' CHECK (stage IN ('applied', 'screening', 'technical', 'offer', 'hired')),
  score INT NOT NULL DEFAULT 0,
  experience TEXT,
  applied_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS public.expense_claims (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  submitted_at DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  receipt_ref TEXT
);

CREATE TABLE IF NOT EXISTS public.it_assets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tag TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  serial TEXT,
  status VARCHAR(12) NOT NULL DEFAULT 'in_stock' CHECK (status IN ('assigned', 'in_stock', 'maintenance')),
  warranty_end DATE
);

CREATE TABLE IF NOT EXISTS public.hr_documents (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  updated_at DATE NOT NULL DEFAULT CURRENT_DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending_signature' CHECK (status IN ('acknowledged', 'pending_signature')),
  mandatory BOOLEAN NOT NULL DEFAULT FALSE
);

-- ---------------------------------------------------------------- RLS
ALTER TABLE public.attendance_logs     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_balances      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_runs        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payslips            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_goals   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kudos               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_openings        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidates          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_claims      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.it_assets           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_documents        ENABLE ROW LEVEL SECURITY;

-- Attendance: everyone active can see presence; only owner writes their own row; HR can correct.
CREATE POLICY attendance_read ON public.attendance_logs FOR SELECT USING (public.is_active_user());
CREATE POLICY attendance_own_insert ON public.attendance_logs FOR INSERT WITH CHECK (user_id = auth.uid() AND public.is_active_user());
CREATE POLICY attendance_own_update ON public.attendance_logs FOR UPDATE USING (user_id = auth.uid() OR public.is_hr());

-- Leave balances: own + HR.
CREATE POLICY leave_bal_read ON public.leave_balances FOR SELECT USING (user_id = auth.uid() OR public.is_hr());
CREATE POLICY leave_bal_hr_write ON public.leave_balances FOR ALL USING (public.is_hr()) WITH CHECK (public.is_hr());

-- Payroll: runs are HR/admin only; payslips are strictly own or HR.
CREATE POLICY payroll_runs_hr ON public.payroll_runs FOR ALL USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY payslips_read ON public.payslips FOR SELECT USING (user_id = auth.uid() OR public.is_hr());
CREATE POLICY payslips_hr_write ON public.payslips FOR ALL USING (public.is_hr()) WITH CHECK (public.is_hr());

-- Performance: goals are transparent org-wide; owner or managers edit.
CREATE POLICY goals_read ON public.performance_goals FOR SELECT USING (public.is_active_user());
CREATE POLICY goals_insert ON public.performance_goals FOR INSERT WITH CHECK (owner_id = auth.uid() OR public.is_manager_or_above());
CREATE POLICY goals_update ON public.performance_goals FOR UPDATE USING (owner_id = auth.uid() OR public.is_manager_or_above());
CREATE POLICY reviews_read ON public.performance_reviews FOR SELECT USING (employee_id = auth.uid() OR reviewer_id = auth.uid() OR public.is_hr());
CREATE POLICY reviews_hr_write ON public.performance_reviews FOR ALL USING (public.is_hr() OR reviewer_id = auth.uid()) WITH CHECK (public.is_hr() OR reviewer_id = auth.uid());
CREATE POLICY kudos_read ON public.kudos FOR SELECT USING (public.is_active_user());
CREATE POLICY kudos_insert ON public.kudos FOR INSERT WITH CHECK (from_id = auth.uid() AND public.is_active_user());

-- Talent: openings visible to all; candidates are HR + managers.
CREATE POLICY jobs_read ON public.job_openings FOR SELECT USING (public.is_active_user());
CREATE POLICY jobs_write ON public.job_openings FOR ALL USING (public.is_hr()) WITH CHECK (public.is_hr());
CREATE POLICY candidates_read ON public.candidates FOR SELECT USING (public.is_hr() OR public.is_manager_or_above());
CREATE POLICY candidates_write ON public.candidates FOR ALL USING (public.is_hr() OR public.is_manager_or_above()) WITH CHECK (public.is_hr() OR public.is_manager_or_above());

-- Expenses: own claims + approvers.
CREATE POLICY expenses_read ON public.expense_claims FOR SELECT USING (user_id = auth.uid() OR public.is_manager_or_above() OR public.is_hr());
CREATE POLICY expenses_insert ON public.expense_claims FOR INSERT WITH CHECK (user_id = auth.uid() AND status = 'pending');
CREATE POLICY expenses_decide ON public.expense_claims FOR UPDATE USING (public.is_manager_or_above() OR public.is_hr());

-- Assets: everyone sees inventory; HR/admin assign.
CREATE POLICY assets_read ON public.it_assets FOR SELECT USING (public.is_active_user());
CREATE POLICY assets_write ON public.it_assets FOR ALL USING (public.is_hr()) WITH CHECK (public.is_hr());

-- HR documents: strictly own + HR.
CREATE POLICY hrdocs_read ON public.hr_documents FOR SELECT USING (user_id = auth.uid() OR public.is_hr());
CREATE POLICY hrdocs_ack ON public.hr_documents FOR UPDATE USING (user_id = auth.uid() OR public.is_hr());
CREATE POLICY hrdocs_hr_write ON public.hr_documents FOR INSERT WITH CHECK (public.is_hr());

-- Realtime for live attendance board
ALTER PUBLICATION supabase_realtime ADD TABLE public.attendance_logs;

COMMIT;
