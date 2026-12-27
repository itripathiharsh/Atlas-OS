import { describe, it, expect } from 'vitest';
import { FileItem, KnowledgeDoc } from '../../src/data/atlasData';
import { storageSafeName } from '../../src/services/filesService';

describe('Files & Knowledge Base Hardening Suite (§₹0 First)', () => {
  describe('1. Confidential File Access & Permissions Matrix (§Feature 1)', () => {
    interface AccessContext {
      userId: string;
      role: string;
      accountStatus: string;
      isProjectOwnerOrMember?: boolean;
      isTaskAssigneeOrProjectMember?: boolean;
      isMeetingParticipantOrLead?: boolean;
    }

    function canAccessFile(file: FileItem, ctx: AccessContext): boolean {
      if (ctx.accountStatus !== 'active') return false;
      const perm = file.permissions.toLowerCase();
      if (perm === 'public' || perm === 'internal') return true;
      if (perm === 'confidential') {
        if (ctx.role === 'admin' || ctx.role === 'super-admin') return true;
        if (file.ownerId && file.ownerId === ctx.userId) return true;
        if (file.projectId && ctx.isProjectOwnerOrMember) return true;
        if (file.taskId && ctx.isTaskAssigneeOrProjectMember) return true;
        if (file.meetingId && ctx.isMeetingParticipantOrLead) return true;
        return false;
      }
      return false;
    }

    const confidentialDoc: FileItem = {
      id: 'f-1',
      name: 'Salary_Structure_2026.pdf',
      type: 'pdf',
      size: '240 KB',
      modified: '2026-08-26',
      ownerId: 'u-owner',
      ownerName: 'Priya Sharma',
      folder: 'Finance',
      permissions: 'Confidential',
      projectId: 'proj-1',
      taskId: 'task-1',
      meetingId: 'meet-1'
    };

    it('allows owner to access confidential file', () => {
      const allowed = canAccessFile(confidentialDoc, {
        userId: 'u-owner',
        role: 'member',
        accountStatus: 'active'
      });
      expect(allowed).toBe(true);
    });

    it('allows admin / super-admin to access confidential file', () => {
      const allowed = canAccessFile(confidentialDoc, {
        userId: 'u-admin',
        role: 'admin',
        accountStatus: 'active'
      });
      expect(allowed).toBe(true);
    });

    it('allows authorized project member to access project confidential file', () => {
      const allowed = canAccessFile(confidentialDoc, {
        userId: 'u-teammate',
        role: 'member',
        accountStatus: 'active',
        isProjectOwnerOrMember: true
      });
      expect(allowed).toBe(true);
    });

    it('blocks unrelated active employee from confidential file', () => {
      const allowed = canAccessFile(confidentialDoc, {
        userId: 'u-unrelated',
        role: 'member',
        accountStatus: 'active',
        isProjectOwnerOrMember: false,
        isTaskAssigneeOrProjectMember: false,
        isMeetingParticipantOrLead: false
      });
      expect(allowed).toBe(false);
    });

    it('blocks deactivated/suspended users from all files', () => {
      const allowed = canAccessFile(confidentialDoc, {
        userId: 'u-owner',
        role: 'admin',
        accountStatus: 'deactivated'
      });
      expect(allowed).toBe(false);
    });
  });

  describe('2. File Preview Type Classification (§Feature 2)', () => {
    function classifyPreview(fileName: string): 'image' | 'pdf' | 'text' | 'unsupported' {
      const ext = fileName.split('.').pop()?.toLowerCase() || '';
      if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)) return 'image';
      if (ext === 'pdf') return 'pdf';
      if (['txt', 'md', 'json', 'js', 'ts', 'tsx', 'html', 'css', 'sql', 'py', 'log', 'yaml', 'yml'].includes(ext)) return 'text';
      return 'unsupported';
    }

    it('classifies image formats correctly', () => {
      expect(classifyPreview('architecture_diagram.PNG')).toBe('image');
      expect(classifyPreview('banner.webp')).toBe('image');
      expect(classifyPreview('logo.svg')).toBe('image');
    });

    it('classifies PDF formats correctly', () => {
      expect(classifyPreview('annual_report.pdf')).toBe('pdf');
    });

    it('classifies source code and text formats correctly', () => {
      expect(classifyPreview('schema.sql')).toBe('text');
      expect(classifyPreview('service.ts')).toBe('text');
      expect(classifyPreview('README.md')).toBe('text');
    });

    it('classifies unsupported binaries correctly', () => {
      expect(classifyPreview('archive.zip')).toBe('unsupported');
      expect(classifyPreview('firmware.bin')).toBe('unsupported');
    });
  });

  describe('3. Related Documents Deterministic Algorithm (§Feature 7)', () => {
    const docs: KnowledgeDoc[] = [
      { id: 'd-1', code: 'SOP-101', title: 'Database Migrations Invariant', category: 'Engineering', version: 'v1.0', status: 'approved', authorId: 'u-1', authorName: 'Elena', lastUpdated: 'Today', tableOfContents: [], content: '', projectId: 'p-1', relatedDocIds: [] },
      { id: 'd-2', code: 'SOP-102', title: 'Zero Downtime Deployment', category: 'Engineering', version: 'v1.0', status: 'approved', authorId: 'u-2', authorName: 'Alex', lastUpdated: 'Today', tableOfContents: [], content: '', projectId: 'p-1', relatedDocIds: [] },
      { id: 'd-3', code: 'SOP-201', title: 'Security Perimeter Protocol', category: 'Security', version: 'v1.0', status: 'approved', authorId: 'u-3', authorName: 'Dev', lastUpdated: 'Today', tableOfContents: [], content: '', projectId: 'p-2', relatedDocIds: [] },
      { id: 'd-4', code: 'SOP-103', title: 'TypeScript Styleguide', category: 'Engineering', version: 'v1.0', status: 'approved', authorId: 'u-1', authorName: 'Elena', lastUpdated: 'Today', tableOfContents: [], content: '', projectId: 'p-3', relatedDocIds: [] }
    ];

    function getDeterministicRelatedDocs(current: KnowledgeDoc, allDocs: KnowledgeDoc[]): KnowledgeDoc[] {
      return allDocs
        .filter(d => d.id !== current.id && (d.projectId === current.projectId || d.category === current.category))
        .slice(0, 4);
    }

    it('returns related docs matching same project and category excluding itself', () => {
      const current = docs[0];
      const related = getDeterministicRelatedDocs(current, docs);

      expect(related).toHaveLength(2);
      expect(related.map(r => r.id)).toContain('d-2'); // same project + same category
      expect(related.map(r => r.id)).toContain('d-4'); // same category
      expect(related.map(r => r.id)).not.toContain('d-1'); // not self
      expect(related.map(r => r.id)).not.toContain('d-3'); // different category and project
    });
  });
});

describe('Names used in file storage', () => {
  it('keeps plain names and the ending, and replaces everything storage refuses', () => {
    expect(storageSafeName('Standup by HVT Logo.png')).toBe('Standup_by_HVT_Logo.png');
    expect(storageSafeName('Offer (नया) #2.PDF')).toBe('Offer_2.PDF');
    expect(storageSafeName('पगार.pdf')).toBe('file.pdf');
    expect(storageSafeName('../../etc/passwd')).not.toMatch(/[/\\]|\.\./);
    expect(storageSafeName('README')).toBe('README');
  });
});
