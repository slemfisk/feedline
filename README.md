# Feedline

Feedline is a calm, minimalist RSS, Atom, and JSON Feed reader built with React, TypeScript, Express, and SQLite. It brings personal subscriptions into one searchable, filterable reading space with offline-ready local persistence.

## Prerequisites

- **Node.js** `22.x` (or `20.19+`)
- **npm** `10.x`

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Optionally copy `.env.example` to `.env` to customize ports, SQLite path, or CORS origin:
   ```bash
   cp .env.example .env
   ```

3. Start the integrated development server (Express API + Vite frontend on port `3000`):
   ```bash
   npm run dev
   ```

   Or start the API and frontend separately with a single root command:
   ```bash
   npm run dev:split
   ```
   Individual commands:
   - `npm run dev:api` — runs the Express API standalone on `API_PORT` (default `3001`).
   - `npm run dev:client` — runs Vite on port `3000` and proxies `/api/*` to `API_PORT`.

4. Open `http://localhost:3000`.

## Environment Variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` (dev) / `0.0.0.0` (production) | Bind address. The API has no authentication, so dev listens on loopback only; set `HOST=0.0.0.0` to reach it from other devices on your network |
| `PORT` | `3000` | Port for the integrated server (`npm run dev` / `npm start`) |
| `API_PORT` | `3001` | Port for standalone API mode (`npm run dev:api`) and Vite proxy target |
| `DATABASE_PATH` | `./data/feedline.db` | SQLite database file path (parent directory is created automatically) |
| `ALLOWED_ORIGIN` | `http://localhost:3000` | Allowed CORS origin(s), comma-separated if multiple |

## Build, Typecheck & Production Run

```bash
npm run lint
npm test
npm run build
npm start
```

## Feed Management & Offline Behavior

- **Feed discovery:** Paste either a website URL (auto-discovers `<link rel="alternate">` feeds and common feed paths) or a direct RSS, Atom, or JSON Feed URL.
- **SSRF & HTML safety:** All external feed fetches happen strictly on the backend with DNS/IP range checks, redirect re-validation, timeouts, and size caps. Feed HTML is sanitized with an allowlist on the server before storage and re-checked in the reader boundary.
- **Search:** Full-text search (SQLite FTS5) across titles, summaries, authors and article bodies, plus feed names and categories. Every word must match; words also match as prefixes (`sql` finds `SQLite`), and accents are ignored.
- **Efficient refresh:** Feeds are re-fetched with conditional requests (`ETag` / `Last-Modified`), so unchanged feeds answer `304 Not Modified` with no body.
- **Full article:** When a feed only carries a preview, the reader offers **Load full article**. The page is fetched on the server (same SSRF protections as feeds), the main text is extracted with Mozilla Readability, sanitized, and saved with the article, which also makes it searchable. The **Full Article** button switches between the full text and the feed's version.
- **Starter packs:** **Settings — Sources → Starter packs** offers curated topic bundles (Tech News, AI, Web Dev, Design, Science, Open Source, World News, Business). Pick topics and add them in one click; feeds you already follow are skipped.
- **Feed problems:** When a feed fails, **Settings — Sources** explains what went wrong in plain words, with **Retry now** and **Find new feed address** (looks for the feed again on the website and switches to it). Failing feeds are retried less often the longer they fail (up to once a day).
- **Keeping articles:** **Preferences → Keep articles** removes unstarred articles older than a chosen age (default: forever). Removed articles, including ones removed with **Remove read articles**, are not re-added by later refreshes. **Compact database** reclaims the disk space.
- **Rules:** **Preferences → Rules** hides, marks as read, or stars new articles whose title, author or text contains a word or phrase (whole words, any language), in all feeds or one. Rules can also be applied to existing articles; deleting a hide rule shows its articles again.
- **OPML:** Import `.opml` / `.xml` subscription files or export your subscriptions as OPML 2.0 from **Settings — Sources → Preferences & OPML**.
- **Demo content:** First launch seeds 6 offline demo sources across AI, Music Tech, Web Dev, Design, Tech News, and Open Source. Demo sources are clearly labeled and can be removed at any time from **Settings — Sources → Preferences & OPML → Data Maintenance**.
- **Database location:** State persists in SQLite at `DATABASE_PATH` (default `./data/feedline.db`) with WAL mode enabled. Parent directories are created automatically on startup. The `data/` folder is git-ignored, so your reading state stays local; back it up by copying `feedline.db` while the app is stopped.
- **Welcome tour:** A short spotlight tour runs on first launch (skipped steps adapt to mobile). Replay it from the keyboard shortcuts dialog (`?`).
- **Keyboard shortcuts:** `/` focuses search, `j` / `k` moves between articles, `Enter` opens the reader, `r` toggles read state, `s` toggles starred, `Esc` closes panels, and `?` opens the shortcut reference.

## Deployment Notes

Feedline uses local SQLite storage and an in-process background refresh scheduler. Deploy to a persistent Node host with writable disk storage such as **Render (with Persistent Disk)**, **Fly.io (with Volume)**, or a **Linux VPS** behind Caddy/Nginx.

> SQLite on local disk will not persist on ephemeral serverless platforms (such as Vercel Serverless Functions or stateless cloud containers without attached volumes). Moving to Vercel or Firebase later would require replacing `better-sqlite3` with a hosted database (e.g., PostgreSQL or Firestore) and replacing `setInterval` refresh scheduling with a managed cron trigger or queue worker.
