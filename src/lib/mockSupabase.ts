/* eslint-disable @typescript-eslint/no-explicit-any */
import { buildSeedDb, nowIso, SEED_PROFILES } from './mockSeedIndia';
// Dev-only in-memory + sessionStorage-persisted Supabase mock for local testing without external DB.

type Listener = (event: string, session: any) => void;

const SESSION_KEY = 'atlas_local_mock_uid';

const db: Record<string, any[]> = buildSeedDb();

function restoreInitialUser() {
  try {
    const uid = typeof window !== 'undefined' ? window.sessionStorage.getItem(SESSION_KEY) : null;
    if (uid) {
      return db.profiles.find((p) => p.id === uid) || db.profiles[0];
    }
  } catch {
    /* ignore storage restrictions */
  }
  return null;
}

let currentUser: any = restoreInitialUser();
const listeners = new Set<Listener>();

function persistSessionUser(profile: any | null) {
  currentUser = profile;
  try {
    if (typeof window !== 'undefined') {
      if (profile?.id) window.sessionStorage.setItem(SESSION_KEY, profile.id);
      else window.sessionStorage.removeItem(SESSION_KEY);
    }
  } catch {
    /* ignore storage restrictions */
  }
}

function makeSession(profile: any) {
  return {
    access_token: 'local-dev-mock-token',
    refresh_token: 'local-dev-mock-refresh',
    token_type: 'bearer',
    expires_in: 86400,
    user: {
      id: profile.id,
      email: profile.email,
      user_metadata: { name: profile.name, full_name: profile.name },
    },
  };
}

function notify(event: string) {
  const session = currentUser ? makeSession(currentUser) : null;
  for (const fn of listeners) {
    try {
      fn(event, session);
    } catch {
      /* ignore listener errors */
    }
  }
}

// --- PostgREST Select & Relation Parser ---
const FK_MAP: Record<string, Record<string, { table: string; localKey: string; foreignKey: string; isMany?: boolean }>> = {
  profiles: {
    departments: { table: 'departments', localKey: 'department_id', foreignKey: 'id' },
    teams: { table: 'teams', localKey: 'team_id', foreignKey: 'id' },
    manager: { table: 'profiles', localKey: 'manager_id', foreignKey: 'id' },
  },
  projects: {
    owner: { table: 'profiles', localKey: 'owner_id', foreignKey: 'id' },
    project_milestones: { table: 'project_milestones', localKey: 'id', foreignKey: 'project_id', isMany: true },
    project_members: { table: 'project_members', localKey: 'id', foreignKey: 'project_id', isMany: true },
  },
  project_members: {
    user: { table: 'profiles', localKey: 'user_id', foreignKey: 'id' },
    project: { table: 'projects', localKey: 'project_id', foreignKey: 'id' },
  },
  tasks: {
    project: { table: 'projects', localKey: 'project_id', foreignKey: 'id' },
    assignee: { table: 'profiles', localKey: 'assignee_id', foreignKey: 'id' },
    task_checklists: { table: 'task_checklists', localKey: 'id', foreignKey: 'task_id', isMany: true },
  },
  task_checklists: {
    assignee: { table: 'profiles', localKey: 'assignee_id', foreignKey: 'id' },
  },
  task_comments: {
    profiles: { table: 'profiles', localKey: 'author_id', foreignKey: 'id' },
    author: { table: 'profiles', localKey: 'author_id', foreignKey: 'id' },
  },
  task_dependencies: {
    prerequisite: { table: 'tasks', localKey: 'depends_on_task_id', foreignKey: 'id' },
    dependent: { table: 'tasks', localKey: 'task_id', foreignKey: 'id' },
  },
  meetings: {
    project: { table: 'projects', localKey: 'project_id', foreignKey: 'id' },
    lead: { table: 'profiles', localKey: 'lead_id', foreignKey: 'id' },
    decisions: { table: 'decisions', localKey: 'id', foreignKey: 'meeting_id', isMany: true },
    meeting_participants: { table: 'meeting_participants', localKey: 'id', foreignKey: 'meeting_id', isMany: true },
  },
  decisions: {
    author: { table: 'profiles', localKey: 'author_id', foreignKey: 'id' },
    project: { table: 'projects', localKey: 'project_id', foreignKey: 'id' },
  },
  project_doubts: {
    asker: { table: 'profiles', localKey: 'asked_by', foreignKey: 'id' },
    answerer: { table: 'profiles', localKey: 'answered_by', foreignKey: 'id' },
    task: { table: 'tasks', localKey: 'task_id', foreignKey: 'id' },
  },
  leave_requests: {
    requester: { table: 'profiles', localKey: 'user_id', foreignKey: 'id' },
    reviewer: { table: 'profiles', localKey: 'reviewed_by', foreignKey: 'id' },
  },
  hr_onboarding: {
    user: { table: 'profiles', localKey: 'user_id', foreignKey: 'id' },
    items: { table: 'hr_onboarding_items', localKey: 'id', foreignKey: 'onboarding_id', isMany: true },
  },
  hr_offboarding: {
    user: { table: 'profiles', localKey: 'user_id', foreignKey: 'id' },
    items: { table: 'hr_offboarding_items', localKey: 'id', foreignKey: 'offboarding_id', isMany: true },
  },
  knowledge_documents: {
    category: { table: 'knowledge_categories', localKey: 'category_id', foreignKey: 'id' },
    author: { table: 'profiles', localKey: 'author_id', foreignKey: 'id' },
    project: { table: 'projects', localKey: 'project_id', foreignKey: 'id' },
  },
  knowledge_document_versions: {
    author: { table: 'profiles', localKey: 'author_id', foreignKey: 'id' },
  },
  files: {
    owner: { table: 'profiles', localKey: 'owner_id', foreignKey: 'id' },
    project: { table: 'projects', localKey: 'project_id', foreignKey: 'id' },
  },
  partners: {
    owner: { table: 'profiles', localKey: 'owner_id', foreignKey: 'id' },
  },
  announcements: {
    author: { table: 'profiles', localKey: 'author_id', foreignKey: 'id' },
  },
  messages: {
    author: { table: 'profiles', localKey: 'author_id', foreignKey: 'id' },
  },
  audit_logs: {
    actor: { table: 'profiles', localKey: 'actor_id', foreignKey: 'id' },
  },
  calendar_events: {
    project: { table: 'projects', localKey: 'project_id', foreignKey: 'id' },
  },
};

function splitTopLevelSelect(selectExpr: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of selectExpr) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function hydrateRow(table: string, row: any, selectExpr?: string): any {
  const out: any = { ...row };
  if (!selectExpr || selectExpr.trim() === '*') return out;

  const tokens = splitTopLevelSelect(selectExpr);
  const tableRelations = FK_MAP[table] || {};

  for (const token of tokens) {
    const parenIdx = token.indexOf('(');
    if (parenIdx === -1) continue;

    const head = token.slice(0, parenIdx).trim();
    const inner = token.slice(parenIdx + 1, token.lastIndexOf(')')).trim();

    // e.g. "requester:profiles!user_id" or "departments:department_id" or "project:projects!inner" or "items:hr_onboarding_items"
    const colonIdx = head.indexOf(':');
    const alias = colonIdx >= 0 ? head.slice(0, colonIdx).trim() : head.split('!')[0].trim();
    const relSpec = colonIdx >= 0 ? head.slice(colonIdx + 1).trim() : head.trim();
    const [targetOrCol, hintPart] = relSpec.split('!');

    let rel = tableRelations[alias];
    if (!rel) {
      // Dynamic fallback for common patterns
      const cleanTable = targetOrCol.endsWith('_id') ? (targetOrCol === 'department_id' ? 'departments' : targetOrCol === 'team_id' ? 'teams' : 'profiles') : targetOrCol;
      const guessedFk = hintPart && hintPart !== 'inner' ? hintPart : targetOrCol.endsWith('_id') ? targetOrCol : `${cleanTable.replace(/s$/, '')}_id`;
      rel = { table: cleanTable, localKey: guessedFk, foreignKey: 'id', isMany: false };
    }

    const relatedRows = db[rel.table] || [];
    if (rel.isMany) {
      if (inner === 'count') {
        const count = relatedRows.filter((r) => r[rel.foreignKey] === row[rel.localKey]).length;
        out[alias] = [{ count }];
      } else {
        out[alias] = relatedRows
          .filter((r) => r[rel.foreignKey] === row[rel.localKey])
          .map((r) => hydrateRow(rel.table, r, inner));
      }
    } else {
      const match = relatedRows.find((r) => r[rel.foreignKey] === row[rel.localKey]);
      out[alias] = match ? hydrateRow(rel.table, match, inner) : null;
    }
  }

  return out;
}

function evalSimpleCond(row: any, expr: string): boolean {
  const trimmed = expr.trim();
  if (trimmed.startsWith('and(') && trimmed.endsWith(')')) {
    const inner = splitTopLevelSelect(trimmed.slice(4, -1));
    return inner.every((sub) => evalSimpleCond(row, sub));
  }
  const firstDot = trimmed.indexOf('.');
  if (firstDot < 0) return true;
  const field = trimmed.slice(0, firstDot);
  const rest = trimmed.slice(firstDot + 1);
  const secondDot = rest.indexOf('.');
  if (secondDot < 0) return true;
  const op = rest.slice(0, secondDot);
  const val = rest.slice(secondDot + 1);
  const rowVal = field.includes('->>') ? row[field.split('->>')[0]]?.[field.split('->>')[1]] : row[field];

  if (op === 'eq') return String(rowVal ?? '') === val;
  if (op === 'neq') return String(rowVal ?? '') !== val;
  if (op === 'ilike') {
    const needle = val.replace(/^%|%$/g, '').toLowerCase();
    return String(rowVal ?? '').toLowerCase().includes(needle);
  }
  if (op === 'in') {
    const list = val.replace(/^\(|\)$/g, '').split(',').map((s) => s.trim());
    return list.includes(String(rowVal ?? ''));
  }
  return true;
}

class MockQueryBuilder {
  private table: string;
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private selectExpr = '*';
  private payload: any = null;
  private filters: Array<(row: any) => boolean> = [];
  private orders: Array<{ col: string; asc: boolean }> = [];
  private limitCount: number | null = null;
  private singleMode: 'none' | 'single' | 'maybeSingle' = 'none';
  private wantCount = false;
  private headOnly = false;

  constructor(table: string) {
    this.table = table;
    if (!db[this.table]) db[this.table] = [];
  }

  select(cols = '*', opts?: { count?: string; head?: boolean }) {
    this.selectExpr = cols;
    if (opts?.count) this.wantCount = true;
    if (opts?.head) this.headOnly = true;
    return this;
  }
  insert(rows: any) {
    this.op = 'insert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  update(values: any) {
    this.op = 'update';
    this.payload = values;
    return this;
  }
  upsert(rows: any) {
    this.op = 'upsert';
    this.payload = Array.isArray(rows) ? rows : [rows];
    return this;
  }
  delete() {
    this.op = 'delete';
    return this;
  }

  eq(col: string, val: any) {
    this.filters.push((r) => r[col] === val);
    return this;
  }
  neq(col: string, val: any) {
    this.filters.push((r) => r[col] !== val);
    return this;
  }
  in(col: string, vals: any[]) {
    this.filters.push((r) => Array.isArray(vals) && vals.includes(r[col]));
    return this;
  }
  is(col: string, val: any) {
    this.filters.push((r) => (r[col] ?? null) === val);
    return this;
  }
  gt(col: string, val: any) {
    this.filters.push((r) => r[col] > val);
    return this;
  }
  gte(col: string, val: any) {
    this.filters.push((r) => r[col] >= val);
    return this;
  }
  lt(col: string, val: any) {
    this.filters.push((r) => r[col] < val);
    return this;
  }
  lte(col: string, val: any) {
    this.filters.push((r) => r[col] <= val);
    return this;
  }
  ilike(col: string, pattern: string) {
    const needle = String(pattern).replace(/%/g, '').toLowerCase();
    this.filters.push((r) => String(r[col] ?? '').toLowerCase().includes(needle));
    return this;
  }
  like(col: string, pattern: string) {
    return this.ilike(col, pattern);
  }
  contains(col: string, val: any) {
    this.filters.push((r) => Array.isArray(r[col]) && Array.isArray(val) && val.every((v) => r[col].includes(v)));
    return this;
  }
  overlaps() {
    return this;
  }
  or(expr: string) {
    const conds = splitTopLevelSelect(expr);
    this.filters.push((r) => conds.some((c) => evalSimpleCond(r, c)));
    return this;
  }
  not(col: string, op: string, val: any) {
    if (op === 'is') this.filters.push((r) => (r[col] ?? null) !== val);
    else this.filters.push((r) => r[col] !== val);
    return this;
  }
  filter() {
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push({ col, asc: opts?.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.limitCount = n;
    return this;
  }
  range(from: number, to: number) {
    this.limitCount = to - from + 1;
    return this;
  }
  single() {
    this.singleMode = 'single';
    return this;
  }
  maybeSingle() {
    this.singleMode = 'maybeSingle';
    return this;
  }

  private exec() {
    const rows = db[this.table] || [];
    let result: any[] = [];

    if (this.op === 'select') {
      result = rows.filter((r) => this.filters.every((fn) => fn(r)));
      for (const o of this.orders) {
        result.sort((a, b) => {
          if (a[o.col] === b[o.col]) return 0;
          return (a[o.col] > b[o.col] ? 1 : -1) * (o.asc ? 1 : -1);
        });
      }
      if (this.limitCount !== null) result = result.slice(0, this.limitCount);
    } else if (this.op === 'insert' || this.op === 'upsert') {
      const inserted = this.payload.map((item: any) => ({
        id: item.id || `${this.table}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        created_at: item.created_at || nowIso(),
        updated_at: item.updated_at || nowIso(),
        ...item,
      }));
      db[this.table].push(...inserted);
      result = inserted;
    } else if (this.op === 'update') {
      result = [];
      db[this.table] = rows.map((r) => {
        if (this.filters.every((fn) => fn(r))) {
          const updated = { ...r, ...this.payload, updated_at: nowIso() };
          result.push(updated);
          return updated;
        }
        return r;
      });
    } else if (this.op === 'delete') {
      const kept: any[] = [];
      for (const r of rows) {
        if (this.filters.every((fn) => fn(r))) result.push(r);
        else kept.push(r);
      }
      db[this.table] = kept;
    }

    const hydrated = this.headOnly ? [] : result.map((r) => hydrateRow(this.table, r, this.selectExpr));

    if (this.singleMode === 'single' || this.singleMode === 'maybeSingle') {
      return {
        data: hydrated[0] ?? null,
        error: null,
        count: this.wantCount ? result.length : null,
      };
    }
    return {
      data: this.headOnly ? null : hydrated,
      error: null,
      count: this.wantCount ? result.length : null,
    };
  }

  then(resolve: (val: any) => any, reject?: (err: any) => any) {
    return Promise.resolve(this.exec()).then(resolve, reject);
  }
}

export function createMockSupabaseClient(): any {
  console.info('[Atlas] Running with LOCAL DEV MOCK backend (no external Supabase required).');

  return {
    auth: {
      async getSession() {
        return { data: { session: currentUser ? makeSession(currentUser) : null }, error: null };
      },
      async getUser() {
        return { data: { user: currentUser ? makeSession(currentUser).user : null }, error: null };
      },
      async signInWithPassword({ email }: { email: string; password: string }) {
        const cleanEmail = String(email || 'admin@atlas.dev').trim().toLowerCase();
        let profile = db.profiles.find((p) => p.email.toLowerCase() === cleanEmail);
        if (!profile) {
          profile = {
            ...SEED_PROFILES[0],
            id: `u-local-${Date.now()}`,
            email: cleanEmail,
            name: cleanEmail.split('@')[0].replace(/[._-]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          };
          db.profiles.push(profile);
        }
        persistSessionUser(profile);
        const session = makeSession(profile);
        notify('SIGNED_IN');
        return { data: { user: session.user, session }, error: null };
      },
      async signUp({ email, options }: { email: string; password: string; options?: any }) {
        const cleanEmail = String(email).trim().toLowerCase();
        const name = options?.data?.name || cleanEmail.split('@')[0];
        const profile = {
          ...SEED_PROFILES[0],
          id: `u-local-${Date.now()}`,
          email: cleanEmail,
          name,
          role: 'admin',
        };
        db.profiles.push(profile);
        persistSessionUser(profile);
        const session = makeSession(profile);
        notify('SIGNED_IN');
        return { data: { user: session.user, session }, error: null };
      },
      async signOut() {
        persistSessionUser(null);
        notify('SIGNED_OUT');
        return { error: null };
      },
      async resetPasswordForEmail() {
        return { data: {}, error: null };
      },
      async updateUser() {
        return { data: { user: currentUser ? makeSession(currentUser).user : null }, error: null };
      },
      onAuthStateChange(cb: Listener) {
        listeners.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => listeners.delete(cb),
            },
          },
        };
      },
    },
    from(table: string) {
      return new MockQueryBuilder(table);
    },
    async rpc(fnName: string, args: any) {
      if (fnName === 'send_notification' && args) {
        db.notifications.unshift({
          id: `n-${Date.now()}`,
          user_id: args.p_user_id || args.user_id || currentUser?.id,
          title: args.p_title || 'Notification',
          message: args.p_message || '',
          type: args.p_type || 'system',
          link: args.p_link || '/notifications',
          is_read: false,
          created_at: nowIso(),
        });
      }
      if (fnName === 'next_record_code' && args) {
        const codes = ((db as any)[args.p_table] || []).map((r: any) => Number(String(r.code || '').match(/-(\d+)$/)?.[1] || 0));
        return { data: `${args.p_prefix}-${Math.max(100, ...codes) + 1}`, error: null };
      }
      if (fnName === 'is_product_owner') return { data: false, error: null };
      if (fnName === 'request_access') return { data: null, error: { code: 'P0001', message: 'Requests are saved in the database, which this demo runs without.' } };
      if (fnName === 'is_finance') return { data: false, error: null };
      if (fnName === 'pay_rights') {
        const role = (db as any).profiles?.find((p: any) => p.id === currentUser?.id)?.role;
        return { data: { is_finance: false, can_pay: ['super_admin', 'admin', 'hr'].includes(role), finance: [] }, error: null };
      }
      if (fnName === 'people_for_task') {
        const d = db as any;
        const task = (d.tasks || []).find((t: any) => t.id === args?.p_task);
        const team = new Set<string>([
          ...(d.project_members || []).filter((m: any) => m.project_id === args?.p_project).map((m: any) => m.user_id),
          (d.projects || []).find((p: any) => p.id === args?.p_project)?.owner_id,
          task?.assignee_id,
        ].filter(Boolean));
        const rows = (d.profiles || []).filter((p: any) => team.has(p.id) && (p.account_status || 'active') === 'active');
        return { data: rows.map((p: any) => ({ id: p.id, name: p.name, email: p.email, avatar_url: p.avatar_url, is_guest: p.role === 'guest', on_project: true, can_add: false })), error: null };
      }
      if (['refer_candidate', 'apply_for_job', 'withdraw_my_application'].includes(fnName)) {
        return { data: null, error: { message: 'Referrals are saved in the database, which this demo runs without.' } };
      }
      if (fnName === 'calculate_payroll_run') {
        return { data: null, error: { message: 'Payroll is calculated in the database, which this demo runs without.' } };
      }
      return { data: null, error: null };
    },
    functions: {
      async invoke(name?: string, opts?: { body?: any }) {
        if (name === 'extensions') {
          const { handleMockExtensions } = await import('./mockExtensions');
          return handleMockExtensions(opts?.body, currentUser?.role);
        }
        return { data: { ok: true, mode: 'local-mock' }, error: null };
      },
    },
    storage: {
      from() {
        return {
          async upload(path: string) {
            return { data: { path }, error: null };
          },
          async list() {
            return { data: [], error: null };
          },
          async remove() {
            return { data: [], error: null };
          },
          getPublicUrl(path: string) {
            return { data: { publicUrl: `https://localhost/${path}` } };
          },
          async createSignedUrl(path: string) {
            return { data: { signedUrl: `https://localhost/${path}` }, error: null };
          },
        };
      },
    },
    channel() {
      const ch: any = {
        on: () => ch,
        subscribe: (cb?: (status: string) => void) => {
          cb?.('SUBSCRIBED');
          return ch;
        },
        unsubscribe: async () => 'ok',
      };
      return ch;
    },
    async removeChannel() {
      return 'ok';
    },
  };
}
