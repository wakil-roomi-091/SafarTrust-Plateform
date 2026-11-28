import BrandLogo from '../BrandLogo.jsx';

const SIDEBAR_ITEMS = [
  { label: 'Overview', path: '/tourist/dashboard', icon: 'dashboard' },
  { label: 'Explore Services', path: '/tourist/explore', icon: 'travel_explore' },
  { label: 'My Bookings', path: '/tourist/bookings', icon: 'receipt_long' },
  { label: 'Disputes', path: '/tourist/disputes', icon: 'balance' },
  { label: 'My Reviews', path: '/tourist/reviews', icon: 'reviews' },
  { label: 'Help & Support', path: '#protection-guide', icon: 'help', isAnchor: true },
];

function SidebarContent({ currentPath, onNavigate, onClose }) {
  const handleLinkClick = (e, item) => {
    if (item.isAnchor) {
      if (onClose) onClose();
      return;
    }
    e.preventDefault();
    onNavigate(item.path);
    if (onClose) onClose();
  };

  return (
    <div className="flex flex-col justify-between h-full">
      <div className="p-6 flex flex-col gap-8">
        <div className="flex items-center justify-between">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
              if (onClose) onClose();
            }}
            className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold rounded"
          >
            <BrandLogo size={28} />
            <div className="flex flex-col">
              <span className="font-headline text-title-lg text-light-on-surface">
                SafarTrust
              </span>
              <span className="font-label text-label-sm text-secondary-40">
                Tourist Portal
              </span>
            </div>
          </a>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close menu"
              className="lg:hidden inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded border border-light-outline-variant bg-pure-white text-light-on-surface hover:bg-light-surface-container-low"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                close
              </span>
            </button>
          )}
        </div>

        <nav aria-label="Tourist navigation" className="flex flex-col gap-1.5">
          {SIDEBAR_ITEMS.map((item) => {
            const isActive =
              !item.isAnchor &&
              (currentPath === item.path ||
                (item.path === '/tourist/bookings' &&
                  (currentPath.startsWith('/tourist/booking/') ||
                    currentPath.startsWith('/tourist/bookings/'))) ||
                (item.path === '/tourist/explore' &&
                  currentPath.startsWith('/tourist/book')));
            return (
              <a
                key={item.label}
                href={item.path}
                onClick={(e) => handleLinkClick(e, item)}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded transition-colors duration-state-change ${
                  isActive
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="font-label text-label-lg">{item.label}</span>
              </a>
            );
          })}
        </nav>
      </div>

      <div className="p-6 border-t border-light-outline-variant flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-soft-gold shrink-0" aria-hidden="true" />
          <span className="font-label text-label-sm text-light-on-surface">
            Avalanche Fuji Testnet
          </span>
        </div>
        <span className="font-body text-body-sm text-light-on-surface-variant">
          Illustrative testnet preview
        </span>
      </div>
    </div>
  );
}

export default function TouristSidebar({
  currentPath,
  onNavigate,
  mobileOpen,
  onCloseMobile,
}) {
  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-pure-white border-r border-light-outline-variant min-h-screen">
        <SidebarContent currentPath={currentPath} onNavigate={onNavigate} />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-dark-midnight/40"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside
            aria-label="Mobile tourist navigation"
            className="relative z-50 w-72 max-w-[80vw] bg-pure-white border-r border-light-outline-variant h-full overflow-y-auto"
          >
            <SidebarContent
              currentPath={currentPath}
              onNavigate={onNavigate}
              onClose={onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
}
