import type Database from 'better-sqlite3';
import { stripHtmlForIndex } from './search.ts';
import type { ArticleRule, RuleAction, RuleField } from '../src/shared/types.ts';

/**
 * Article rules ("filters"): when a new article's text matches a phrase, mark it read, hide
 * it, or star it. Rules run as articles are first stored; they can also be applied once to
 * existing articles when created.
 */

export interface RuleRow {
  id: string;
  pattern: string;
  field: RuleField;
  source_id: string | null;
  action: RuleAction;
  enabled: number;
  match_count: number;
  created_at: string;
}

export function mapRuleRow(row: RuleRow): ArticleRule {
  return {
    id: row.id,
    pattern: row.pattern,
    field: row.field,
    sourceId: row.source_id,
    action: row.action,
    enabled: Boolean(row.enabled),
    matchCount: Number(row.match_count || 0),
    createdAt: row.created_at,
  };
}

export interface RuleTarget {
  title: string;
  summary: string;
  author: string | null;
  contentHtml: string;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Whole-word/phrase, case-insensitive matcher that works for any script ("AI" does not match
 * "said"; "Rust" matches "rust," but not "trust"). Inner whitespace matches any whitespace.
 */
export function compilePattern(pattern: string): RegExp {
  const body = pattern.trim().split(/\s+/).map(escapeRegExp).join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'iu');
}

export interface CompiledRule {
  id: string;
  field: RuleField;
  sourceId: string | null;
  action: RuleAction;
  regex: RegExp;
}

export function loadActiveRules(db: Database.Database): CompiledRule[] {
  const rows = db.prepare('SELECT * FROM article_rules WHERE enabled = 1').all() as RuleRow[];
  return rows.map((r) => ({
    id: r.id,
    field: r.field,
    sourceId: r.source_id,
    action: r.action,
    regex: compilePattern(r.pattern),
  }));
}

function fieldText(target: RuleTarget, field: RuleField, plainBody: () => string): string {
  switch (field) {
    case 'title':
      return target.title;
    case 'author':
      return target.author ?? '';
    default:
      return `${target.title}\n${target.summary}\n${target.author ?? ''}\n${plainBody()}`;
  }
}

/** Returns the rules that match an article from `sourceId`. */
export function matchingRules(
  rules: CompiledRule[],
  sourceId: string,
  target: RuleTarget
): CompiledRule[] {
  let body: string | null = null;
  const plainBody = () => (body ??= stripHtmlForIndex(target.contentHtml));
  return rules.filter(
    (rule) =>
      (rule.sourceId === null || rule.sourceId === sourceId) &&
      rule.regex.test(fieldText(target, rule.field, plainBody))
  );
}

/** Article state flags after applying the matching rules' actions. */
export function ruleEffects(matched: CompiledRule[]): {
  isRead: boolean;
  isHidden: boolean;
  isSaved: boolean;
} {
  return {
    isRead: matched.some((r) => r.action === 'mark_read' || r.action === 'hide'),
    isHidden: matched.some((r) => r.action === 'hide'),
    isSaved: matched.some((r) => r.action === 'star'),
  };
}

export function recordRuleMatches(db: Database.Database, matched: CompiledRule[]): void {
  const bump = db.prepare('UPDATE article_rules SET match_count = match_count + 1 WHERE id = ?');
  for (const rule of matched) bump.run(rule.id);
}

/** Applies one rule to articles already stored. Returns how many articles changed. */
export function applyRuleToExisting(db: Database.Database, ruleId: string): number {
  const rule = loadActiveRules(db).find((r) => r.id === ruleId);
  if (!rule) return 0;
  const rows = db
    .prepare(
      `SELECT id, source_id, title, summary, author, content_html, is_read, is_hidden, is_saved
       FROM articles
       WHERE is_hidden = 0 ${rule.sourceId ? 'AND source_id = ?' : ''}`
    )
    .all(...(rule.sourceId ? [rule.sourceId] : [])) as Array<{
    id: string;
    source_id: string;
    title: string;
    summary: string;
    author: string | null;
    content_html: string;
    is_read: number;
    is_hidden: number;
    is_saved: number;
  }>;

  const update = db.prepare(
    'UPDATE articles SET is_read = ?, is_hidden = ?, is_saved = ? WHERE id = ?'
  );
  let changed = 0;
  db.transaction(() => {
    for (const row of rows) {
      const matched = matchingRules([rule], row.source_id, {
        title: row.title,
        summary: row.summary,
        author: row.author,
        contentHtml: row.content_html,
      });
      if (matched.length === 0) continue;
      const fx = ruleEffects(matched);
      const next = {
        isRead: row.is_read === 1 || fx.isRead,
        isHidden: row.is_hidden === 1 || fx.isHidden,
        isSaved: row.is_saved === 1 || fx.isSaved,
      };
      if (
        next.isRead === (row.is_read === 1) &&
        next.isHidden === (row.is_hidden === 1) &&
        next.isSaved === (row.is_saved === 1)
      ) {
        continue;
      }
      update.run(next.isRead ? 1 : 0, next.isHidden ? 1 : 0, next.isSaved ? 1 : 0, row.id);
      changed++;
    }
    db.prepare('UPDATE article_rules SET match_count = match_count + ? WHERE id = ?').run(
      changed,
      rule.id
    );
  })();
  return changed;
}

/**
 * Un-hides articles a hide rule matches, used when the rule is deleted so removing a filter
 * brings its articles back. (Hidden articles have no other place in the UI.) Returns the count.
 */
export function unhideRuleMatches(db: Database.Database, row: RuleRow): number {
  if (row.action !== 'hide') return 0;
  const rule: CompiledRule = {
    id: row.id,
    field: row.field,
    sourceId: row.source_id,
    action: row.action,
    regex: compilePattern(row.pattern),
  };
  const rows = db
    .prepare(
      `SELECT id, source_id, title, summary, author, content_html FROM articles
       WHERE is_hidden = 1 ${rule.sourceId ? 'AND source_id = ?' : ''}`
    )
    .all(...(rule.sourceId ? [rule.sourceId] : [])) as Array<{
    id: string;
    source_id: string;
    title: string;
    summary: string;
    author: string | null;
    content_html: string;
  }>;
  const unhide = db.prepare('UPDATE articles SET is_hidden = 0 WHERE id = ?');
  let count = 0;
  db.transaction(() => {
    for (const r of rows) {
      const hit = matchingRules([rule], r.source_id, {
        title: r.title,
        summary: r.summary,
        author: r.author,
        contentHtml: r.content_html,
      });
      if (hit.length) {
        unhide.run(r.id);
        count++;
      }
    }
  })();
  return count;
}
