/* eslint-disable @typescript-eslint/no-explicit-any */
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export type FlowNodeType =
  | 'start'
  | 'end'
  | 'approval'
  | 'condition'
  | 'if_else'
  | 'notification'
  | 'task_assignment'
  | 'delay'
  | 'update_record'
  | 'webhook'
  | 'parallel'
  | 'merge'
  | 'escalation';

export interface FlowNode {
  id: string;
  type: FlowNodeType;
  label: string;
  x: number;
  y: number;
  config: Record<string, any>;
}

export interface FlowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface FlowTriggerDef {
  trigger_key: string;
  category: 'manual' | 'record' | 'scheduled' | 'event';
  label: string;
  description: string;
  entity_type: string | null;
  payload_schema: Record<string, any>;
}

export interface FlowWorkflow {
  id: string;
  organisation_id: string;
  core_workflow_id: string | null;
  name: string;
  description: string;
  category: string;
  department_id: string | null;
  trigger_type: 'manual' | 'record' | 'scheduled' | 'event';
  trigger_key: string;
  trigger_config: Record<string, any>;
  status: 'draft' | 'active' | 'inactive';
  active_version_id: string | null;
  is_template: boolean;
  template_key: string | null;
  published_at: string | null;
  updated_at: string;
  created_at: string;
}

export interface FlowWorkflowVersion {
  id: string;
  workflow_id: string;
  version: number;
  nodes: FlowNode[];
  edges: FlowEdge[];
  validation_errors: string[];
  is_published: boolean;
  notes: string | null;
  created_at: string;
}

export interface FlowExecution {
  id: string;
  workflow_id: string;
  version_id: string | null;
  workflow_version: number;
  trigger_type: string;
  trigger_key: string;
  initiator_id: string | null;
  department_id: string | null;
  entity_type: string | null;
  entity_id: string | null;
  context_data: Record<string, any>;
  status: 'running' | 'waiting' | 'completed' | 'failed' | 'cancelled' | 'timed_out' | 'rejected';
  current_node_id: string | null;
  error_message: string | null;
  idempotency_key: string | null;
  started_at: string;
  due_at: string | null;
  completed_at: string | null;
  workflow_name?: string;
  initiator_name?: string;
  department_name?: string;
}

export interface FlowExecutionStep {
  id: string;
  execution_id: string;
  node_id: string;
  node_type: FlowNodeType;
  node_label: string;
  status: 'pending' | 'running' | 'waiting' | 'approved' | 'rejected' | 'completed' | 'failed' | 'skipped' | 'escalated' | 'timed_out';
  attempt: number;
  max_attempts: number;
  assigned_approver_id: string | null;
  delegated_from_id: string | null;
  assigned_role_code: string | null;
  actor_id: string | null;
  decision: string | null;
  comment: string | null;
  input_snapshot: Record<string, any>;
  output_snapshot: Record<string, any>;
  error_message: string | null;
  scheduled_for: string | null;
  due_at: string | null;
  started_at: string;
  completed_at: string | null;
}

export interface FlowAnalytics {
  workflows: {
    total: number;
    active: number;
    draft: number;
    inactive: number;
    templates: number;
  };
  executions: {
    total: number;
    running: number;
    completed: number;
    failed: number;
    rejected: number;
    pending_approvals: number;
    overdue: number;
    avg_completion_mins: number;
    rejection_rate_pct: number;
  };
  avg_approval_mins: number;
  bottlenecks: Array<{ node_label: string; node_type: string; waiting_or_failed: number; avg_mins: number }>;
  by_department: Array<{ department: string; total: number; completed: number; failed: number }>;
}

export const FLOW_NODE_META: Record<FlowNodeType, { label: string; color: string; short: string; defaultConfig: Record<string, any> }> = {
  start: { label: 'Start', color: '#10b981', short: 'Entry point', defaultConfig: {} },
  end: { label: 'End', color: '#64748b', short: 'Completion', defaultConfig: {} },
  approval: { label: 'Approval', color: '#E8732A', short: 'Human sign-off', defaultConfig: { approver_type: 'reporting_manager', sla_hours: 48 } },
  condition: { label: 'Condition', color: '#f59e0b', short: 'Rule gate', defaultConfig: { condition: { logic: 'AND', rules: [{ field: 'amount', operator: 'gt', value: '10000' }] } } },
  if_else: { label: 'If / Else', color: '#eab308', short: 'Branch true/false', defaultConfig: { condition: { logic: 'AND', rules: [{ field: 'days', operator: 'gt', value: '5' }] } } },
  notification: { label: 'Notification', color: '#3b82f6', short: 'In-app / email alert', defaultConfig: { recipient: 'initiator', title: 'Workflow update', channel: 'in_app' } },
  task_assignment: { label: 'Task Assignment', color: '#8b5cf6', short: 'Create Atlas task', defaultConfig: { title: 'Follow-up task', assignee_role: 'hr', due_days: 3, priority: 'medium' } },
  delay: { label: 'Delay / Wait', color: '#06b6d4', short: 'Pause timer', defaultConfig: { delay_minutes: 60 } },
  update_record: { label: 'Update Record', color: '#14b8a6', short: 'Audited field change', defaultConfig: { field: 'status', value: 'approved' } },
  webhook: { label: 'Webhook / API', color: '#ec4899', short: 'External POST hook', defaultConfig: { url: 'https://example.invalid/hook', method: 'POST' } },
  parallel: { label: 'Parallel Branch', color: '#6366f1', short: 'Fan-out paths', defaultConfig: {} },
  merge: { label: 'Merge', color: '#475569', short: 'Join parallel paths', defaultConfig: {} },
  escalation: { label: 'Escalation', color: '#ef4444', short: 'Escalate overdue', defaultConfig: { escalate_to_role: 'admin' } },
};

function ensureDb(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured');
}

export const flowService = {
  async getTriggers(): Promise<FlowTriggerDef[]> {
    ensureDb();
    const { data, error } = await supabase.from('flow_trigger_registry').select('*').eq('active', true).order('category').order('label');
    if (error) throw error;
    return (data || []) as FlowTriggerDef[];
  },

  async getWorkflows(includeTemplates = true): Promise<FlowWorkflow[]> {
    ensureDb();
    let q = supabase.from('flow_workflows').select('*').order('is_template').order('updated_at', { ascending: false });
    if (!includeTemplates) q = q.eq('is_template', false);
    const { data, error } = await q;
    if (error) throw error;
    return (data || []) as FlowWorkflow[];
  },

  async getLatestVersion(workflowId: string): Promise<FlowWorkflowVersion | null> {
    ensureDb();
    const { data, error } = await supabase
      .from('flow_workflow_versions')
      .select('*')
      .eq('workflow_id', workflowId)
      .order('version', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data as FlowWorkflowVersion | null;
  },

  async createWorkflow(input: {
    name: string;
    description?: string;
    category?: string;
    department_id?: string | null;
    trigger_type: FlowWorkflow['trigger_type'];
    trigger_key: string;
    nodes?: FlowNode[];
    edges?: FlowEdge[];
  }): Promise<{ workflow: FlowWorkflow; version: FlowWorkflowVersion }> {
    ensureDb();
    const { data: { user } } = await supabase.auth.getUser();
    const { data: wf, error } = await supabase
      .from('flow_workflows')
      .insert({
        name: input.name,
        description: input.description || '',
        category: input.category || 'general',
        department_id: input.department_id || null,
        trigger_type: input.trigger_type,
        trigger_key: input.trigger_key,
        status: 'draft',
        is_template: false,
        created_by: user?.id || null,
      })
      .select('*')
      .single();
    if (error) throw error;

    const defaultNodes: FlowNode[] = input.nodes || [
      { id: 'n1', type: 'start', label: 'Start', x: 80, y: 160, config: {} },
      { id: 'n2', type: 'approval', label: 'Manager Approval', x: 320, y: 160, config: { approver_type: 'reporting_manager', sla_hours: 48 } },
      { id: 'n3', type: 'end', label: 'Complete', x: 580, y: 160, config: {} },
    ];
    const defaultEdges: FlowEdge[] = input.edges || [
      { id: 'e1', from: 'n1', to: 'n2' },
      { id: 'e2', from: 'n2', to: 'n3' },
    ];

    const { data: ver, error: vErr } = await supabase
      .from('flow_workflow_versions')
      .insert({
        workflow_id: wf.id,
        version: 1,
        nodes: defaultNodes,
        edges: defaultEdges,
        is_published: false,
        created_by: user?.id || null,
      })
      .select('*')
      .single();
    if (vErr) throw vErr;
    return { workflow: wf as FlowWorkflow, version: ver as FlowWorkflowVersion };
  },

  async updateWorkflowMeta(id: string, patch: Partial<Pick<FlowWorkflow, 'name' | 'description' | 'category' | 'department_id' | 'trigger_type' | 'trigger_key' | 'status' | 'trigger_config'>>): Promise<FlowWorkflow> {
    ensureDb();
    const { data, error } = await supabase
      .from('flow_workflows')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw error;
    return data as FlowWorkflow;
  },

  async saveDraftVersion(workflowId: string, nextVersion: number, nodes: FlowNode[], edges: FlowEdge[], notes?: string): Promise<FlowWorkflowVersion> {
    ensureDb();
    const { data: { user } } = await supabase.auth.getUser();
    const { data, error } = await supabase
      .from('flow_workflow_versions')
      .insert({
        workflow_id: workflowId,
        version: nextVersion,
        nodes,
        edges,
        notes: notes || 'Saved draft',
        is_published: false,
        created_by: user?.id || null,
      })
      .select('*')
      .single();
    if (error) throw error;
    await supabase.from('flow_workflows').update({ updated_at: new Date().toISOString() }).eq('id', workflowId);
    return data as FlowWorkflowVersion;
  },

  async validateGraph(nodes: FlowNode[], edges: FlowEdge[]): Promise<string[]> {
    ensureDb();
    const { data, error } = await supabase.rpc('validate_flow_graph', { p_nodes: nodes, p_edges: edges });
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  },

  async publishWorkflow(workflowId: string, versionId?: string): Promise<{ published: boolean; version?: number; errors?: string[] }> {
    ensureDb();
    const { data, error } = await supabase.rpc('publish_flow_workflow', {
      p_workflow_id: workflowId,
      p_version_id: versionId || null,
    });
    if (error) throw error;
    return data as any;
  },

  async duplicateWorkflow(workflowId: string, newName?: string): Promise<string> {
    ensureDb();
    const { data, error } = await supabase.rpc('duplicate_flow_workflow', {
      p_workflow_id: workflowId,
      p_new_name: newName || null,
    });
    if (error) throw error;
    return String(data);
  },

  async deleteWorkflow(workflowId: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.from('flow_workflows').delete().eq('id', workflowId);
    if (error) throw error;
  },

  async startExecution(params: {
    workflowId: string;
    contextData: Record<string, any>;
    entityType?: string;
    entityId?: string;
    idempotencyKey?: string;
  }): Promise<string> {
    ensureDb();
    const { data, error } = await supabase.rpc('start_flow_execution', {
      p_workflow_id: params.workflowId,
      p_context_data: params.contextData,
      p_entity_type: params.entityType || null,
      p_entity_id: params.entityId || null,
      p_idempotency_key: params.idempotencyKey || null,
    });
    if (error) throw error;
    return String(data);
  },

  async getExecutions(): Promise<FlowExecution[]> {
    ensureDb();
    const { data, error } = await supabase
      .from('flow_executions')
      .select('*, workflow:flow_workflows(name), initiator:profiles!initiator_id(name), department:departments!department_id(name)')
      .order('started_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return (data || []).map((r: any) => ({
      ...r,
      workflow_name: r.workflow?.name || 'Workflow',
      initiator_name: r.initiator?.name || 'System',
      department_name: r.department?.name || 'Unassigned',
    })) as FlowExecution[];
  },

  async getExecutionSteps(executionId: string): Promise<FlowExecutionStep[]> {
    ensureDb();
    const { data, error } = await supabase
      .from('flow_execution_steps')
      .select('*')
      .eq('execution_id', executionId)
      .order('started_at', { ascending: true });
    if (error) throw error;
    return (data || []) as FlowExecutionStep[];
  },

  async decideApproval(stepId: string, decision: 'approved' | 'rejected', comment?: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('decide_flow_approval', {
      p_step_id: stepId,
      p_decision: decision,
      p_comment: comment || null,
    });
    if (error) throw error;
  },

  async retryStep(stepId: string): Promise<void> {
    ensureDb();
    const { error } = await supabase.rpc('retry_flow_execution_step', { p_step_id: stepId });
    if (error) throw error;
  },

  async runBackgroundTick(): Promise<{ delays_resumed: number; approvals_escalated: number }> {
    ensureDb();
    const { data, error } = await supabase.rpc('process_flow_background_jobs');
    if (error) throw error;
    return data as any;
  },

  async getAnalytics(days = 30): Promise<FlowAnalytics> {
    ensureDb();
    const { data, error } = await supabase.rpc('get_flow_analytics', { p_days: days });
    if (error) throw error;
    return data as FlowAnalytics;
  },
};
