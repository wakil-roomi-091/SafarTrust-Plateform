import { SAFAR_TRUST_CONTRACT_ADDRESS } from '../contracts/config.js';

const SECURITY_FEATURES = [
  {
    icon: 'account_balance_wallet',
    title: 'MetaMask Wallet',
    description:
      'Sign bookings directly from your non-custodial wallet with full visibility into gas and escrow terms.',
  },
  {
    icon: 'hub',
    title: 'Avalanche Fuji',
    description:
      'Deployed on Avalanche Fuji C-Chain Testnet for sub-second finality and verifiable public records.',
  },
  {
    icon: 'shield_lock',
    title: 'Smart Escrow',
    description:
      'Neutral contract code holds funds safely between traveler and provider until milestones are met.',
  },
  {
    icon: 'verified',
    title: 'Verified Settlement',
    description:
      'Dual-party on-chain confirmation settles payment, or a 3-arbitrator panel resolves disputes.',
  },
];

const LIFECYCLE_STATES = [
  { label: 'Pending', variant: 'default' },
  { label: 'Funded', variant: 'active' },
  { label: 'In Service', variant: 'default' },
  { label: 'Completed', variant: 'default' },
  { label: 'Disputed', variant: 'default' },
  { label: 'Released', variant: 'released' },
  { label: 'Refunded', variant: 'muted' },
];

export default function TrustSecurity() {
  return (
    <section
      id="trust-security"
      className="py-16 lg:py-24 bg-deep-forest-green text-pure-white"
    >
      <div className="max-w-[1440px] mx-auto px-gutter-lg md:px-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left Column: Narrative & 4 Technical Pillars */}
          <div className="lg:col-span-6 flex flex-col gap-8">
            <div className="flex flex-col gap-4">
              <span className="font-label text-label-md uppercase tracking-widest text-soft-gold">
                Trust &amp; Smart Contract Security
              </span>
              <h2 className="font-display text-display-md-mobile md:text-display-md text-pure-white text-balance">
                Your Money. Your Control.
              </h2>
              <p className="font-body text-body-lg text-primary-90 max-w-prose text-pretty">
                Payments are never held in a custodial company bank account. Your AVAX deposit is
                locked in a deterministic smart contract until agreed service-completion
                conditions are fulfilled by both parties.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
              {SECURITY_FEATURES.map((item) => (
                <div
                  key={item.title}
                  className="rounded-md border border-primary-30 bg-dark-midnight p-5 flex flex-col gap-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="material-symbols-outlined text-[20px] text-soft-gold shrink-0"
                      aria-hidden="true"
                    >
                      {item.icon}
                    </span>
                    <h3 className="font-title text-title-md text-pure-white">
                      {item.title}
                    </h3>
                  </div>
                  <p className="font-body text-body-sm text-muted-sage text-pretty">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Right Column: Architectural Escrow Lifecycle & State Machine Card */}
          <div className="lg:col-span-6">
            <div className="rounded-md border border-primary-30 bg-dark-midnight p-6 md:p-8 flex flex-col gap-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-primary-30 pb-5">
                <div className="flex flex-col gap-1">
                  <span className="font-label text-label-sm uppercase tracking-wider text-soft-gold">
                    Protocol Architecture Preview
                  </span>
                  <h3 className="font-headline text-headline-sm text-pure-white">
                    Escrow State Lifecycle
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-30 bg-deep-forest-green px-3 py-1 text-primary-90">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-soft-gold"
                    aria-hidden="true"
                  />
                  <span className="font-label text-label-sm">
                    Fuji C-Chain Testnet
                  </span>
                </span>
              </div>

              {/* Supported Transaction States */}
              <div className="flex flex-col gap-3">
                <span className="font-label text-label-sm text-muted-sage">
                  Tracked On-Chain Booking States
                </span>
                <div className="flex flex-wrap gap-2">
                  {LIFECYCLE_STATES.map((state) => {
                    if (state.variant === 'active') {
                      return (
                        <span
                          key={state.label}
                          className="inline-flex items-center gap-1.5 rounded-full border border-soft-gold bg-deep-forest-green px-3 py-1 text-pure-white"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full bg-soft-gold"
                            aria-hidden="true"
                          />
                          <span className="font-label text-label-sm">{state.label}</span>
                        </span>
                      );
                    }
                    if (state.variant === 'released') {
                      return (
                        <span
                          key={state.label}
                          className="inline-flex items-center gap-1.5 rounded-full bg-primary-90 px-3 py-1 text-primary-10"
                        >
                          <span className="font-label text-label-sm">{state.label}</span>
                        </span>
                      );
                    }
                    if (state.variant === 'muted') {
                      return (
                        <span
                          key={state.label}
                          className="inline-flex items-center gap-1.5 rounded-full border border-primary-30 bg-deep-forest-green px-3 py-1 text-muted-sage"
                        >
                          <span className="font-label text-label-sm">{state.label}</span>
                        </span>
                      );
                    }
                    return (
                      <span
                        key={state.label}
                        className="inline-flex items-center gap-1.5 rounded-full border border-primary-30 bg-deep-forest-green px-3 py-1 text-pure-white"
                      >
                        <span className="font-label text-label-sm">{state.label}</span>
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Verification Flow Summary */}
              <div className="rounded border border-primary-30 bg-deep-forest-green p-5 flex flex-col gap-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span
                      className="material-symbols-outlined text-[20px] text-soft-gold shrink-0"
                      aria-hidden="true"
                    >
                      person_check
                    </span>
                    <span className="font-body text-body-sm text-pure-white">
                      Traveler Confirmation
                    </span>
                  </div>
                  <span className="font-label text-label-sm text-muted-sage whitespace-nowrap">
                    MetaMask
                  </span>
                </div>
                <div className="border-t border-primary-30" />
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span
                      className="material-symbols-outlined text-[20px] text-soft-gold shrink-0"
                      aria-hidden="true"
                    >
                      storefront
                    </span>
                    <span className="font-body text-body-sm text-pure-white">
                      Provider Confirmation
                    </span>
                  </div>
                  <span className="font-label text-label-sm text-muted-sage whitespace-nowrap">
                    Delivery Proof
                  </span>
                </div>
                <div className="border-t border-primary-30" />
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span
                      className="material-symbols-outlined text-[20px] text-soft-gold shrink-0"
                      aria-hidden="true"
                    >
                      gavel
                    </span>
                    <span className="font-body text-body-sm text-pure-white">
                      Dispute Safeguard
                    </span>
                  </div>
                  <span className="font-label text-label-sm text-muted-sage whitespace-nowrap">
                    Arbitrators
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 text-muted-sage pt-1">
                <span className="font-body text-body-sm">
                  Testnet environment: no real-money processing
                </span>
                <a
                  href={`https://testnet.snowtrace.io/address/${SAFAR_TRUST_CONTRACT_ADDRESS}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-label text-label-sm text-soft-gold hover:underline whitespace-nowrap"
                >
                  Snowtrace Fuji
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
