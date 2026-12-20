import React, { useState, useEffect, useRef } from 'react';
import {
  Folder,
  FileText,
  Upload,
  Search,
  Download,
  Eye,
  ArrowLeft,
  Loader2,
  CheckCircle2,
  Inbox,
  Trash2,
  Edit3,
  Save,
  X,
  AlertCircle,
  ShieldAlert,
  Lock
} from 'lucide-react';
import { FileItem, Project } from '../data/atlasData';
import { filesService } from '../services/filesService';
import { projectsService } from '../services/projectsService';
import { FilePreviewModal } from '../components/FilePreviewModal';
import { openSafeExternalUrl } from '../lib/urlSafety';

interface FilesScreenProps {
  fileId?: string;
  navigate: (path: string) => void;
}

export const FilesScreen: React.FC<FilesScreenProps> = ({ fileId, navigate }) => {
  const [filesList, setFilesList] = useState<FileItem[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [selectedFolder, setSelectedFolder] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [previewFile, setPreviewFile] = useState<FileItem | null>(null);

  // Upload modal state
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadPermissions, setUploadPermissions] = useState<'Internal' | 'Confidential' | 'Public'>('Internal');
  const [uploadFolder, setUploadFolder] = useState('General');
  const [uploadProjectId, setUploadProjectId] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadFiles = async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, pList] = await Promise.all([
        filesService.getFiles({
          projectId: selectedProjectId !== 'all' ? selectedProjectId : undefined,
          folder: selectedFolder !== 'All' ? selectedFolder : undefined
        }),
        projectsService.getActiveProjects().catch(() => [] as Project[])
      ]);
      setFilesList(list || []);
      setProjects(pList || []);

      if (fileId) {
        const target = list?.find(f => f.id === fileId);
        if (target) setPreviewFile(target);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load files');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFiles();
  }, [selectedProjectId, selectedFolder]);

  const handleExecuteUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    setUploading(true);
    setUploadMsg(null);
    setError(null);

    const res = await filesService.uploadFile(
      selectedFile,
      uploadFolder,
      uploadPermissions,
      uploadProjectId || undefined
    );
    setUploading(false);

    if (res.error) {
      setError(res.error);
    } else {
      setUploadMsg(`File "${selectedFile.name}" uploaded successfully.`);
      setShowUploadModal(false);
      setSelectedFile(null);
      await loadFiles();
      setTimeout(() => setUploadMsg(null), 4000);
    }
  };

  const handleDownload = async (f: FileItem) => {
    setDownloadingId(f.id);
    setError(null);
    const res = await filesService.downloadFile(f.id);
    setDownloadingId(null);
    if (res.error) {
      setError(res.error);
    } else if (res.url) {
      if (!openSafeExternalUrl(res.url)) {
        setError('Blocked unsafe file URL protocol.');
      }
    }
  };

  const handleDelete = async (f: FileItem) => {
    if (!confirm(`Delete "${f.name}"? This will remove both the file and its metadata.`)) return;
    setDeletingId(f.id);
    setError(null);
    const res = await filesService.deleteFile(f.id);
    setDeletingId(null);
    if (res.error) {
      setError(res.error);
    } else {
      setUploadMsg(`File "${f.name}" deleted.`);
      await loadFiles();
      setTimeout(() => setUploadMsg(null), 3000);
    }
  };

  const handleRename = async (f: FileItem) => {
    if (!editName.trim()) {
      setError('File name cannot be empty');
      return;
    }
    const res = await filesService.updateFile(f.id, { name: editName.trim() });
    if (res.error) {
      setError(res.error);
    } else {
      setEditingId(null);
      setEditName('');
      await loadFiles();
    }
  };

  const filteredFiles = filesList.filter((f) =>
    f.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    f.folder.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const totalSizeKB = filesList.reduce((acc, f) => {
    const m = f.size.match(/(\d+)/);
    return acc + (m ? parseInt(m[1], 10) : 0);
  }, 0);
  const totalSizeMB = (totalSizeKB / 1024).toFixed(2);

  return (
    <div className="page-container">
      {/* Upload Modal */}
      {showUploadModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20
          }}
          onClick={() => setShowUploadModal(false)}
        >
          <div
            className="atlas-card"
            style={{ width: '100%', maxWidth: 500, padding: 24 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--atlas-navy)' }}>Upload Asset to Vault</h3>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowUploadModal(false)}><X size={16} /></button>
            </div>

            <form onSubmit={handleExecuteUpload} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--atlas-text-secondary)', marginBottom: 4 }}>FILE SELECT</label>
                <input
                  type="file"
                  required
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  style={{ width: '100%', padding: '8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--atlas-text-secondary)', marginBottom: 4 }}>FOLDER</label>
                  <input
                    type="text"
                    value={uploadFolder}
                    onChange={(e) => setUploadFolder(e.target.value)}
                    placeholder="General / Architecture / Specs"
                    style={{ width: '100%', padding: '8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--atlas-text-secondary)', marginBottom: 4 }}>ACCESS POLICY</label>
                  <select
                    value={uploadPermissions}
                    onChange={(e) => setUploadPermissions(e.target.value as any)}
                    style={{ width: '100%', padding: '8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                  >
                    <option value="Internal">Internal (All Employees)</option>
                    <option value="Confidential">Confidential (Owner & Leads)</option>
                    <option value="Public">Public (Read-Only)</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--atlas-text-secondary)', marginBottom: 4 }}>LINK TO PROJECT (OPTIONAL)</label>
                <select
                  value={uploadProjectId}
                  onChange={(e) => setUploadProjectId(e.target.value)}
                  style={{ width: '100%', padding: '8px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
                >
                  <option value="">No Project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowUploadModal(false)}>Cancel</button>
                <button type="submit" disabled={uploading || !selectedFile} className="btn btn-primary btn-sm" style={{ gap: 6 }}>
                  {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  <span>{uploading ? 'Uploading…' : 'Upload Asset'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewFile && (
        <FilePreviewModal file={previewFile} onClose={() => setPreviewFile(null)} />
      )}

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <div>
          <h1 style={{ fontSize: 24, marginBottom: 4 }}>File Hub & Enterprise Assets</h1>
          <p style={{ fontSize: 13.5, color: 'var(--atlas-text-secondary)' }}>
            Structured document repositories, architecture diagrams, spreadsheets, and meeting attachments.
            {filesList.length > 0 && ` — ${filesList.length} files, ${totalSizeMB} MB`}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13, background: 'var(--atlas-white)' }}
          >
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <button className="btn btn-primary btn-sm" onClick={() => setShowUploadModal(true)} style={{ gap: 6 }}>
            <Upload size={14} />
            <span>Upload Asset</span>
          </button>
        </div>
      </div>

      {error && (
        <div style={{ padding: '12px 16px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><AlertCircle size={16} />{error}</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-outline btn-sm" onClick={() => setError(null)} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 30%, transparent)' }}>Dismiss</button>
            <button className="btn btn-outline btn-sm" onClick={loadFiles} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 30%, transparent)' }}>Retry</button>
          </div>
        </div>
      )}

      {uploadMsg && (
        <div style={{ padding: '10px 14px', borderRadius: 6, background: 'color-mix(in oklab, var(--status-active) 10%, transparent)', border: '1px solid color-mix(in oklab, var(--status-active) 30%, transparent)', color: 'var(--atlas-success-strong)', fontSize: 13, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <CheckCircle2 size={16} />
          <span>{uploadMsg}</span>
        </div>
      )}

      {/* Filter / Search Bar */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: 1, minWidth: 260 }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 9, color: 'var(--atlas-text-muted)' }} />
          <input
            type="text"
            placeholder="Search files by name or folder…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ width: '100%', padding: '8px 10px 8px 30px', borderRadius: 6, border: '1px solid var(--atlas-grey)', fontSize: 13 }}
          />
        </div>
        <span style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>{filteredFiles.length} of {filesList.length} files</span>
      </div>

      {/* Files Table */}
      <div className="atlas-card">
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
            <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading secure file repository…</p>
          </div>
        ) : filteredFiles.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
            <Inbox size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>{filesList.length === 0 ? 'No Files in Vault' : 'No Matching Files'}</h3>
            <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)', maxWidth: 420, margin: '0 auto 16px' }}>
              {filesList.length === 0 ? 'Upload enterprise assets, architecture diagrams, specifications, or contracts.' : `No files match "${searchQuery}".`}
            </p>
            {filesList.length === 0 && (
              <button className="btn btn-primary btn-sm" onClick={() => setShowUploadModal(true)} style={{ gap: 6, margin: '0 auto' }}>
                <Upload size={14} />
                <span>Upload First Asset</span>
              </button>
            )}
          </div>
        ) : (
          <div className="table-scroll">
          <table className="atlas-table">
            <thead>
              <tr>
                <th>File Name</th>
                <th>Folder</th>
                <th>Project</th>
                <th>Size</th>
                <th>Modified</th>
                <th>Owner</th>
                <th>Policy</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredFiles.map((f) => (
                <tr key={f.id} style={{ opacity: deletingId === f.id ? 0.5 : 1 }}>
                  <td>
                    {editingId === f.id ? (
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} style={{ padding: '4px 8px', borderRadius: 4, border: '1px solid var(--atlas-grey)', fontSize: 13, flex: 1 }} autoFocus />
                        <button onClick={() => handleRename(f)} className="btn btn-primary btn-sm" style={{ padding: '4px 8px' }}><Save size={12} /></button>
                        <button onClick={() => setEditingId(null)} className="btn btn-ghost btn-sm" style={{ padding: '4px 6px' }}><X size={12} /></button>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <FileText size={15} color="var(--atlas-navy)" />
                        <span
                          onClick={() => setPreviewFile(f)}
                          style={{ fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
                        >
                          {f.name}
                        </span>
                        <button onClick={() => { setEditingId(f.id); setEditName(f.name); }} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--atlas-text-muted)' }}><Edit3 size={12} /></button>
                      </div>
                    )}
                  </td>
                  <td>{f.folder}</td>
                  <td>
                    {f.projectName ? (
                      <span className="badge badge-navy" style={{ fontSize: 11 }}>{f.projectName}</span>
                    ) : (
                      <span style={{ color: 'var(--atlas-text-muted)', fontSize: 12 }}>—</span>
                    )}
                  </td>
                  <td>{f.size}</td>
                  <td>{f.modified}</td>
                  <td>{f.ownerName}</td>
                  <td>
                    <span className={`badge ${f.permissions === 'Confidential' ? 'badge-danger' : f.permissions === 'Public' ? 'badge-yellow' : 'badge-navy'}`}>
                      {f.permissions === 'Confidential' && <Lock size={10} style={{ marginRight: 3 }} />}
                      {f.permissions}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button
                        onClick={() => setPreviewFile(f)}
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '4px 8px' }}
                        title="Preview File"
                      >
                        <Eye size={13} />
                      </button>
                      <button
                        onClick={() => handleDownload(f)}
                        disabled={downloadingId === f.id}
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '4px 8px' }}
                        title="Download via signed URL"
                      >
                        {downloadingId === f.id ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
                      </button>
                      <button
                        onClick={() => handleDelete(f)}
                        disabled={deletingId === f.id}
                        className="btn btn-ghost btn-sm"
                        style={{ padding: '4px 8px', color: 'var(--status-danger)' }}
                        title="Delete file"
                      >
                        {deletingId === f.id ? <Loader2 size={12} className="animate-spin" /> : <Trash2 size={12} />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      <div style={{ marginTop: 16, fontSize: 11, color: 'var(--atlas-text-muted)', textAlign: 'center' }}>
        Vault <code>atlas-files</code> · Signed URLs · Confidential RLS Enforcement · Storage & Database Synchronized
      </div>
    </div>
  );
};
