import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { ProjectDoubt } from '../data/atlasData';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access doubts');
}

export const doubtsService = {
  async getProjectDoubts(projectId: string): Promise<ProjectDoubt[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('project_doubts')
      .select('*, asker:profiles!asked_by(name, avatar_url), answerer:profiles!answered_by(name, avatar_url), task:tasks!task_id(title)')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map((d: any) => ({
      id: d.id,
      projectId: d.project_id,
      taskId: d.task_id || undefined,
      taskTitle: d.task?.title || undefined,
      askedById: d.asked_by,
      askedByName: d.asker?.name || 'Team Member',
      askedByAvatar: d.asker?.avatar_url || undefined,
      question: d.question,
      answer: d.answer || undefined,
      answeredById: d.answered_by || undefined,
      answeredByName: d.answerer?.name || undefined,
      answeredAt: d.answered_at || undefined,
      status: d.status || 'open',
      createdAt: d.created_at
    }));
  },

  async askDoubt(params: { projectId: string; taskId?: string; question: string }): Promise<ProjectDoubt> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) throw new Error('Not authenticated: cannot ask doubt');

    const { data, error } = await supabase
      .from('project_doubts')
      .insert({
        project_id: params.projectId,
        task_id: params.taskId || null,
        asked_by: user.id,
        question: params.question,
        status: 'open'
      })
      .select('*, asker:profiles!asked_by(name, avatar_url), task:tasks!task_id(title)')
      .single();

    if (error) throw error;
    if (!data) throw new Error('Failed to create doubt: no data returned');
    return {
      id: data.id,
      projectId: data.project_id,
      taskId: data.task_id || undefined,
      taskTitle: data.task?.title || undefined,
      askedById: data.asked_by,
      askedByName: data.asker?.name || 'Team Member',
      askedByAvatar: data.asker?.avatar_url || undefined,
      question: data.question,
      status: 'open',
      createdAt: data.created_at
    };
  },

  async answerDoubt(doubtId: string, answer: string): Promise<void> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) throw new Error('Not authenticated: cannot answer doubt');

    const { error } = await supabase
      .from('project_doubts')
      .update({
        answer,
        answered_by: user.id,
        answered_at: new Date().toISOString(),
        status: 'answered',
        updated_at: new Date().toISOString()
      })
      .eq('id', doubtId);

    if (error) throw error;
  }
};
