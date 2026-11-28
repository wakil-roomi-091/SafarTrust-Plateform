const SERVICES = [
  {
    id: 'hotels',
    title: 'Hotels',
    description:
      'Heritage forts, alpine lodges, and boutique valley stays with deposit protection until check-in verification.',
    region: 'Hunza, Skardu & Swat',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrChhUy1sv1tKYXnxNztjmsPMiOMkHTTcFaz-7bbMRe41Vf_mijxeJ_TwMlQHNycJ4mb5bx60cG_WRJFqJR5_YwyI5ZmQPpP-h_OMhm1IwH7ydskEf4h3yZzin_Fnpg4p0-YrUzsDObqqXp0TMzz_cBvil2Gdnk5PSvqN_nx2XXMZFtIGCk8ydyQapxu1r34IJLOM-XiE9lR9cnXyd-8Gyh0UzFMyrFfB9d5eNQFe6pdrB9rqrlB2dTv9nh2c8c',
    alt: 'Boutique stone and cedar mountain lodge overlooking Hunza Valley',
  },
  {
    id: 'guides',
    title: 'Local Tour Guides',
    description:
      'Regional trekking leads, cultural specialists, and high-altitude expedition guides with verified credentials.',
    region: 'Licensed Specialists',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrCuPgQRM8F4Z9ilPQpkYrC4g0EYAeNvcTsfC7j64PY57sdfhalAjsq1_hfcccC4pC9yEDYfOYO1hTmpcdvrD5ZxcjM5BMz7OeuXtXY13yMZlMqj3DnwPmlNgoFDz-yhd9SkLc-_6Nf4q8p6x0x-qKY8EUgcyITgRKBLVOMA9PGaj0-w9XXhasX8-evTxA4akAW1gKUcKlJiw_y9HO-ypzfpt8o77pWFXv0Rbqy7bqm_SWUGoF1TysS51nV0qg_gymB1',
    alt: 'Local Pakistani mountain guide leading travelers along a scenic Karakoram ridge',
  },
  {
    id: 'transport',
    title: 'Jeep & Transport',
    description:
      '4x4 mountain vehicles and experienced pass drivers for Khunjerab, Fairy Meadows, and Deosai routes.',
    region: 'Karakoram & Passes',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrAr6hPeCIs5ohxm26gOOTj7-tH75fbDZ8khowS38y-MMJpaLwsq3fwqoixM9-0Kn3wvAxT6ubRZyqu1-2uXLqOtlr-fN-2JE57Qln8uM-EpDtC_VbsCONxpYL9_Li9xH3BHS6nFKdNpTZPNdHvp7_8sYfwInsHUDTXt-iWrDvOMYI9nq72q1gnXyM-zZybM7PlbYpbXAG1ck5FvZTyGHhjv5do41mOFRIpDs7zhtcQ04Wgk2bZUAJQ-EM8d',
    alt: 'Rugged 4x4 expedition jeep on a mountain pass near Passu Cones in Hunza Valley',
  },
];

export default function ExploreServices({ onNavigate }) {
  return (
    <section
      id="explore-services"
      className="py-16 lg:py-24 bg-pure-white border-y border-light-outline-variant"
    >
      <div className="max-w-[1440px] mx-auto px-gutter-lg md:px-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div className="max-w-2xl flex flex-col gap-3">
            <span className="font-label text-label-md uppercase tracking-widest text-secondary-40">
              Explore Services
            </span>
            <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
              Curated tourism categories, protected by escrow.
            </h2>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant max-w-md text-pretty">
            Every listed operator accepts AVAX escrow settlements on Avalanche Fuji C-Chain with
            clear cancellation and verification terms.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
          {SERVICES.map((service) => (
            <a
              key={service.title}
              href={`/tourist/book/${service.id}`}
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate(`/tourist/book/${service.id}`);
                }
              }}
              className="group h-full rounded-md border border-light-outline-variant bg-light-surface overflow-hidden flex flex-col transition-colors duration-state-change ease-state-change hover:border-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soft-gold"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-light-surface-container-low">
                <img
                  src={service.image}
                  alt={service.alt}
                  className="h-full w-full object-cover transition-transform duration-surface-enter group-hover:scale-[1.02]"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-headline text-headline-sm text-light-on-surface">
                      {service.title}
                    </h3>
                    <span
                      className="material-symbols-outlined text-[20px] text-light-primary transition-transform duration-state-change group-hover:translate-x-1"
                      aria-hidden="true"
                    >
                      arrow_forward
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant text-pretty">
                    {service.description}
                  </p>
                </div>
                <div className="pt-3 border-t border-light-outline-variant flex items-center justify-between">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    {service.region}
                  </span>
                  <span className="font-label text-label-sm text-light-primary">
                    Escrow Ready
                  </span>
                </div>
              </div>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
