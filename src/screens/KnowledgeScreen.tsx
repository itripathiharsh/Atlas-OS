import React, { useState, useEffect } from 'react';
import {
  Search,
  Clock,
  Edit3,
  ChevronRight,
  ArrowLeft,
  Plus,
  Inbox,
  Loader2,
  AlertCircle,
  Trash2,
  Save,
  X,
  History,
  Bold,
  Italic,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Code,
  Link,
  Minus,
  Eye,
  RotateCcw,
  Check
} from 'lucide-react';
import { KnowledgeDoc, Project } from '../data/atlasData';
import { knowledgeService, KnowledgeDocVersion } from '../services/knowledgeService';
import { MarkdownViewer } from '../components/MarkdownViewer';
import { useAuth } from '../context/AuthContext';
import { accessControlService } from '../services/accessControlService';
import { projectsService } from '../services/projectsService';
import { KnowledgeCategoryRow } from '../types/database';

interface KnowledgeScreenProps {
  docId?: string;
  subView?: 'hub' | 'doc' | 'edit' | 'history';
  navigate: (path: string) => void;
  openCreate: () => void;
}

export const KnowledgeScreen: React.FC<KnowledgeScreenProps> = ({
  docId,
  subView = 'hub',
  navigate,
  openCreate
}) => {
  const { user } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [categories, setCategories] = useState<KnowledgeCategoryRow[]>([]);
  const [docsList, setDocsList] = useState<KnowledgeDoc[]>([]);
  const [userProjects, setUserProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [currentDoc, setCurrentDoc] = useState<KnowledgeDoc | null>(null);
  const [relatedDocs, setRelatedDocs] = useState<KnowledgeDoc[]>([]);

  // Edit & Toolbar state
  const [isEditing, setIsEditing] = useState(subView === 'edit');
  const [editTab, setEditTab] = useState<'write' | 'preview'>('write');
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Version History state
  const [showHistory, setShowHistory] = useState(subView === 'history');
  const [versions, setVersions] = useState<KnowledgeDocVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [selectedVersion, setSelectedVersion] = useState<KnowledgeDocVersion | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreNotice, setRestoreNotice] = useState<string | null>(null);

  const canCreateDoc = accessControlService.canCreateDoc(user, userProjects.length);
  const canEdit = !!user && (currentDoc?.authorId === user.id || accessControlService.isAdminOrLead(user.role));

  const loadDocs = async () => {
    setLoading(true);
    setError(null);
    try {
      const [docs, pList, catList] = await Promise.all([
        knowledgeService.searchDocs(searchQuery, selectedCategory !== 'All' ? selectedCategory : undefined),
        projectsService.getUserProjects(user?.id, user?.role).catch(() => [] as Project[]),
        knowledgeService.getCategories().catch(() => [] as KnowledgeCategoryRow[])
      ]);
      setDocsList(docs || []);
      setUserProjects(pList || []);
      setCategories(catList || []);
    } catch (e: any) {
      setError(e?.message || 'Failed to load knowledge base');
    } finally {
      setLoading(false);
    }
  };

  const loadDoc = async (id: string) => {
    setDocLoading(true);
    setDocError(null);
    try {
      const doc = await knowledgeService.getDocById(id);
      if (!doc) {
        setDocError('Document not found or not accessible');
        setCurrentDoc(null);
        setRelatedDocs([]);
      } else {
        setCurrentDoc(doc);
        setEditTitle(doc.title);
        setEditContent(doc.content);

        // Fetch related docs deterministically
        knowledgeService.getRelatedDocs(doc.id, doc.projectId, doc.category)
          .then(setRelatedDocs)
          .catch(() => setRelatedDocs([]));
      }
    } catch (e: any) {
      setDocError(e?.message || 'Failed to load document');
      setCurrentDoc(null);
    } finally {
      setDocLoading(false);
    }
  };

  const loadVersions = async (id: string) => {
    setVersionsLoading(true);
    try {
      const list = await knowledgeService.getDocVersions(id);
      setVersions(list || []);
      if (list && list.length > 0) {
        setSelectedVersion(list[0]);
      }
    } catch (e) {
      console.warn('[Knowledge] Failed to load version history', e);
    } finally {
      setVersionsLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDocs();
    }, 150);
    return () => clearTimeout(timer);
  }, [user?.id, user?.role, selectedCategory, searchQuery]);

  useEffect(() => {
    if (docId) {
      loadDoc(docId);
      loadVersions(docId);
    } else {
      setCurrentDoc(null);
      setDocError(null);
      setVersions([]);
      setRelatedDocs([]);
    }
  }, [docId]);

  useEffect(() => {
    setIsEditing(subView === 'edit');
    setShowHistory(subView === 'history');
  }, [subView]);

  const insertFormatting = (prefix: string, suffix: string = '') => {
    const textarea = document.getElementById('knowledge-doc-textarea') as HTMLTextAreaElement | null;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = editContent.substring(start, end);
    const replacement = `${prefix}${selected || 'text'}${suffix}`;
    const newContent = editContent.substring(0, start) + replacement + editContent.substring(end);
    setEditContent(newContent);
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, start + prefix.length + (selected.length || 4));
    }, 10);
  };

  const handleSave = async () => {
    if (!currentDoc) return;
    if (!editTitle.trim()) {
      setSaveError('Title is required');
      return;
    }
    setSaving(true);
    setSaveError(null);
    const res = await knowledgeService.updateDoc(currentDoc.id, { title: editTitle.trim(), content: editContent });
    setSaving(false);
    if (res.error) {
      setSaveError(res.error);
    } else {
      setIsEditing(false);
      await loadDoc(currentDoc.id);
      await loadVersions(currentDoc.id);
      await loadDocs();
    }
  };

  const handleRestore = async (version: KnowledgeDocVersion) => {
    if (!currentDoc) return;
    if (!confirm(`Restore document to version "${version.version}" from ${new Date(version.createdAt).toLocaleString()}?`)) return;
    setRestoring(true);
    setRestoreNotice(null);
    try {
      const res = await knowledgeService.restoreDocVersion(currentDoc.id, version.id);
      if (res.error) {
        setRestoreNotice(`Restore failed: ${res.error}`);
      } else {
        setRestoreNotice(`Successfully restored to ${version.version}!`);
        setShowHistory(false);
        await loadDoc(currentDoc.id);
        await loadVersions(currentDoc.id);
        await loadDocs();
      }
    } finally {
      setRestoring(false);
    }
  };

  const handleDelete = async () => {
    if (!currentDoc || !confirm(`Delete "${currentDoc.title}"? This cannot be undone.`)) return;
    setDeleting(true);
    const res = await knowledgeService.deleteDoc(currentDoc.id);
    setDeleting(false);
    if (res.error) {
      setSaveError(res.error);
    } else {
      navigate('/knowledge');
      await loadDocs();
    }
  };

  // =========================================================================
  // VIEW 1: KNOWLEDGE HUB OVERVIEW (When no docId)
  // =========================================================================
  if (!docId) {
    return (
      <div className="page-container">
        {/* Hub Search Hero */}
        <section
          className="hero-band"
          style={{
            borderRadius: 16,
            padding: '32px 28px',
            marginBottom: 24,
            textAlign: 'center',
            border: '1px solid color-mix(in oklab, var(--accent-gold-bright) 28%, transparent)'
          }}
        >
          <h1 className="hero-title" style={{ marginBottom: 8 }}>Policies &amp; <em>playbooks</em></h1>
          <p className="hero-subtitle" style={{ fontSize: 14, maxWidth: 640, margin: '0 auto 20px' }}>
            Leave policy, salary structure, POSH, runbooks — the answers your team keeps asking for.
          </p>

          <div style={{ maxWidth: 540, margin: '0 auto', position: 'relative' }}>
            <Search size={18} style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--atlas-text-secondary)' }} />
            <input
              type="text"
              aria-label="Search knowledge base"
              className="atlas-input"
              placeholder="Search by title, code, keywords, or full text content…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                padding: '12px 14px 12px 42px',
                borderRadius: 10,
                fontSize: 14,
                boxShadow: 'var(--shadow-lg)'
              }}
            />
          </div>
        </section>

        {/* Categories Filter Bar */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--atlas-text-secondary)', textTransform: 'uppercase', marginRight: 4 }}>Categories:</span>
          {['All', ...categories.map(c => c.name)].map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`btn btn-sm ${selectedCategory.toLowerCase() === cat.toLowerCase() ? 'btn-secondary' : 'btn-outline'}`}
              style={{ fontSize: 12, textTransform: 'capitalize', padding: '4px 12px' }}
            >
              {cat}
            </button>
          ))}
        </div>

        {error && (
          <div style={{ padding: '12px 16px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 8, color: 'var(--atlas-danger-strong)', fontSize: 13, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><AlertCircle size={16} />{error}</span>
            <button className="btn btn-outline btn-sm" onClick={loadDocs} style={{ color: 'var(--atlas-danger-strong)', borderColor: 'color-mix(in oklab, var(--status-danger) 30%, transparent)' }}>Retry</button>
          </div>
        )}

        {/* Categories / Documents Grid */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <Loader2 size={24} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
            <p style={{ color: 'var(--atlas-text-secondary)', fontSize: 13 }}>Loading documentation…</p>
          </div>
        ) : docsList.length === 0 ? (
          <div className="atlas-card" style={{ padding: 48, textAlign: 'center', color: 'var(--atlas-text-secondary)' }}>
            <Inbox size={32} style={{ margin: '0 auto 12px', color: 'var(--atlas-text-muted)' }} />
            <h3 style={{ fontSize: 16, color: 'var(--atlas-navy)', marginBottom: 4 }}>No Documents Found</h3>
            <p style={{ fontSize: 13, color: 'var(--atlas-text-muted)', maxWidth: 420, margin: '0 auto 16px' }}>
              {canCreateDoc
                ? 'Publish your team’s first SOP or architecture document.'
                : 'Knowledge documents published across your organization will appear here.'}
            </p>
            {canCreateDoc && (
              <button className="btn btn-primary btn-sm" onClick={openCreate} style={{ gap: 6, margin: '0 auto' }}>
                <Plus size={14} />
                <span>Create First Document</span>
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
            {docsList.map((doc) => (
              <div
                key={doc.id}
                onClick={() => navigate(`/document/${doc.id}`)}
                className="atlas-card"
                style={{ padding: 20, cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', transition: 'all 0.15s' }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <span className="badge badge-navy">{doc.category}</span>
                    <span className="badge badge-yellow">{doc.version}</span>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-navy)', marginBottom: 4 }}>
                    {doc.code}
                  </div>
                  <h3 style={{ fontSize: 16, marginBottom: 8, fontWeight: 700, color: 'var(--atlas-navy)' }}>{doc.title}</h3>
                  <p className="font-editorial" style={{ fontSize: 13, color: 'var(--atlas-text-body-muted)', lineHeight: 1.5, marginBottom: 16 }}>
                    {doc.content ? doc.content.slice(0, 140) + '…' : 'No content available.'}
                  </p>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11, color: 'var(--atlas-text-secondary)', paddingTop: 10, borderTop: '1px solid var(--atlas-border)' }}>
                  <span>Author: <strong>{doc.authorName}</strong></span>
                  <span>Updated {doc.lastUpdated}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: DOCUMENT VIEWER / EDIT (When docId present)
  // =========================================================================
  if (docLoading) {
    return (
      <div className="page-container" style={{ textAlign: 'center', padding: 60 }}>
        <Loader2 size={28} className="animate-spin" style={{ margin: '0 auto 12px', color: 'var(--atlas-navy)' }} />
        <p style={{ color: 'var(--atlas-text-secondary)' }}>Loading document…</p>
      </div>
    );
  }

  if (docError || !currentDoc) {
    return (
      <div className="page-container">
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('/knowledge')} style={{ marginBottom: 16, gap: 6 }}>
          <ArrowLeft size={14} />
          <span>Knowledge Hub</span>
        </button>
        <div className="atlas-card" style={{ padding: 40, textAlign: 'center', border: docError ? '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)' : undefined, background: docError ? 'color-mix(in oklab, var(--status-danger) 4%, transparent)' : undefined }}>
          <AlertCircle size={32} style={{ margin: '0 auto 12px', color: docError ? 'var(--atlas-danger-strong)' : 'var(--atlas-text-muted)' }} />
          <h3 style={{ fontSize: 16, color: docError ? 'var(--atlas-danger-strong)' : 'var(--atlas-navy)', marginBottom: 4 }}>{docError ? 'Failed to load document' : 'Document Not Found'}</h3>
          <p style={{ fontSize: 13, color: 'var(--atlas-text-secondary)', marginBottom: 16 }}>{docError || 'This document does not exist or you do not have permission to view it.'}</p>
          <button className="btn btn-primary btn-sm" onClick={() => docError ? loadDoc(docId!) : navigate('/knowledge')}>{docError ? 'Retry' : 'Back to Hub'}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      <button
        className="btn btn-ghost btn-sm"
        onClick={() => navigate('/knowledge')}
        style={{ marginBottom: 16, gap: 6 }}
      >
        <ArrowLeft size={14} />
        <span>Knowledge Hub</span>
      </button>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2.2fr) minmax(260px, 0.8fr)', gap: 28, alignItems: 'flex-start' }}>
        <div className="atlas-card" style={{ padding: '32px 36px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="badge badge-navy">{currentDoc.category}</span>
              <span className="badge badge-yellow">{currentDoc.version}</span>
              <span className="badge badge-navy">{currentDoc.status}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                className="btn btn-outline btn-sm"
                onClick={() => setShowHistory(true)}
                style={{ gap: 6 }}
                title="View previous revisions and restore"
              >
                <History size={14} />
                <span>Revisions ({versions.length})</span>
              </button>

              {canEdit && (
                <>
                  {!isEditing ? (
                    <>
                      <button className="btn btn-primary btn-sm" onClick={() => setIsEditing(true)} style={{ gap: 4 }}>
                        <Edit3 size={14} />
                        <span>Edit</span>
                      </button>
                      <button className="btn btn-ghost btn-sm" onClick={handleDelete} disabled={deleting} style={{ gap: 4, color: 'var(--status-danger)' }}>
                        {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        <span>Delete</span>
                      </button>
                    </>
                  ) : (
                    <button className="btn btn-ghost btn-sm" onClick={() => setIsEditing(false)} style={{ gap: 4 }}>
                      <X size={14} />
                      <span>Cancel</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--atlas-text-secondary)', marginBottom: 4 }}>
            {currentDoc.code} · {currentDoc.id.slice(0, 8)}…
          </div>

          {restoreNotice && (
            <div style={{ padding: '10px 14px', background: 'color-mix(in oklab, var(--status-active) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-active) 25%, transparent)', borderRadius: 6, color: 'var(--atlas-success-strong)', fontSize: 13, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Check size={16} />
              <span>{restoreNotice}</span>
            </div>
          )}

          {isEditing ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 16 }}>
              {saveError && (
                <div style={{ padding: '8px 10px', background: 'color-mix(in oklab, var(--status-danger) 8%, transparent)', border: '1px solid color-mix(in oklab, var(--status-danger) 20%, transparent)', borderRadius: 6, color: 'var(--atlas-danger-strong)', fontSize: 12, display: 'flex', gap: 6 }}>
                  <AlertCircle size={14} />{saveError}
                </div>
              )}

              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Document Title"
                style={{
                  padding: '10px 14px',
                  borderRadius: 6,
                  border: '1px solid var(--atlas-border)',
                  background: 'var(--atlas-bg)',
                  color: 'var(--atlas-text-primary)',
                  fontSize: 18,
                  fontWeight: 700
                }}
              />

              {/* Mode Tabs & Markdown Toolbar */}
              <div style={{ border: '1px solid var(--atlas-border)', borderRadius: 8, overflow: 'hidden' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 10px',
                    background: 'var(--atlas-surface-muted)',
                    borderBottom: '1px solid var(--atlas-border)',
                    flexWrap: 'wrap',
                    gap: 6
                  }}
                >
                  <div style={{ display: 'flex', gap: 2 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${editTab === 'write' ? 'btn-secondary' : 'btn-ghost'}`}
                      onClick={() => setEditTab('write')}
                      style={{ padding: '4px 10px', fontSize: 12, fontWeight: 700 }}
                    >
                      <Edit3 size={12} style={{ marginRight: 4 }} /> Write
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${editTab === 'preview' ? 'btn-secondary' : 'btn-ghost'}`}
                      onClick={() => setEditTab('preview')}
                      style={{ padding: '4px 10px', fontSize: 12, fontWeight: 700 }}
                    >
                      <Eye size={12} style={{ marginRight: 4 }} /> Preview
                    </button>
                  </div>

                  {editTab === 'write' && (
                    <div style={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('**', '**')} title="Bold" style={{ padding: '4px 6px' }}>
                        <Bold size={13} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('*', '*')} title="Italic" style={{ padding: '4px 6px' }}>
                        <Italic size={13} />
                      </button>
                      <div style={{ width: 1, height: 16, background: 'var(--atlas-border)', margin: '0 2px' }} />
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('# ')} title="Heading 1" style={{ padding: '4px 6px', fontSize: 11, fontWeight: 700 }}>
                        H1
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('## ')} title="Heading 2" style={{ padding: '4px 6px', fontSize: 11, fontWeight: 700 }}>
                        H2
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('### ')} title="Heading 3" style={{ padding: '4px 6px', fontSize: 11, fontWeight: 700 }}>
                        H3
                      </button>
                      <div style={{ width: 1, height: 16, background: 'var(--atlas-border)', margin: '0 2px' }} />
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('- ')} title="Bullet List" style={{ padding: '4px 6px' }}>
                        <List size={13} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('1. ')} title="Numbered List" style={{ padding: '4px 6px' }}>
                        <ListOrdered size={13} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('> ')} title="Blockquote" style={{ padding: '4px 6px' }}>
                        <Quote size={13} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('```\n', '\n```')} title="Code Block" style={{ padding: '4px 6px' }}>
                        <Code size={13} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('[', '](https://)')} title="Link" style={{ padding: '4px 6px' }}>
                        <Link size={13} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => insertFormatting('\n---\n')} title="Divider" style={{ padding: '4px 6px' }}>
                        <Minus size={13} />
                      </button>
                    </div>
                  )}
                </div>

                {editTab === 'write' ? (
                  <textarea
                    id="knowledge-doc-textarea"
                    rows={14}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    placeholder="Document content (supports full Markdown)..."
                    style={{
                      width: '100%',
                      padding: '14px 16px',
                      border: 'none',
                      outline: 'none',
                      background: 'var(--atlas-bg)',
                      color: 'var(--atlas-text-primary)',
                      fontSize: 14,
                      lineHeight: 1.6,
                      resize: 'vertical',
                      fontFamily: 'monospace'
                    }}
                  />
                ) : (
                  <div style={{ padding: '20px 24px', minHeight: 280, background: 'var(--atlas-bg)' }}>
                    <MarkdownViewer content={editContent} />
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button className="btn btn-outline btn-sm" onClick={() => setIsEditing(false)}>Cancel</button>
                <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={saving} style={{ gap: 6 }}>
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  <span>Save Changes</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <h1 style={{ fontSize: 24, marginBottom: 12, color: 'var(--atlas-navy)', fontWeight: 700 }}>
                {currentDoc.title}
              </h1>

              <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12.5, color: 'var(--atlas-text-secondary)', marginBottom: 28, flexWrap: 'wrap' }}>
                <span>Author: <strong>{currentDoc.authorName}</strong></span>
                <span>Last Updated: <strong>{currentDoc.lastUpdated}</strong></span>
                {currentDoc.projectName && <span>Project: <strong>{currentDoc.projectName}</strong></span>}
              </div>

              <div style={{ color: 'var(--atlas-navy)' }}>
                <MarkdownViewer content={currentDoc.content} />
              </div>
            </>
          )}
        </div>

        {/* Right Sidebar: Table of Contents & Related Documents */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Document Outline Card */}
          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 13, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 12, fontWeight: 700 }}>
              Document Outline
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5 }}>
              {(currentDoc.tableOfContents || []).map((section, idx) => (
                <div
                  key={idx}
                  style={{
                    color: idx === 0 ? 'var(--atlas-navy)' : 'var(--atlas-text-secondary)',
                    fontWeight: idx === 0 ? 700 : 400,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <ChevronRight size={13} color={idx === 0 ? 'var(--accent-gold-bright)' : 'var(--atlas-text-muted)'} />
                  <span>{section}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Related Documents Card */}
          <div className="atlas-card" style={{ padding: 20 }}>
            <h3 style={{ fontSize: 13, textTransform: 'uppercase', color: 'var(--atlas-text-secondary)', marginBottom: 12, fontWeight: 700 }}>
              Related Documents ({relatedDocs.length})
            </h3>
            {relatedDocs.length === 0 ? (
              <p style={{ fontSize: 12, color: 'var(--atlas-text-muted)', fontStyle: 'italic', margin: 0 }}>
                No related documents in this category or project yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {relatedDocs.map((rd) => (
                  <div
                    key={rd.id}
                    onClick={() => navigate(`/document/${rd.id}`)}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: 'var(--atlas-bg)',
                      cursor: 'pointer',
                      border: '1px solid var(--atlas-border)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--atlas-navy)' }}>{rd.code}</span>
                      <span className="badge badge-navy" style={{ fontSize: 9.5 }}>{rd.category}</span>
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--atlas-navy)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {rd.title}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Version History Modal */}
      {showHistory && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: 20
          }}
          onClick={() => setShowHistory(false)}
        >
          <div
            className="atlas-card"
            style={{
              width: '100%',
              maxWidth: 820,
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              padding: 0,
              overflow: 'hidden',
              boxShadow: 'var(--shadow-glass)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '18px 24px',
                borderBottom: '1px solid var(--atlas-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'var(--atlas-surface-muted)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <History size={20} color="var(--atlas-yellow)" />
                <div>
                  <h3 style={{ fontSize: 16, fontWeight: 700, color: 'var(--atlas-navy)', margin: 0 }}>
                    Version History & Revision Timeline
                  </h3>
                  <p style={{ fontSize: 12, color: 'var(--atlas-text-secondary)', margin: 0 }}>
                    {currentDoc.title} · Real persisted snapshots
                  </p>
                </div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setShowHistory(false)}>
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr', flex: 1, minHeight: 380, overflow: 'hidden' }}>
              {/* Version List Sidebar */}
              <div style={{ borderRight: '1px solid var(--atlas-border)', overflowY: 'auto', padding: 12, background: 'var(--atlas-bg)' }}>
                {versionsLoading ? (
                  <div style={{ textAlign: 'center', padding: 30 }}>
                    <Loader2 size={20} className="animate-spin" style={{ margin: '0 auto 8px', color: 'var(--atlas-navy)' }} />
                    <p style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>Loading history…</p>
                  </div>
                ) : versions.length === 0 ? (
                  <p style={{ fontSize: 12, color: 'var(--atlas-text-muted)', textAlign: 'center', padding: 20 }}>
                    No prior snapshots recorded yet.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {versions.map((ver, idx) => {
                      const isSelected = selectedVersion?.id === ver.id;
                      return (
                        <div
                          key={ver.id}
                          onClick={() => setSelectedVersion(ver)}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 6,
                            cursor: 'pointer',
                            background: isSelected ? 'var(--atlas-surface-muted)' : 'transparent',
                            border: isSelected ? '1px solid var(--atlas-yellow)' : '1px solid transparent',
                            transition: 'var(--transition-fast)'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                            <span className="badge badge-yellow" style={{ fontSize: 11, padding: '2px 6px' }}>
                              {ver.version}
                            </span>
                            {idx === 0 && (
                              <span style={{ fontSize: 10, color: 'var(--status-active)', fontWeight: 700 }}>
                                Latest
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11.5, color: 'var(--atlas-text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                            <Clock size={11} />
                            <span>{new Date(ver.createdAt).toLocaleDateString()} {new Date(ver.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--atlas-text-muted)', marginTop: 2 }}>
                            By {ver.authorName || 'Teammate'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Version Preview Pane */}
              <div style={{ padding: 24, overflowY: 'auto', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                {selectedVersion ? (
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, paddingBottom: 12, borderBottom: '1px solid var(--atlas-border)' }}>
                      <div>
                        <span className="badge badge-yellow" style={{ marginRight: 8 }}>{selectedVersion.version}</span>
                        <span style={{ fontSize: 12, color: 'var(--atlas-text-secondary)' }}>
                          Saved on {new Date(selectedVersion.createdAt).toLocaleString()} by {selectedVersion.authorName}
                        </span>
                      </div>
                      {canEdit && (
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => handleRestore(selectedVersion)}
                          disabled={restoring}
                          style={{ gap: 6 }}
                        >
                          {restoring ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
                          <span>Restore This Version</span>
                        </button>
                      )}
                    </div>

                    <h2 style={{ fontSize: 20, marginBottom: 12, color: 'var(--atlas-navy)' }}>
                      {selectedVersion.title}
                    </h2>

                    <div style={{ color: 'var(--atlas-navy)' }}>
                      <MarkdownViewer content={selectedVersion.content} />
                    </div>
                  </div>
                ) : (
                  <p style={{ color: 'var(--atlas-text-muted)', textAlign: 'center', padding: 40 }}>
                    Select a version from the timeline to preview.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
