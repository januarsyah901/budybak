import type { LetterSlot, Player } from './types';

export type LocalGuessEvaluation = 'EXACT' | 'CLOSE' | 'UNSURE' | 'WRONG';

export const SPEED_POINTS_LADDER = [100, 80, 60, 40] as const;

/**
 * Normalize Indonesian guess/answer strings: lowercase, strip diacritics & punctuation, collapse whitespace.
 */
export function normalizeGuessText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Compute Levenshtein edit distance between two normalized strings.
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j];
    }
  }

  return prev[b.length];
}

/**
 * Parse input such as "#2 powerbank tidur" to resolve the numbered player automatically,
 * or fall back to the currently selected active player pill.
 */
export function parsePlayerGuessInput(
  rawInput: string,
  players: Player[],
  activePlayerId: string
): { player: Player | null; guessText: string; usedPrefix: boolean } {
  const trimmed = rawInput.trim();
  const prefixMatch = trimmed.match(/^#(\d+)\s+(.+)$/);

  if (prefixMatch) {
    const num = Number.parseInt(prefixMatch[1], 10);
    const matchedPlayer = players.find((p) => p.number === num) ?? null;
    if (matchedPlayer) {
      return {
        player: matchedPlayer,
        guessText: prefixMatch[2].trim(),
        usedPrefix: true,
      };
    }
  }

  const fallback =
    players.find((p) => p.id === activePlayerId) ?? players[0] ?? null;
  return {
    player: fallback,
    guessText: trimmed,
    usedPrefix: false,
  };
}

/**
 * Fast client/server fuzzy matcher for Indonesian guesses before optional Gemini semantic check.
 * - EXACT: identical normalized string, synonym match, swapped 2-word match, or tiny 1-char typo on >= 7 chars.
 * - CLOSE: strong partial word overlap (>= 50% of words) or edit distance <= 3 on phrases >= 6 chars.
 * - UNSURE: plausible multi-char phrase that could be semantically equivalent (send to Gemini check).
 * - WRONG: empty or trivially unrelated single char.
 */
export function evaluateGuessLocally(
  rawGuess: string,
  rawAnswer: string,
  synonyms: string[] = []
): LocalGuessEvaluation {
  const guess = normalizeGuessText(rawGuess);
  const answer = normalizeGuessText(rawAnswer);

  if (!guess || !answer) return 'WRONG';
  if (guess === answer) return 'EXACT';

  // Exact match against accepted synonyms
  const normalizedSynonyms = synonyms.map(normalizeGuessText).filter(Boolean);
  if (normalizedSynonyms.includes(guess)) return 'EXACT';

  // Compare without spaces (e.g., "power bank tidur" vs "powerbank tidur")
  const compactGuess = guess.replace(/\s+/g, '');
  const compactAnswer = answer.replace(/\s+/g, '');
  if (compactGuess === compactAnswer) return 'EXACT';
  for (const syn of normalizedSynonyms) {
    if (compactGuess === syn.replace(/\s+/g, '')) return 'EXACT';
  }

  // Exact word-set match regardless of word order for 2+ word phrases
  const guessWords = guess.split(' ').filter(Boolean);
  const answerWords = answer.split(' ').filter(Boolean);
  if (
    guessWords.length === answerWords.length &&
    answerWords.length >= 2 &&
    [...guessWords].sort().join(' ') === [...answerWords].sort().join(' ')
  ) {
    return 'EXACT';
  }

  // Tiny typo tolerance (1 edit on >= 7 chars, or 2 edits on >= 12 chars)
  const dist = levenshteinDistance(compactGuess, compactAnswer);
  if (compactAnswer.length >= 7 && dist <= 1) return 'EXACT';
  if (compactAnswer.length >= 12 && dist <= 2) return 'EXACT';

  // Close guess detection:
  // 1) Small edit distance relative to length
  const closeThreshold = Math.max(2, Math.floor(compactAnswer.length * 0.28));
  if (dist <= closeThreshold && compactGuess.length >= Math.max(3, compactAnswer.length - 4)) {
    return 'CLOSE';
  }

  // 2) At least one meaningful answer word matched (exact or within 1 typo)
  let matchedWords = 0;
  for (const aw of answerWords) {
    if (aw.length < 3) continue;
    const hit = guessWords.some(
      (gw) => gw === aw || (aw.length >= 5 && levenshteinDistance(gw, aw) <= 1)
    );
    if (hit) matchedWords += 1;
  }

  if (matchedWords > 0 && matchedWords < answerWords.length) {
    return 'CLOSE';
  }
  if (matchedWords === answerWords.length && answerWords.length > 0) {
    return 'EXACT';
  }

  // If guess is at least 3 chars, allow semantic check by Gemini
  if (compactGuess.length >= 3) {
    return 'UNSURE';
  }

  return 'WRONG';
}

/**
 * Award speed-based points according to Gartic rules:
 * 1st = +100, 2nd = +80, 3rd = +60, 4th+ = +40.
 */
export function calculateSpeedScore(correctRankIndex: number): number {
  if (correctRankIndex < 0) return 0;
  return SPEED_POINTS_LADDER[Math.min(correctRankIndex, SPEED_POINTS_LADDER.length - 1)];
}

/**
 * Build display slots for Gartic-style letter blanks ("_ _ _ _ _   _ _ _ _ _").
 */
export function buildLetterBlanks(answer: string, revealedIndices: number[]): LetterSlot[] {
  const revealedSet = new Set(revealedIndices);
  return Array.from(answer).map((char, index) => {
    const isSpace = char === ' ';
    const isNonAlphaNum = !/[a-zA-Z0-9]/.test(char);
    return {
      index,
      char: char.toUpperCase(),
      isSpace,
      isRevealed: isSpace || isNonAlphaNum || revealedSet.has(index),
    };
  });
}

/**
 * Deterministic-friendly selector for revealing 1-2 random unrevealed letters.
 * Keeps at least 1 letter hidden so the full answer is never completely spoiled by auto-hints.
 */
export function pickNextRevealIndices(
  answer: string,
  alreadyRevealed: number[],
  count: number,
  randomFn: () => number = Math.random
): number[] {
  const revealedSet = new Set(alreadyRevealed);
  const candidates: number[] = [];

  for (let i = 0; i < answer.length; i += 1) {
    if (/[a-zA-Z0-9]/.test(answer[i]) && !revealedSet.has(i)) {
      candidates.push(i);
    }
  }

  // Always preserve at least 1 hidden character so the final reveal still requires guessing
  const maxRevealable = Math.max(0, candidates.length - 1);
  const toPick = Math.min(count, maxRevealable);
  if (toPick <= 0) return [];

  const pool = [...candidates];
  const picked: number[] = [];
  for (let k = 0; k < toPick; k += 1) {
    const idx = Math.floor(randomFn() * pool.length);
    picked.push(pool[idx]);
    pool.splice(idx, 1);
  }

  return picked.sort((a, b) => a - b);
}

/**
 * Sort players by score descending, then player number ascending.
 */
export function getSortedLeaderboard(players: Player[]): Player[] {
  return [...players].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.number - b.number;
  });
}

/**
 * Sanitize AI-generated SVG cartoons:
 * - Ensure valid <svg> wrapper with viewBox
 * - Remove <script>, <foreignObject>, inline event handlers, external hrefs
 * - Remove ALL <text> and <tspan> elements so the AI drawing NEVER spoils the answer!
 */
export function sanitizeSvgMarkup(rawSvg: string): string | null {
  const match = rawSvg.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;

  let svg = match[0]
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<text[\s\S]*?<\/text>/gi, '')
    .replace(/<tspan[\s\S]*?<\/tspan>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*["']\s*(?:https?:|javascript:|data:)[^"']*["']/gi, '');

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  return svg;
}

/**
 * Encode sanitized SVG string into a safe data URI so it can render inside an <img> tag without raw HTML injection.
 */
export function svgToDataUri(svg: string): string {
  const encoded = encodeURIComponent(svg)
    .replace(/'/g, '%27')
    .replace(/"/g, '%22');
  return `data:image/svg+xml;charset=utf-8,${encoded}`;
}
