import { useEffect, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { SplashScreen } from './components/SplashScreen';
import { AuthoritySignInPage } from './components/auth/AuthoritySignInPage';
import { CitizenSignInPage } from './components/auth/CitizenSignInPage';
import { AuthoritySignUpPage } from './components/auth/AuthoritySignUpPage';
import { CitizenSignUpPage } from './components/auth/CitizenSignUpPage';
import { InstallPwaPrompt } from './components/InstallPwaPrompt';
import { NavigationModal } from './components/NavigationModal';
import { api } from '../api';

// Role-based dashboards
import { PoliceDashboard } from './components/roles/police/PoliceDashboard';
import { AmbulanceDashboard } from './components/roles/ambulance/AmbulanceDashboard';
import { ConstructionDashboard } from './components/roles/construction/ConstructionDashboard';
import { AdminDashboard } from './components/roles/admin/AdminDashboard';
import { CitizenDashboard } from './components/roles/user/CitizenDashboard';

type AppState =
  | 'splash'
  | 'signin-authority'
  | 'signin-citizen'
  | 'signup-authority'
  | 'signup-citizen'
  | 'main';

type AuthPageState = Exclude<AppState, 'splash' | 'main'>;

function stateFromPath(pathname: string): AppState {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/signin/authority') return 'signin-authority';
  if (clean === '/signin/citizen') return 'signin-citizen';
  if (clean === '/signup/authority') return 'signup-authority';
  if (clean === '/signup/citizen') return 'signup-citizen';
  return 'splash';
}

export default function App() {
  const [appState, setAppState] = useState<AppState>(() => stateFromPath(window.location.pathname));
  const [userRole, setUserRole] = useState<string>('');

  const navigateAuth = (state: AuthPageState, path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setAppState(state);
  };

  // Restore existing authenticated session on page load
  useEffect(() => {
    let active = true;
    const token = api.getToken();
    if (!token) return;

    api.getMe().then((me) => {
      if (!active || !me?.role) return;
      setUserRole(me.role);
      setAppState('main');
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = stateFromPath(window.location.pathname);
      setAppState(next === 'splash' ? 'signin-citizen' : next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleSplashComplete = () => {
    if (api.getToken()) return;
    navigateAuth('signin-citizen', '/signin/citizen');
  };

  const handleAuthSuccess = (role: string) => {
    setUserRole(role);
    if (
      window.location.pathname.startsWith('/signin') ||
      window.location.pathname.startsWith('/signup')
    ) {
      window.history.replaceState({}, '', '/');
    }
    setAppState('main');
  };

  const handleLogout = () => {
    const prevRole = userRole;
    api.clearToken();
    setUserRole('');
    if (prevRole === 'user') {
      navigateAuth('signin-citizen', '/signin/citizen');
    } else {
      navigateAuth('signin-authority', '/signin/authority');
    }
    toast.success('Logged out successfully');
  };

  // Render role-based dashboard
  const renderDashboard = () => {
    switch (userRole) {
      case 'police':
        return <PoliceDashboard onLogout={handleLogout} />;
      case 'ambulance':
        return <AmbulanceDashboard onLogout={handleLogout} />;
      case 'construction':
        return <ConstructionDashboard onLogout={handleLogout} />;
      case 'admin':
        return <AdminDashboard onLogout={handleLogout} />;
      case 'user':
        return <CitizenDashboard onLogout={handleLogout} />;
      default:
        return <CitizenDashboard onLogout={handleLogout} />;
    }
  };

  return (
    <>
      <InstallPwaPrompt />
      <div className="fixed inset-0 bg-white overflow-hidden">
        {appState === 'splash' && <SplashScreen onComplete={handleSplashComplete} />}
        {appState === 'signin-authority' && (
          <AuthoritySignInPage
            onSuccess={handleAuthSuccess}
            onOpenAuthoritySignUp={() => navigateAuth('signup-authority', '/signup/authority')}
            onSwitchToCitizenSignIn={() => navigateAuth('signin-citizen', '/signin/citizen')}
          />
        )}
        {appState === 'signin-citizen' && (
          <CitizenSignInPage
            onSuccess={handleAuthSuccess}
            onOpenCitizenSignUp={() => navigateAuth('signup-citizen', '/signup/citizen')}
          />
        )}
        {appState === 'signup-authority' && (
          <AuthoritySignUpPage
            onSuccess={handleAuthSuccess}
            onBackToLogin={() => navigateAuth('signin-authority', '/signin/authority')}
            onSwitchToCitizenSignUp={() => navigateAuth('signup-citizen', '/signup/citizen')}
          />
        )}
        {appState === 'signup-citizen' && (
          <CitizenSignUpPage
            onSuccess={handleAuthSuccess}
            onBackToLogin={() => navigateAuth('signin-citizen', '/signin/citizen')}
          />
        )}
        {appState === 'main' && renderDashboard()}
      </div>
      <NavigationModal />
      <Toaster position="top-center" richColors />
    </>
  );
}
