import { useAuth } from '../context/AuthContext.jsx';
import AuthSignInPage from '../pages/AuthSignInPage.jsx';
import BrandLogo from './BrandLogo.jsx';

export default function ProtectedRoute({
  requiredRole,
  onNavigate,
  children,
}) {
  const { user, roles, isAuthenticated, isAuthLoading, hasRole, logout } =
    useAuth();

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-light-surface text-light-on-surface flex items-center justify-center p-6">
        <div className="rounded-md border border-light-outline-variant bg-pure-white px-6 py-5 font-body text-body-sm text-light-on-surface-variant">
          Verifying session...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthSignInPage requiredRole={requiredRole} onNavigate={onNavigate} />;
  }

  if (requiredRole && !hasRole(requiredRole)) {
    return (
      <div className="min-h-screen bg-light-surface text-light-on-surface flex flex-col justify-center px-4 py-12">
        <div className="mx-auto w-full max-w-md rounded-md border border-light-outline-variant bg-pure-white p-6 md:p-8 flex flex-col gap-5">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={28} />
            <span className="font-headline text-title-lg text-light-on-surface">
              SafarTrust
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <span className="font-label text-label-md uppercase tracking-widest text-light-error">
              Access Denied
            </span>
            <h1 className="font-headline text-headline-sm text-light-on-surface">
              Insufficient Role Permissions
            </h1>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              This portal requires the <strong className="text-light-on-surface">{requiredRole}</strong>{' '}
              role. Your authenticated wallet ({user.walletAddress.slice(0, 6)}...
              {user.walletAddress.slice(-4)}) currently has:{' '}
              <strong className="text-light-on-surface">{roles.join(', ')}</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/tourist/dashboard')}
              className="cursor-pointer rounded bg-light-primary px-4 py-2.5 font-label text-label-lg text-light-on-primary hover:bg-primary-20"
            >
              Tourist Dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="cursor-pointer rounded border border-light-outline-variant bg-pure-white px-4 py-2.5 font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low"
            >
              Home
            </button>
            <button
              type="button"
              onClick={logout}
              className="cursor-pointer font-label text-label-sm text-light-on-surface-variant hover:text-light-error ml-auto"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return children;
}
