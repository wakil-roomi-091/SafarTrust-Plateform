import Navbar from '../components/Navbar.jsx';
import Footer from '../components/Footer.jsx';

const FAQS = [
  {
    q: 'Can I browse SafarTrust without connecting MetaMask?',
    a: 'Yes. You can browse the landing page and Explore Services publicly. Connecting MetaMask on Avalanche Fuji (Chain ID 43113) and signing in is only required for portal and booking actions.',
  },
  {
    q: 'How does SafarTrust escrow release funds?',
    a: 'Funds remain locked in the smart contract until both the tourist and provider submit on-chain completion confirmation transactions, or until a 2-of-3 arbitrator panel resolves a dispute.',
  },
  {
    q: 'What happens if arbitrators do not vote in time?',
    a: 'Each arbitration round has a 7-day voting window (up to 3 rounds). If no 2-of-3 majority is reached after Round 3, the dispute enters a Deadlocked state requiring mutual settlement between tourist and provider.',
  },
  {
    q: 'Who can submit a review?',
    a: 'Only the tourist on a mutually confirmed, Released booking can submit one on-chain review. Disputed, refunded, or deadlock-settled bookings are not eligible.',
  },
];

export default function FaqPage({ onNavigate }) {
  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      <Navbar onNavigate={onNavigate} />
      <main className="flex-1 max-w-4xl w-full mx-auto px-gutter-lg md:px-12 py-12 lg:py-16 flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
            Frequently Asked Questions
          </span>
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface">
            SafarTrust FAQ
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Key details about the Hackathon MVP on Avalanche Fuji Testnet.
          </p>
        </div>

        <div className="flex flex-col gap-4">
          {FAQS.map((item) => (
            <section
              key={item.q}
              className="rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-2"
            >
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {item.q}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {item.a}
              </p>
            </section>
          ))}
        </div>
      </main>
      <Footer onNavigate={onNavigate} />
    </div>
  );
}
