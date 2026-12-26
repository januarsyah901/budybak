import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HUB_BASE_URL,
  HUB_GAME_ID,
  HUB_VOTE_URL,
  normalizeHubScore,
  sanitizeHubPlayerName,
} from './hub';

test('hub constants point to buddybud budybak endpoints', () => {
  assert.equal(HUB_BASE_URL, 'https://buddybud.hallojanu.me');
  assert.equal(HUB_GAME_ID, 'budybak');
  assert.equal(HUB_VOTE_URL, 'https://buddybud.hallojanu.me/?vote=budybak');
});

test('sanitizeHubPlayerName strips unsafe chars, collapses spaces, and caps length', () => {
  assert.equal(sanitizeHubPlayerName('  <Bang>   "Jan"\n  '), 'Bang Jan');
  assert.equal(sanitizeHubPlayerName('A'.repeat(40)).length, 24);
  assert.equal(sanitizeHubPlayerName(' <> '), '');
});

test('normalizeHubScore accepts only positive bounded integers', () => {
  assert.equal(normalizeHubScore(0), null);
  assert.equal(normalizeHubScore(-50), null);
  assert.equal(normalizeHubScore(Number.NaN), null);
  assert.equal(normalizeHubScore(1_000_000_001), null);
  assert.equal(normalizeHubScore(180.4), 180);
  assert.equal(normalizeHubScore(320), 320);
});
