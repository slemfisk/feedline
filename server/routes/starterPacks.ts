import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db.ts';
import { STARTER_PACKS } from '../feeds/starterPacks.ts';
import { existingFeedUrlSet, subscribeToFeeds } from '../feeds/subscribe.ts';
import { canonicalizeFeedUrl } from '../security/ssrf.ts';
import { asyncHandler, sendApiError } from './helpers.ts';
import type { OpmlImportResult, StarterPack } from '../../src/shared/types.ts';

const subscribeSchema = z.object({
  packIds: z.array(z.string().min(1)).min(1).max(STARTER_PACKS.length),
});

export const starterPacksRouter = Router();

starterPacksRouter.get(
  '/',
  asyncHandler((_req, res) => {
    const db = getDb();
    const existing = existingFeedUrlSet(db);
    const packs: StarterPack[] = STARTER_PACKS.map((pack) => ({
      id: pack.id,
      title: pack.title,
      description: pack.description,
      feeds: pack.feeds.map((f) => ({
        title: f.title,
        siteUrl: f.siteUrl,
        subscribed: existing.has(canonicalizeFeedUrl(f.feedUrl)),
      })),
    }));
    res.json({ packs });
  })
);

starterPacksRouter.post(
  '/subscribe',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const { packIds } = subscribeSchema.parse(req.body);
    const selected = STARTER_PACKS.filter((p) => packIds.includes(p.id));
    if (selected.length === 0) {
      sendApiError(res, 400, 'UNKNOWN_PACK', 'None of the selected starter packs exist.');
      return;
    }

    const result: OpmlImportResult = { added: [], skipped: [], failed: [] };
    await subscribeToFeeds(
      db,
      selected.flatMap((pack) =>
        pack.feeds.map((f) => ({ title: f.title, feedUrl: f.feedUrl, category: pack.title }))
      ),
      result
    );
    res.json(result);
  })
);
