/**
 * Curated topic bundles shown to new users so they can start with real feeds in one click.
 * Every feed URL was checked live (December 2026) and was active at the time. Each pack's title
 * doubles as the category its feeds are filed under.
 */
export interface StarterPackDefinition {
  id: string;
  title: string;
  description: string;
  feeds: Array<{ title: string; feedUrl: string; siteUrl: string }>;
}

export const STARTER_PACKS: StarterPackDefinition[] = [
  {
    id: 'tech',
    title: 'Tech News',
    description: 'Daily technology news and the stories developers are talking about.',
    feeds: [
      { title: 'The Verge', feedUrl: 'https://www.theverge.com/rss/index.xml', siteUrl: 'https://www.theverge.com/' },
      { title: 'Ars Technica', feedUrl: 'https://feeds.arstechnica.com/arstechnica/index', siteUrl: 'https://arstechnica.com/' },
      { title: 'Hacker News (100+ points)', feedUrl: 'https://hnrss.org/frontpage?points=100', siteUrl: 'https://news.ycombinator.com/' },
      { title: 'Techmeme', feedUrl: 'https://www.techmeme.com/feed.xml', siteUrl: 'https://www.techmeme.com/' },
    ],
  },
  {
    id: 'ai',
    title: 'AI',
    description: 'Research labs and practitioners writing about machine learning.',
    feeds: [
      { title: "Simon Willison's Weblog", feedUrl: 'https://simonwillison.net/atom/everything/', siteUrl: 'https://simonwillison.net/' },
      { title: 'Hugging Face Blog', feedUrl: 'https://huggingface.co/blog/feed.xml', siteUrl: 'https://huggingface.co/blog' },
      { title: 'OpenAI News', feedUrl: 'https://openai.com/news/rss.xml', siteUrl: 'https://openai.com/news' },
      { title: 'Berkeley AI Research', feedUrl: 'https://bair.berkeley.edu/blog/feed.xml', siteUrl: 'https://bair.berkeley.edu/blog/' },
    ],
  },
  {
    id: 'webdev',
    title: 'Web Dev',
    description: 'CSS, JavaScript and the web platform, explained well.',
    feeds: [
      { title: 'CSS-Tricks', feedUrl: 'https://css-tricks.com/feed/', siteUrl: 'https://css-tricks.com/' },
      { title: 'Smashing Magazine', feedUrl: 'https://www.smashingmagazine.com/feed/', siteUrl: 'https://www.smashingmagazine.com/' },
      { title: "Josh Comeau's blog", feedUrl: 'https://www.joshwcomeau.com/rss.xml', siteUrl: 'https://www.joshwcomeau.com/' },
      { title: 'web.dev', feedUrl: 'https://web.dev/static/blog/feed.xml', siteUrl: 'https://web.dev/blog/' },
    ],
  },
  {
    id: 'design',
    title: 'Design',
    description: 'UX research, interface design and creative work.',
    feeds: [
      { title: 'Nielsen Norman Group', feedUrl: 'https://www.nngroup.com/feed/rss/', siteUrl: 'https://www.nngroup.com/' },
      { title: 'Creative Bloq', feedUrl: 'https://www.creativebloq.com/feeds.xml', siteUrl: 'https://www.creativebloq.com/' },
      { title: 'A List Apart', feedUrl: 'https://alistapart.com/main/feed/', siteUrl: 'https://alistapart.com/' },
    ],
  },
  {
    id: 'science',
    title: 'Science',
    description: 'Discoveries in physics, biology, space and mathematics.',
    feeds: [
      { title: 'Quanta Magazine', feedUrl: 'https://www.quantamagazine.org/feed/', siteUrl: 'https://www.quantamagazine.org/' },
      { title: 'Nature', feedUrl: 'https://www.nature.com/nature.rss', siteUrl: 'https://www.nature.com/' },
      { title: 'ScienceDaily', feedUrl: 'https://www.sciencedaily.com/rss/all.xml', siteUrl: 'https://www.sciencedaily.com/' },
      { title: 'NASA', feedUrl: 'https://www.nasa.gov/feed/', siteUrl: 'https://www.nasa.gov/' },
    ],
  },
  {
    id: 'opensource',
    title: 'Open Source',
    description: 'Linux, Rust and the open-source ecosystem.',
    feeds: [
      { title: 'The GitHub Blog', feedUrl: 'https://github.blog/feed/', siteUrl: 'https://github.blog/' },
      { title: 'LWN.net', feedUrl: 'https://lwn.net/headlines/rss', siteUrl: 'https://lwn.net/' },
      { title: 'Rust Blog', feedUrl: 'https://blog.rust-lang.org/feed.xml', siteUrl: 'https://blog.rust-lang.org/' },
    ],
  },
  {
    id: 'world',
    title: 'World News',
    description: 'International headlines from major newsrooms.',
    feeds: [
      { title: 'BBC News: World', feedUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml', siteUrl: 'https://www.bbc.co.uk/news/world' },
      { title: 'The Guardian: World', feedUrl: 'https://www.theguardian.com/world/rss', siteUrl: 'https://www.theguardian.com/world' },
      { title: 'NPR: World', feedUrl: 'https://feeds.npr.org/1004/rss.xml', siteUrl: 'https://www.npr.org/sections/world/' },
      { title: 'Al Jazeera', feedUrl: 'https://www.aljazeera.com/xml/rss/all.xml', siteUrl: 'https://www.aljazeera.com/' },
    ],
  },
  {
    id: 'business',
    title: 'Business',
    description: 'Markets, companies and the economy.',
    feeds: [
      { title: 'BBC News: Business', feedUrl: 'https://feeds.bbci.co.uk/news/business/rss.xml', siteUrl: 'https://www.bbc.co.uk/news/business' },
      { title: 'The Guardian: Business', feedUrl: 'https://www.theguardian.com/uk/business/rss', siteUrl: 'https://www.theguardian.com/uk/business' },
      { title: 'NPR: Business', feedUrl: 'https://feeds.npr.org/1006/rss.xml', siteUrl: 'https://www.npr.org/sections/business/' },
    ],
  },
];
