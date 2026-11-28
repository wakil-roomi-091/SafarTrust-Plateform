export default function BookingSummaryCards({
  bookings = [],
  disputes = [],
  loading = false,
}) {
  const awaitingCount = bookings.filter((b) =>
    ['NotCreated', 'Created', 'Accepted'].includes(b.verifiedOnChainStatus)
  ).length;
  const activeCount = bookings.filter((b) =>
    ['Funded', 'InService'].includes(b.verifiedOnChainStatus)
  ).length;
  const openDisputesCount = disputes.filter((d) =>
    ['Draft', 'Arbitration', 'Deadlocked'].includes(d.status)
  ).length;

  const cards = [
    {
      id: 'total',
      label: 'Total Bookings',
      value: loading ? '—' : String(bookings.length),
      caption: 'Backend & on-chain synced',
      highlight: false,
    },
    {
      id: 'awaiting',
      label: 'Awaiting Action',
      value: loading ? '—' : String(awaitingCount),
      caption: 'Pending acceptance or funding',
      highlight: false,
    },
    {
      id: 'active',
      label: 'Active Escrow',
      value: loading ? '—' : String(activeCount),
      caption: 'Funded or in service',
      highlight: true,
    },
    {
      id: 'disputes',
      label: 'Open Disputes',
      value: loading ? '—' : String(openDisputesCount),
      caption: openDisputesCount === 0 ? 'No open claims' : 'Active arbitration or deadlock',
      highlight: false,
    },
  ];

  return (
    <section aria-label="Booking summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {cards.map((card) => (
        <article
          key={card.id}
          className="rounded-md border border-light-outline-variant bg-pure-white p-5 flex flex-col gap-2"
        >
          <span className="font-label text-label-sm text-light-on-surface-variant">
            {card.label}
          </span>
          <span
            className={`font-headline text-headline-md tabular-nums ${
              card.highlight ? 'text-light-primary' : 'text-light-on-surface'
            }`}
          >
            {card.value}
          </span>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            {card.caption}
          </span>
        </article>
      ))}
    </section>
  );
}
