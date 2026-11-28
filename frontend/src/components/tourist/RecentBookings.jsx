import { ethers } from 'ethers';

function StatusBadge({ status }) {
  if (status === 'Funded') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-light-outline-variant bg-pure-white px-3 py-1 text-light-on-surface">
        <span className="h-1.5 w-1.5 rounded-full bg-soft-gold" aria-hidden="true" />
        <span className="font-label text-label-sm whitespace-nowrap">Funded</span>
      </span>
    );
  }
  if (status === 'Created' || status === 'Accepted' || status === 'NotCreated') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-light-secondary-container px-3 py-1 text-light-on-secondary-container">
        <span className="font-label text-label-sm whitespace-nowrap">{status}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-light-primary-container px-3 py-1 text-light-on-primary-container">
      <span className="font-label text-label-sm whitespace-nowrap">{status}</span>
    </span>
  );
}

export default function RecentBookings({
  bookings = [],
  loading = false,
  error = '',
  onNavigate,
}) {
  const recent = bookings.slice(0, 5);

  return (
    <section className="rounded-md border border-light-outline-variant bg-pure-white overflow-hidden flex flex-col">
      <div className="px-6 py-5 border-b border-light-outline-variant flex items-center justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Recent Bookings
          </h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Your latest bookings synced with Avalanche Fuji Testnet.
          </span>
        </div>
        <a
          href="/tourist/bookings"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/tourist/bookings');
          }}
          className="font-label text-label-lg text-light-primary hover:underline whitespace-nowrap"
        >
          View All
        </a>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-light-outline-variant bg-light-surface-container-low">
              <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                Service
              </th>
              <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                Reference
              </th>
              <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                Category
              </th>
              <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                Service Date
              </th>
              <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                Amount
              </th>
              <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant">
                Status
              </th>
              <th className="px-6 py-3.5 font-label text-label-sm text-light-on-surface-variant text-right">
                Action
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {loading ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                >
                  Loading your bookings...
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-6 py-8 text-center font-body text-body-sm text-light-error"
                >
                  {error}
                </td>
              </tr>
            ) : recent.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-6 py-8 text-center font-body text-body-sm text-light-on-surface-variant"
                >
                  No bookings yet. Explore approved AVAX services to create your first booking.
                </td>
              </tr>
            ) : (
              recent.map((booking) => (
                <tr key={booking.bookingRef} className="hover:bg-light-surface-container-low">
                  <td className="px-6 py-4">
                    <span className="font-title text-title-md text-light-on-surface">
                      {booking.service?.title ||
                        booking.termsSnapshot?.serviceTitle ||
                        'Service'}
                    </span>
                  </td>
                  <td className="px-6 py-4 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {booking.bookingRef}
                  </td>
                  <td className="px-6 py-4 font-body text-body-sm text-light-on-surface-variant">
                    {booking.service?.category || booking.termsSnapshot?.category || '—'}
                  </td>
                  <td className="px-6 py-4 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {new Date(booking.serviceStartTime).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4 font-body text-body-sm text-light-on-surface tabular-nums">
                    {ethers.formatEther(booking.amountWei)} AVAX
                  </td>
                  <td className="px-6 py-4">
                    <StatusBadge status={booking.verifiedOnChainStatus} />
                  </td>
                  <td className="px-6 py-4 text-right">
                    <a
                      href={`/tourist/booking/${booking.bookingRef}`}
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate(`/tourist/booking/${booking.bookingRef}`);
                      }}
                      className="font-label text-label-sm text-light-primary hover:underline whitespace-nowrap"
                    >
                      View Details
                    </a>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
