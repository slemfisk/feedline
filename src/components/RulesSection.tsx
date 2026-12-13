import React, { useState } from 'react';
import { EyeOff, Loader2, Plus, Star, Trash2, CheckCheck } from 'lucide-react';
import { ApiClientError } from '../lib/api';
import { useRuleMutations, useRules } from '../lib/queries';
import type { ArticleRule, RuleAction, RuleField, Source } from '../shared/types';

const FIELD_LABELS: Record<RuleField, string> = {
  any: 'any text',
  title: 'the title',
  author: 'the author',
};

const ACTION_LABELS: Record<RuleAction, string> = {
  hide: 'Hide',
  mark_read: 'Mark as read',
  star: 'Star',
};

const ACTION_ICONS: Record<RuleAction, React.ReactNode> = {
  hide: <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />,
  mark_read: <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />,
  star: <Star className="h-3.5 w-3.5" aria-hidden="true" />,
};

const control =
  'h-9 w-full min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2 text-xs text-[var(--text-primary)]';

function describeRule(rule: ArticleRule, sourceTitle: string | null): string {
  return `${ACTION_LABELS[rule.action]} articles where ${FIELD_LABELS[rule.field]} contains “${rule.pattern}”${
    sourceTitle ? ` in ${sourceTitle}` : ''
  }`;
}

interface RulesSectionProps {
  sources: Source[];
}

/** Preferences section for creating and managing article rules (keyword filters). */
export const RulesSection: React.FC<RulesSectionProps> = ({ sources }) => {
  const rulesQuery = useRules();
  const { create, setEnabled, remove } = useRuleMutations();

  const [pattern, setPattern] = useState('');
  const [field, setField] = useState<RuleField>('any');
  const [action, setAction] = useState<RuleAction>('hide');
  const [sourceId, setSourceId] = useState<string>('');
  const [applyToExisting, setApplyToExisting] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const realSources = sources.filter((s) => !s.isDemo);
  const sourceTitle = (id: string | null) => (id ? sources.find((s) => s.id === id)?.title ?? 'a removed feed' : null);
  const errorOf = (err: unknown) =>
    err instanceof ApiClientError ? err.message : 'Something went wrong. Try again.';

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!pattern.trim() || create.isPending) return;
    create.mutate(
      { pattern: pattern.trim(), field, action, sourceId: sourceId || null, applyToExisting },
      {
        onSuccess: ({ appliedCount }) => {
          setPattern('');
          setMessage(
            applyToExisting
              ? `Rule added. It changed ${appliedCount} existing ${appliedCount === 1 ? 'article' : 'articles'}.`
              : 'Rule added. It will apply to new articles.'
          );
        },
      }
    );
  };

  const rules = rulesQuery.data ?? [];

  return (
    <section className="space-y-3 border-t border-[var(--border-subtle)] pt-5" aria-labelledby="rules-heading">
      <div>
        <h3
          id="rules-heading"
          className="font-display text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
        >
          Rules
        </h3>
        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
          Act on new articles automatically by keyword. Matches whole words, ignoring case.
        </p>
      </div>

      <form onSubmit={handleCreate} className="space-y-2" aria-label="New rule">
        <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
          <label htmlFor="rule-action" className="text-xs text-[var(--text-secondary)]">
            Do
          </label>
          <select id="rule-action" value={action} onChange={(e) => setAction(e.target.value as RuleAction)} className={control}>
            <option value="hide">Hide the article</option>
            <option value="mark_read">Mark it as read</option>
            <option value="star">Star it</option>
          </select>

          <label htmlFor="rule-field" className="text-xs text-[var(--text-secondary)]">
            When
          </label>
          <select id="rule-field" value={field} onChange={(e) => setField(e.target.value as RuleField)} className={control}>
            <option value="any">any text (title, summary, body)</option>
            <option value="title">the title</option>
            <option value="author">the author</option>
          </select>

          <label htmlFor="rule-pattern" className="text-xs text-[var(--text-secondary)]">
            Contains
          </label>
          <input
            id="rule-pattern"
            type="text"
            value={pattern}
            onChange={(e) => setPattern(e.target.value)}
            placeholder="e.g. sponsored, crypto, release notes"
            maxLength={120}
            className={`${control} px-2.5`}
          />

          <label htmlFor="rule-source" className="text-xs text-[var(--text-secondary)]">
            In
          </label>
          <select id="rule-source" value={sourceId} onChange={(e) => setSourceId(e.target.value)} className={control}>
            <option value="">All feeds</option>
            {realSources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={applyToExisting}
            onChange={(e) => setApplyToExisting(e.target.checked)}
            className="h-3.5 w-3.5 accent-[var(--accent)]"
          />
          Also apply to articles already in Feedline
        </label>

        <button
          type="submit"
          disabled={!pattern.trim() || create.isPending}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40"
        >
          {create.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
          Add rule
        </button>
        <p role="status" aria-live="polite" className="text-xs text-[var(--text-secondary)]">
          {message}
        </p>
        {create.isError && (
          <p role="alert" className="text-xs text-rose-300">
            {errorOf(create.error)}
          </p>
        )}
      </form>

      {rules.length > 0 && (
        <ul className="space-y-1.5" aria-label="Your rules">
          {rules.map((rule) => {
            const label = describeRule(rule, sourceTitle(rule.sourceId));
            return (
              <li
                key={rule.id}
                className={`flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2 ${
                  rule.enabled ? '' : 'opacity-55'
                }`}
              >
                <span className="text-[var(--text-muted)]">{ACTION_ICONS[rule.action]}</span>
                <span className="min-w-0 flex-1 text-xs text-[var(--text-primary)]">
                  {label}
                  <span className="block text-[11px] text-[var(--text-muted)]">
                    {rule.matchCount} {rule.matchCount === 1 ? 'article' : 'articles'} so far
                    {rule.enabled ? '' : ' · paused'}
                  </span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={rule.enabled}
                  aria-label={`${rule.enabled ? 'Pause' : 'Resume'} rule: ${label}`}
                  onClick={() => setEnabled.mutate({ id: rule.id, enabled: !rule.enabled })}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    rule.enabled ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                      rule.enabled ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
                <button
                  type="button"
                  aria-label={`Delete rule: ${label}`}
                  title={rule.action === 'hide' ? 'Delete rule and show its hidden articles again' : 'Delete rule'}
                  onClick={() =>
                    remove.mutate(rule.id, {
                      onSuccess: ({ restoredCount }) =>
                        setMessage(
                          restoredCount > 0
                            ? `Rule deleted. ${restoredCount} hidden ${restoredCount === 1 ? 'article is' : 'articles are'} visible again.`
                            : 'Rule deleted.'
                        ),
                    })
                  }
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {(setEnabled.isError || remove.isError) && (
        <p role="alert" className="text-xs text-rose-300">
          {errorOf(setEnabled.error ?? remove.error)}
        </p>
      )}
    </section>
  );
};
