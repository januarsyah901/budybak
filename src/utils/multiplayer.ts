import type { RoomStateSnapshot } from '../game/types';

export interface OnlineSession {
  roomCode: string;
  playerId: string;
  playerToken: string;
  playerName: string;
  avatar: string;
}

const SESSION_STORAGE_KEY = 'budybak_online_session_v1';

export function loadOnlineSession(): OnlineSession | null {
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnlineSession>;
    if (
      typeof parsed.roomCode === 'string' &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.playerToken === 'string'
    ) {
      return {
        roomCode: parsed.roomCode.toUpperCase(),
        playerId: parsed.playerId,
        playerToken: parsed.playerToken,
        playerName: typeof parsed.playerName === 'string' ? parsed.playerName : '',
        avatar: typeof parsed.avatar === 'string' ? parsed.avatar : '🦊',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveOnlineSession(session: OnlineSession): void {
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage restriction
  }
}

export function clearOnlineSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function getRoomCodeFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const qRoom = params.get('room');
    if (qRoom && qRoom.trim()) {
      return qRoom.trim().toUpperCase().slice(0, 10);
    }
    const pathMatch = window.location.pathname.match(/^\/room\/([A-Za-z0-9]{3,10})\/?$/);
    if (pathMatch) {
      return pathMatch[1].toUpperCase();
    }
    return null;
  } catch {
    return null;
  }
}

export function buildInviteUrl(roomCode: string): string {
  return `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`;
}

export function buildWebSocketUrl(roomCode: string, token: string): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?room=${encodeURIComponent(roomCode)}&token=${encodeURIComponent(token)}`;
}

export async function createOnlineRoom(
  name: string,
  avatar: string
): Promise<{ roomCode: string; playerId: string; playerToken: string }> {
  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, avatar }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Gagal membuat room.');
  }
  return data;
}

export async function joinOnlineRoom(
  code: string,
  name: string,
  avatar: string
): Promise<{ roomCode: string; playerId: string; playerToken: string; isSpectator: boolean }> {
  const res = await fetch(`/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, avatar }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data?.error === 'string' ? data.error : 'Gagal bergabung ke room.');
  }
  return data;
}

export async function fetchRoomSummary(code: string): Promise<{
  exists: boolean;
  roomCode: string;
  playerCount: number;
  maxPlayers: number;
  phase: RoomStateSnapshot['phase'];
} | null> {
  const clean = code.trim().toUpperCase();
  if (!clean) return null;
  const res = await fetch(`/api/rooms/${encodeURIComponent(clean)}`);
  if (!res.ok) return null;
  return res.json().catch(() => null);
}
