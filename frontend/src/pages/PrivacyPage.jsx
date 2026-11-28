import Navbar from '../components/Navbar.jsx';
import Footer from '../components/Footer.jsx';

export default function PrivacyPage({ onNavigate }) {
  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      <Navbar onNavigate={onNavigate} />
      <main className="flex-1 max-w-4xl w-full mx-auto px-gutter-lg md:px-12 py-12 lg:py-16 flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
            Hackathon MVP Notice
          </span>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
            Privacy Policy
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            This policy summarizes how the SafarTrust Hackathon MVP handles wallet addresses and
            session data. It is not a substitute for a legally reviewed privacy policy.
          </p>
        </div>

        <section className="rounded-md border border-light-outline-variant bg-pure-white p-6 md:p-8 flex flex-col gap-6 font-body text-body-md text-light-on-surface-variant">
          <div className="flex flex-col gap-2">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              1. Public Blockchain Data
            </h2>
            <p>
              Wallet addresses, booking amounts, state transitions, and cryptographic hashes
              submitted to Avalanche Fuji are permanently public on the blockchain. Never include
              personally identifiable information inside on-chain fields.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              2. Authentication &amp; Sessions
            </h2>
            <p>
              When you sign in with MetaMask, the backend stores your lowercase wallet address,
              single-use authentication nonces, and SHA-256 hashes of HttpOnly session cookies in
              MongoDB Atlas. Raw session tokens and private keys are never stored.
            </p>
          </div>
        </section>
      </main>
      <Footer onNavigate={onNavigate} />
    </div>
  );
}
