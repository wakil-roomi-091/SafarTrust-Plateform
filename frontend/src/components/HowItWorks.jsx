const STEPS = [
  {
    number: '01',
    icon: 'travel_explore',
    title: 'Choose a Service',
    description:
      'Select from vetted mountain hotels, licensed local guides, and 4x4 transport operators with clear terms.',
  },
  {
    number: '02',
    icon: 'account_balance_wallet',
    title: 'Secure Your Payment',
    description:
      'Connect MetaMask to lock your AVAX payment inside an independent smart contract escrow on Avalanche.',
  },
  {
    number: '03',
    icon: 'task_alt',
    title: 'Verify Your Experience',
    description:
      'Both you and your service provider confirm completion milestones on-chain once the service is delivered.',
  },
  {
    number: '04',
    icon: 'receipt_long',
    title: 'Complete Your Booking',
    description:
      'Once both parties confirm on-chain, the contract settles funds to the provider and unlocks your verified booking review.',
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="py-16 lg:py-24 bg-light-surface">
      <div className="max-w-[1440px] mx-auto px-gutter-lg md:px-12">
        <div className="max-w-2xl mb-12 flex flex-col gap-3">
          <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
            How SafarTrust Works
          </span>
          <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
            Four transparent steps from booking to settlement.
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
            Every reservation follows a verifiable lifecycle on the Avalanche Fuji C-Chain Testnet,
            protecting both traveler deposits and provider commitments.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch">
          {STEPS.map((step) => (
            <article
              key={step.number}
              className="h-full rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-light-primary-container text-light-on-primary-container font-label text-label-sm tabular-nums">
                  {step.number}
                </span>
                <span
                  className="material-symbols-outlined text-[22px] text-light-on-surface-variant"
                  aria-hidden="true"
                >
                  {step.icon}
                </span>
              </div>
              <div className="flex flex-col gap-2">
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  {step.title}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                  {step.description}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
