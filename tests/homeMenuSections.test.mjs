import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveHomeMenuSection } from '../src/services/homeMenuSections.ts';

const menu = [{ id: 'stage-pizza' }, { id: 'stage-dosa' }, { id: 'stage-thali' }];

test('configured production menu picks preserve their declared order', () => {
  assert.deepEqual(resolveHomeMenuSection(menu, ['stage-thali', 'stage-pizza']).map(item => item.id), ['stage-thali', 'stage-pizza']);
});

test('unmatched curated IDs fall back to real fetched menu rows', () => {
  assert.deepEqual(resolveHomeMenuSection(menu, ['production-only-a', 'production-only-b']).map(item => item.id), ['stage-pizza', 'stage-dosa', 'stage-thali']);
});

test('fallback respects its item limit and handles empty menus', () => {
  assert.deepEqual(resolveHomeMenuSection(menu, ['missing'], 2).map(item => item.id), ['stage-pizza', 'stage-dosa']);
  assert.deepEqual(resolveHomeMenuSection([], ['missing']), []);
  assert.deepEqual(resolveHomeMenuSection(menu, ['stage-dosa'], 0).map(item => item.id), ['stage-dosa']);
});
