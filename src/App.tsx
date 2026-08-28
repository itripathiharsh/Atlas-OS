import React, { useState, useEffect, Suspense, lazy } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { AtlasAIAssistantDrawer } from './components/AtlasAIAssistantDrawer';
import { QuickCreateModal } from './components/QuickCreateModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './context/ToastContext';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AtlasLogo } from './components/AtlasLogo';
import { AuthScreens } from './screens/AuthScreens';
import { SystemScreens } from './screens/SystemScreens';
import { accessControlService } from './services/accessControlService';

// Code-split Lazy Screens (§Phase 4 Code Splitting)
const MyWorkScreen = lazy(() => import('./screens/MyWorkScreen').then(m => ({ default: m.MyWorkScreen })));
const TaskDetailScreen = lazy(() => import('./screens/TaskDetailScreen').then(m => ({ default: m.TaskDetailScreen })));
const ProjectsScreen = lazy(() => import('./screens/ProjectsScreen').then(m => ({ default: m.ProjectsScreen })));
const PeopleScreen = lazy(() => import('./screens/PeopleScreen').then(m => ({ default: m.PeopleScreen })));
const HROperationsScreen = lazy(() => import('./screens/HROperationsScreen').then(m => ({ default: m.HROperationsScreen })));
const InternWorkspaceScreen = lazy(() => import('./screens/InternWorkspaceScreen').then(m => ({ default: m.InternWorkspaceScreen })));
const CEOCommandCenterScreen = lazy(() => import('./screens/CEOCommandCenterScreen').then(m => ({ default: m.CEOCommandCenterScreen })));
const CalendarScreen = lazy(() => import('./screens/CalendarScreen').then(m => ({ default: m.CalendarScreen })));
const MeetingsScreen = lazy(() => import('./screens/MeetingsScreen').then(m => ({ default: m.MeetingsScreen })));
const KnowledgeScreen = lazy(() => import('./screens/KnowledgeScreen').then(m => ({ default: m.KnowledgeScreen })));
const FilesScreen = lazy(() => import('./screens/FilesScreen').then(m => ({ default: m.FilesScreen })));
const CommunicationScreen = lazy(() => import('./screens/CommunicationScreen').then(m => ({ default: m.CommunicationScreen })));
const PartnershipsScreen = lazy(() => import('./screens/PartnershipsScreen').then(m => ({ default: m.PartnershipsScreen })));
const AvailabilityScreen = lazy(() => import('./screens/AvailabilityScreen').then(m => ({ default: m.AvailabilityScreen })));
const LeaveScreen = lazy(() => import('./screens/LeaveScreen').then(m => ({ default: m.LeaveScreen })));
const NotificationsScreen = lazy(() => import('./screens/NotificationsScreen').then(m => ({ default: m.NotificationsScreen })));
const InsightsScreen = lazy(() => import('./screens/InsightsScreen').then(m => ({ default: m.InsightsScreen })));
const AdminScreen = lazy(() => import('./screens/AdminScreen').then(m => ({ default: m.AdminScreen })));
const SearchScreen = lazy(() => import('./screens/SearchScreen').then(m => ({ default: m.SearchScreen })));

// TanStack Query Client Configuration (§Phase 7)
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      gcTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1
    }
  }
});

const AUTH_PATHS = ['/login', '/forgot', '/reset', '/setup', '/invite'];

const ScreenLoadingFallback: React.FC = () => (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '50vh', gap: 12 }}>
    <div style={{ width: 28, height: 28, border: '3px solid rgba(252, 163, 17, 0.2)', borderTopColor: 'var(--atlas-yellow)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
    <span style={{ fontSize: 13, color: 'var(--atlas-text-secondary)' }}>Loading view…</span>
  </div>
);

function AppContent() {
  const { user, loading, authNotice } = useAuth();
  const [currentPath, setCurrentPath] = useState<string>(
    window.location.pathname === '/' ? '/' : window.location.pathname
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [searchOpen, setSearchOpen] = useState<boolean>(false);
  const [aiOpen, setAiOpen] = useState<boolean>(false);
  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [initialCreateType, setInitialCreateType] = useState<'task' | 'project' | 'meeting' | 'doc' | 'announcement'>('task');

  // Sync state with browser navigation
  const navigate = (path: string) => {
    window.history.pushState({}, '', path);
    setCurrentPath(path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCreate = (typeOverride?: 'task' | 'project' | 'meeting' | 'doc' | 'announcement') => {
    if (typeOverride) {
      setInitialCreateType(typeOverride);
    } else {
      if (currentPath.startsWith('/my-work') || currentPath.startsWith('/task')) setInitialCreateType('task');
      else if (currentPath.startsWith('/meetings') || currentPath.startsWith('/calendar') || currentPath.startsWith('/meeting')) setInitialCreateType('meeting');
      else if (currentPath.startsWith('/projects') || currentPath.startsWith('/project')) setInitialCreateType('project');
      else if (currentPath.startsWith('/knowledge') || currentPath.startsWith('/document')) setInitialCreateType('doc');
      else if (currentPath.startsWith('/announcements')) setInitialCreateType('announcement');
      else setInitialCreateType('task');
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
  useEffect(() => {
    if (accessGranted && AUTH_PATHS.includes(currentPath)) {
      navigate('/my-work');
    }
  }, [accessGranted, currentPath]);

  // Show loading spinner during auth initialization
  if (loading) {
    return (
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--atlas-navy)',
        color: 'var(--atlas-white)',
        gap: 16
      }}>
        <AtlasLogo size="xl" theme="dark" showBadge={true} />
        <span style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', letterSpacing: '0.04em' }}>Initializing workspace…</span>
      </div>
    );
  }

  // AUTHENTICATION GATE
  if (!user) {
    const authType =
      currentPath === '/forgot' ? 'forgot'
        : currentPath === '/reset' ? 'reset'
        : currentPath === '/setup' ? 'setup'
        : currentPath === '/invite' ? 'invite'
        : 'login';

    return <AuthScreens screenType={authType} navigate={navigate} notice={authNotice} />;
  }

  // ACCOUNT STATUS GATE
  if (user.account_status === 'pending') {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--atlas-bg)' }}>
        <SystemScreens type="pending" navigate={navigate} />
      </div>
    );
  }

  if (user.account_status !== 'active') {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--atlas-bg)' }}>
        <SystemScreens type="denied" navigate={navigate} />
      </div>
    );
  }

  // Render main screen component based on path
  const renderScreen = () => {
    // 6. My Work — primary landing page (also serves '/' so legacy links land here)
    if (
      currentPath === '/' ||
      AUTH_PATHS.includes(currentPath) ||
      currentPath === '/my-work' ||
      currentPath === '/my-work/tasks' ||
      currentPath === '/my-work/projects'
    ) {
      return <MyWorkScreen navigate={navigate} openCreate={() => openCreate('task')} openAI={() => setAiOpen(true)} />;
    }

    // Singular routes without an ID → redirect to their list equivalents
    const SINGULAR_REDIRECTS: Record<string, string> = {
      '/task': '/my-work',
      '/project': '/projects',
      '/person': '/people',
      '/department': '/organisation',
      '/team': '/organisation',
      '/document': '/knowledge',
      '/file': '/files',
      '/announcement': '/announcements',
      '/discussion': '/discussions',
      '/partner': '/partnerships',
      '/contact': '/partnerships',
      '/meeting': '/meetings',
    };
    if (SINGULAR_REDIRECTS[currentPath]) {
      navigate(SINGULAR_REDIRECTS[currentPath]);
      return null;
    }

    // 9. Task Detail (/task/:id)
    if (currentPath.startsWith('/task/')) {
      const taskId = currentPath.split('/')[2];
      return <TaskDetailScreen taskId={taskId} navigate={navigate} />;
    }

    // 11. Projects Overview
    if (currentPath === '/projects') {
      return <ProjectsScreen navigate={navigate} openCreate={() => openCreate('project')} />;
    }

    // 12-19. Project Detail
    if (currentPath.startsWith('/project/')) {
      const parts = currentPath.split('/');
      const projId = parts[2];
      const subTab = (parts[3] as any) || 'overview';
      return <ProjectsScreen projectId={projId} subTab={subTab} navigate={navigate} openCreate={() => openCreate('project')} />;
    }

    // 20-21. Executive, People Directory, HR & Intern Workspaces
    if (currentPath === '/executive' || currentPath.startsWith('/executive/') || currentPath === '/people/ceo') {
      if (!accessControlService.canAccessCEOWorkspace(user)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <CEOCommandCenterScreen navigate={navigate} />;
    }
    if (currentPath === '/people/intern' || currentPath.startsWith('/people/intern/') || currentPath === '/intern') {
      if (!accessControlService.canAccessInternWorkspace(user)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <InternWorkspaceScreen navigate={navigate} />;
    }
    if (currentPath === '/people/hr' || currentPath.startsWith('/people/hr/') || currentPath === '/people/hr-operations') {
      if (!accessControlService.isHR(user)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <HROperationsScreen navigate={navigate} />;
    }
    if (currentPath === '/people') {
      return <PeopleScreen viewMode="directory" navigate={navigate} />;
    }
    if (currentPath.startsWith('/person/')) {
      const personId = currentPath.split('/')[2];
      return <PeopleScreen personId={personId} viewMode="profile" navigate={navigate} />;
    }

    // 22-24. Organisation Structure
    if (currentPath === '/organisation' || currentPath.startsWith('/department/') || currentPath.startsWith('/team/')) {
      return <PeopleScreen viewMode="org_chart" navigate={navigate} />;
    }

    // 25. Calendar
    if (currentPath === '/calendar') {
      return <CalendarScreen navigate={navigate} openCreate={() => openCreate('meeting')} />;
    }

    // 26-30. Meetings & Decisions
    if (currentPath === '/meetings') {
      return <MeetingsScreen navigate={navigate} openCreate={() => openCreate('meeting')} />;
    }
    if (currentPath.startsWith('/meeting/')) {
      const parts = currentPath.split('/');
      const mId = parts[2];
      const sub = (parts[3] as any) || 'decisions';
      return <MeetingsScreen meetingId={mId} subTab={sub} navigate={navigate} openCreate={() => openCreate('meeting')} />;
    }

    // 31. Knowledge Base
    if (currentPath === '/knowledge' || currentPath.startsWith('/knowledge/')) {
      return <KnowledgeScreen subView="hub" navigate={navigate} openCreate={() => openCreate('doc')} />;
    }
    if (currentPath.startsWith('/document/')) {
      const parts = currentPath.split('/');
      const docId = parts[2];
      const sub = parts[3] === 'edit' ? 'edit' : parts[3] === 'history' ? 'history' : 'doc';
      return <KnowledgeScreen docId={docId} subView={sub as any} navigate={navigate} openCreate={() => openCreate('doc')} />;
    }

    // 32. Files
    if (currentPath === '/files' || currentPath.startsWith('/files/') || currentPath.startsWith('/file/')) {
      const fileId = currentPath.startsWith('/file/') ? currentPath.split('/')[2] : undefined;
      return <FilesScreen fileId={fileId} navigate={navigate} />;
    }

    // 33. Communication
    if (currentPath === '/announcements' || currentPath.startsWith('/announcement/') || currentPath === '/discussions' || currentPath.startsWith('/discussion/')) {
      const annId = currentPath.startsWith('/announcement/') ? currentPath.split('/')[2] : undefined;
      const sub = currentPath.includes('discussion') ? 'discussions' : 'announcements';
      return <CommunicationScreen announcementId={annId} subView={sub as any} navigate={navigate} openCreate={() => openCreate('announcement')} />;
    }

    // 46-50. Partnerships CRM (Restricted to Manager, Admin, Super Admin, Guest)
    if (currentPath === '/partnerships' || currentPath.startsWith('/partnerships/') || currentPath.startsWith('/partner/') || currentPath.startsWith('/contact/')) {
      const allowedRoles = ['super_admin', 'admin', 'manager', 'guest'];
      if (user && !allowedRoles.includes(user.role)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      const partnerId = currentPath.startsWith('/partner/') ? currentPath.split('/')[2] : undefined;
      return <PartnershipsScreen partnerId={partnerId} navigate={navigate} openCreate={() => setCreateOpen(true)} />;
    }

    // 51-54. Availability (org/team hub) & personal Leave
    if (currentPath === '/availability' || currentPath.startsWith('/availability/')) {
      return <AvailabilityScreen navigate={navigate} openCreate={() => setCreateOpen(true)} />;
    }
    if (currentPath === '/leave' || currentPath.startsWith('/leave/')) {
      return <LeaveScreen navigate={navigate} />;
    }

    // 55-56. Notifications
    if (currentPath === '/notifications' || currentPath.startsWith('/notifications/')) {
      return <NotificationsScreen navigate={navigate} />;
    }

    // 57-59. Insights Dashboard (Restricted to Manager, Admin, Super Admin)
    if (currentPath === '/insights' || currentPath.startsWith('/insights/')) {
      const allowedRoles = ['super_admin', 'admin', 'manager'];
      if (user && !allowedRoles.includes(user.role)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <InsightsScreen navigate={navigate} />;
    }

    // 60-68. Administration (RBAC Protected: Admin & Super Admin)
    if (currentPath === '/admin' || currentPath.startsWith('/admin/')) {
      const allowedRoles = ['super_admin', 'admin'];
      if (user && !allowedRoles.includes(user.role)) {
        return <SystemScreens type="denied" navigate={navigate} />;
      }
      return <AdminScreen navigate={navigate} />;
    }

    // 69-72. Search & AI Assistant
    if (currentPath === '/search' || currentPath.startsWith('/search/') || currentPath === '/assistant' || currentPath.startsWith('/assistant/')) {
      return <SearchScreen navigate={navigate} openAI={() => setAiOpen(true)} />;
    }

    // 73. Settings
    if (currentPath === '/settings') {
      return <SystemScreens type="settings" navigate={navigate} />;
    }

    // 74. Permission Denied
    if (currentPath === '/denied') {
      return <SystemScreens type="denied" navigate={navigate} />;
    }

    // 75. Error State
    if (currentPath === '/error') {
      return <SystemScreens type="error" navigate={navigate} />;
    }

    // 75. 404 Fallback
    return <SystemScreens type="404" navigate={navigate} />;
  };

  return (
    <div className="app-container">
      {/* Left Deep Navy Navigation Sidebar */}
      <Sidebar
        currentPath={currentPath}
        navigate={navigate}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
      />

      {/* Main Content Workspace */}
      <div className="main-wrapper">
        <TopBar
          currentPath={currentPath}
          navigate={navigate}
          openSearch={() => setSearchOpen(true)}
          openAI={() => setAiOpen(true)}
          openCreate={() => setCreateOpen(true)}
        />

        <main style={{ flex: 1, minHeight: 'calc(100vh - 60px)' }}>
          <ErrorBoundary>
            <Suspense fallback={<ScreenLoadingFallback />}>
              {renderScreen()}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>

      {/* Overlays */}
      <CommandPaletteModal
        isOpen={searchOpen}
        onClose={() => setSearchOpen(false)}
        navigate={navigate}
      />

      <AtlasAIAssistantDrawer
        isOpen={aiOpen}
        onClose={() => setAiOpen(false)}
        navigate={navigate}
      />

      <QuickCreateModal
        key={`${initialCreateType}-${createOpen}`}
        isOpen={createOpen}
        initialType={initialCreateType}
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
            <ErrorBoundary fallbackTitle="Atlas Workspace Fatal Exception">
              <AppContent />
            </ErrorBoundary>
          </ToastProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
