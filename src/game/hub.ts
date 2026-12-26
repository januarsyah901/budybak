export const HUB_BASE_URL = 'https://buddybud.hallojanu.me';
export const HUB_GAME_ID = 'budybak';
export const HUB_VOTE_URL = `${HUB_BASE_URL}/?vote=${HUB_GAME_ID}`;

const PLAYER_NAME_KEY = 'budybak_hub_player_name_v1';
const REQUEST_TIMEOUT_MS = 6000;
const MAX_HUB_SCORE = 1_000_000_000;

export function sanitizeHubPlayerName(name: string): string {
  return name
    .replace(/[<>&"'`]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24);
}

export function normalizeHubScore(score: number): number | null {
  if (!Number.isFinite(score)) return null;
  const rounded = Math.round(score);
  if (rounded <= 0 || rounded > MAX_HUB_SCORE) return null;
  return rounded;
}

export function getSavedHubPlayerName(): string {
  try {
    return sanitizeHubPlayerName(window.localStorage.getItem(PLAYER_NAME_KEY) ?? '');
  } catch {
    return '';
  }
}

export function saveHubPlayerName(name: string): void {
  const clean = sanitizeHubPlayerName(name);
  if (!clean) return;
  try {
    window.localStorage.setItem(PLAYER_NAME_KEY, clean);
  } catch {
    // Abaikan error storage atau mode privat browser
  }
}

function createTimedSignal(timeoutMs = REQUEST_TIMEOUT_MS): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  return {
    signal: controller.signal,
    cleanup: () => globalThis.clearTimeout(timer),
  };
}

export function reportPlay(): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  try {
    const { signal, cleanup } = createTimedSignal();
    void fetch(`${HUB_BASE_URL}/api/plays`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ game: HUB_GAME_ID }),
      keepalive: true,
      signal,
    })
      .catch(() => {
        // Fail-silent bila hub tidak terjangkau
      })
      .finally(cleanup);
  } catch {
    // Fail-silent
  }
}

export async function submitHubScore(name: string, score: number): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
  const cleanName = sanitizeHubPlayerName(name);
  const safeScore = normalizeHubScore(score);
  if (!cleanName || safeScore === null) return false;

  saveHubPlayerName(cleanName);
  const { signal, cleanup } = createTimedSignal();
  try {
    const res = await fetch(`${HUB_BASE_URL}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game: HUB_GAME_ID,
        name: cleanName,
        score: safeScore,
      }),
      signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    cleanup();
  }
}
