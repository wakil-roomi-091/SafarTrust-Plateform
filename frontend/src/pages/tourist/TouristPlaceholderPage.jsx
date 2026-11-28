import TouristLayout from '../../components/tourist/TouristLayout.jsx';

const ROUTE_META = {
  '/tourist/explore': {
    title: 'Explore Services',
    description:
      'Service discovery and booking creation will be implemented in an upcoming phase.',
  },
  '/tourist/bookings': {
    title: 'My Bookings',
    description:
      'Full on-chain booking management and escrow actions will be implemented in an upcoming phase.',
  },
  '/tourist/disputes': {
    title: 'Dispute Center',
    description:
      'Dispute filing and 2-of-3 arbitration tracking will be implemented in an upcoming phase.',
  },
  '/tourist/reviews': {
    title: 'My Reviews',
    description:
      'Verified post-completion booking reviews will be implemented in an upcoming phase.',
  },
};

export default function TouristPlaceholderPage({ currentPath, onNavigate }) {
  const isBookingDetail = currentPath.startsWith('/tourist/bookings/');
  const isBookingCreation = currentPath.startsWith('/tourist/book/');
  const bookingRef = isBookingDetail
    ? currentPath.replace('/tourist/bookings/', '')
    : null;
  const categoryRef = isBookingCreation
    ? currentPath.replace('/tourist/book/', '')
    : null;

  const meta = isBookingDetail
    ? {
        title: `Booking Details${bookingRef ? ` — ${bookingRef}` : ''}`,
        description:
          'Individual booking inspection, escrow funding, and completion confirmation will be implemented in an upcoming phase.',
      }
    : isBookingCreation
      ? {
          title: `Create Booking${categoryRef ? ` (${categoryRef})` : ''}`,
          description:
            'On-chain booking agreement creation and AVAX escrow funding will be implemented in an upcoming phase.',
        }
      : ROUTE_META[currentPath] ?? {
          title: 'Tourist Portal',
          description: 'This view is scheduled for an upcoming implementation phase.',
        };

  return (
    <TouristLayout currentPath={currentPath} onNavigate={onNavigate}>
      <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 md:p-8 flex flex-col items-start gap-4">
        <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
          Coming Soon
        </span>
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
          {meta.title}
        </h1>
        <p className="font-body text-body-md text-light-on-surface-variant max-w-2xl">
          {meta.description}
        </p>
        <a
          href="/tourist/dashboard"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/tourist/dashboard');
          }}
          className="mt-2 inline-flex items-center justify-center rounded bg-light-primary px-5 py-2.5 font-label text-label-lg text-light-on-primary transition-colors duration-state-change hover:bg-primary-20"
        >
          Back to Overview
        </a>
      </section>
    </TouristLayout>
  );
}
