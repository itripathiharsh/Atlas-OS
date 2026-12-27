import React, { useState, useEffect, Suspense, lazy } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { EchoWidget } from './components/echo/EchoWidget';
import { onEchoEntitlementChange } from './services/echoService';
import { ADDON_ROUTE_MAP, AddonCatalogItem, addonsService, onAddonsChange } from './services/addonsService';
import { QuickCreateModal } from './components/QuickCreateModal';
import { withViewTransition } from './lib/viewTransition';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './context/ToastContext';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AtlasLogo } from './components/AtlasLogo';
import { AuthScreens } from './screens/AuthScreens';
import { SystemScreens } from './screens/SystemScreens';
import { accessControlService } from './services/accessControlService';
import { ALL_ROUTES } from './data/routeDirectory';
import { canOpenPage } from './lib/pageAccess';

// Code-split Lazy Screens
const MyWorkScreen = lazy(() => import('./screens/MyWorkScreen').then((m) => ({ default: m.MyWorkScreen })));
const TaskDetailScreen = lazy(() => import('./screens/TaskDetailScreen').then((m) => ({ default: m.TaskDetailScreen })));
const ProjectsScreen = lazy(() => import('./screens/ProjectsScreen').then((m) => ({ default: m.ProjectsScreen })));
const PeopleScreen = lazy(() => import('./screens/PeopleScreen').then((m) => ({ default: m.PeopleScreen })));
const HROperationsScreen = lazy(() => import('./screens/HROperationsScreen').then((m) => ({ default: m.HROperationsScreen })));
const AttendanceScreen = lazy(() => import('./screens/AttendanceScreen').then((m) => ({ default: m.AttendanceScreen })));
const PayrollScreen = lazy(() => import('./screens/PayrollScreen').then((m) => ({ default: m.PayrollScreen })));
const PerformanceScreen = lazy(() => import('./screens/PerformanceScreen').then((m) => ({ default: m.PerformanceScreen })));
const TalentAssetsScreen = lazy(() => import('./screens/TalentAssetsScreen').then((m) => ({ default: m.TalentAssetsScreen })));
const CEOCommandCenterScreen = lazy(() => import('./screens/CEOCommandCenterScreen').then((m) => ({ default: m.CEOCommandCenterScreen })));
const CalendarScreen = lazy(() => import('./screens/CalendarScreen').then((m) => ({ default: m.CalendarScreen })));
const MeetingsScreen = lazy(() => import('./screens/MeetingsScreen').then((m) => ({ default: m.MeetingsScreen })));
const KnowledgeScreen = lazy(() => import('./screens/KnowledgeScreen').then((m) => ({ default: m.KnowledgeScreen })));
const FilesScreen = lazy(() => import('./screens/FilesScreen').then((m) => ({ default: m.FilesScreen })));
const CommunicationScreen = lazy(() => import('./screens/CommunicationScreen').then((m) => ({ default: m.CommunicationScreen })));
const PartnershipsScreen = lazy(() => import('./screens/PartnershipsScreen').then((m) => ({ default: m.PartnershipsScreen })));
const AvailabilityScreen = lazy(() => import('./screens/AvailabilityScreen').then((m) => ({ default: m.AvailabilityScreen })));
const LeaveScreen = lazy(() => import('./screens/LeaveScreen').then((m) => ({ default: m.LeaveScreen })));
const ExtensionsScreen = lazy(() => import('./screens/ExtensionsScreen').then((m) => ({ default: m.ExtensionsScreen })));
const HirewiseScreen = lazy(() => import('./screens/HirewiseScreen').then((m) => ({ default: m.HirewiseScreen })));
const AddonUnavailableScreen = lazy(() => import('./screens/AddonUnavailableScreen').then((m) => ({ default: m.AddonUnavailableScreen })));
const AddonModuleScreen = lazy(() => import('./screens/AddonModuleScreen').then((m) => ({ default: m.AddonModuleScreen })));
const EmployeeOnboardingScreen = lazy(() => import('./screens/EmployeeOnboardingScreen').then((m) => ({ default: m.EmployeeOnboardingScreen })));
const CandidateOnboardingPortal = lazy(() => import('./screens/CandidateOnboardingPortal').then((m) => ({ default: m.CandidateOnboardingPortal })));
const PayrollExpenseIntelScreen = lazy(() => import('./screens/PayrollExpenseIntelScreen').then((m) => ({ default: m.PayrollExpenseIntelScreen })));
const PeopleIntelligenceScreen = lazy(() => import('./screens/PeopleIntelligenceScreen').then((m) => ({ default: m.PeopleIntelligenceScreen })));
const DocumentIntelligenceScreen = lazy(() => import('./screens/DocumentIntelligenceScreen').then((m) => ({ default: m.DocumentIntelligenceScreen })));
const PerformanceOkrsScreen = lazy(() => import('./screens/PerformanceOkrsScreen').then((m) => ({ default: m.PerformanceOkrsScreen })));
const LmsScreen = lazy(() => import('./screens/LmsScreen').then((m) => ({ default: m.LmsScreen })));
const IntegrationHubScreen = lazy(() => import('./screens/IntegrationHubScreen').then((m) => ({ default: m.IntegrationHubScreen })));
const LandingScreen = lazy(() => import('./screens/LandingScreen'));
const TermsScreen = lazy(() => import('./screens/TermsScreen'));
const ContactScreen = lazy(() => import('./screens/ContactScreen'));
const AccessRequestsScreen = lazy(() => import('./screens/AccessRequestsScreen'));
const NotificationsScreen = lazy(() => import('./screens/NotificationsScreen').then((m) => ({ default: m.NotificationsScreen })));
const InsightsScreen = lazy(() => import('./screens/InsightsScreen').then((m) => ({ default: m.InsightsScreen })));
const AdminScreen = lazy(() => import('./screens/AdminScreen').then((m) => ({ default: m.AdminScreen })));
const ApprovalsScreen = lazy(() => import('./screens/ApprovalsScreen').then((m) => ({ default: m.ApprovalsScreen })));
const MyTeamScreen = lazy(() => import('./screens/MyTeamScreen').then((m) => ({ default: m.MyTeamScreen })));
const ExpensesScreen = lazy(() => import('./screens/ExpensesScreen').then((m) => ({ default: m.ExpensesScreen })));
const DocumentsScreen = lazy(() => import('./screens/DocumentsScreen').then((m) => ({ default: m.DocumentsScreen })));
const ReportsScreen = lazy(() => import('./screens/ReportsScreen').then((m) => ({ default: m.ReportsScreen })));
const RequestsScreen = lazy(() => import('./screens/RequestsScreen').then((m) => ({ default: m.RequestsScreen })));
const ImportExportScreen = lazy(() => import('./screens/ImportExportScreen').then((m) => ({ default: m.ImportExportScreen })));
const SearchScreen = lazy(() => import('./screens/SearchScreen').then((m) => ({ default: m.SearchScreen })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      gcTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const AUTH_PATHS = ['/login', '/signup', '/forgot', '/reset', '/setup', '/invite'];

const SINGULAR_REDIRECTS: Record<string, string> = {
  '/task': '/my-work',
  '/project': '/projects',
  '/person': '/people',
  '/organisation': '/people?view=chart',
  '/department': '/people?view=chart',
  '/team': '/people?view=chart',
  '/document': '/knowledge',
  '/file': '/files',
  '/announcement': '/announcements',
  '/discussion': '/discussions',
  '/partner': '/partnerships',
  '/meeting': '/meetings',
  '/my-work/tasks': '/my-work',
  '/my-work/projects': '/projects',
  '/intern': '/my-work',
};

/** Pages that search and the menu do not list. */
const UNLISTED_TITLES: Record<string, string> = { '/terms': 'Terms of use', '/contact': 'Request access', '/admin/access-requests': 'Access requests' };

/** Pages that moved: the chart now lives in the Directory, and the intern page is part of My Work. */
const movedTo = (path: string): string | undefined =>
  SINGULAR_REDIRECTS[path] ?? (/^\/(organisation|department|team)\//.test(path) ? '/people?view=chart' : /^\/people\/intern(\/|$)/.test(path) ? '/my-work' : undefined);

const ScreenLoadingFallback: React.FC = () => (
  <div aria-busy="true" aria-label="Loading" style={{ padding: '1rem 1.25rem 2rem' }}>
    <div className="skeleton" style={{ height: 176, borderRadius: 'var(--radius-xl)', marginBottom: '1.25rem' }} />
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skeleton" style={{ height: 104, borderRadius: 'var(--radius-lg)' }} />
      ))}
    </div>
    <div className="skeleton" style={{ height: 320, borderRadius: 'var(--radius-lg)' }} />
  </div>
);

function AppContent() {
  const { user, loading, authNotice } = useAuth();
  const [currentPath, setCurrentPath] = useState<string>(window.location.pathname === '/' ? '/' : window.location.pathname);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const [echoEnabled, setEchoEnabled] = useState<boolean>(false);
  const [addonsCatalog, setAddonsCatalog] = useState<AddonCatalogItem[]>([]);
  const [addonsLoaded, setAddonsLoaded] = useState<boolean>(false);
  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [initialCreateType, setInitialCreateType] = useState<'task' | 'project' | 'meeting' | 'doc' | 'announcement'>('task');
  const [initialDocCategory, setInitialDocCategory] = useState('');

  const navigate = (path: string) => {
    if (path === window.location.pathname) return;
    window.history.pushState({}, '', path);
    withViewTransition(() => {
      // Read it now, not before: Back may have been pressed while this change was starting.
      setCurrentPath(window.location.pathname);
      setMobileNavOpen(false);
    });
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const match = ALL_ROUTES.find((r) => r.path === currentPath);
    const named = UNLISTED_TITLES[currentPath] ?? match?.title;
    document.title = named ? `${named} · Atlas` : 'Atlas · The people OS for teams everywhere';
  }, [currentPath]);

  const openCreate = (typeOverride?: 'task' | 'project' | 'meeting' | 'doc' | 'announcement', docCategory = '') => {
    setInitialDocCategory(docCategory);
    if (typeOverride) {
      setInitialCreateType(typeOverride);
    } else if (currentPath.startsWith('/my-work') || currentPath.startsWith('/task')) {
      setInitialCreateType('task');
    } else if (currentPath.startsWith('/meetings') || currentPath.startsWith('/calendar') || currentPath.startsWith('/meeting')) {
      setInitialCreateType('meeting');
    } else if (currentPath.startsWith('/projects') || currentPath.startsWith('/project')) {
      setInitialCreateType('project');
    } else if (currentPath.startsWith('/knowledge') || currentPath.startsWith('/document')) {
      setInitialCreateType('doc');
    } else if (currentPath.startsWith('/announcements')) {
      setInitialCreateType('announcement');
    } else {
      setInitialCreateType('task');
    }
    setCreateOpen(true);
  };

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const accessGranted = !!user && user.account_status === 'active';

  const refreshAddons = React.useCallback(() => {
    if (!accessGranted) {
      setEchoEnabled(false);
      setAiOpen(false);
      setAddonsCatalog([]);
      setAddonsLoaded(false);
      return;
    }
    addonsService.getCatalog().then((list) => {
      setAddonsCatalog(list);
      setAddonsLoaded(true);
      const echoOn = Boolean(list.find((a) => a.id === 'atlas_echo')?.runtime_access);
      setEchoEnabled(echoOn);
      if (!echoOn) setAiOpen(false);
    }).catch(() => {
      setEchoEnabled(false);
      setAddonsLoaded(true);
    });
  }, [accessGranted]);

  useEffect(() => {
    refreshAddons();
    const unsub1 = onEchoEntitlementChange(refreshAddons);
    const unsub2 = onAddonsChange(refreshAddons);
    return () => {
      unsub1();
      unsub2();
    };
  }, [refreshAddons]);
  useEffect(() => {
    const target = accessGranted && AUTH_PATHS.includes(currentPath) ? '/my-work' : movedTo(currentPath);
    if (target) {
      window.history.replaceState({}, '', target);
      setCurrentPath(target.split('?')[0]);
    }
  }, [accessGranted, currentPath]);

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--surface-canvas)',
          gap: 22,
        }}
      >
        <div className="animate-float">
          <AtlasLogo size="xl" theme="auto" showBadge={true} />
        </div>
        <div className="progress-bar-container" style={{ width: 160, height: 3 }}>
          <div className="progress-fill" style={{ width: '100%', animationDuration: '1.6s' }} />
        </div>
        <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Preparing your workspace…</span>
      </div>
    );
  }

  if (currentPath === '/welcome' || (!user && currentPath === '/')) {
    return (
      <Suspense fallback={<div style={{ minHeight: '100dvh', background: '#08070A' }} />}>
        <LandingScreen navigate={navigate} signedIn={accessGranted} />
      </Suspense>
    );
  }

  if (currentPath === '/terms') {
    return (
      <Suspense fallback={<div style={{ minHeight: '100dvh', background: '#08070A' }} />}>
        <TermsScreen navigate={navigate} signedIn={accessGranted} />
      </Suspense>
    );
  }

  if (currentPath === '/contact') {
    return (
      <Suspense fallback={<div style={{ minHeight: '100dvh', background: '#08070A' }} />}>
        <ContactScreen navigate={navigate} signedIn={accessGranted} />
      </Suspense>
    );
  }

  // Public token-gated Candidate Pre-Joining Portal (NO Atlas login required)
  if (currentPath.startsWith('/onboard-invite/')) {
    const inviteToken = currentPath.split('/onboard-invite/')[1]?.split('/')[0] || '';
    return (
      <Suspense fallback={<div style={{ minHeight: '100dvh', background: 'var(--surface-canvas)' }} />}>
        <CandidateOnboardingPortal token={inviteToken} />
      </Suspense>
    );
  }

  if (!user) {
    const authType =
      currentPath === '/forgot'
        ? 'forgot'
        : currentPath === '/reset'
        ? 'reset'
        : currentPath === '/setup'
        ? 'setup'
        : currentPath === '/invite'
        ? 'invite'
        : 'login';

    return <AuthScreens key={currentPath} screenType={authType} initialMode={currentPath === '/signup' ? 'signup' : 'login'} navigate={navigate} notice={authNotice} />;
  }

  if (user.account_status === 'pending') {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--surface-canvas)' }}>
        <SystemScreens type="pending" navigate={navigate} />
      </div>
    );
  }

  if (user.account_status !== 'active') {
    return (
      <div style={{ minHeight: '100dvh', background: 'var(--surface-canvas)' }}>
        <SystemScreens type="denied" navigate={navigate} />
      </div>
    );
  }

  const renderScreen = () => {
    // The owner of the product may have any role here, so this page checks for itself who is asking.
    if (currentPath === '/admin/access-requests') return <AccessRequestsScreen navigate={navigate} />;
    if (user && !canOpenPage(user, currentPath)) {
      return <SystemScreens type="denied" navigate={navigate} />;
    }
    if (
      currentPath === '/' ||
      AUTH_PATHS.includes(currentPath) ||
      currentPath === '/my-work'
    ) {
      return <MyWorkScreen navigate={navigate} openCreate={() => openCreate('task')} />;
    }

    if (movedTo(currentPath)) {
      return null; // redirected in an effect — never set state during render
    }

    if (currentPath.startsWith('/task/')) {
      return <TaskDetailScreen taskId={currentPath.split('/')[2]} navigate={navigate} />;
    }
    if (currentPath === '/projects') {
      return <ProjectsScreen navigate={navigate} openCreate={() => openCreate('project')} />;
    }
    if (currentPath.startsWith('/project/')) {
      const parts = currentPath.split('/');
      return (
        <ProjectsScreen
          projectId={parts[2]}
          subTab={(parts[3] as any) || 'overview'}
          navigate={navigate}
          openCreate={() => openCreate('project')}
        />
      );
    }

    if (currentPath === '/executive' || currentPath.startsWith('/executive/') || currentPath === '/people/ceo') {
      if (!accessControlService.canAccessCEOWorkspace(user)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <CEOCommandCenterScreen navigate={navigate} />;
    }
    if (currentPath === '/people/hr' || currentPath.startsWith('/people/hr/') || currentPath === '/people/hr-operations') {
      if (!accessControlService.isHR(user)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <HROperationsScreen navigate={navigate} />;
    }

    // 2026 HRMS Core Modules
    if (currentPath === '/attendance' || currentPath.startsWith('/attendance/')) {
      return <AttendanceScreen navigate={navigate} />;
    }
    if (currentPath === '/payroll' || currentPath.startsWith('/payroll/')) {
      return <PayrollScreen navigate={navigate} />;
    }
    if (currentPath === '/performance' || currentPath.startsWith('/performance/')) {
      return <PerformanceScreen navigate={navigate} />;
    }
    if (currentPath === '/talent' || currentPath.startsWith('/talent/')) {
      return <TalentAssetsScreen navigate={navigate} hirewiseEnabled={!!addonsCatalog.find((a) => a.id === 'hirewise')?.runtime_access} />;
    }

    if (currentPath === '/people') {
      return <PeopleScreen navigate={navigate} />;
    }
    if (currentPath.startsWith('/person/')) {
      return <PeopleScreen personId={currentPath.split('/')[2]} navigate={navigate} />;
    }
    if (currentPath === '/calendar') {
      return <CalendarScreen navigate={navigate} openCreate={() => openCreate('meeting')} />;
    }
    if (currentPath === '/meetings') {
      return <MeetingsScreen navigate={navigate} openCreate={() => openCreate('meeting')} />;
    }
    if (currentPath.startsWith('/meeting/')) {
      const parts = currentPath.split('/');
      return (
        <MeetingsScreen
          meetingId={parts[2]}
          subTab={(parts[3] as any) || 'decisions'}
          navigate={navigate}
          openCreate={() => openCreate('meeting')}
        />
      );
    }
    if (currentPath === '/knowledge' || currentPath.startsWith('/knowledge/')) {
      return <KnowledgeScreen subView="hub" navigate={navigate} openCreate={(category) => openCreate('doc', category)} />;
    }
    if (currentPath.startsWith('/document/')) {
      const parts = currentPath.split('/');
      const sub = parts[3] === 'edit' ? 'edit' : parts[3] === 'history' ? 'history' : 'doc';
      return <KnowledgeScreen docId={parts[2]} subView={sub as any} navigate={navigate} openCreate={(category) => openCreate('doc', category)} />;
    }
    if (currentPath === '/files' || currentPath.startsWith('/files/') || currentPath.startsWith('/file/')) {
      const fileId = currentPath.startsWith('/file/') ? currentPath.split('/')[2] : undefined;
      return <FilesScreen fileId={fileId} navigate={navigate} />;
    }
    if (
      currentPath === '/announcements' ||
      currentPath.startsWith('/announcement/') ||
      currentPath === '/discussions' ||
      currentPath.startsWith('/discussion/')
    ) {
      const annId = currentPath.startsWith('/announcement/') ? currentPath.split('/')[2] : undefined;
      const sub = currentPath.includes('discussion') ? 'discussions' : 'announcements';
      return (
        <CommunicationScreen
          announcementId={annId}
          subView={sub as any}
          navigate={navigate}
          openCreate={() => openCreate('announcement')}
        />
      );
    }
    if (
      currentPath === '/partnerships' ||
      currentPath.startsWith('/partnerships/') ||
      currentPath.startsWith('/partner/') ||
      currentPath.startsWith('/contact/')
    ) {
      if (user && !accessControlService.canAccessRoute(user, 'partnerships')) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      const partnerId = currentPath.startsWith('/partner/') ? currentPath.split('/')[2] : undefined;
      return <PartnershipsScreen partnerId={partnerId} navigate={navigate} />;
    }
    if (currentPath === '/availability' || currentPath.startsWith('/availability/')) {
      return <AvailabilityScreen navigate={navigate} openCreate={() => setCreateOpen(true)} />;
    }
    if (currentPath === '/leave' || currentPath.startsWith('/leave/')) {
      return <LeaveScreen navigate={navigate} />;
    }
    if (currentPath === '/add-ons') {
      return <ExtensionsScreen navigate={navigate} />;
    }
    // Entitlement-gated module add-on routes (/add-ons/duedate, /add-ons/hirewise, etc.)
    if (currentPath.startsWith('/add-ons/')) {
      const matched = ADDON_ROUTE_MAP.find((m) => currentPath === m.prefix || currentPath.startsWith(`${m.prefix}/`));
      if (matched) {
        if (!addonsLoaded) return <ScreenLoadingFallback />;
        const item = addonsCatalog.find((a) => a.id === matched.pluginId);
        if (!item?.runtime_access) {
          return <AddonUnavailableScreen name={matched.name} isAdmin={user?.role === 'super_admin' || user?.role === 'admin'} navigate={navigate} />;
        }
        if (item.id === 'hirewise') {
          return <HirewiseScreen navigate={navigate} onboardingEnabled={!!addonsCatalog.find((a) => a.id === 'employee_onboarding')?.runtime_access} />;
        }
        return <AddonModuleScreen addon={item} navigate={navigate} onRefresh={refreshAddons} />;
      }
    }
    // Entitlement-gated full add-on screens (/onboarding, /payroll-intel, /people-intel)
    if (currentPath === '/onboarding' || currentPath.startsWith('/onboarding/')) {
      if (!addonsLoaded) return <ScreenLoadingFallback />;
      const item = addonsCatalog.find((a) => a.id === 'employee_onboarding');
      if (!item?.runtime_access) {
        return <AddonUnavailableScreen name="Employee Onboarding" isAdmin={user?.role === 'super_admin' || user?.role === 'admin'} navigate={navigate} />;
      }
      return <EmployeeOnboardingScreen navigate={navigate} />;
    }
    if (currentPath === '/payroll-intel' || currentPath.startsWith('/payroll-intel/')) {
      if (!addonsLoaded) return <ScreenLoadingFallback />;
      const item = addonsCatalog.find((a) => a.id === 'payroll_expense_intel');
      if (!item?.runtime_access) {
        return <AddonUnavailableScreen name="Payroll & Expense Intelligence" isAdmin={user?.role === 'super_admin' || user?.role === 'admin'} navigate={navigate} />;
      }
      return <PayrollExpenseIntelScreen navigate={navigate} />;
    }
    if (currentPath === '/people-intel' || currentPath.startsWith('/people-intel/')) {
      if (!addonsLoaded) return <ScreenLoadingFallback />;
      const item = addonsCatalog.find((a) => a.id === 'people_intelligence');
      if (!item?.runtime_access) {
        return <AddonUnavailableScreen name="People Intelligence" isAdmin={user?.role === 'super_admin' || user?.role === 'admin'} navigate={navigate} />;
      }
      if (user && !accessControlService.isHR(user) && !accessControlService.isCEO(user)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <PeopleIntelligenceScreen navigate={navigate} />;
    }
    if (currentPath === '/doc-intel' || currentPath.startsWith('/doc-intel/')) {
      if (!addonsLoaded) return <ScreenLoadingFallback />;
      const item = addonsCatalog.find((a) => a.id === 'document_intelligence');
      if (!item?.runtime_access) {
        return <AddonUnavailableScreen name="Document Intelligence" isAdmin={user?.role === 'super_admin' || user?.role === 'admin'} navigate={navigate} />;
      }
      return <DocumentIntelligenceScreen navigate={navigate} />;
    }
    if (currentPath === '/performance-okrs' || currentPath.startsWith('/performance-okrs/')) {
      if (!addonsLoaded) return <ScreenLoadingFallback />;
      const item = addonsCatalog.find((a) => a.id === 'performance_okrs');
      if (!item?.runtime_access) {
        return <AddonUnavailableScreen name="Performance & OKRs" isAdmin={user?.role === 'super_admin' || user?.role === 'admin'} navigate={navigate} />;
      }
      return <PerformanceOkrsScreen navigate={navigate} />;
    }
    if (currentPath === '/lms' || currentPath.startsWith('/lms/') || currentPath === '/add-ons/lms') {
      if (!addonsLoaded) return <ScreenLoadingFallback />;
      const item = addonsCatalog.find((a) => a.id === 'atlas_learn');
      if (!item?.runtime_access) {
        return <AddonUnavailableScreen name="Learning Management (LMS)" isAdmin={user?.role === 'super_admin' || user?.role === 'admin'} navigate={navigate} />;
      }
      return <LmsScreen navigate={navigate} />;
    }
    if (currentPath === '/integrations' || currentPath.startsWith('/integrations/')) {
      if (!addonsLoaded) return <ScreenLoadingFallback />;
      const item = addonsCatalog.find((a) => a.id === 'integration_hub');
      if (!item?.runtime_access) {
        return <AddonUnavailableScreen name="Integration Hub" isAdmin={user?.role === 'super_admin' || user?.role === 'admin'} navigate={navigate} />;
      }
      if (user && !accessControlService.isHR(user) && !accessControlService.isCEO(user)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <IntegrationHubScreen navigate={navigate} />;
    }
    if (currentPath === '/notifications' || currentPath.startsWith('/notifications/')) {
      return <NotificationsScreen navigate={navigate} />;
    }
    if (currentPath === '/insights' || currentPath.startsWith('/insights/')) {
      if (user && !accessControlService.canAccessRoute(user, 'insights')) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <InsightsScreen navigate={navigate} />;
    }
    if (currentPath === '/approvals' || currentPath.startsWith('/approvals/')) {
      return <ApprovalsScreen navigate={navigate} />;
    }
    if (currentPath === '/my-team' || currentPath.startsWith('/my-team/')) {
      return <MyTeamScreen navigate={navigate} />;
    }
    if (currentPath === '/expenses' || currentPath.startsWith('/expenses/')) {
      return <ExpensesScreen navigate={navigate} />;
    }
    if (currentPath === '/documents' || currentPath.startsWith('/documents/')) {
      return <DocumentsScreen navigate={navigate} />;
    }
    if (currentPath === '/reports' || currentPath.startsWith('/reports/')) {
      return <ReportsScreen navigate={navigate} />;
    }
    if (currentPath === '/requests' || currentPath.startsWith('/requests/')) {
      return <RequestsScreen navigate={navigate} />;
    }
    if (currentPath === '/import-export' || currentPath.startsWith('/import-export/')) {
      if (user && !accessControlService.isHR(user)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <ImportExportScreen navigate={navigate} />;
    }
    if (currentPath === '/admin' || currentPath.startsWith('/admin/')) {
      if (user && !accessControlService.canAccessRoute(user, 'admin')) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <AdminScreen navigate={navigate} />;
    }
    if (currentPath === '/assistant' || currentPath.startsWith('/assistant/')) {
      if (!echoEnabled) {
        return (
          <div className="page-container">
            <div className="atlas-card card-body stack" style={{ maxWidth: 520, margin: '40px auto', textAlign: 'center' }}>
              <h2>Atlas Echo is not enabled</h2>
              <p className="card-sub">An organisation administrator can activate the Atlas Echo add-on from the Add-ons page.</p>
              {canOpenPage(user, '/add-ons') && <div><button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/add-ons')}>Go to Add-ons</button></div>}
            </div>
          </div>
        );
      }
      return <SearchScreen navigate={navigate} openAI={() => setAiOpen(true)} />;
    }
    if (currentPath === '/search' || currentPath.startsWith('/search/')) {
      return <SearchScreen navigate={navigate} openAI={echoEnabled ? () => setAiOpen(true) : () => navigate('/add-ons')} />;
    }
    if (currentPath === '/settings') {
      return <SystemScreens type="settings" navigate={navigate} />;
    }
    if (currentPath === '/denied') {
      return <SystemScreens type="denied" navigate={navigate} />;
    }
    if (currentPath === '/error') {
      return <SystemScreens type="error" navigate={navigate} />;
    }

    return <SystemScreens type="404" navigate={navigate} />;
  };

  return (
    <div className="app-container">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <Sidebar
        currentPath={currentPath}
        navigate={navigate}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        onOpenSearch={() => setSearchOpen(true)}
      />

      <div className="main-wrapper">
        <TopBar
          currentPath={currentPath}
          navigate={navigate}
          openSearch={() => setSearchOpen(true)}
          openAI={echoEnabled ? () => setAiOpen(true) : undefined}
          echoEnabled={echoEnabled}
          openCreate={user?.role === 'guest' ? undefined : () => setCreateOpen(true)}
          mobileNavOpen={mobileNavOpen}
          onToggleMobileNav={() => setMobileNavOpen((prev) => !prev)}
        />

        <main id="main-content" tabIndex={-1} style={{ flex: 1, outline: 'none' }}>
          <ErrorBoundary resetKey={currentPath}>
            <Suspense fallback={<ScreenLoadingFallback />}>{renderScreen()}</Suspense>
          </ErrorBoundary>
        </main>
      </div>

      <CommandPaletteModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} navigate={navigate} />
      {echoEnabled && (
        <EchoWidget isOpen={aiOpen} onOpen={() => setAiOpen(true)} onClose={() => setAiOpen(false)} currentPath={currentPath}
          onAddKey={() => { setAiOpen(false); navigate('/add-ons?echo=key'); window.dispatchEvent(new CustomEvent('atlas:echo-key')); }} />
      )}
      <QuickCreateModal
        key={`${initialCreateType}-${createOpen}`}
        isOpen={createOpen}
        initialType={initialCreateType}
        initialDocCategory={initialDocCategory}
        onClose={() => setCreateOpen(false)}
        navigate={navigate}
      />
    </div>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <ToastProvider>
            <ErrorBoundary fallbackTitle="Atlas could not open">
              <AppContent />
            </ErrorBoundary>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
