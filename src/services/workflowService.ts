/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type WorkflowEntityType =
  | 'leave_request'
  | 'attendance_regularisation'
  | 'expense_claim'
  | 'profile_change'
  | 'salary_revision'
  | 'employee_transfer'
  | 'document_approval'
  | 'payroll_run'
  | 'hr_request'
  | 'overtime_request';

export type ApproverType =
  | 'reporting_manager'
  | 'department_head'
  | 'role'
  | 'hr'
  | 'finance'
  | 'specific_user';

export interface WorkflowStepConfig {
  id?: string;
  workflow_id?: string;
  step_order: number;
  label: string;
  approver_type: ApproverType;
  approver_role_code?: string | null;
  approver_user_id?: string | null;
  sla_hours: number;
  escalate_to_role_code?: string | null;
  require_comment_on_reject: boolean;
}

export interface WorkflowDefinition {
  id: string;
  entity_type: WorkflowEntityType;
  name: string;
  description?: string | null;
  conditions: Record<string, any>;
  priority: number;
  is_default: boolean;
  active: boolean;
  steps?: WorkflowStepConfig[];
}

export interface WorkflowDelegation {
  id: string;
  delegator_id: string;
  delegate_id: string;
  entity_types: string[];
  starts_on: string;
  ends_on: string;
  reason?: string | null;
  active: boolean;
}

export interface WorkflowInstance {
  id: string;
  workflow_id: string;
  entity_type: WorkflowEntityType;
  entity_id: string;
  requester_id: string;
  current_step_order: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'escalated';
  payload: Record<string, any>;
  submitted_at: string;
  completed_at?: string | null;
  steps?: WorkflowStepAction[];
}

export interface WorkflowStepAction {
  id: string;
  instance_id: string;
  step_order: number;
  label: string;
  assigned_approver_id?: string | null;
  assigned_role_code?: string | null;
  delegated_from_id?: string | null;
  actor_id?: string | null;
  decision: 'pending' | 'approved' | 'rejected' | 'escalated' | 'skipped';
  comment?: string | null;
  due_at?: string | null;
  decided_at?: string | null;
}

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const workflowService = {
  async getDefinitions(): Promise<WorkflowDefinition[]> {
    ensureDb();
    const [{ data: defs, error: dErr }, { data: steps, error: sErr }] = await Promise.all([
      supabase.from('workflow_definitions').select('*').order('entity_type').order('priority'),
      supabase.from('workflow_steps_config').select('*').order('step_order'),
    ]);
    if (dErr) throw dErr;
    if (sErr) throw sErr;
    const byWf = new Map<string, WorkflowStepConfig[]>();
    for (const s of steps || []) {
      const list = byWf.get(s.workflow_id) || [];
      list.push(s as WorkflowStepConfig);
      byWf.set(s.workflow_id, list);
    }
    return (defs || []).map((d: any) => ({ ...d, steps: byWf.get(d.id) || [] }));
  },

  async saveDefinition(def: Partial<WorkflowDefinition> & { entity_type: WorkflowEntityType; name: string }, steps: WorkflowStepConfig[]): Promise<WorkflowDefinition> {
    ensureDb();
    let wfRow: any;
    const payload = {
      entity_type: def.entity_type,
      name: def.name,
      description: def.description ?? null,
      conditions: def.conditions ?? {},
      priority: def.priority ?? 100,
      is_default: def.is_default ?? false,
      active: def.active ?? true,
      updated_at: new Date().toISOString(),
    };
    if (def.id) {
      const { data, error } = await supabase.from('workflow_definitions').update(payload).eq('id', def.id).select('*').single();
      if (error) throw error;
      wfRow = data;
      const { error: delErr } = await supabase.from('workflow_steps_config').delete().eq('workflow_id', wfRow.id);
      if (delErr) throw delErr;
    } else {
      const { data, error } = await supabase.from('workflow_definitions').insert(payload).select('*').single();
      if (error) throw error;
      wfRow = data;
    }

    if (steps.length > 0) {
      const { error: insErr } = await supabase.from('workflow_steps_config').insert(
        steps.map((s, idx) => ({
          workflow_id: wfRow.id,
          step_order: idx + 1,
          label: s.label || `Step ${idx + 1}`,
          approver_type: s.approver_type,
          approver_role_code: s.approver_role_code ?? null,
          approver_user_id: s.approver_user_id ?? null,
          sla_hours: s.sla_hours || 48,
          escalate_to_role_code: s.escalate_to_role_code ?? null,
          require_comment_on_reject: s.require_comment_on_reject ?? true,
        }))
      );
      if (insErr) throw insErr;
    }
    return { ...wfRow, steps };
  },

  async getDelegations(): Promise<WorkflowDelegation[]> {
    ensureDb();
    const { data, error } = await supabase.from('workflow_delegations').select('*').order('starts_on', { ascending: false });
    if (error) throw error;
    return (data || []) as WorkflowDelegation[];
  },

  async createDelegation(payload: Omit<WorkflowDelegation, 'id'>): Promise<WorkflowDelegation> {
    ensureDb();
    const { data, error } = await supabase.from('workflow_delegations').insert(payload).select('*').single();
    if (error) throw error;
    return data as WorkflowDelegation;
  },

  async toggleDelegation(id: string, active: boolean): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('workflow_delegations').update({ active }).eq('id', id);
    if (error) throw error;
  },

  async startWorkflow(entityType: WorkflowEntityType, entityId: string, payload: Record<string, any> = {}): Promise<string> {
    ensureDb();
    const { data, error } = await supabase.rpc('start_workflow', {
      p_entity_type: entityType,
      p_entity_id: entityId,
      p_payload: payload,
    });
    if (error) throw error;
    return String(data);
  },

  async decideStep(instanceId: string, decision: 'approved' | 'rejected', comment?: string): Promise<string> {
    ensureDb();
    const { data, error } = await supabase.rpc('decide_workflow_step', {
      p_instance_id: instanceId,
      p_decision: decision,
      p_comment: comment ?? null,
    });
    if (error) throw error;
    return String(data);
  },

  async getInstances(): Promise<WorkflowInstance[]> {
    ensureDb();
    const [{ data: instances, error: iErr }, { data: actions, error: aErr }] = await Promise.all([
      supabase.from('workflow_instances').select('*').order('submitted_at', { ascending: false }).limit(200),
      supabase.from('workflow_step_actions').select('*').order('step_order'),
    ]);
    if (iErr) throw iErr;
    if (aErr) throw aErr;
    const map = new Map<string, WorkflowStepAction[]>();
    for (const a of actions || []) {
      const list = map.get(a.instance_id) || [];
      list.push(a as WorkflowStepAction);
      map.set(a.instance_id, list);
    }
    return (instances || []).map((i: any) => ({ ...i, steps: map.get(i.id) || [] }));
  },
};
