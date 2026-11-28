import { PROTECTION_STEPS } from '../../data/touristDashboardData.js';

export default function ProtectionGuide() {
  return (
    <section className="lg:col-span-8 rounded-md border border-light-outline-variant bg-pure-white p-6 flex flex-col gap-5">
      <h2 className="font-headline text-headline-sm text-light-on-surface">
        How SafarTrust Protects You
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {PROTECTION_STEPS.map((item) => (
          <div
            key={item.step}
            className="rounded border border-light-outline-variant bg-light-surface p-4 flex flex-col gap-1"
          >
            <span className="font-label text-label-sm text-secondary-40">
              {item.step}
            </span>
            <span className="font-title text-title-md text-light-on-surface">
              {item.title}
            </span>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {item.description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
