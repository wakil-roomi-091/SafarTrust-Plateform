import Navbar from '../components/Navbar.jsx';
import Footer from '../components/Footer.jsx';

export default function TermsPage({ onNavigate }) {
  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      <Navbar onNavigate={onNavigate} />
      <main className="flex-1 max-w-4xl w-full mx-auto px-gutter-lg md:px-12 py-12 lg:py-16 flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
            Hackathon MVP Notice
          </span>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
            Terms of Service
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            These terms describe the Hackathon MVP / Avalanche Fuji Testnet preview of SafarTrust
            and are not a substitute for legally reviewed terms of service.
          </p>
        </div>

        <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 md:p-8 flex flex-col gap-6 font-body text-body-md text-light-on-surface-variant">
          <div className="flex flex-col gap-2">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              1. Testnet Environment Only
            </h2>
            <p>
              SafarTrust currently operates on the Avalanche Fuji C-Chain Testnet (Chain ID 43113).
              Testnet AVAX has no real-world monetary value. Do not send mainnet assets to testnet
              addresses.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              2. Non-Custodial Escrow
            </h2>
            <p>
              Escrowed testnet AVAX is held by the deployed smart contract (`SafarTrustEscrow`),
              not by a company bank account. Once a booking is funded, its on-chain terms are
              immutable and require on-chain transactions for completion confirmation,
              cancellation, or dispute resolution.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              3. Disputes &amp; Limitations
            </h2>
            <p>
              Disputes are reviewed by a 3-arbitrator panel from a curator-managed pool using
              2-of-3 majority voting. If 3 arbitration rounds expire without a majority, the
              dispute enters a Deadlocked state where funds can only be settled by mutual
              agreement between tourist and provider.
            </p>
          </div>
        </section>
      </main>
      <Footer onNavigate={onNavigate} />
    </div>
  );
}
