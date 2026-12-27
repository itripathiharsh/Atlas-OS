/**
 * Local-dev stand-in for the add-on registry (plugin_registry + org_plugins).
 * The entries mirror the rows seeded by migrations 039, 042, 045, 046, 047 and 048;
 * keep them in step when a migration changes the registry.
 * On/off state and config persist in localStorage. Atlas Echo keeps its own switch in echoService.
 */
import type { AddonCatalogItem } from '../services/addonsService';

const STORE_KEY = 'atlas_mock_addons';

type RegistryRow = Pick<
  AddonCatalogItem,
  'id' | 'name' | 'category' | 'description' | 'tagline' | 'icon' | 'version' | 'requires_secret' | 'availability_status' | 'features' | 'route_paths' | 'nav_label' | 'sort_order'
>;

interface AddonState {
  enabled: boolean;
  config: Record<string, unknown>;
  connected_at: string | null;
  disabled_at: string | null;
}

const row = (r: Omit<RegistryRow, 'version' | 'requires_secret' | 'availability_status'> & Partial<RegistryRow>): RegistryRow => ({
  version: '1.0.0',
  requires_secret: false,
  availability_status: 'available',
  ...r,
});

const REGISTRY: RegistryRow[] = [
  row({
    id: 'atlas_echo', name: 'Atlas Echo', category: 'ai_assistant', icon: 'sparkles', version: '1.2.0', requires_secret: true, sort_order: 10,
    description: 'AI-powered conversational workplace assistant with role-scoped HR queries, chunked policy RAG, streaming answers, confirmation cards, and admin analytics.',
    tagline: 'AI workplace assistant with live RBAC tool calling',
    features: ['Role-scoped employee, manager, HR & admin queries', 'Ranked policy & handbook RAG with citations', 'Action confirmation cards & CSV exports', 'Usage, cost, prompt versioning & feedback console'],
    route_paths: ['/assistant'], nav_label: null,
  }),
  row({
    id: 'employee_onboarding', name: 'Employee Onboarding', category: 'hr_lifecycle', icon: 'user-plus', sort_order: 15,
    description: 'Manages the full joining journey: configurable 10-stage onboarding checklists, sensitive document verification, role-assigned tasks, welcome kit, asset allocation, and probation reviews.',
    tagline: 'Pre-joining docs, checklists, assets & probation',
    features: ['10-stage onboarding journey & reusable templates', 'PAN, Aadhaar, bank & KYC document verification', 'Auto-assigned HR, IT, Manager & Finance tasks', 'IT asset allocation & probation review tracking'],
    route_paths: ['/onboarding'], nav_label: 'Onboarding',
  }),
  row({
    id: 'document_intelligence', name: 'Document Intelligence', category: 'doc_intel', icon: 'scan-search', sort_order: 22,
    description: 'Shared OCR text extraction, classification, field validation, duplicate detection, human verification queue, and expiry reminders integrated with Core Documents & Onboarding.',
    tagline: 'Classification, extraction, validation & expiry tracking',
    features: ['PAN, Aadhaar, Passport, DL & Bank extraction pipeline', 'Required-field, format, expiry & duplicate validation', 'HR side-by-side verification & correction audit trail', 'Shared service for Core Documents & Employee Onboarding'],
    route_paths: ['/doc-intel'], nav_label: 'Doc Intel',
  }),
  row({
    id: 'performance_okrs', name: 'Performance & OKRs', category: 'performance', icon: 'target', sort_order: 24,
    description: 'Full goal alignment, multi-type OKRs (%, numeric, milestone, binary), review cycles, truly anonymous 360 feedback, competency frameworks linked to LMS, and audited PIP management.',
    tagline: 'OKRs, reviews, anonymous 360, competencies & PIPs',
    features: ['Org/dept/team/individual OKRs with 4 KR calculation modes', 'Quarterly, half-yearly & annual review cycles', 'Truly anonymous 360 feedback & continuous recognition', 'Competency gap matrix linked to LMS & private PIPs'],
    route_paths: ['/performance-okrs'], nav_label: 'OKRs & Perf',
  }),
  row({
    id: 'payroll_expense_intel', name: 'Payroll & Expense Intelligence', category: 'finance_intel', icon: 'shield-alert', sort_order: 25,
    description: 'Read-only validation, anomaly detection, MoM variance, duplicate claim screening, budget vs actual analysis, and forecasting built cleanly over Atlas Core payroll & expense data.',
    tagline: 'Payroll validation, anomaly scans & cost forecasts',
    features: ['Automated payroll & salary-structure variance scans', 'Duplicate claim, missing receipt & policy-cap flags', 'Month-on-month, dept & budget-vs-actual reports', 'Audited anomaly review workflow & CSV exports'],
    route_paths: ['/payroll-intel'], nav_label: 'Payroll Intel',
  }),
  row({
    id: 'duedate', name: 'Duedate', category: 'compliance', icon: 'calendar-clock', availability_status: 'beta', sort_order: 30,
    description: 'Statutory compliance calendar tracking PF, ESI, PT, TDS, GST, and labour filing deadlines with owner assignments and reminder schedules.',
    tagline: 'India statutory compliance & filing calendar',
    features: ['Monthly PF, ESI, PT & TDS filing calendar', 'Entity & branch-level obligation tracking', 'Owner reminders & evidence checklist', 'Audit-ready compliance history'],
    route_paths: ['/add-ons/duedate'], nav_label: 'Duedate',
  }),
  row({
    id: 'integration_hub', name: 'Integration Hub', category: 'integration', icon: 'plug', sort_order: 30,
    description: 'Central connection management for WhatsApp Business, Tally exports, Google Workspace, Microsoft 365, Slack, and custom APIs/webhooks built on Core API v1 and HMAC webhooks.',
    tagline: 'External connectors, Tally exports, sync & retries',
    features: ['WhatsApp Business, Tally, Google, M365, Slack & REST', 'Real Tally-compatible payroll & expense XML exports', 'Field mappings, idempotent event sync & dead-letter queue', 'Credential rotation & zero-secret-leak execution logs'],
    route_paths: ['/integrations'], nav_label: 'Integrations',
  }),
  row({
    id: 'people_intelligence', name: 'People Intelligence', category: 'workforce_intel', icon: 'line-chart', sort_order: 35,
    description: 'Privacy-safe workforce analytics covering headcount distribution, attrition trends, absenteeism, manager ratios, retention patterns, forecasting, and data-backed insights.',
    tagline: 'Headcount, attrition, absenteeism & forecasts',
    features: ['Headcount, tenure & employment-type distribution', 'Turnover, exit tenure & hiring-vs-exit trends', 'Aggregate absenteeism & leave utilisation', 'Clearly labeled forecasts & data-backed insights'],
    route_paths: ['/people-intel'], nav_label: 'People Intel',
  }),
  row({
    id: 'hirewise', name: 'Hirewise', category: 'talent', icon: 'user-plus', availability_status: 'beta', sort_order: 40,
    description: 'Public careers portal, employee referral tracking, and structured hiring pipeline integrated with Atlas Core onboarding.',
    tagline: 'Careers portal, referrals & hiring pipeline',
    features: ['Branded careers site & job board', 'Employee referral links & rewards tracker', 'Candidate stage tracking & interview scorecards', 'One-click conversion to employee record'],
    route_paths: ['/add-ons/hirewise'], nav_label: 'Hirewise',
  }),
  row({
    id: 'pulse', name: 'Pulse', category: 'engagement', icon: 'heart-pulse', availability_status: 'beta', sort_order: 50,
    description: 'Anonymous employee engagement surveys, eNPS tracking, sentiment trends, and action planning across departments.',
    tagline: 'Anonymous engagement surveys & eNPS',
    features: ['Anonymous pulse & eNPS survey cycles', 'Department-level participation analytics', 'Minimum-threshold privacy protection', 'Action plans & trend comparison'],
    route_paths: ['/add-ons/pulse'], nav_label: 'Pulse',
  }),
  row({
    id: 'deskly', name: 'Deskly', category: 'workplace', icon: 'building', availability_status: 'beta', sort_order: 60,
    description: 'Hybrid workplace desk booking, meeting room reservations, and visitor pass check-in tied to branch offices.',
    tagline: 'Desk, room booking & visitor management',
    features: ['Hot-desk & floor booking by branch', 'Meeting room conflict-free reservations', 'Visitor pre-registration & check-in log', 'Utilisation & occupancy reporting'],
    route_paths: ['/add-ons/deskly'], nav_label: 'Deskly',
  }),
  row({
    id: 'standup', name: 'Standup', category: 'productivity', icon: 'message-square-text', availability_status: 'beta', sort_order: 70,
    description: 'Asynchronous daily check-ins for distributed teams with blocker flagging, streaks, and manager digest summaries.',
    tagline: 'Async daily check-ins & blocker digests',
    features: ['Scheduled async daily/weekly prompts', 'Blocker escalation to project owners', 'Team digest & participation tracking', 'Works across IST and global timezones'],
    route_paths: ['/add-ons/standup'], nav_label: 'Standup',
  }),
  row({
    id: 'atlas_learn', name: 'Learning Management (LMS)', category: 'learning', icon: 'graduation-cap', sort_order: 80,
    description: 'Full course catalog, modules & lessons, role/onboarding learning paths, server-graded assessments, retake policies, completion certificates, and competency-gap recommendations.',
    tagline: 'Courses, learning paths, quizzes & certificates',
    features: ['Courses, modules & multi-format lessons (video/PDF/text/link)', 'Mandatory & optional learning paths for onboarding & roles', 'Server-graded assessments, attempt limits & retakes', 'Completion certificates & Performance skill-gap links'],
    route_paths: ['/lms'], nav_label: 'LMS',
  }),
];

function load(): Record<string, AddonState> {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function save(state: Record<string, AddonState>) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable: state lasts for this call only */
  }
}

/** The demo starts with every add-on on, so all of them can be explored. */
const initial = (): AddonState => ({ enabled: true, config: {}, connected_at: null, disabled_at: null });

export function mockAddonCatalog(echoEnabled: boolean): AddonCatalogItem[] {
  const state = load();
  return REGISTRY.map((r) => {
    const s = state[r.id] ?? initial();
    const enabled = r.id === 'atlas_echo' ? echoEnabled : s.enabled;
    return {
      ...r,
      is_core: false,
      dependencies: [],
      config_schema: { configurable: true },
      enabled,
      entitlement_source: 'dev_manual',
      subscription_status: 'manual_dev',
      expires_at: null,
      config: s.config,
      connected_at: s.connected_at,
      disabled_at: s.disabled_at,
      updated_at: s.connected_at ?? s.disabled_at,
      runtime_access: enabled,
    };
  });
}

function patch(id: string, change: (s: AddonState) => AddonState): AddonState {
  if (!REGISTRY.some((r) => r.id === id)) throw new Error(`Unknown add-on: ${id}`);
  const state = load();
  state[id] = change(state[id] ?? initial());
  save(state);
  return state[id];
}

export function mockSetAddonEnabled(id: string, enabled: boolean): void {
  const now = new Date().toISOString();
  patch(id, (s) => ({ ...s, enabled, connected_at: enabled ? now : s.connected_at, disabled_at: enabled ? null : now }));
}

export function mockUpdateAddonConfig(id: string, config: Record<string, unknown>): Record<string, unknown> {
  return patch(id, (s) => ({ ...s, config: { ...s.config, ...config } })).config;
}
