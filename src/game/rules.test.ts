import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLetterBlanks,
  calculateSpeedScore,
  evaluateGuessLocally,
  getSortedLeaderboard,
  levenshteinDistance,
  normalizeGuessText,
  parsePlayerGuessInput,
  pickNextRevealIndices,
  sanitizeSvgMarkup,
} from './rules';
import type { Player } from './types';

const SAMPLE_PLAYERS: Player[] = [
  {
    id: 'p1',
    number: 1,
    name: 'Budi',
    avatar: '🦊',
    score: 120,
    guessedCurrentRound: false,
    lastRoundPoints: 0,
    correctCount: 1,
  },
  {
    id: 'p2',
    number: 2,
    name: 'Sinta',
    avatar: '🐱',
    score: 200,
    guessedCurrentRound: false,
    lastRoundPoints: 0,
    correctCount: 2,
  },
  {
    id: 'p3',
    number: 3,
    name: 'Reza',
    avatar: '🐸',
    score: 200,
    guessedCurrentRound: false,
    lastRoundPoints: 0,
    correctCount: 2,
  },
];

test('normalizeGuessText removes punctuation, accents, and extra spaces', () => {
  assert.equal(normalizeGuessText('  Powerbank!!   Tidur?? '), 'powerbank tidur');
  assert.equal(normalizeGuessText('Kucing-Skripsi'), 'kucing skripsi');
});

test('levenshteinDistance computes edit distance accurately', () => {
  assert.equal(levenshteinDistance('ayam', 'ayam'), 0);
  assert.equal(levenshteinDistance('dompet', 'dompt'), 1);
  assert.equal(levenshteinDistance('kucing', 'anjing'), 3);
});

test('parsePlayerGuessInput routes #N prefix to the matching player', () => {
  const res = parsePlayerGuessInput('#2 powerbank tidur', SAMPLE_PLAYERS, 'p1');
  assert.equal(res.usedPrefix, true);
  assert.equal(res.player?.id, 'p2');
  assert.equal(res.guessText, 'powerbank tidur');
});

test('parsePlayerGuessInput falls back to activePlayerId when no #N prefix is present', () => {
  const res = parsePlayerGuessInput('dompet menangis', SAMPLE_PLAYERS, 'p3');
  assert.equal(res.usedPrefix, false);
  assert.equal(res.player?.id, 'p3');
  assert.equal(res.guessText, 'dompet menangis');
});

test('evaluateGuessLocally catches exact, space-variant, typo, word-order, synonym, close, and unsure guesses', () => {
  assert.equal(evaluateGuessLocally('Powerbank Tidur', 'Powerbank Tidur'), 'EXACT');
  assert.equal(evaluateGuessLocally('power bank tidur', 'Powerbank Tidur'), 'EXACT');
  assert.equal(evaluateGuessLocally('tidur powerbank', 'Powerbank Tidur'), 'EXACT');
  assert.equal(evaluateGuessLocally('powerbank tidor', 'Powerbank Tidur'), 'EXACT');
  assert.equal(
    evaluateGuessLocally('dompet nangis', 'Dompet Menangis', ['dompet nangis']),
    'EXACT'
  );
  assert.equal(evaluateGuessLocally('powerbank rusak', 'Powerbank Tidur'), 'CLOSE');
  assert.equal(evaluateGuessLocally('bantal empuk', 'Powerbank Tidur'), 'UNSURE');
  assert.equal(evaluateGuessLocally('a', 'Powerbank Tidur'), 'WRONG');
});

test('calculateSpeedScore follows Gartic ladder (+100, +80, +60, +40...)', () => {
  assert.equal(calculateSpeedScore(0), 100);
  assert.equal(calculateSpeedScore(1), 80);
  assert.equal(calculateSpeedScore(2), 60);
  assert.equal(calculateSpeedScore(3), 40);
  assert.equal(calculateSpeedScore(7), 40);
});

test('buildLetterBlanks reveals spaces automatically and respects revealedIndices', () => {
  const slots = buildLetterBlanks('Ayam Wisuda', [0, 5]);
  assert.equal(slots.length, 11);
  assert.equal(slots[0].isRevealed, true);
  assert.equal(slots[0].char, 'A');
  assert.equal(slots[1].isRevealed, false);
  assert.equal(slots[4].isSpace, true);
  assert.equal(slots[4].isRevealed, true);
  assert.equal(slots[5].isRevealed, true);
  assert.equal(slots[5].char, 'W');
});

test('pickNextRevealIndices never reveals spaces, duplicates, or the final remaining letter', () => {
  const answer = 'A B';
  const picked1 = pickNextRevealIndices(answer, [], 2, () => 0);
  // Only 2 letters total ('A' at 0, 'B' at 2) -> maxRevealable is 1 so 1 letter stays hidden
  assert.deepEqual(picked1, [0]);

  const picked2 = pickNextRevealIndices(answer, [0], 1, () => 0);
  assert.deepEqual(picked2, []);
});

test('getSortedLeaderboard sorts by score desc then player number asc', () => {
  const sorted = getSortedLeaderboard(SAMPLE_PLAYERS);
  assert.deepEqual(
    sorted.map((p) => p.number),
    [2, 3, 1]
  );
});

test('sanitizeSvgMarkup strips text, script, and event handlers from AI SVGs', () => {
  const dirty =
    '<svg viewBox="0 0 100 100" onclick="alert(1)"><script>bad()</script><rect width="100" height="100" fill="red"/><text x="10" y="10">SPOILER</text></svg>';
  const clean = sanitizeSvgMarkup(dirty);
  assert.ok(clean);
  assert.equal(clean.includes('SPOILER'), false);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('xmlns="http://www.w3.org/2000/svg"'), true);
});
