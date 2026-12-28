export type ProjectCategory = "work" | "hobby" | "study" | "paper";

export interface Project {
  /** Unique id, also used by the terminal (`open <slug>`) and the /projects/<slug> route */
  slug: string;
  title: string;
  description: string;
  category: ProjectCategory;
  tech: string[];
  /** /img/projects/<name>.webp, at most 1600 wide, with an 800 wide
   * <name>-800.webp next to it (README, "Editing content") */
  thumbnail?: string;
  /** Optional animated/alternative thumbnail shown on hover */
  thumbnailHover?: string;
  /** Link to source code / paper */
  source?: string;
  /** Link to the live project */
  url?: string;
  /** Featured projects are shown on the home page (max 3) */
  featured?: boolean;
  /** Years the project was active, e.g. '2021 — now' */
  year?: string;
  /** My role in the project */
  role?: string;
  /** Longer write-up shown on the project detail page */
  story?: string[];
}

export const categories: {
  value: ProjectCategory;
  label: string;
  color: string;
}[] = [
  { value: "work", label: "Work", color: "is-primary" },
  { value: "hobby", label: "Hobby", color: "is-info" },
  { value: "study", label: "Study", color: "is-success" },
  { value: "paper", label: "Papers", color: "is-danger" },
];

export const projects: Project[] = [
  {
    slug: "nosana",
    title: "Nosana",
    description:
      "Decentralized GPU compute grid on Solana. Started out as decentralized CI/CD, now powering AI inference workloads worldwide, fueled by the NOS token.",
    category: "work",
    tech: ["Solana", "Rust", "TypeScript", "Vue"],
    thumbnail: "/img/projects/nosana.webp",
    source: "https://github.com/nosana-ci",
    url: "https://nosana.io",
    featured: true,
    year: "2021 — now",
    role: "Head of Development",
    story: [
      "Nosana is building a decentralized GPU network that makes AI compute more accessible. Instead of relying entirely on large cloud providers, AI workloads can run across a global network of independent GPU providers, coordinated and paid through the NOS token on Solana.",
      "GPU owners can contribute their hardware and earn by running AI inference workloads, while developers and teams gain access to flexible compute without long-term contracts or complex cloud infrastructure.",
      "As Head of Development, I lead the technical direction across the platform: from the Solana programs that power jobs, staking, and rewards, to the node software that turns GPUs into compute providers and the marketplace that connects supply with demand.",
    ],
  },
  {
    slug: "effect-ai",
    title: "Effect.AI",
    description:
      "The first blockchain-based framework for the future of work: a global, on-demand, 24×7 scalable workforce for micro-tasking and AI data labeling, powered by the EFX token.",
    category: "work",
    tech: ["AI", "Solana", "Blockchain", "Vue", "Node.js"],
    thumbnail: "/img/projects/effect-ai.webp",
    source: "http://github.com/effectai",
    url: "https://effect.ai",
    year: "2017 — now",
    role: "Co-founder",
    story: [
      'Effect.AI set out to build "the future of work" on the blockchain: a micro-tasking platform where anyone in the world could earn money by completing small data tasks, like labeling images, transcribing audio, moderating content, which is the fuel that machine learning models run on.',
      "We grew a global workforce of thousands of workers, processed millions of tasks for AI companies, and built the whole platform on smart contracts (first NEO, later EOS) with the EFX token as its currency.",
      "Co-founding Effect.AI taught me how to take a whitepaper to a live product with real users and real token economics.",
    ],
  },
  {
    slug: "tappy",
    title: "Tappy",
    description:
      "The easiest way to request a payment in crypto: create a payment link, share it anywhere, and get paid in USDC — non-custodial, no KYC, no fees.",
    category: "work",
    tech: ["Solana", "Ethereum", "USDC", "Vue"],
    thumbnail: "/img/projects/tappy.webp",
    url: "https://tappy.cc",
    year: "2022 — 2024",
    role: "Co-founder",
    story: [
      "Tappy makes requesting a crypto payment as easy as sharing a link. You connect a wallet, create a request for an amount, and send the link — the payer opens it and pays in a couple of taps, with no addresses to copy or chains to explain.",
      "Under the hood it settles in USDC across Ethereum and Solana, and can swap other tokens into USDC automatically through DeFi so the recipient always gets the stablecoin they asked for. It is non-custodial (Tappy never holds anyone's funds), needs no KYC and charges no fees — a payment-request app, explicitly not a wallet.",
      'As co-founder I helped shape the product and build it end to end: the payment-request flow, the multi-chain wallet connections, and the swaps that make "just tap to pay" actually work.',
    ],
  },
  {
    slug: "spaarradar",
    title: "Spaarradar",
    description:
      "Dutch savings-rate comparison: every savings account and deposit you can open from the Netherlands, fresh rates with visible sources, and the real yield calculated for your amount.",
    category: "hobby",
    tech: ["Next.js", "TypeScript", "PostgreSQL", "Drizzle"],
    thumbnail: "/img/projects/spaarradar.webp",
    thumbnailHover: "/img/projects/spaarradar-hover.webp",
    url: "https://spaarradar.nl",
    featured: true,
    year: "2026 — now",
    role: "Creator",
    story: [
      "Comparing savings rates in the Netherlands is surprisingly hard: most comparison sites miss half the market, show stale rates, and quote a headline percentage that you never actually earn once tiers, caps, promotions and fees kick in. Spaarradar is my attempt to do it properly.",
      "It covers the direct banks plus every Raisin partner bank, and a background worker scrapes each source on its own schedule, so every rate carries its provenance and the date it was last seen. The calculation engine (decimal.js, no floating-point money) works out the effective yield for your amount and term, and a strict deposit-guarantee rule means only offers with a verified European DGS make it into the public comparison.",
      "Beyond the comparison there is a rate history per product, a weekly overview of what moved, an ECB-rate tracker going back to 2008 and a deposit-ladder planner. Every filter is a URL parameter, so every view is shareable.",
    ],
  },
  {
    slug: "countryduel",
    title: "CountryDuel",
    description:
      "Explore the world through comparisons: pick two countries and every statistic gets a visual that fits it, from real-scale silhouettes to crowds of people, each with its source and year.",
    category: "hobby",
    tech: ["SvelteKit", "TypeScript", "D3", "Node.js"],
    thumbnail: "/img/projects/countryduel.webp",
    thumbnailHover: "/img/projects/countryduel-hover.webp",
    url: "https://countryduel.com",
    featured: true,
    year: "2026 — now",
    role: "Creator",
    story: [
      'CountryDuel puts two countries side by side and makes the numbers tangible. It shows that the Netherlands fits inside the United States 237 times by stacking real-scale silhouettes, not with a bar chart. Every metric gets a visual that fits its unit: people standing next to each other for height, crowds for population, a cube of gas next to a house for CO₂.',
      "A data pipeline pulls from the World Bank, Our World in Data and the CIA Factbook, validates everything and writes immutable, versioned releases that the static SvelteKit site bakes in at build time. Every value carries its source and reference year, and the site never crowns a winner: there is no \"X wins 7–3\", just honest wording.",
      "Around the duels there are rankings, an interactive world map, per-country profiles and a higher-or-lower game built from the same facts. The whole thing is fully static on GitHub Pages and installable as a PWA.",
    ],
  },
  {
    slug: "self-coding-website",
    title: "Self-Coding Website",
    description:
      "A website that styles itself: the style block is displayed and editable while a small auto-typing script makes the site literally write its own code.",
    category: "hobby",
    tech: ["JavaScript", "CSS"],
    thumbnail: "/img/projects/self-coding-website.webp",
    thumbnailHover: "/img/projects/self-coding-website-hover.webm",
    source: "https://github.com/laurensV/self-coding-website",
    url: "https://laurensv.github.io/self-coding-website/",
    year: "2021",
    role: "Creator",
    story: [
      "A tiny experiment with a fun premise: what if a website wrote its own source code, live, in front of you?",
      'The page displays its own style block and types it out character by character — and because the style block is actually applied to the document, the page styles itself as it "codes". You can even edit the code and watch the page change.',
      "No frameworks, no build step: one HTML file, a sprinkle of JavaScript, and a CSS trick (`style { display: block }`) doing all the heavy lifting.",
    ],
  },
  {
    slug: "portfolio",
    title: "laurensverspeek.nl",
    description:
      "This very website. Built with Nuxt 4, TypeScript and Bulma, featuring an interactive terminal mode and an animated flow-field background. Yes, it is finally finished(ish).",
    category: "hobby",
    tech: ["Nuxt 4", "TypeScript", "Bulma"],
    thumbnail: "/img/projects/portfolio.webp",
    source: "https://github.com/laurensV/laurensverspeek.nl",
    url: "https://laurensverspeek.nl",
    year: "2022 — now",
    role: "Creator",
    story: [
      'My personal slice of the web. Version 1 was an unfinished Nuxt 2 site that spent four years saying "coming soon(ish)" — version 2 is what you are looking at right now.',
      "Rebuilt from scratch on Nuxt 4 with TypeScript and Bulma, it doubles as a playground: an interactive terminal (press ~), an animated flow-field background, and more easter eggs than strictly necessary.",
      "The source is public, so if you are curious how something on this site works — go ahead and peek.",
    ],
  },
  {
    slug: "automated-web-design",
    title: "Automated Web Design",
    description:
      "Master thesis: Online Automated Multivariate Web Design Optimization — using a modified genetic algorithm to optimize and automatically adjust web design.",
    category: "paper",
    tech: ["AI", "Genetic Algorithms", "Research"],
    thumbnail: "/img/projects/automated-web-design.webp",
    source: "https://github.com/laurensV/amos",
    url: "https://github.com/laurensV/amos/blob/master/master_thesis_AMOS_laurens_verspeek.pdf",
    year: "2016",
    role: "MSc thesis — University of Amsterdam",
    story: [
      "Can a website redesign itself to convert better, without an A/B-testing team? My master thesis explored exactly that: online automated multivariate web design optimization.",
      "The system (AMOS) treats a page design as a genome — colors, layout, typography as genes — and uses a modified genetic algorithm to evolve the design against live user behavior, converging on higher-performing variants while visitors browse.",
      "The fun part was fighting the explore/exploit trade-off: showing experimental designs to enough visitors to learn, without hurting the experience for everyone else.",
    ],
  },
  {
    slug: "detect-malicious-websites",
    title: "Detecting Malicious Websites",
    description:
      "Bachelor thesis: an experiment where participants classified websites based on the geographical consistency of different components of a website.",
    category: "paper",
    tech: ["Security", "Research"],
    thumbnail: "/img/projects/detect-malicious-websites.webp",
    source: "https://github.com/laurensV/TrustingWebsites",
    url: "https://github.com/laurensV/TrustingWebsites/blob/master/trusting-website-using-geographical-consistency_laurens-verspeek.pdf",
    year: "2014",
    role: "BSc thesis",
    story: [
      "Phishing sites often look pixel-perfect — but their infrastructure rarely adds up. My bachelor thesis investigated whether the geographical consistency of a website's components (server location, domain registration, content origin) can help users spot malicious sites.",
      "I built an experiment tool that visualized where each part of a website physically came from, and had participants classify sites as trustworthy or malicious based on that signal.",
    ],
  },
  {
    slug: "kids-age",
    title: "Kids Age Website",
    description:
      "Website that displays the current age of a baby or kid, with interactive fireworks on their birthday. Available in a boy and a girl version.",
    category: "hobby",
    tech: ["JavaScript", "Canvas"],
    thumbnail: "/img/projects/kids-age.webp",
    thumbnailHover: "/img/projects/kids-age-hover.webm",
    source: "https://github.com/laurensV/age",
    url: "https://laurensv.github.io/age/",
    year: "2021",
    role: "Creator (and dad)",
    story: [
      "Built for the most demanding clients I have: kids. The site shows exactly how old a kid is — down to the second — and on their birthday the page erupts in interactive canvas fireworks you can launch by clicking.",
      'It ships in a boy and a girl theme and makes a surprisingly good "how long until my birthday" countdown for impatient young stakeholders.',
    ],
  },
  {
    slug: "wordclock",
    title: "WordClock",
    description:
      "A clock that tells the time in words on a grid of glowing letters, driven by an ESP8266. I develop the firmware — WiFi onboarding, LED effects and time sync. Sold as Jouw Woordklok.",
    category: "hobby",
    tech: ["ESP8266", "C++", "Arduino"],
    thumbnail: "/img/projects/wordclock.webp",
    url: "https://www.jouwwoordklok.nl",
    year: "2023 — now",
    role: "Software developer",
    story: [
      'A word clock tells the time in full words: a grid of letters lights up to spell out the time — "it is ten past half three" — instead of showing digits. Mine ships to Dutch homes as Jouw Woordklok.',
      "I develop the software that runs on the clock's ESP8266 microcontroller: the WiFi onboarding, the LED animations and colour effects, and keeping the displayed time correct — so the clock keeps getting better after it is on your wall.",
    ],
  },
  {
    slug: "hangman",
    title: "Hangman Android App",
    description:
      "Android app based on the classic Hangman game, built for the course Native App Studios at the University of Amsterdam.",
    category: "study",
    tech: ["Java", "Android"],
    thumbnail: "/img/projects/hangman.webp",
    source: "https://github.com/laurensV/Hangman",
    url: "https://github.com/laurensV/Hangman/blob/master/README.md",
    year: "2014",
    role: "Student — University of Amsterdam",
    story: [
      "The classic Hangman game as a native Android app, built in Java for the Native App Studios course at the University of Amsterdam.",
      "It also lives on in this website: open the terminal and type `hangman` to play a word-guessing round against my tech stack.",
    ],
  },
];

export const featuredProjects = projects.filter((p) => p.featured);
