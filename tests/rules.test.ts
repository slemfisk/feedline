import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compilePattern, matchingRules, ruleEffects, type CompiledRule } from '../server/rules.ts';

const rule = (over: Partial<CompiledRule> & { pattern: string }): CompiledRule => ({
  id: over.pattern,
  field: over.field ?? 'any',
  sourceId: over.sourceId ?? null,
  action: over.action ?? 'hide',
  regex: compilePattern(over.pattern),
});

const article = { title: 'Rust 2.0 released', summary: 'The team said it is faster.', author: 'Ana', contentHtml: '<p>Sponsored <b>post</b></p>' };

describe('compilePattern', () => {
  it('matches whole words, case-insensitively', () => {
    assert.ok(compilePattern('rust').test('Rust, finally'));
    assert.ok(!compilePattern('rust').test('trust me'));
    assert.ok(!compilePattern('ai').test('he said'));
    assert.ok(compilePattern('AI').test('new AI model'));
  });
  it('matches phrases across any whitespace and treats regex characters literally', () => {
    assert.ok(compilePattern('release notes').test('Release\n notes for v2'));
    assert.ok(compilePattern('c++').test('Modern C++ tips'));
    assert.ok(!compilePattern('a.c').test('abc'));
  });
  it('works for non-Latin scripts', () => {
    assert.ok(compilePattern('Привет').test('Скажи привет миру'));
  });
});

describe('matchingRules', () => {
  it('respects field and source scope, and searches the plain-text body for "any"', () => {
    const rules = [
      rule({ pattern: 'rust', field: 'title' }),
      rule({ pattern: 'faster', field: 'title' }),
      rule({ pattern: 'sponsored post', field: 'any' }),
      rule({ pattern: 'rust', sourceId: 'other-feed' }),
    ];
    assert.deepEqual(matchingRules(rules, 'feed-1', article).map((r) => r.id), ['rust', 'sponsored post']);
  });
  it('turns actions into article flags (hide also marks read)', () => {
    assert.deepEqual(ruleEffects([rule({ pattern: 'x', action: 'hide' })]), { isRead: true, isHidden: true, isSaved: false });
    assert.deepEqual(ruleEffects([rule({ pattern: 'x', action: 'star' })]), { isRead: false, isHidden: false, isSaved: true });
    assert.deepEqual(ruleEffects([]), { isRead: false, isHidden: false, isSaved: false });
  });
});
