import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { KnowledgeDoc } from '../data/atlasData';
import { KnowledgeCategoryRow } from '../types/database';
import { auditService } from './auditService';
import { nextCode } from './nextCode';

export interface KnowledgeDocVersion {
  id: string;
  documentId: string;
  version: string;
  title: string;
  content: string;
  authorId?: string;
  authorName?: string;
  createdAt: string;
}

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access knowledge base');
}

export const knowledgeService = {
  async getDocs(params?: { category?: string; query?: string }): Promise<KnowledgeDoc[]> {
    ensureSupabase();
    let q = supabase
      .from('knowledge_documents')
      .select('*, category:knowledge_categories(name), author:profiles!author_id(name), project:projects(name)')
      .order('created_at', { ascending: false });

    if (params?.category && params.category.toLowerCase() !== 'all') {
      // Find category ID
      const { data: cats } = await supabase.from('knowledge_categories').select('id, name');
      const matched = cats?.find((c: any) => c.name.toLowerCase() === params.category!.toLowerCase());
      if (matched) {
        q = q.eq('category_id', matched.id);
      }
    }

    if (params?.query && params.query.trim()) {
      const cleanQ = params.query.trim();
      q = q.or(`title.ilike.%${cleanQ}%,code.ilike.%${cleanQ}%,content.ilike.%${cleanQ}%`);
    }

    const { data, error } = await q;
    if (error) throw error;
    return (data || []).map((d: any) => ({
      id: d.id,
      code: d.code,
      title: d.title,
      category: d.category?.name || 'General',
      version: d.version || 'v1.0',
      status: d.status || 'approved',
      authorId: d.author_id || '',
      authorName: d.author?.name || 'Author',
      lastUpdated: new Date(d.updated_at || d.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      tableOfContents: d.table_of_contents || ['Overview'],
      content: d.content || '',
      projectId: d.project_id || undefined,
      projectName: d.project?.name || undefined,
      relatedDocIds: []
    }));
  },

  async searchDocs(query: string, category?: string): Promise<KnowledgeDoc[]> {
    return this.getDocs({ query, category });
  },

  async getRelatedDocs(docId: string, projectId?: string, categoryName?: string): Promise<KnowledgeDoc[]> {
    ensureSupabase();
    const all = await this.getDocs({ category: categoryName });
    return all.filter(d => d.id !== docId && (projectId ? d.projectId === projectId || d.category === categoryName : d.category === categoryName)).slice(0, 4);
  },

  async getDocById(id: string): Promise<KnowledgeDoc | null> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('knowledge_documents')
      .select('*, category:knowledge_categories(name), author:profiles!author_id(name)')
      .or(`id.eq.${id},code.eq.${id}`)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      const docs = await this.getDocs();
      return docs.find(d => d.id === id || d.code.toLowerCase() === id.toLowerCase()) || null;
    }
    return {
      id: data.id,
      code: data.code,
      title: data.title,
      category: data.category?.name || 'General',
      version: data.version || 'v1.0',
      status: data.status || 'approved',
      authorId: data.author_id || '',
      authorName: data.author?.name || 'Author',
      lastUpdated: new Date(data.updated_at || data.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      tableOfContents: data.table_of_contents || ['Overview'],
      content: data.content || '',
      relatedDocIds: []
    };
  },

  async createDoc(doc: Partial<KnowledgeDoc>): Promise<{ error: string | null; data?: any }> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) {
      return { error: 'Not authenticated: cannot create document' };
    }

    const { data: categories, error: catErr } = await supabase.from('knowledge_categories').select('id, name');
    if (catErr) return { error: catErr.message };
    const categoryId = categories?.find((c: any) => c.name.toLowerCase() === (doc.category || '').toLowerCase())?.id;
    // Never guess: a policy used to end up under the first category, Engineering.
    if (categories?.length && !categoryId) return { error: 'Choose a category for this document.' };

    const code = doc.code || (await nextCode('knowledge_documents', 'SOP'));
    const version = doc.version || 'v1.0';
    const content = doc.content || `# ${doc.title || 'Document'}\n`;

    const { data, error } = await supabase
      .from('knowledge_documents')
      .insert({
        code,
        title: doc.title || 'Untitled Document',
        version,
        status: doc.status || 'approved',
        content,
        author_id: user.id,
        category_id: categoryId,
        project_id: doc.projectId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(doc.projectId) ? doc.projectId : null,
        table_of_contents: ['Overview']
      })
      .select()
      .single();

    if (error) return { error: error.message };
    if (!data) return { error: 'Document creation failed: no data returned' };

    // Record initial v1.0 snapshot
    await supabase.from('knowledge_document_versions').insert({
      document_id: data.id,
      version: data.version,
      title: data.title,
      content: data.content,
      author_id: user.id
    }).select().maybeSingle();

    await auditService.logAuditEvent({
      action: 'DOCUMENT_CREATED',
      entityType: 'knowledge_doc',
      entityId: data.id,
      details: { code, title: data.title }
    });

    return { error: null, data };
  },

  async updateDoc(id: string, updates: Partial<KnowledgeDoc>): Promise<{ error: string | null; data?: any }> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) return { error: 'Not authenticated' };

    // Fetch current state to snapshot previous version
    const { data: current } = await supabase
      .from('knowledge_documents')
      .select('id, version, title, content, author_id')
      .eq('id', id)
      .maybeSingle();

    if (current) {
      await supabase.from('knowledge_document_versions').insert({
        document_id: current.id,
        version: current.version || 'v1.0',
        title: current.title,
        content: current.content,
        author_id: user.id
      });
    }

    const payload: any = {};
    if (updates.title !== undefined) payload.title = updates.title;
    if (updates.content !== undefined) payload.content = updates.content;
    if (updates.category !== undefined) {
      const { data: cats } = await supabase.from('knowledge_categories').select('id, name');
      const matched = cats?.find((c: any) => c.name.toLowerCase() === updates.category!.toLowerCase());
      if (matched) payload.category_id = matched.id;
    }
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.version !== undefined) {
      payload.version = updates.version;
    } else if (current?.version) {
      // Auto-increment minor version if not explicitly provided (e.g. v1.0 -> v1.1)
      const vMatch = current.version.match(/v?(\d+)\.(\d+)/);
      if (vMatch) {
        payload.version = `v${vMatch[1]}.${parseInt(vMatch[2], 10) + 1}`;
      }
    }
    if ((updates as any).projectId !== undefined) payload.project_id = (updates as any).projectId || null;
    if (Object.keys(payload).length === 0) return { error: 'No updates provided' };
    payload.updated_at = new Date().toISOString();

    const { data, error } = await supabase.from('knowledge_documents').update(payload).eq('id', id).select().single();
    if (error) return { error: error.message };
    if (!data) return { error: 'Update failed: no data returned' };

    await auditService.logAuditEvent({
      action: 'DOCUMENT_UPDATED',
      entityType: 'knowledge_doc',
      entityId: id,
      details: { version: data.version, title: data.title }
    });

    return { error: null, data };
  },

  async getDocVersions(docId: string): Promise<KnowledgeDocVersion[]> {
    ensureSupabase();
    const { data, error } = await supabase
      .from('knowledge_document_versions')
      .select('*, author:profiles!author_id(name)')
      .eq('document_id', docId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map((v: any) => ({
      id: v.id,
      documentId: v.document_id,
      version: v.version,
      title: v.title,
      content: v.content,
      authorId: v.author_id,
      authorName: v.author?.name || 'Teammate',
      createdAt: v.created_at
    }));
  },

  async restoreDocVersion(docId: string, versionId: string): Promise<{ error: string | null; data?: any }> {
    ensureSupabase();
    const { data: versionData, error: verErr } = await supabase
      .from('knowledge_document_versions')
      .select('*')
      .eq('id', versionId)
      .eq('document_id', docId)
      .single();

    if (verErr || !versionData) {
      return { error: 'Version record not found' };
    }

    return this.updateDoc(docId, {
      title: versionData.title,
      content: versionData.content,
      version: `${versionData.version}-restored`
    });
  },

  async deleteDoc(id: string): Promise<{ error: string | null }> {
    ensureSupabase();
    const { error } = await supabase.from('knowledge_documents').delete().eq('id', id);
    if (error) return { error: error.message };
    return { error: null };
  },

  async getCategories(): Promise<KnowledgeCategoryRow[]> {
    ensureSupabase();
    const { data, error } = await supabase.from('knowledge_categories').select('*').order('name');
    if (error) throw error;
    return data || [];
  }
};
