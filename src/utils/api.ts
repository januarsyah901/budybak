import type { GuessVerdict, ThemePackId } from '../game/types';

export interface PlannedRoundItem {
  phrase: string;
  synonyms: string[];
  visualScene: string;
}

async function postJson<T>(url: string, body: unknown, timeoutMs?: number): Promise<T> {
  const controller = timeoutMs ? new AbortController() : null;
  const timer =
    controller && timeoutMs
      ? window.setTimeout(() => controller.abort(), timeoutMs)
      : null;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller?.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const message =
        typeof data?.error === 'string' && data.error
          ? data.error
          : `Permintaan gagal (HTTP ${res.status})`;
      throw new Error(message);
    }
    return data as T;
  } finally {
    if (timer !== null) window.clearTimeout(timer);
  }
}

export async function planAiRounds(
  themePack: ThemePackId,
  count: number,
  excludePhrases: string[]
): Promise<PlannedRoundItem[]> {
  const data = await postJson<{ items: PlannedRoundItem[] }>('/api/rounds/plan', {
    themePack,
    count,
    excludePhrases,
  });
  return Array.isArray(data.items) ? data.items : [];
}

export async function drawAiCartoon(
  phrase: string,
  visualScene: string
): Promise<{ imageUrl: string; imageSource: 'ai-svg' }> {
  return postJson<{ imageUrl: string; imageSource: 'ai-svg' }>('/api/rounds/draw', {
    phrase,
    visualScene,
  });
}

export async function evaluateGuessSemantically(
  guess: string,
  answer: string,
  synonyms: string[]
): Promise<GuessVerdict> {
  const data = await postJson<{ verdict: GuessVerdict }>(
    '/api/guess/evaluate',
    {
      guess,
      answer,
      synonyms,
    },
    4000
  );
  return data.verdict;
}

export async function generateRoundRoast(params: {
  answer: string;
  wrongGuesses: Array<{ playerName: string; guessText: string }>;
  fastestPlayerName: string | null;
}): Promise<string> {
  const data = await postJson<{ roast: string }>('/api/round/roast', params);
  return data.roast;
}
