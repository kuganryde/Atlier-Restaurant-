import test from 'node:test';
import assert from 'node:assert/strict';
import { COURSES, DABBA, RASAS, TECHNIQUES } from '../src/shared/siteContent.ts';
import { hasSpiceIcon } from '../src/components/motifs.tsx';

test('every course carries spices, tastes and a technique, and tastes are real shad-rasa keys', () => {
  const keys = new Set(RASAS.map((r) => r.key));
  assert.equal(COURSES.length, 11);
  for (const c of COURSES) {
    assert.ok(c.spices.length >= 2, c.n);
    assert.ok(c.rasa.length >= 1 && c.rasa.every((k) => keys.has(k)), c.n);
    assert.ok(c.technique.length > 2, c.n);
  }
  assert.equal(RASAS.length, 6);
});

test('every spice the menu or the masala dabba names has a drawn icon', () => {
  const missing = new Set<string>();
  for (const c of COURSES) for (const s of c.spices) if (!hasSpiceIcon(s)) missing.add(s);
  for (const d of DABBA) if (!hasSpiceIcon(d.key)) missing.add(d.key);
  assert.deepEqual([...missing], []);
});

test('Devanagari labels are present for tastes, techniques and the masala dabba', () => {
  const deva = /[ऀ-ॿ]/;
  for (const r of RASAS) assert.match(r.deva, deva, r.name);
  for (const t of TECHNIQUES) assert.match(t.deva, deva, t.name);
  for (const d of DABBA) assert.match(d.deva, deva, d.name);
  assert.equal(DABBA.length, 7);
});
