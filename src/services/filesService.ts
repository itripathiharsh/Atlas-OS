import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { FileItem } from '../data/atlasData';
import { auditService } from './auditService';

function ensureSupabase(): void {
  if (!isSupabaseConfigured) throw new Error('Supabase not configured: cannot access files');
}

function inferFileType(fileName: string, mimeType?: string): FileItem['type'] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.fig')) return 'figma';
  if (lower.endsWith('.xls') || lower.endsWith('.xlsx') || lower.endsWith('.csv')) return 'sheet';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.js') || lower.endsWith('.py') || lower.endsWith('.json') || lower.endsWith('.sql')) return 'code';
  if (lower.endsWith('.zip') || lower.endsWith('.tar') || lower.endsWith('.gz') || lower.endsWith('.rar')) return 'archive';
  return 'doc';
}

/** Storage only takes plain letters, digits, dots, dashes and underscores. The name people see is kept separately. */
export function storageSafeName(name: string): string {
  const dot = name.lastIndexOf('.');
  const clean = (part: string) => part.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  const base = clean(dot > 0 ? name.slice(0, dot) : name) || 'file';
  const ext = dot > 0 ? clean(name.slice(dot + 1)) : '';
  return (ext ? `${base.slice(0, 100)}.${ext}` : base.slice(0, 100));
}

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB default, adjust per requirements
const ALLOWED_MIME_PREFIXES = ['image/', 'application/pdf', 'text/', 'video/', 'audio/']; // broad, project may restrict

export const filesService = {
  async getFiles(filters?: { projectId?: string; meetingId?: string; taskId?: string; folder?: string }): Promise<FileItem[]> {
    ensureSupabase();
    let query = supabase.from('files').select('*, owner:profiles!owner_id(name), project:projects(name)').order('created_at', { ascending: false });
    if (filters?.projectId) {
      query = query.eq('project_id', filters.projectId);
    }
    if (filters?.meetingId) {
      query = query.eq('meeting_id', filters.meetingId);
    }
    if (filters?.taskId) {
      query = query.eq('task_id', filters.taskId);
    }
    if (filters?.folder && filters.folder !== 'All') {
      query = query.eq('folder', filters.folder);
    }
    const [{ data, error }, me] = await Promise.all([query, supabase.auth.getSession()]);
    if (error) throw error;
    const myId = me.data.session?.user.id;
    // Other people's bills open from their claim. They are not files to browse.
    return (data || []).filter((f: any) => f.folder !== 'Receipts' || f.owner_id === myId).map((f: any) => ({
      id: f.id,
      name: f.name,
      type: inferFileType(f.name, f.file_type),
      size: f.size_bytes ? `${Math.max(1, Math.round(f.size_bytes / 1024))} KB` : '0 KB',
      rawBytes: f.size_bytes,
      fileType: f.file_type,
      storagePath: f.storage_path,
      modified: new Date(f.updated_at || f.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      ownerId: f.owner_id,
      ownerName: f.owner?.name || 'Teammate',
      folder: f.folder || 'General',
      permissions: (f.permissions as any) || 'Internal',
      projectId: f.project_id || undefined,
      projectName: f.project?.name || undefined,
      meetingId: f.meeting_id || undefined,
      taskId: f.task_id || undefined
    } as FileItem));
  },

  async getTaskFiles(taskId: string): Promise<FileItem[]> {
    return this.getFiles({ taskId });
  },

  async getMeetingFiles(meetingId: string): Promise<FileItem[]> {
    return this.getFiles({ meetingId });
  },

  async getFileById(fileId: string): Promise<FileItem | null> {
    ensureSupabase();
    const { data, error } = await supabase.from('files').select('*, owner:profiles!owner_id(name), project:projects(name)').eq('id', fileId).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      id: data.id,
      name: data.name,
      type: inferFileType(data.name, data.file_type),
      size: data.size_bytes ? `${Math.max(1, Math.round(data.size_bytes / 1024))} KB` : '0 KB',
      rawBytes: data.size_bytes,
      fileType: data.file_type,
      storagePath: data.storage_path,
      modified: new Date(data.updated_at || data.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      ownerId: data.owner_id,
      ownerName: data.owner?.name || 'Teammate',
      folder: data.folder || 'General',
      permissions: (data.permissions as any) || 'Internal',
      projectId: data.project_id || undefined,
      projectName: data.project?.name || undefined,
      meetingId: data.meeting_id || undefined,
      taskId: data.task_id || undefined
    } as FileItem;
  },

  async uploadFile(
    file: File,
    folder: string = 'General',
    permissions: 'Internal' | 'Confidential' | 'Public' = 'Internal',
    projectId?: string,
    meetingId?: string,
    taskId?: string
  ): Promise<{ error: string | null; data?: any }> {
    ensureSupabase();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) {
      return { error: 'Not authenticated: cannot upload file' };
    }

    if (!file || file.size === 0) {
      return { error: 'Invalid file: empty file' };
    }
    if (file.size > MAX_FILE_SIZE) {
      return { error: `File too large: ${Math.round(file.size/1024/1024)}MB exceeds ${MAX_FILE_SIZE/1024/1024}MB limit` };
    }
    const mime = (file.type || '').toLowerCase();
    const isAllowedMime = !mime || ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix)) ||
      mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (!isAllowedMime) {
      return { error: `Unsupported file type: ${file.type}` };
    }

    if (projectId) {
      const { data: proj, error: projErr } = await supabase.from('projects').select('id').eq('id', projectId).maybeSingle();
      if (projErr) return { error: projErr.message };
      if (!proj) return { error: 'Project not found or not accessible' };
    }

    // Tenant-prefix storage path so restrictive Storage RLS enforces multi-tenant isolation
    const { data: profileRow } = await supabase.from('profiles').select('organisation_id').eq('id', user.id).maybeSingle();
    const orgPrefix = (profileRow as any)?.organisation_id || '00000000-0000-4000-8000-000000000001';
    const path = `${orgPrefix}/${user.id}/${Date.now()}_${storageSafeName(file.name)}`;

    const { error: storageErr } = await supabase.storage.from('atlas-files').upload(path, file, {
      cacheControl: '3600',
      upsert: false
    });
    if (storageErr) {
      return { error: `Storage upload failed: ${storageErr.message}` };
    }

    const { data, error } = await supabase
      .from('files')
      .insert({
        name: file.name,
        storage_path: path,
        file_type: file.type || 'application/octet-stream',
        size_bytes: file.size,
        folder,
        permissions,
        owner_id: user.id,
        project_id: projectId || null,
        meeting_id: meetingId || null,
        task_id: taskId || null
      })
      .select()
      .single();

    if (error) {
      try {
        await supabase.storage.from('atlas-files').remove([path]);
      } catch (cleanupErr) {
        console.warn('[filesService] Failed to remove orphaned upload after DB error:', cleanupErr);
      }
      return { error: error.message };
    }
    if (!data) {
      try {
        await supabase.storage.from('atlas-files').remove([path]);
      } catch (cleanupErr) {
        console.warn('[filesService] Failed to remove orphaned upload after empty DB response:', cleanupErr);
      }
      return { error: 'File upload failed: no data returned' };
    }

    await auditService.logAuditEvent({
      action: 'FILE_UPLOADED',
      entityType: 'file',
      entityId: data.id,
      details: { name: data.name, folder, sizeBytes: data.size_bytes, project_id: projectId, task_id: taskId, meeting_id: meetingId }
    });

    return { error: null, data };
  },

  async downloadFile(fileId: string): Promise<{ error: string | null; url?: string; downloadUrl?: string }> {
    ensureSupabase();
    const { data: file, error: fileErr } = await supabase.from('files').select('storage_path, name').eq('id', fileId).maybeSingle();
    if (fileErr) return { error: fileErr.message };
    if (!file) return { error: 'File not found or not accessible' };

    const { data: signed, error: signedErr } = await supabase.storage.from('atlas-files').createSignedUrl(file.storage_path, 3600);
    if (signedErr) {
      return { error: /not.?found/i.test(signedErr.message || '') ? 'The file itself is missing. Upload it again to see it here.' : `The file could not be opened: ${signedErr.message}` };
    }
    if (!signed?.signedUrl) return { error: 'Failed to create download URL' };

    // `url` opens the file in the browser, `downloadUrl` saves it under its own name.
    const downloadUrl = `${signed.signedUrl}${signed.signedUrl.includes('?') ? '&' : '?'}download=${encodeURIComponent(file.name)}`;
    return { error: null, url: signed.signedUrl, downloadUrl };
  },

  async getFileSignedUrl(storagePath: string, expiresInSecs: number = 3600): Promise<{ error: string | null; url?: string }> {
    ensureSupabase();
    const { data: signed, error: signedErr } = await supabase.storage.from('atlas-files').createSignedUrl(storagePath, expiresInSecs);
    if (signedErr) return { error: signedErr.message };
    return { error: null, url: signed?.signedUrl };
  },

  async getFileTextContent(fileId: string): Promise<{ error: string | null; text?: string }> {
    ensureSupabase();
    const dl = await this.downloadFile(fileId);
    if (dl.error || !dl.url) return { error: dl.error || 'Failed to get file URL' };

    try {
      const resp = await fetch(dl.url);
      if (!resp.ok) return { error: `Failed to fetch file content (${resp.status})` };
      const text = await resp.text();
      return { error: null, text: text.slice(0, 100000) }; // cap 100KB for preview safety
    } catch (e: any) {
      return { error: e?.message || 'Failed to read text content' };
    }
  },

  async deleteFile(fileId: string): Promise<{ error: string | null }> {
    ensureSupabase();
    const { data: file, error: fetchErr } = await supabase.from('files').select('storage_path').eq('id', fileId).maybeSingle();
    if (fetchErr) return { error: fetchErr.message };
    if (!file) return { error: 'File not found or not accessible' };

    // Delete Storage object FIRST — only remove DB metadata after storage succeeds.
    // This prevents orphaned Storage objects when an unauthorized user could previously
    // delete metadata (now blocked by tighter RLS, but defense in depth).
    const { error: storageErr } = await supabase.storage.from('atlas-files').remove([file.storage_path]);
    if (storageErr) {
      const msg = storageErr.message || '';
      const isNotFound = /not found|Object not found|does not exist/i.test(msg);
      if (!isNotFound) {
        return { error: `Storage delete failed: ${msg}. Metadata preserved.` };
      }
      // Object already missing — treat as orphan metadata cleanup path, proceed to delete row
      console.warn('[FilesService] Storage object already missing, cleaning orphan metadata:', file.storage_path);
    }

    const { data: delData, error: delErr } = await supabase.from('files').delete().eq('id', fileId).select('id');
    if (delErr) {
      return { error: `Metadata delete failed after storage deletion: ${delErr.message}. Storage object has been removed but record remains — contact admin.` };
    }
    if (!delData || delData.length === 0) {
      return { error: 'Metadata delete failed or not authorized — storage object was removed but database record may remain.' };
    }

    await auditService.logAuditEvent({
      action: 'FILE_DELETED',
      entityType: 'file',
      entityId: fileId,
      details: { storage_path: file.storage_path }
    });

    return { error: null };
  },

  async updateFile(fileId: string, updates: { name?: string; folder?: string; permissions?: 'Internal' | 'Confidential' | 'Public' }): Promise<{ error: string | null }> {
    ensureSupabase();
    const payload: any = {};
    if (updates.name !== undefined) {
      const trimmed = updates.name.trim();
      if (!trimmed) return { error: 'File name cannot be empty' };
      payload.name = trimmed;
    }
    if (updates.folder !== undefined) payload.folder = updates.folder;
    if (updates.permissions !== undefined) payload.permissions = updates.permissions;
    payload.updated_at = new Date().toISOString();

    const { error } = await supabase.from('files').update(payload).eq('id', fileId);
    if (error) return { error: error.message };
    return { error: null };
  }
};
