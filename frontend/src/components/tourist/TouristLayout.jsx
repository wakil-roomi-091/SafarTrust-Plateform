import { useState } from 'react';
import TouristSidebar from './TouristSidebar.jsx';
import TouristHeader from './TouristHeader.jsx';

export default function TouristLayout({
  currentPath,
  onNavigate,
  headerTitle = 'Welcome, Traveler',
  children,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-light-surface text-light-on-surface">
      <TouristSidebar
        currentPath={currentPath}
        onNavigate={onNavigate}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TouristHeader
          onOpenMenu={() => setMobileMenuOpen(true)}
          title={headerTitle}
        />
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto flex flex-col gap-8">
          {children}
        </main>
      </div>
    </div>
  );
}
