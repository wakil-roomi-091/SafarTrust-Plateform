import { useCallback, useEffect, useState } from 'react';
import Navbar from './components/Navbar.jsx';
import Hero from './components/Hero.jsx';
import TrustIndicators from './components/TrustIndicators.jsx';
import HowItWorks from './components/HowItWorks.jsx';
import ExploreServices from './components/ExploreServices.jsx';
import TrustSecurity from './components/TrustSecurity.jsx';
import ProviderCTA from './components/ProviderCTA.jsx';
import FinalCTA from './components/FinalCTA.jsx';
import Footer from './components/Footer.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AuthSignInPage from './pages/AuthSignInPage.jsx';
import TermsPage from './pages/TermsPage.jsx';
import PrivacyPage from './pages/PrivacyPage.jsx';
import FaqPage from './pages/FaqPage.jsx';
import TouristDashboard from './pages/tourist/TouristDashboard.jsx';
import ExploreServicesPage from './pages/tourist/ExploreServicesPage.jsx';
import BookingCreationPage from './pages/tourist/BookingCreationPage.jsx';
import MyBookingsPage from './pages/tourist/MyBookingsPage.jsx';
import BookingDetailsPage from './pages/tourist/BookingDetailsPage.jsx';
import DisputeCenterPage from './pages/tourist/DisputeCenterPage.jsx';
import SubmitReviewPage from './pages/tourist/SubmitReviewPage.jsx';
import ProviderDashboardPage from './pages/provider/ProviderDashboardPage.jsx';
import ProviderBookingsPage from './pages/provider/ProviderBookingsPage.jsx';
import ArbitratorDashboardPage from './pages/arbitrator/ArbitratorDashboardPage.jsx';
import ArbitratorCasePage from './pages/arbitrator/ArbitratorCasePage.jsx';
import CuratorPoolPage from './pages/curator/CuratorPoolPage.jsx';

function LandingPage({ onNavigate }) {
  return (
    <div className="min-h-screen flex flex-col">
      <Navbar onNavigate={onNavigate} />
      <main className="flex-1">
        <Hero onNavigate={onNavigate} />
        <TrustIndicators />
        <HowItWorks />
        <ExploreServices onNavigate={onNavigate} />
        <TrustSecurity />
        <ProviderCTA onNavigate={onNavigate} />
        <FinalCTA onNavigate={onNavigate} />
      </main>
      <Footer onNavigate={onNavigate} />
    </div>
  );
}

export default function App() {
  const [currentPath, setCurrentPath] = useState(
    () => window.location.pathname || '/'
  );

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to) => {
    const [rawPath, hash] = to.split('#');
    const targetPath = rawPath || '/';
    const targetUrl = hash ? `${targetPath}#${hash}` : targetPath;
    const currentFull = `${window.location.pathname}${window.location.hash}`;

    if (currentFull !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
      setCurrentPath(targetPath);
    }

    if (hash) {
      setTimeout(() => {
        const el = document.getElementById(hash);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, []);

  // Public routes
  if (currentPath === '/signin') {
    return <AuthSignInPage onNavigate={navigate} />;
  }
  if (currentPath === '/terms') {
    return <TermsPage onNavigate={navigate} />;
  }
  if (currentPath === '/privacy') {
    return <PrivacyPage onNavigate={navigate} />;
  }
  if (currentPath === '/faq') {
    return <FaqPage onNavigate={navigate} />;
  }
  if (currentPath === '/tourist/explore') {
    return (
      <ExploreServicesPage currentPath={currentPath} onNavigate={navigate} />
    );
  }

  // Protected Tourist routes
  if (currentPath === '/tourist/dashboard') {
    return (
      <ProtectedRoute requiredRole="tourist" onNavigate={navigate}>
        <TouristDashboard currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }
  if (
    currentPath === '/tourist/book' ||
    currentPath.startsWith('/tourist/book/')
  ) {
    return (
      <ProtectedRoute requiredRole="tourist" onNavigate={navigate}>
        <BookingCreationPage currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }
  if (currentPath === '/tourist/bookings') {
    return (
      <ProtectedRoute requiredRole="tourist" onNavigate={navigate}>
        <MyBookingsPage currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }
  if (
    currentPath.startsWith('/tourist/booking/') ||
    currentPath.startsWith('/tourist/bookings/')
  ) {
    return (
      <ProtectedRoute requiredRole="tourist" onNavigate={navigate}>
        <BookingDetailsPage currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }
  if (currentPath === '/tourist/disputes') {
    return (
      <ProtectedRoute requiredRole="tourist" onNavigate={navigate}>
        <DisputeCenterPage currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }
  if (currentPath === '/tourist/reviews') {
    return (
      <ProtectedRoute requiredRole="tourist" onNavigate={navigate}>
        <SubmitReviewPage currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }

  // Protected Provider routes (dashboard handles onboarding for any authenticated wallet; bookings requires approved provider role)
  if (currentPath === '/provider/dashboard') {
    return (
      <ProtectedRoute onNavigate={navigate}>
        <ProviderDashboardPage currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }
  if (currentPath === '/provider/bookings') {
    return (
      <ProtectedRoute requiredRole="provider" onNavigate={navigate}>
        <ProviderBookingsPage currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }

  // Protected Arbitrator routes
  if (currentPath === '/arbitrator/dashboard') {
    return (
      <ProtectedRoute requiredRole="arbitrator" onNavigate={navigate}>
        <ArbitratorDashboardPage currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }
  if (
    currentPath === '/arbitrator/disputes' ||
    currentPath.startsWith('/arbitrator/disputes/') ||
    currentPath === '/arbitrator/cases' ||
    currentPath.startsWith('/arbitrator/cases/')
  ) {
    return (
      <ProtectedRoute requiredRole="arbitrator" onNavigate={navigate}>
        <ArbitratorCasePage currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }

  // Protected Curator routes
  if (
    currentPath === '/curator/arbitrators' ||
    currentPath === '/curator/pool'
  ) {
    return (
      <ProtectedRoute requiredRole="curator" onNavigate={navigate}>
        <CuratorPoolPage currentPath={currentPath} onNavigate={navigate} />
      </ProtectedRoute>
    );
  }

  return <LandingPage onNavigate={navigate} />;
}
