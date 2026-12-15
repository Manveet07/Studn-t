import { useEffect } from 'react';
import useAuth from '../hooks/useAuth.js';
import DashboardPage from '../pages/DashboardPage.jsx';
import LandingPage from '../pages/LandingPage.jsx';
import LeaderboardPage from '../pages/LeaderboardPage.jsx';
import LoginPage from '../pages/LoginPage.jsx';
import NotFoundPage from '../pages/NotFoundPage.jsx';
import ProfilePage from '../pages/ProfilePage.jsx';
import RoomPage from '../pages/RoomPage.jsx';
import SignupPage from '../pages/SignupPage.jsx';

function Protected({ children }) {
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && !user) window.location.replace('/login.html');
  }, [loading, user]);

  if (loading) return <div className="sx-room sx-room--center">Checking your account…</div>;
  if (!user) return null;
  return children;
}

function PrivatePage({ children }) {
  return <Protected>{children}</Protected>;
}

export default function AppRoutes() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const page = path.split('/').pop();

  if (path === '/' || page === 'index.html' || page === 'index') return <LandingPage />;
  if (page === 'login.html' || page === 'login') return <LoginPage />;
  if (page === 'signup.html' || page === 'signup') return <SignupPage />;
  if (page === 'dashboard.html' || page === 'dashboard') {
    return <PrivatePage><DashboardPage /></PrivatePage>;
  }
  if (page === 'leaderboard.html' || page === 'leaderboard') {
    return <PrivatePage><LeaderboardPage /></PrivatePage>;
  }
  if (page === 'profile.html' || page === 'profile') {
    return <PrivatePage><ProfilePage /></PrivatePage>;
  }
  if (page === 'room.html' || page === 'room') {
    return <Protected><RoomPage /></Protected>;
  }
  return <NotFoundPage />;
}
