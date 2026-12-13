import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db.ts';
import { applyRuleToExisting, mapRuleRow, unhideRuleMatches, type RuleRow } from '../rules.ts';
import { asyncHandler, sendApiError } from './helpers.ts';
import type { ArticleRule } from '../../src/shared/types.ts';

const MAX_RULES = 200;

const createRuleSchema = z.object({
  pattern: z
    .string()
    .trim()
    .min(1, 'Enter a word or phrase to match.')
    .max(120)
    .refine((p) => /[\p{L}\p{N}]/u.test(p), 'The phrase needs at least one letter or number.'),
  field: z.enum(['any', 'title', 'author']).default('any'),
  sourceId: z.string().trim().min(1).nullable().default(null),
  action: z.enum(['mark_read', 'hide', 'star']),
  applyToExisting: z.boolean().default(false),
});

const patchRuleSchema = z.object({ enabled: z.boolean() });

export const rulesRouter = Router();

rulesRouter.get(
  '/',
  asyncHandler((_req, res) => {
    const db = getDb();
    const rules = (
      db.prepare('SELECT * FROM article_rules ORDER BY created_at ASC').all() as RuleRow[]
    ).map(mapRuleRow);
    res.json({ rules });
  })
);

rulesRouter.post(
  '/',
  asyncHandler((req, res) => {
    const db = getDb();
    const input = createRuleSchema.parse(req.body);

    const { n } = db.prepare('SELECT COUNT(*) AS n FROM article_rules').get() as { n: number };
    if (n >= MAX_RULES) {
      sendApiError(res, 422, 'TOO_MANY_RULES', `You can have up to ${MAX_RULES} rules.`);
      return;
    }
    if (input.sourceId && !db.prepare('SELECT 1 FROM sources WHERE id = ?').get(input.sourceId)) {
      sendApiError(res, 404, 'NOT_FOUND', 'That feed no longer exists.');
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO article_rules (id, pattern, field, source_id, action, enabled, match_count, created_at)
       VALUES (?, ?, ?, ?, ?, 1, 0, ?)`
    ).run(id, input.pattern, input.field, input.sourceId, input.action, new Date().toISOString());

    const appliedCount = input.applyToExisting ? applyRuleToExisting(db, id) : 0;
    const rule: ArticleRule = mapRuleRow(
      db.prepare('SELECT * FROM article_rules WHERE id = ?').get(id) as RuleRow
    );
    res.status(201).json({ rule, appliedCount });
  })
);

rulesRouter.patch(
  '/:id',
  asyncHandler((req, res) => {
    const db = getDb();
    const { enabled } = patchRuleSchema.parse(req.body);
    const { changes } = db
      .prepare('UPDATE article_rules SET enabled = ? WHERE id = ?')
      .run(enabled ? 1 : 0, req.params.id);
    if (!changes) {
      sendApiError(res, 404, 'NOT_FOUND', 'Rule not found.');
      return;
    }
    res.json({
      rule: mapRuleRow(db.prepare('SELECT * FROM article_rules WHERE id = ?').get(req.params.id) as RuleRow),
    });
  })
);

rulesRouter.delete(
  '/:id',
  asyncHandler((req, res) => {
    const db = getDb();
    const row = db.prepare('SELECT * FROM article_rules WHERE id = ?').get(req.params.id) as
      | RuleRow
      | undefined;
    if (!row) {
      sendApiError(res, 404, 'NOT_FOUND', 'Rule not found.');
      return;
    }
    // Removing a hide rule shows its articles again (read state is kept).
    const restoredCount = db.transaction(() => {
      db.prepare('DELETE FROM article_rules WHERE id = ?').run(row.id);
      return unhideRuleMatches(db, row);
    })();
    res.json({ deleted: true, restoredCount });
  })
);
