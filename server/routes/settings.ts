import { Router } from 'express';
import { z } from 'zod';
import { getDb, getSettingsRow } from '../db.ts';
import { compactDatabase, deleteArticlesWithTombstones, pruneOldArticles } from '../retention.ts';
import { seedDemoRecords } from '../seed.ts';
import { asyncHandler } from './helpers.ts';

const patchSettingsSchema = z.object({
  theme: z.enum(['dark', 'light', 'system']).optional(),
  defaultView: z.enum(['grid', 'list', 'compact']).optional(),
  refreshIntervalMinutes: z.number().int().min(5).max(1440).optional(),
  openLinksInNewTab: z.boolean().optional(),
  hideReadArticles: z.boolean().optional(),
  maxArticlesPerSource: z.number().int().min(20).max(500).optional(),
  keepArticlesDays: z.number().int().min(0).max(3650).optional(),
  accentColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Accent color must be a valid hex code.')
    .optional(),
});

const maintenanceSchema = z.object({
  confirm: z.literal(true),
  action: z.enum(['remove_demo', 'clear_read', 'clear_all', 'restore_demo', 'compact']),
});

export const settingsRouter = Router();

settingsRouter.get(
  '/',
  asyncHandler((_req, res) => {
    const db = getDb();
    res.json({ settings: getSettingsRow(db) });
  })
);

settingsRouter.patch(
  '/',
  asyncHandler((req, res) => {
    const db = getDb();
    const input = patchSettingsSchema.parse(req.body);

    const updates: string[] = [];
    const values: Array<string | number> = [];

    if (input.theme !== undefined) {
      updates.push('theme = ?');
      values.push(input.theme);
    }
    if (input.defaultView !== undefined) {
      updates.push('default_view = ?');
      values.push(input.defaultView);
    }
    if (input.refreshIntervalMinutes !== undefined) {
      updates.push('refresh_interval_minutes = ?');
      values.push(input.refreshIntervalMinutes);
    }
    if (input.openLinksInNewTab !== undefined) {
      updates.push('open_links_in_new_tab = ?');
      values.push(input.openLinksInNewTab ? 1 : 0);
    }
    if (input.hideReadArticles !== undefined) {
      updates.push('hide_read_articles = ?');
      values.push(input.hideReadArticles ? 1 : 0);
    }
    if (input.maxArticlesPerSource !== undefined) {
      updates.push('max_articles_per_source = ?');
      values.push(input.maxArticlesPerSource);
    }
    if (input.accentColor !== undefined) {
      updates.push('accent_color = ?');
      values.push(input.accentColor);
    }
    if (input.keepArticlesDays !== undefined) {
      updates.push('keep_articles_days = ?');
      values.push(input.keepArticlesDays);
    }

    if (updates.length > 0) {
      updates.push('updated_at = ?');
      values.push(new Date().toISOString());
      db.prepare(`UPDATE settings SET ${updates.join(', ')} WHERE id = 1`).run(...values);
    }

    // Apply a shorter retention window right away rather than at the next hourly pass.
    if (input.keepArticlesDays !== undefined) pruneOldArticles(db);

    res.json({ settings: getSettingsRow(db) });
  })
);

settingsRouter.post(
  '/maintenance',
  asyncHandler((req, res) => {
    const db = getDb();
    const { action } = maintenanceSchema.parse(req.body);

    if (action === 'remove_demo') {
      const deleted = db.transaction(() => {
        const count = db.prepare('DELETE FROM sources WHERE is_demo = 1').run().changes;
        return count;
      })();
      res.json({ action, affectedCount: deleted });
      return;
    }

    if (action === 'restore_demo') {
      // Improved: report how many demo sources were actually re-added instead of a hardcoded 6.
      const countDemo = () =>
        (db.prepare('SELECT COUNT(*) AS n FROM sources WHERE is_demo = 1').get() as { n: number }).n;
      const before = countDemo();
      seedDemoRecords(db);
      res.json({ action, affectedCount: countDemo() - before });
      return;
    }

    if (action === 'clear_read') {
      // Tombstoned so the next refresh doesn't re-add them as unread.
      const deleted = deleteArticlesWithTombstones(db, 'is_read = 1 AND is_saved = 0');
      res.json({ action, affectedCount: deleted });
      return;
    }

    if (action === 'compact') {
      const { beforeBytes, afterBytes } = compactDatabase(db);
      res.json({ action, affectedCount: Math.max(0, beforeBytes - afterBytes) });
      return;
    }

    const deleted = deleteArticlesWithTombstones(db, 'is_saved = 0');
    res.json({ action, affectedCount: deleted });
  })
);
