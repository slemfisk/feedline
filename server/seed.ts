import type Database from 'better-sqlite3';

interface DemoSourceSeed {
  id: string;
  title: string;
  url: string;
  feedUrl: string;
  siteUrl: string;
  category: string;
  description: string;
  articles: Array<{
    id: string;
    guid: string;
    title: string;
    link: string;
    author: string;
    summary: string;
    imageUrl: string | null;
    hoursAgo: number;
    isRead?: boolean;
    isSaved?: boolean;
    contentHtml: string;
  }>;
}

const DEMO_SOURCES: DemoSourceSeed[] = [
  {
    id: 'demo-src-ai-digest',
    title: 'AI & Systems Digest',
    url: 'https://demo.feedline.local/ai-digest',
    feedUrl: 'https://demo.feedline.local/ai-digest/feed.xml',
    siteUrl: 'https://demo.feedline.local/ai-digest',
    category: 'AI',
    description: 'Independent notes on local inference, small language models, and practical tooling.',
    articles: [
      {
        id: 'demo-art-ondevice-ai',
        guid: 'demo-ai-ondevice-2026',
        title: 'The Quiet Shift to On-Device Intelligence',
        link: 'https://demo.feedline.local/ai-digest/on-device-intelligence',
        author: 'Nadia Lindqvist',
        summary: 'Smarter, more private, and always available — compact models running locally on laptops and phones are reshaping software defaults.',
        imageUrl: '/src/assets/images/demo_ondevice_ai_1795007206167.jpg',
        hoursAgo: 2,
        isSaved: true,
        contentHtml: `
          <p>For the past several years, intelligent software meant a round-trip to a distant data center. That architecture brought remarkable capability, but also latency, usage meters, and an uncomfortable dependency on constant connectivity.</p>
          <h2>Why local inference feels different</h2>
          <p>When a model runs directly inside your hardware budget, response time stops fluctuating with network conditions. Keyboard-first utilities, search ranking, and document tagging become instantaneous.</p>
          <blockquote>Latency below fifty milliseconds changes how a person thinks with a tool. You stop waiting for an answer and start editing continuously.</blockquote>
          <h3>Three shifts happening now</h3>
          <ul>
            <li><strong>Quantized weights:</strong> 4-bit and mixed-precision formats preserve reasoning quality while fitting comfortably in unified laptop memory.</li>
            <li><strong>Task-specific routing:</strong> Small specialized models handle classification and summarization without waking a giant frontier cluster.</li>
            <li><strong>Predictable privacy:</strong> Notes, personal archives, and reading history stay strictly on the user’s disk.</li>
          </ul>
          <p>The result is calmer software that works on a train, in an airplane, or in a quiet studio without demanding an account.</p>
        `,
      },
      {
        id: 'demo-art-eval-harness',
        guid: 'demo-ai-evals-2026',
        title: 'Designing Deterministic Evaluation Harnesses for Small Models',
        link: 'https://demo.feedline.local/ai-digest/deterministic-evals',
        author: 'Tariq Mensah',
        summary: 'Practical patterns for regression-testing structured outputs without flaky benchmark theater.',
        imageUrl: null,
        hoursAgo: 18,
        isRead: true,
        contentHtml: `
          <p>Benchmarks published in press releases rarely reflect how a model behaves on your own messy inputs. Building a small, version-controlled corpus of real edge cases pays off faster than chasing leaderboard points.</p>
          <p>Start with fifty representative examples, freeze the grading assertions, and track failure modes rather than a single aggregate percentage.</p>
        `,
      },
    ],
  },
  {
    id: 'demo-src-sound-craft',
    title: 'Sound & Signal',
    url: 'https://demo.feedline.local/sound-signal',
    feedUrl: 'https://demo.feedline.local/sound-signal/atom.xml',
    siteUrl: 'https://demo.feedline.local/sound-signal',
    category: 'Music Tech',
    description: 'Essays on synthesis, DSP engineering, and hardware instruments.',
    articles: [
      {
        id: 'demo-art-ai-music',
        guid: 'demo-music-creative-tools-2026',
        title: 'How Tactile Synth Workflows Are Absorbing Machine Listening',
        link: 'https://demo.feedline.local/sound-signal/tactile-synth-workflows',
        author: 'Soren Halvorsen',
        summary: 'From real-time timbral resynthesis to acoustic room calibration, modern studio tools are assisting musicians without replacing hands-on control.',
        imageUrl: '/src/assets/images/demo_ai_music_1795007206564.jpg',
        hoursAgo: 3,
        contentHtml: `
          <p>The most enduring music tools have always respected physical intuition: turning a filter cutoff knob, patching a modulator, or listening closely to how a transient sits in a mix.</p>
          <h2>Listening tools, not slot machines</h2>
          <p>Instead of generating finished tracks from a one-line prompt, the newest wave of studio DSP focuses on timbral analysis, stem isolation, and adaptive EQ matching that responds to your own recordings.</p>
          <p>Hardware manufacturers are pairing tactile encoders with low-power neural coprocessors so instruments remain immediate, playable, and repairable decades from now.</p>
        `,
      },
      {
        id: 'demo-art-dsp-filters',
        guid: 'demo-music-zero-delay-filters',
        title: 'Zero-Delay Feedback Filters in Plain C++',
        link: 'https://demo.feedline.local/sound-signal/zdf-filters',
        author: 'Elena Kovacs',
        summary: 'A step-by-step walkthrough of topology-preserving transform filters that stay stable under fast modulation.',
        imageUrl: null,
        hoursAgo: 29,
        contentHtml: `
          <p>Classic digital ladder filters suffered from tuning drift and instability near Nyquist when modulated at audio rates. Topology-preserving transforms resolve the implicit feedback loop cleanly with minimal CPU overhead.</p>
        `,
      },
    ],
  },
  {
    id: 'demo-src-web-craft',
    title: 'Web Platform Journal',
    url: 'https://demo.feedline.local/web-journal',
    feedUrl: 'https://demo.feedline.local/web-journal/feed.json',
    siteUrl: 'https://demo.feedline.local/web-journal',
    category: 'Web Dev',
    description: 'Browser standards, TypeScript architecture, and resilient frontend engineering.',
    articles: [
      {
        id: 'demo-art-web-dev',
        guid: 'demo-web-modern-architecture-2026',
        title: 'Modern Web Architecture: Less JavaScript, Stronger Contracts',
        link: 'https://demo.feedline.local/web-journal/modern-web-architecture',
        author: 'Maya Takahashi',
        summary: 'Performance, simplicity, and predictable developer experience are returning to the center of web application craft.',
        imageUrl: '/src/assets/images/demo_web_dev_1795007206203.jpg',
        hoursAgo: 4,
        contentHtml: `
          <p>Web teams spent a decade layering abstractions until simple pages shipped megabytes of client state. Today, the pendulum is swinging back toward clear API boundaries, native CSS capabilities, and disciplined bundle budgets.</p>
          <h2>What makes a UI feel effortless</h2>
          <p>Speed is rarely about a single micro-optimization. It comes from eliminating waterfalls, keeping layout geometry stable during loading, and persisting state in simple, inspectable stores.</p>
          <pre><code>// Predictable cursor pagination keeps memory flat
const { articles, nextCursor } = await fetchPage({ cursor, limit: 24 });</code></pre>
          <p>When every route and filter maps cleanly to URL parameters, bookmarking and back-button navigation work for free.</p>
        `,
      },
      {
        id: 'demo-art-css-container',
        guid: 'demo-web-css-typography-2026',
        title: 'Practical Fluid Typography and Balanced Headlines in CSS',
        link: 'https://demo.feedline.local/web-journal/balanced-headlines',
        author: 'David Okafor',
        summary: 'Using text-wrap: balance, tabular-nums, and optical contrast tuning to make dense reading interfaces feel calm.',
        imageUrl: null,
        hoursAgo: 15,
        isSaved: true,
        contentHtml: `
          <p>Two tiny CSS properties dramatically improve editorial cards: <code>text-wrap: balance</code> prevents awkward single-word last lines, while <code>font-variant-numeric: tabular-nums</code> keeps timestamps and unread counters aligned vertically.</p>
        `,
      },
    ],
  },
  {
    id: 'demo-src-design-notes',
    title: 'Form & Quiet',
    url: 'https://demo.feedline.local/form-quiet',
    feedUrl: 'https://demo.feedline.local/form-quiet/rss.xml',
    siteUrl: 'https://demo.feedline.local/form-quiet',
    category: 'Design',
    description: 'Visual restraint, editorial typography, and humane software interfaces.',
    articles: [
      {
        id: 'demo-art-minimalism',
        guid: 'demo-design-minimalism-2026',
        title: 'Designing Calm Interfaces You Can Leave Open All Day',
        link: 'https://demo.feedline.local/form-quiet/calm-interfaces',
        author: 'Clara Vermeer',
        summary: 'Less clutter, more focus — why low-contrast borders, restrained accents, and generous margins beat loud dashboards.',
        imageUrl: '/src/assets/images/demo_design_minimal_1795007208122.jpg',
        hoursAgo: 6,
        contentHtml: `
          <p>Most productivity apps treat every pixel like a billboard competing for urgency. Badges pulse, counters scream in saturated red, and sidebars multiply until the actual content sits inside a narrow tunnel.</p>
          <h2>Quiet tools respect attention</h2>
          <p>A personal reading space should behave more like a well-lit desk than an airport departure board. Neutral charcoal or paper surfaces let photography and prose breathe, while a single restrained accent marks where you currently are.</p>
          <p>When you remove decorative status indicators and unnecessary card borders, typography carries the hierarchy naturally.</p>
        `,
      },
      {
        id: 'demo-art-dark-contrast',
        guid: 'demo-design-dark-contrast-2026',
        title: 'Why Pure Black Hurts Readability in Dark Mode',
        link: 'https://demo.feedline.local/form-quiet/dark-mode-contrast',
        author: 'Henrik Solberg',
        summary: 'Balancing charcoal elevation steps and off-white ink to eliminate halation during long reading sessions.',
        imageUrl: null,
        hoursAgo: 42,
        isRead: true,
        contentHtml: `
          <p>Setting pure <code>#FFFFFF</code> text on <code>#000000</code> creates sharp halation for readers with astigmatism. Stepping canvas luminance up to deep charcoal (<code>#0B0B0F</code>) and softening primary text to <code>#EDEDF2</code> preserves crisp contrast without eye strain.</p>
        `,
      },
    ],
  },
  {
    id: 'demo-src-tech-dispatch',
    title: 'Frontier Hardware Dispatch',
    url: 'https://demo.feedline.local/hardware-dispatch',
    feedUrl: 'https://demo.feedline.local/hardware-dispatch/feed.xml',
    siteUrl: 'https://demo.feedline.local/hardware-dispatch',
    category: 'Tech News',
    description: 'Deep reporting on silicon, energy systems, and computing infrastructure.',
    articles: [
      {
        id: 'demo-art-quantum',
        guid: 'demo-tech-quantum-cryo-2026',
        title: 'Error-Corrected Cryostats Move Closer to Modular Lab Racks',
        link: 'https://demo.feedline.local/hardware-dispatch/modular-cryostats',
        author: 'Dr. Aris Patel',
        summary: 'New multiplexing interconnects cut wiring bulk inside dilution refrigerators while improving logical qubit coherence.',
        imageUrl: '/src/assets/images/demo_quantum_tech_1795007207832.jpg',
        hoursAgo: 8,
        contentHtml: `
          <p>Scaling fault-tolerant quantum processors has long hit a mundane mechanical bottleneck: thousands of coaxial lines carrying thermal noise down into millikelvin stages.</p>
          <p>Recent cryogenic photonic links replace bundles of copper cables with optical fibers, reducing heat load and making modular multi-fridge interconnects practical for university and industrial labs.</p>
        `,
      },
      {
        id: 'demo-art-grid-storage',
        guid: 'demo-tech-grid-batteries-2026',
        title: 'Sodium-Ion Grid Storage Enters Commercial Substation Trials',
        link: 'https://demo.feedline.local/hardware-dispatch/sodium-ion-grid',
        author: 'Hannah Brooks',
        summary: 'Abundant materials and cold-weather resilience give utilities a lower-cost complement to lithium iron phosphate.',
        imageUrl: null,
        hoursAgo: 55,
        contentHtml: `
          <p>Unlike mobile electronics, stationary grid storage values cycle life, thermal safety, and raw material abundance far more than gravimetric energy density. Early substation deployments show promising round-trip efficiency below freezing.</p>
        `,
      },
    ],
  },
  {
    id: 'demo-src-open-notebook',
    title: 'Open Source Commons',
    url: 'https://demo.feedline.local/open-commons',
    feedUrl: 'https://demo.feedline.local/open-commons/atom.xml',
    siteUrl: 'https://demo.feedline.local/open-commons',
    category: 'Open Source',
    description: 'Maintainer stories, local-first software, and open web protocols.',
    articles: [
      {
        id: 'demo-art-open-source',
        guid: 'demo-oss-sqlite-local-first-2026',
        title: 'Why Single-File SQLite Databases Remain a Superpower',
        link: 'https://demo.feedline.local/open-commons/sqlite-superpower',
        author: 'Lucas Meyer',
        summary: 'Zero-config backups, predictable latency, and decades of format stability make embedded SQL ideal for personal tools.',
        imageUrl: '/src/assets/images/demo_open_source_1795007208957.jpg',
        hoursAgo: 11,
        isSaved: true,
        contentHtml: `
          <p>Before reaching for distributed clusters, consider how much personal and team software fits effortlessly inside a single SQLite file with WAL mode enabled.</p>
          <h2>Own your reading archive</h2>
          <p>When your subscriptions, saved articles, and read state live in one standard database file alongside OPML exports, migrating machines or backing up ten years of notes takes a single copy command.</p>
        `,
      },
      {
        id: 'demo-art-rss-resilience',
        guid: 'demo-oss-rss-protocols-2026',
        title: 'RSS, Atom, and JSON Feed: Still the Calmest Protocol on the Web',
        link: 'https://demo.feedline.local/open-commons/calmest-protocol',
        author: 'Miriam Novak',
        summary: 'No algorithmic ranking, no engagement traps — just chronological dispatches from authors you intentionally chose.',
        imageUrl: null,
        hoursAgo: 72,
        contentHtml: `
          <p>Syndication feeds endure because they invert the attention economy: the reader decides who gets a seat at the table, how often updates arrive, and when the reading session is finished.</p>
        `,
      },
    ],
  },
];

export function seedDemoDataIfFirstLaunch(db: Database.Database): void {
  const initialized = db
    .prepare("SELECT value FROM app_meta WHERE key = 'demo_seeded_v1'")
    .get() as { value: string } | undefined;

  if (initialized) return;

  const existingSources = db.prepare('SELECT COUNT(*) as count FROM sources').get() as {
    count: number;
  };
  if (existingSources.count > 0) {
    db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('demo_seeded_v1', 'skipped')").run();
    return;
  }

  seedDemoRecords(db);
}

export function seedDemoRecords(db: Database.Database): void {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const insertSource = db.prepare(`
    INSERT OR IGNORE INTO sources (
      id, title, url, feed_url, site_url, category, description,
      favicon_url, enabled, refresh_interval_minutes, last_fetched_at,
      last_error, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 60, ?, NULL, 1, ?, ?)
  `);

  const insertArticle = db.prepare(`
    INSERT OR IGNORE INTO articles (
      id, source_id, dedup_key, guid, title, link, author,
      summary, content_html, image_url, published_at, fetched_at,
      is_read, is_saved, is_hidden
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
  `);

  const tx = db.transaction(() => {
    for (const src of DEMO_SOURCES) {
      insertSource.run(
        src.id,
        src.title,
        src.url,
        src.feedUrl,
        src.siteUrl,
        src.category,
        src.description,
        null,
        nowIso,
        nowIso,
        nowIso
      );

      for (const art of src.articles) {
        const publishedAt = new Date(now - art.hoursAgo * 60 * 60 * 1000).toISOString();
        insertArticle.run(
          art.id,
          src.id,
          `guid:${art.guid}`,
          art.guid,
          art.title,
          art.link,
          art.author,
          art.summary,
          art.contentHtml.trim(),
          art.imageUrl,
          publishedAt,
          nowIso,
          art.isRead ? 1 : 0,
          art.isSaved ? 1 : 0
        );
      }
    }

    db.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('demo_seeded_v1', '1')").run();
  });

  tx();
}
