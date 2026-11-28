const PILLARS = [
  {
    icon: 'lock',
    title: 'Blockchain Escrow',
    description: 'AVAX funds remain locked in smart contracts until delivery.',
  },
  {
    icon: 'verified_user',
    title: 'Verified Completion',
    description: 'Dual-party on-chain confirmation before settlement.',
  },
  {
    icon: 'balance',
    title: 'Dispute Resolution',
    description: '3-arbitrator 2-of-3 majority voting backed by trip evidence.',
  },
  {
    icon: 'reviews',
    title: 'Authentic Reviews',
    description: 'Feedback permitted strictly from settled, verified bookings.',
  },
];

export default function TrustIndicators() {
  return (
    <section aria-label="Trust pillars" className="bg-pure-white border-y border-light-outline-variant">
      <div className="max-w-[1440px] mx-auto px-gutter-lg md:px-12 py-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
          {PILLARS.map((pillar) => (
            <div key={pillar.title} className="flex items-start gap-3.5">
              <span
                className="material-symbols-outlined text-[24px] text-light-primary shrink-0 mt-0.5"
                aria-hidden="true"
              >
                {pillar.icon}
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="font-title text-title-md text-light-on-surface">
                  {pillar.title}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {pillar.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
