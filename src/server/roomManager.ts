import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import type { WebSocket } from 'ws';
import {
  buildLetterBlanks,
  calculateSpeedScore,
  evaluateGuessLocally,
  pickNextRevealIndices,
} from '../game/rules.ts';
import {
  PLAYER_AVATARS,
  getCuratedRoundsForTheme,
} from '../game/curatedRounds.ts';
import type {
  ChatMessage,
  GameConfig,
  GamePhase,
  Player,
  PublicRoundView,
  RoomStateSnapshot,
  RoundGuessRecord,
  RoundItem,
  RoundSummary,
  ThemePackId,
} from '../game/types.ts';
import {
  drawAiCartoonServer,
  evaluateGuessSemanticallyServer,
  formatGeminiError,
  generateRoundRoastServer,
  planAiRoundsServer,
} from './ai.ts';
import {
  buildLocalFallbackRoast,
  getLocalFallbackRounds,
} from './fallbackRounds.ts';
import { SlidingWindowLimiter } from './rateLimit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const MAX_ACTIVE_ROOMS = 200;
const MAX_PLAYERS_PER_ROOM = 12;
const MIN_PLAYERS_TO_START = 2;
const MAX_NAME_LENGTH = 18;
const MAX_GUESS_LENGTH = 80;
const REVEAL_COUNTDOWN_SEC = 8;
const HOST_TRANSFER_GRACE_MS = 30_000;
const OFFLINE_ROOM_TTL_MS = 15 * 60_000;
const IDLE_ROOM_TTL_MS = 60 * 60_000;

interface ServerPlayer extends Player {
  token: string;
  lastSeenAt: number;
  isHost: boolean;
  isSpectator: boolean;
  online: boolean;
}

interface ServerRound extends RoundItem {
  imageToken: string;
  studioFileName?: string;
}

interface RoomState {
  code: string;
  createdAt: number;
  lastActivityAt: number;
  phase: GamePhase;
  hostPlayerId: string;
  players: ServerPlayer[];
  config: GameConfig;
  preparedRounds: ServerRound[];
  isGenerating: boolean;
  generationProgress: number;
  generationStepLabel: string;
  generationError: string | null;
  currentRoundIdx: number;
  timeLeft: number;
  revealCountdown: number;
  revealedIndices: number[];
  messages: ChatMessage[];
  roundRecords: RoundGuessRecord[];
  roundSummary: RoundSummary | null;
  roundEnding: boolean;
  playTimer: ReturnType<typeof setInterval> | null;
  revealTimer: ReturnType<typeof setInterval> | null;
  hostTransferTimer: ReturnType<typeof setTimeout> | null;
  imageRegistry: Map<string, { roundIndex: number; studioFileName?: string; imageUrl: string }>;
}

interface SocketMeta {
  roomCode: string;
  playerId: string;
  clientIp: string;
}

export class RoomManager {
  private readonly rooms = new Map<string, RoomState>();
  private readonly socketMeta = new WeakMap<WebSocket, SocketMeta>();
  private readonly roomSockets = new Map<string, Set<WebSocket>>();
  private readonly playerSockets = new Map<string, WebSocket>();

  // Rate limiters
  private readonly createRoomIpLimiter = new SlidingWindowLimiter(10, 10 * 60_000);
  private readonly joinIpLimiter = new SlidingWindowLimiter(30, 60_000);
  private readonly guessPlayerLimiter = new SlidingWindowLimiter(12, 10_000);
  private readonly aiGenRoomLimiter = new SlidingWindowLimiter(4, 5 * 60_000);
  private readonly aiEvalRoomLimiter = new SlidingWindowLimiter(40, 60_000);

  private readonly cleanupInterval: ReturnType<typeof setInterval>;

  constructor() {
    this.cleanupInterval = setInterval(() => this.cleanupExpiredRooms(), 60_000);
  }

  public dispose(): void {
    clearInterval(this.cleanupInterval);
    for (const room of this.rooms.values()) {
      this.clearRoomTimers(room);
    }
    this.rooms.clear();
  }

  public getActiveRoomCount(): number {
    return this.rooms.size;
  }

  private sanitizeText(raw: string, maxLen: number): string {
    return raw
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen);
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      let code = '';
      for (let i = 0; i < 5; i += 1) {
        const idx = crypto.randomInt(0, ROOM_CODE_ALPHABET.length);
        code += ROOM_CODE_ALPHABET[idx];
      }
      if (!this.rooms.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  private resolveAvatar(requested?: string, fallbackIndex = 0): string {
    if (requested && PLAYER_AVATARS.includes(requested)) {
      return requested;
    }
    return PLAYER_AVATARS[fallbackIndex % PLAYER_AVATARS.length];
  }

  private clearRoomTimers(room: RoomState): void {
    if (room.playTimer) {
      clearInterval(room.playTimer);
      room.playTimer = null;
    }
    if (room.revealTimer) {
      clearInterval(room.revealTimer);
      room.revealTimer = null;
    }
    if (room.hostTransferTimer) {
      clearTimeout(room.hostTransferTimer);
      room.hostTransferTimer = null;
    }
  }

  private cleanupExpiredRooms(): void {
    const now = Date.now();
    this.createRoomIpLimiter.prune(now);
    this.joinIpLimiter.prune(now);
    this.guessPlayerLimiter.prune(now);
    this.aiGenRoomLimiter.prune(now);
    this.aiEvalRoomLimiter.prune(now);

    for (const [code, room] of this.rooms.entries()) {
      const anyOnline = room.players.some((p) => p.online);
      const lastSeen = room.players.reduce(
        (max, p) => Math.max(max, p.lastSeenAt),
        room.lastActivityAt
      );
      const idleMs = now - room.lastActivityAt;
      const offlineMs = now - lastSeen;

      if ((!anyOnline && offlineMs > OFFLINE_ROOM_TTL_MS) || idleMs > IDLE_ROOM_TTL_MS) {
        this.clearRoomTimers(room);
        this.rooms.delete(code);
        this.roomSockets.delete(code);
      }
    }
  }

  public createRoom(
    rawName: string,
    avatar: string | undefined,
    clientIp: string
  ): { ok: true; roomCode: string; playerId: string; playerToken: string } | { ok: false; status: number; error: string } {
    if (!this.createRoomIpLimiter.allow(clientIp)) {
      return {
        ok: false,
        status: 429,
        error: 'Terlalu banyak room dibuat dari IP ini. Tunggu beberapa menit.',
      };
    }

    if (this.rooms.size >= MAX_ACTIVE_ROOMS) {
      this.cleanupExpiredRooms();
      if (this.rooms.size >= MAX_ACTIVE_ROOMS) {
        return {
          ok: false,
          status: 503,
          error: 'Server sedang penuh room aktif. Coba lagi sebentar.',
        };
      }
    }

    const name = this.sanitizeText(rawName, MAX_NAME_LENGTH);
    if (!name) {
      return { ok: false, status: 400, error: 'Nama pemain wajib diisi.' };
    }

    const code = this.generateRoomCode();
    const playerId = `p-${crypto.randomUUID()}`;
    const playerToken = crypto.randomBytes(24).toString('hex');
    const now = Date.now();

    const hostPlayer: ServerPlayer = {
      id: playerId,
      token: playerToken,
      number: 1,
      name,
      avatar: this.resolveAvatar(avatar, 0),
      score: 0,
      guessedCurrentRound: false,
      lastRoundPoints: 0,
      correctCount: 0,
      online: true,
      isHost: true,
      isSpectator: false,
      lastSeenAt: now,
    };

    const room: RoomState = {
      code,
      createdAt: now,
      lastActivityAt: now,
      phase: 'title',
      hostPlayerId: playerId,
      players: [hostPlayer],
      config: {
        themePack: 'random',
        totalRounds: 5,
        roundDurationSec: 60,
      },
      preparedRounds: [],
      isGenerating: false,
      generationProgress: 0,
      generationStepLabel: '',
      generationError: null,
      currentRoundIdx: 0,
      timeLeft: 60,
      revealCountdown: REVEAL_COUNTDOWN_SEC,
      revealedIndices: [],
      messages: [],
      roundRecords: [],
      roundSummary: null,
      roundEnding: false,
      playTimer: null,
      revealTimer: null,
      hostTransferTimer: null,
      imageRegistry: new Map(),
    };

    this.rooms.set(code, room);
    this.roomSockets.set(code, new Set());
    return { ok: true, roomCode: code, playerId, playerToken };
  }

  public joinRoom(
    rawCode: string,
    rawName: string,
    avatar: string | undefined,
    clientIp: string
  ): { ok: true; roomCode: string; playerId: string; playerToken: string; isSpectator: boolean } | { ok: false; status: number; error: string } {
    if (!this.joinIpLimiter.allow(clientIp)) {
      return {
        ok: false,
        status: 429,
        error: 'Terlalu banyak percobaan masuk room. Tunggu sebentar.',
      };
    }

    const code = this.sanitizeText(rawCode, 10).toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, status: 404, error: `Room "${code}" tidak ditemukan atau sudah kedaluwarsa.` };
    }

    const name = this.sanitizeText(rawName, MAX_NAME_LENGTH);
    if (!name) {
      return { ok: false, status: 400, error: 'Nama pemain wajib diisi.' };
    }

    if (room.players.length >= MAX_PLAYERS_PER_ROOM) {
      return {
        ok: false,
        status: 409,
        error: `Room ${code} sudah penuh (maksimal ${MAX_PLAYERS_PER_ROOM} pemain).`,
      };
    }

    const duplicate = room.players.some(
      (p) => p.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      return {
        ok: false,
        status: 409,
        error: `Nama "${name}" sudah dipakai di room ini. Gunakan nama lain.`,
      };
    }

    const now = Date.now();
    const isSpectator = room.phase !== 'title';
    const nextNumber = room.players.reduce((m, p) => Math.max(m, p.number), 0) + 1;
    const playerId = `p-${crypto.randomUUID()}`;
    const playerToken = crypto.randomBytes(24).toString('hex');

    const newPlayer: ServerPlayer = {
      id: playerId,
      token: playerToken,
      number: nextNumber,
      name,
      avatar: this.resolveAvatar(avatar, nextNumber - 1),
      score: 0,
      guessedCurrentRound: false,
      lastRoundPoints: 0,
      correctCount: 0,
      online: true,
      isHost: false,
      isSpectator,
      lastSeenAt: now,
    };

    room.players.push(newPlayer);
    room.lastActivityAt = now;

    this.pushSystemMessage(
      room,
      isSpectator
        ? `👀 ${name} bergabung sebagai Penonton (ikut bermain di ronde berikutnya).`
        : `👋 ${name} bergabung ke lobi!`
    );
    this.broadcastRoomState(room);

    return { ok: true, roomCode: code, playerId, playerToken, isSpectator };
  }

  public getRoomSummaryForHttp(rawCode: string): { exists: boolean; roomCode: string; playerCount: number; maxPlayers: number; phase: GamePhase } | null {
    const code = this.sanitizeText(rawCode, 10).toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return null;
    return {
      exists: true,
      roomCode: room.code,
      playerCount: room.players.length,
      maxPlayers: MAX_PLAYERS_PER_ROOM,
      phase: room.phase,
    };
  }

  public getImageAsset(
    rawCode: string,
    imageToken: string
  ): { kind: 'file'; filePath: string } | { kind: 'dataUri'; dataUri: string } | null {
    const code = this.sanitizeText(rawCode, 10).toUpperCase();
    const room = this.rooms.get(code);
    if (!room) return null;

    const entry = room.imageRegistry.get(imageToken);
    if (!entry) return null;

    // Never allow fetching future round images before that round starts!
    if (room.phase === 'title') return null;
    if (room.phase === 'playing' || room.phase === 'paused') {
      if (entry.roundIndex > room.currentRoundIdx) return null;
    }

    if (entry.studioFileName) {
      const safeBase = path.basename(entry.studioFileName);
      const filePath = path.resolve(process.cwd(), 'src/assets/images', safeBase);
      return { kind: 'file', filePath };
    }

    return { kind: 'dataUri', dataUri: entry.imageUrl };
  }

  public attachSocket(
    ws: WebSocket,
    rawCode: string,
    playerToken: string,
    clientIp: string
  ): boolean {
    const code = this.sanitizeText(rawCode, 10).toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      this.sendJson(ws, { type: 'error', message: 'Room tidak ditemukan atau sudah kedaluwarsa.' });
      ws.close(4004, 'Room not found');
      return false;
    }

    const player = room.players.find((p) => p.token === playerToken);
    if (!player) {
      this.sendJson(ws, { type: 'error', message: 'Sesi pemain tidak valid. Silakan gabung ulang.' });
      ws.close(4001, 'Invalid session');
      return false;
    }

    // Close previous socket for this player if reconnecting from same/new tab
    const prevSocket = this.playerSockets.get(player.id);
    if (prevSocket && prevSocket !== ws) {
      this.socketMeta.delete(prevSocket);
      this.roomSockets.get(code)?.delete(prevSocket);
      try {
        prevSocket.close(4000, 'Replaced by new connection');
      } catch {
        // Ignore
      }
    }

    player.online = true;
    player.lastSeenAt = Date.now();
    room.lastActivityAt = Date.now();

    if (player.id === room.hostPlayerId && room.hostTransferTimer) {
      clearTimeout(room.hostTransferTimer);
      room.hostTransferTimer = null;
    }

    this.socketMeta.set(ws, { roomCode: code, playerId: player.id, clientIp });
    this.playerSockets.set(player.id, ws);
    let set = this.roomSockets.get(code);
    if (!set) {
      set = new Set();
      this.roomSockets.set(code, set);
    }
    set.add(ws);

    this.broadcastRoomState(room);
    return true;
  }

  public detachSocket(ws: WebSocket): void {
    const meta = this.socketMeta.get(ws);
    if (!meta) return;
    this.socketMeta.delete(ws);

    const room = this.rooms.get(meta.roomCode);
    this.roomSockets.get(meta.roomCode)?.delete(ws);

    if (this.playerSockets.get(meta.playerId) === ws) {
      this.playerSockets.delete(meta.playerId);
    }

    if (!room) return;
    const player = room.players.find((p) => p.id === meta.playerId);
    if (!player) return;

    player.online = false;
    player.lastSeenAt = Date.now();

    if (player.id === room.hostPlayerId) {
      this.scheduleHostTransfer(room);
    }

    this.broadcastRoomState(room);
  }

  private scheduleHostTransfer(room: RoomState): void {
    if (room.hostTransferTimer) clearTimeout(room.hostTransferTimer);
    room.hostTransferTimer = setTimeout(() => {
      room.hostTransferTimer = null;
      const currentHost = room.players.find((p) => p.id === room.hostPlayerId);
      if (currentHost && currentHost.online) return;

      const nextHost =
        room.players.find((p) => p.online && !p.isSpectator) ??
        room.players.find((p) => p.online);
      if (!nextHost) return;

      for (const p of room.players) {
        p.isHost = p.id === nextHost.id;
      }
      room.hostPlayerId = nextHost.id;
      this.pushSystemMessage(
        room,
        `👑 Host berpindah ke ${nextHost.name} karena host sebelumnya terputus.`
      );
      this.broadcastRoomState(room);
    }, HOST_TRANSFER_GRACE_MS);
  }

  public async handleClientMessage(ws: WebSocket, rawData: string): Promise<void> {
    const meta = this.socketMeta.get(ws);
    if (!meta) return;

    const room = this.rooms.get(meta.roomCode);
    if (!room) return;

    const player = room.players.find((p) => p.id === meta.playerId);
    if (!player) return;

    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(rawData);
    } catch {
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';
    room.lastActivityAt = Date.now();
    player.lastSeenAt = Date.now();

    if (type === 'ping') {
      this.sendJson(ws, { type: 'pong', ts: Date.now() });
      return;
    }

    if (type === 'cycle_avatar') {
      if (room.phase !== 'title') return;
      const idx = PLAYER_AVATARS.indexOf(player.avatar);
      player.avatar = PLAYER_AVATARS[(idx + 1) % PLAYER_AVATARS.length];
      this.broadcastRoomState(room);
      return;
    }

    if (type === 'submit_guess') {
      const text = typeof msg.text === 'string' ? msg.text : '';
      await this.handleSubmitGuess(room, player, text, ws);
      return;
    }

    // Host-only commands below
    if (player.id !== room.hostPlayerId) {
      this.sendJson(ws, { type: 'error', message: 'Hanya Host yang dapat melakukan aksi ini.' });
      return;
    }

    switch (type) {
      case 'update_config':
        this.handleUpdateConfig(room, msg);
        break;
      case 'prepare_studio':
        this.handlePrepareStudio(room);
        break;
      case 'prepare_ai':
        await this.handlePrepareAi(room);
        break;
      case 'start_game':
        this.handleStartGame(room, ws);
        break;
      case 'reveal_hint':
        if (room.phase === 'playing') {
          this.revealLetters(room, 1, 'manual');
        }
        break;
      case 'skip_round':
        if (room.phase === 'playing') {
          this.finishCurrentRound(room);
        }
        break;
      case 'pause_game':
        if (room.phase === 'playing') {
          room.phase = 'paused';
          this.broadcastRoomState(room);
        }
        break;
      case 'resume_game':
        if (room.phase === 'paused') {
          room.phase = 'playing';
          this.broadcastRoomState(room);
        }
        break;
      case 'continue_reveal':
        if (room.phase === 'round_reveal') {
          this.advanceAfterReveal(room);
        }
        break;
      case 'play_again':
        this.handlePlayAgain(room);
        break;
      case 'return_lobby':
        this.handleReturnLobby(room);
        break;
      default:
        break;
    }
  }

  private handleUpdateConfig(room: RoomState, msg: Record<string, unknown>): void {
    if (room.phase !== 'title' || room.isGenerating) return;
    const validThemes: ThemePackId[] = ['random', 'anak_kos', 'plesetan_benda'];
    const validRounds = [3, 5, 8];
    const validDurations = [45, 60, 90];

    let clearRounds = false;
    if (typeof msg.themePack === 'string' && validThemes.includes(msg.themePack as ThemePackId)) {
      if (room.config.themePack !== msg.themePack) clearRounds = true;
      room.config.themePack = msg.themePack as ThemePackId;
    }
    if (typeof msg.totalRounds === 'number' && validRounds.includes(msg.totalRounds)) {
      if (room.config.totalRounds !== msg.totalRounds) clearRounds = true;
      room.config.totalRounds = msg.totalRounds as 3 | 5 | 8;
    }
    if (typeof msg.roundDurationSec === 'number' && validDurations.includes(msg.roundDurationSec)) {
      room.config.roundDurationSec = msg.roundDurationSec as 45 | 60 | 90;
    }

    if (clearRounds) {
      room.preparedRounds = [];
      room.imageRegistry.clear();
      room.generationProgress = 0;
      room.generationStepLabel = '';
      room.generationError = null;
    }
    this.broadcastRoomState(room);
  }

  private registerRoundList(room: RoomState, rawItems: RoundItem[]): ServerRound[] {
    room.imageRegistry.clear();
    return rawItems.map((item, idx) => {
      const imageToken = crypto.randomBytes(12).toString('hex');
      const isStudio = item.imageSource === 'studio';
      const studioFileName = isStudio ? path.basename(item.imageUrl) : undefined;
      room.imageRegistry.set(imageToken, {
        roundIndex: idx,
        studioFileName,
        imageUrl: item.imageUrl,
      });
      return {
        ...item,
        imageToken,
        studioFileName,
        imageUrl: isStudio ? `/api/rooms/${room.code}/image/${imageToken}` : item.imageUrl,
      };
    });
  }

  private handlePrepareStudio(room: RoomState): void {
    if (room.phase !== 'title' || room.isGenerating) return;
    const curated = getCuratedRoundsForTheme(
      room.config.themePack,
      Math.min(room.config.totalRounds, 6)
    );
    room.preparedRounds = this.registerRoundList(room, curated);
    room.generationError = null;
    room.generationProgress = 100;
    room.generationStepLabel = `Paket Studio Instan siap (${curated.length} ilustrasi kartun)!`;
    this.broadcastRoomState(room);
  }

  private async handlePrepareAi(room: RoomState): Promise<void> {
    if (room.phase !== 'title' || room.isGenerating) return;
    if (!this.aiGenRoomLimiter.allow(room.code)) {
      room.generationError = 'Terlalu sering generate AI di room ini. Tunggu beberapa menit atau pakai Paket Studio Instan.';
      this.broadcastRoomState(room);
      return;
    }

    const total = room.config.totalRounds;
    const theme = room.config.themePack;

    room.isGenerating = true;
    room.generationError = null;
    room.preparedRounds = [];
    room.generationProgress = 10;
    room.generationStepLabel = 'AI sedang merancang daftar frasa paling nyeleneh...';
    this.broadcastRoomState(room);

    try {
      const studioCount = total >= 5 ? 2 : 1;
      const studioRounds = getCuratedRoundsForTheme(theme, studioCount);
      const aiNeeded = Math.max(1, total - studioRounds.length);

      const planned = await planAiRoundsServer(
        theme,
        aiNeeded,
        studioRounds.map((r) => r.phrase)
      );

      if (planned.length === 0) {
        throw new Error('AI tidak mengembalikan daftar frasa.');
      }

      const assembled: RoundItem[] = [...studioRounds];
      room.generationProgress = 30;
      room.generationStepLabel = `AI sedang melukis ${planned.length} kartun nyeleneh secara paralel...`;
      this.broadcastRoomState(room);

      let completedAi = 0;
      const drawnResults = await Promise.allSettled(
        planned.map(async (item, i) => {
          const drawn = await drawAiCartoonServer(item.phrase, item.visualScene);
          completedAi += 1;
          room.generationProgress = 30 + Math.round((completedAi / planned.length) * 65);
          room.generationStepLabel = `Kartun AI selesai ${studioRounds.length + completedAi} dari ${total}...`;
          this.broadcastRoomState(room);
          return {
            id: `ai-round-${Date.now()}-${i}`,
            phrase: item.phrase,
            synonyms: Array.isArray(item.synonyms) ? item.synonyms : [],
            themePack: theme,
            imageUrl: drawn.imageUrl,
            imageSource: drawn.imageSource,
            visualScene: item.visualScene,
          } satisfies RoundItem;
        })
      );

      for (const res of drawnResults) {
        if (res.status === 'fulfilled') {
          assembled.push(res.value);
        }
      }

      // Fill any missing slots from local fallback SVG bank if partial draw failed
      if (assembled.length < total) {
        const missing = total - assembled.length;
        const fallbacks = getLocalFallbackRounds(
          theme,
          missing,
          assembled.map((r) => r.phrase)
        );
        assembled.push(...fallbacks);
      }

      const mixed = [...assembled].sort(() => Math.random() - 0.5);
      room.preparedRounds = this.registerRoundList(room, mixed);
      room.generationProgress = 100;
      room.generationStepLabel = `Semua ${mixed.length} ronde siap tanpa loading!`;
      room.generationError = null;
    } catch (err) {
      const formatted = formatGeminiError(err);
      // Graceful fallback so room is never stuck!
      const studioPart = getCuratedRoundsForTheme(theme, Math.min(3, total));
      const fallbackPart = getLocalFallbackRounds(
        theme,
        Math.max(0, total - studioPart.length),
        studioPart.map((r) => r.phrase)
      );
      const fallbackDeck = [...studioPart, ...fallbackPart].slice(0, total);

      if (fallbackDeck.length > 0) {
        room.preparedRounds = this.registerRoundList(room, fallbackDeck);
        room.generationProgress = 100;
        room.generationError = null;
        room.generationStepLabel = `Mode cadangan siap (${fallbackDeck.length} ronde) karena Gemini sibuk: ${formatted.message}`;
      } else {
        room.generationError = formatted.message;
        room.generationProgress = 0;
        room.generationStepLabel = '';
      }
    } finally {
      room.isGenerating = false;
      this.broadcastRoomState(room);
    }
  }

  private handleStartGame(room: RoomState, ws: WebSocket): void {
    if (room.phase !== 'title' || room.isGenerating) return;
    const activePlayers = room.players.filter((p) => !p.isSpectator);
    if (activePlayers.length < MIN_PLAYERS_TO_START) {
      this.sendJson(ws, {
        type: 'error',
        message: `Minimal ${MIN_PLAYERS_TO_START} pemain untuk memulai game online. Bagikan link room dulu!`,
      });
      return;
    }
    if (room.preparedRounds.length === 0) {
      this.sendJson(ws, {
        type: 'error',
        message: 'Siapkan ronde AI atau Paket Studio Instan dulu sebelum mulai.',
      });
      return;
    }

    for (const p of room.players) {
      p.score = 0;
      p.guessedCurrentRound = false;
      p.lastRoundPoints = 0;
      p.correctCount = 0;
      p.isSpectator = false;
    }

    this.beginRound(room, 0);
  }

  private beginRound(room: RoomState, roundIndex: number): void {
    this.clearRoomTimers(room);
    room.roundEnding = false;
    room.roundRecords = [];
    room.currentRoundIdx = roundIndex;
    room.timeLeft = room.config.roundDurationSec;
    room.revealedIndices = [];
    room.roundSummary = null;
    room.phase = 'playing';

    // Promote waiting spectators into active players at the start of the round
    const promotedNames: string[] = [];
    for (const p of room.players) {
      if (p.isSpectator) {
        p.isSpectator = false;
        promotedNames.push(p.name);
      }
      p.guessedCurrentRound = false;
      p.lastRoundPoints = 0;
    }

    room.messages = [
      {
        id: `sys-${Date.now()}`,
        timestamp: Date.now(),
        type: 'system',
        text: `Ronde ${roundIndex + 1} dari ${room.preparedRounds.length} dimulai! Tebak gambar secepatnya!`,
      },
      ...(promotedNames.length > 0
        ? [
            {
              id: `promo-${Date.now()}`,
              timestamp: Date.now(),
              type: 'system' as const,
              text: `🎉 ${promotedNames.join(', ')} sekarang aktif ikut menebak!`,
            },
          ]
        : []),
    ];

    this.broadcastRoomState(room);

    room.playTimer = setInterval(() => {
      if (room.phase !== 'playing' || room.roundEnding) return;
      room.timeLeft -= 1;
      const elapsed = room.config.roundDurationSec - room.timeLeft;

      if (room.timeLeft <= 0) {
        room.timeLeft = 0;
        this.finishCurrentRound(room);
        return;
      }

      if (elapsed > 0 && elapsed % 15 === 0) {
        const phrase = room.preparedRounds[room.currentRoundIdx]?.phrase ?? '';
        const letterCount = phrase.replace(/[^a-zA-Z0-9]/g, '').length;
        const revealAmount = letterCount > 11 ? 2 : 1;
        this.revealLetters(room, revealAmount, 'auto');
        return;
      }

      this.broadcastRoomState(room);
    }, 1000);
  }

  private revealLetters(room: RoomState, count: number, reason: 'auto' | 'manual'): void {
    const roundItem = room.preparedRounds[room.currentRoundIdx];
    if (!roundItem) return;

    const nextPicked = pickNextRevealIndices(roundItem.phrase, room.revealedIndices, count);
    if (nextPicked.length === 0) {
      this.broadcastRoomState(room);
      return;
    }

    room.revealedIndices = [...room.revealedIndices, ...nextPicked];
    this.pushSystemMessage(
      room,
      reason === 'auto'
        ? `💡 Petunjuk otomatis: ${nextPicked.length} huruf dibuka!`
        : `💡 ${nextPicked.length} huruf petunjuk dibuka oleh Host!`
    );
    this.broadcastRoomState(room);
  }

  private async handleSubmitGuess(
    room: RoomState,
    player: ServerPlayer,
    rawGuess: string,
    ws: WebSocket
  ): Promise<void> {
    if (room.phase !== 'playing' || room.roundEnding) return;
    if (player.isSpectator) {
      this.sendJson(ws, {
        type: 'error',
        message: 'Kamu sedang dalam mode Penonton. Kamu ikut bermain di ronde berikutnya!',
      });
      return;
    }
    if (player.guessedCurrentRound) return;

    const guessText = this.sanitizeText(rawGuess, MAX_GUESS_LENGTH);
    if (!guessText) return;

    if (!this.guessPlayerLimiter.allow(player.id)) {
      this.sendJson(ws, {
        type: 'error',
        message: 'Terlalu cepat mengirim tebakan. Tunggu sebentar!',
      });
      return;
    }

    const roundItem = room.preparedRounds[room.currentRoundIdx];
    if (!roundItem) return;

    const localVerdict = evaluateGuessLocally(guessText, roundItem.phrase, roundItem.synonyms);
    if (localVerdict === 'EXACT' || localVerdict === 'CLOSE' || localVerdict === 'WRONG') {
      this.applyGuessVerdict(room, player, guessText, localVerdict);
      return;
    }

    // UNSURE -> check with Gemini semantically (guarded by roundId & room rate limit)
    if (!this.aiEvalRoomLimiter.allow(room.code)) {
      this.applyGuessVerdict(room, player, guessText, 'WRONG');
      return;
    }

    const targetRoundId = roundItem.id;
    try {
      const verdict = await evaluateGuessSemanticallyServer(
        guessText,
        roundItem.phrase,
        roundItem.synonyms
      );
      if (
        room.phase !== 'playing' ||
        room.roundEnding ||
        room.preparedRounds[room.currentRoundIdx]?.id !== targetRoundId
      ) {
        return;
      }
      this.applyGuessVerdict(room, player, guessText, verdict);
    } catch {
      if (
        room.phase !== 'playing' ||
        room.roundEnding ||
        room.preparedRounds[room.currentRoundIdx]?.id !== targetRoundId
      ) {
        return;
      }
      this.applyGuessVerdict(room, player, guessText, 'WRONG');
    }
  }

  private applyGuessVerdict(
    room: RoomState,
    player: ServerPlayer,
    guessText: string,
    verdict: 'EXACT' | 'CLOSE' | 'WRONG'
  ): void {
    if (room.roundEnding || player.guessedCurrentRound) return;

    if (verdict === 'EXACT') {
      const correctSoFar = room.roundRecords.filter((r) => r.verdict === 'EXACT').length;
      const points = calculateSpeedScore(correctSoFar);

      room.roundRecords.push({
        playerId: player.id,
        playerName: player.name,
        playerNumber: player.number,
        guessText,
        verdict: 'EXACT',
        pointsAwarded: points,
        timestamp: Date.now(),
      });

      player.score += points;
      player.guessedCurrentRound = true;
      player.lastRoundPoints = points;
      player.correctCount += 1;

      room.messages.push({
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        type: 'correct',
        playerId: player.id,
        playerNumber: player.number,
        playerName: player.name,
        playerAvatar: player.avatar,
        text: `${player.name} berhasil menebak!`,
        pointsAwarded: points,
      });

      this.broadcastRoomState(room);

      const onlineActive = room.players.filter((p) => !p.isSpectator && p.online);
      if (onlineActive.length > 0 && onlineActive.every((p) => p.guessedCurrentRound)) {
        setTimeout(() => this.finishCurrentRound(room), 650);
      }
      return;
    }

    if (verdict === 'CLOSE') {
      room.roundRecords.push({
        playerId: player.id,
        playerName: player.name,
        playerNumber: player.number,
        guessText,
        verdict: 'CLOSE',
        pointsAwarded: 0,
        timestamp: Date.now(),
      });

      room.messages.push({
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: Date.now(),
        type: 'close',
        playerId: player.id,
        playerNumber: player.number,
        playerName: player.name,
        playerAvatar: player.avatar,
        text: `${player.name} hampir benar!`,
      });
      this.broadcastRoomState(room);
      return;
    }

    room.roundRecords.push({
      playerId: player.id,
      playerName: player.name,
      playerNumber: player.number,
      guessText,
      verdict: 'WRONG',
      pointsAwarded: 0,
      timestamp: Date.now(),
    });

    room.messages.push({
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      type: 'wrong',
      playerId: player.id,
      playerNumber: player.number,
      playerName: player.name,
      playerAvatar: player.avatar,
      text: guessText,
    });
    if (room.messages.length > 100) {
      room.messages = room.messages.slice(-100);
    }
    this.broadcastRoomState(room);
  }

  private finishCurrentRound(room: RoomState): void {
    if (room.roundEnding) return;
    room.roundEnding = true;
    if (room.playTimer) {
      clearInterval(room.playTimer);
      room.playTimer = null;
    }

    const roundItem = room.preparedRounds[room.currentRoundIdx];
    if (!roundItem) return;

    const correctRecords = room.roundRecords.filter((r) => r.verdict === 'EXACT');
    const wrongRecords = room.roundRecords.filter((r) => r.verdict === 'WRONG');
    const fastestRec = correctRecords[0] ?? null;
    const fastestPlayerObj = fastestRec
      ? room.players.find((p) => p.id === fastestRec.playerId)
      : null;

    const elapsedSec = Math.max(
      1,
      Math.round(room.config.roundDurationSec - room.timeLeft)
    );

    const funniestWrong =
      wrongRecords.length > 0
        ? {
            playerName: wrongRecords[wrongRecords.length - 1].playerName,
            guessText: wrongRecords[wrongRecords.length - 1].guessText,
          }
        : null;

    const summary: RoundSummary = {
      roundNumber: room.currentRoundIdx + 1,
      totalRounds: room.preparedRounds.length,
      phrase: roundItem.phrase,
      imageUrl: roundItem.imageUrl,
      fastestPlayer:
        fastestRec && fastestPlayerObj
          ? {
              name: fastestPlayerObj.name,
              number: fastestPlayerObj.number,
              avatar: fastestPlayerObj.avatar,
              points: fastestRec.pointsAwarded,
              timeTakenSec: Math.min(room.config.roundDurationSec, elapsedSec),
            }
          : null,
      correctPlayers: correctRecords.map((cr) => {
        const pl = room.players.find((p) => p.id === cr.playerId);
        return {
          name: cr.playerName,
          number: cr.playerNumber,
          avatar: pl?.avatar ?? '🙂',
          points: cr.pointsAwarded,
        };
      }),
      funniestWrongGuess: funniestWrong,
      roastComment: '',
      roastLoading: true,
    };

    room.roundSummary = summary;
    room.revealCountdown = REVEAL_COUNTDOWN_SEC;
    room.phase = 'round_reveal';
    this.broadcastRoomState(room);

    const targetRoundNumber = summary.roundNumber;
    const roastPromise = generateRoundRoastServer({
      answer: roundItem.phrase,
      wrongGuesses: wrongRecords.map((w) => ({
        playerName: w.playerName,
        guessText: w.guessText,
      })),
      fastestPlayerName: fastestPlayerObj?.name ?? null,
    });
    const timeoutPromise = new Promise<string>((_, reject) =>
      setTimeout(() => reject(new Error('Roast timeout')), 5000)
    );

    Promise.race([roastPromise, timeoutPromise])
      .then((roast) => {
        if (room.roundSummary && room.roundSummary.roundNumber === targetRoundNumber) {
          room.roundSummary = {
            ...room.roundSummary,
            roastComment: roast || buildLocalFallbackRoast(roundItem.phrase, wrongRecords, fastestPlayerObj?.name ?? null),
            roastLoading: false,
          };
          this.broadcastRoomState(room);
        }
      })
      .catch(() => {
        if (room.roundSummary && room.roundSummary.roundNumber === targetRoundNumber) {
          room.roundSummary = {
            ...room.roundSummary,
            roastComment: buildLocalFallbackRoast(
              roundItem.phrase,
              wrongRecords,
              fastestPlayerObj?.name ?? null
            ),
            roastLoading: false,
          };
          this.broadcastRoomState(room);
        }
      });

    room.revealTimer = setInterval(() => {
      if (room.phase !== 'round_reveal') return;
      room.revealCountdown -= 1;
      if (room.revealCountdown <= 0) {
        this.advanceAfterReveal(room);
        return;
      }
      this.broadcastRoomState(room);
    }, 1000);
  }

  private advanceAfterReveal(room: RoomState): void {
    if (room.revealTimer) {
      clearInterval(room.revealTimer);
      room.revealTimer = null;
    }

    const nextIdx = room.currentRoundIdx + 1;
    if (nextIdx >= room.preparedRounds.length) {
      room.roundSummary = null;
      room.phase = 'gameover';
      this.broadcastRoomState(room);
    } else {
      this.beginRound(room, nextIdx);
    }
  }

  private handlePlayAgain(room: RoomState): void {
    if (room.preparedRounds.length === 0) {
      this.handleReturnLobby(room);
      return;
    }
    for (const p of room.players) {
      p.score = 0;
      p.guessedCurrentRound = false;
      p.lastRoundPoints = 0;
      p.correctCount = 0;
      p.isSpectator = false;
    }
    const reshuffled = [...room.preparedRounds].sort(() => Math.random() - 0.5);
    room.preparedRounds = this.registerRoundList(room, reshuffled);
    this.beginRound(room, 0);
  }

  private handleReturnLobby(room: RoomState): void {
    this.clearRoomTimers(room);
    room.roundEnding = false;
    room.roundSummary = null;
    room.phase = 'title';
    room.messages = [];
    for (const p of room.players) {
      p.score = 0;
      p.guessedCurrentRound = false;
      p.lastRoundPoints = 0;
      p.correctCount = 0;
      p.isSpectator = false;
    }
    this.broadcastRoomState(room);
  }

  private pushSystemMessage(room: RoomState, text: string): void {
    room.messages.push({
      id: `sys-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
      type: 'system',
      text,
    });
    if (room.messages.length > 100) {
      room.messages = room.messages.slice(-100);
    }
  }

  private buildPublicRoundView(room: RoomState): PublicRoundView | null {
    if (room.phase === 'title' || room.phase === 'gameover') return null;
    const roundItem = room.preparedRounds[room.currentRoundIdx];
    if (!roundItem) return null;

    const rawSlots = buildLetterBlanks(roundItem.phrase, room.revealedIndices);
    // SECURITY: NEVER send unrevealed characters to clients!
    const maskedSlots = rawSlots.map((slot) => ({
      index: slot.index,
      char: slot.isRevealed ? slot.char : '',
      isSpace: slot.isSpace,
      isRevealed: slot.isRevealed,
    }));

    const wordLengths: number[] = [];
    let len = 0;
    for (const s of maskedSlots) {
      if (s.isSpace) {
        if (len > 0) {
          wordLengths.push(len);
          len = 0;
        }
      } else {
        len += 1;
      }
    }
    if (len > 0) wordLengths.push(len);

    return {
      roundIndex: room.currentRoundIdx,
      totalRounds: room.preparedRounds.length,
      imageUrl: roundItem.imageUrl,
      letterSlots: maskedSlots,
      wordLengths,
    };
  }

  private buildSnapshotForPlayer(room: RoomState, viewer: ServerPlayer): RoomStateSnapshot {
    const publicPlayers = (list: ServerPlayer[]): Player[] =>
      list.map((p) => ({
        id: p.id,
        number: p.number,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        guessedCurrentRound: p.guessedCurrentRound,
        lastRoundPoints: p.lastRoundPoints,
        correctCount: p.correctCount,
        online: p.online,
        isHost: p.isHost,
        isSpectator: p.isSpectator,
      }));

    return {
      roomCode: room.code,
      phase: room.phase,
      hostPlayerId: room.hostPlayerId,
      players: publicPlayers(room.players.filter((p) => !p.isSpectator)),
      spectators: publicPlayers(room.players.filter((p) => p.isSpectator)),
      config: { ...room.config },
      roundsReadyCount: room.preparedRounds.length,
      isGenerating: room.isGenerating,
      generationProgress: room.generationProgress,
      generationStepLabel: room.generationStepLabel,
      generationError: room.generationError,
      currentRound: this.buildPublicRoundView(room),
      timeLeft: room.timeLeft,
      revealCountdown: room.revealCountdown,
      messages: [...room.messages],
      roundSummary: room.phase === 'round_reveal' ? room.roundSummary : null,
      you: {
        playerId: viewer.id,
        isHost: viewer.id === room.hostPlayerId,
        isSpectator: viewer.isSpectator,
        guessedCurrentRound: viewer.guessedCurrentRound,
      },
    };
  }

  private broadcastRoomState(room: RoomState): void {
    const sockets = this.roomSockets.get(room.code);
    if (!sockets) return;

    for (const ws of sockets) {
      const meta = this.socketMeta.get(ws);
      if (!meta) continue;
      const viewer = room.players.find((p) => p.id === meta.playerId);
      if (!viewer) continue;

      this.sendJson(ws, {
        type: 'room_state',
        state: this.buildSnapshotForPlayer(room, viewer),
      });
    }
  }

  private sendJson(ws: WebSocket, payload: unknown): void {
    if (ws.readyState === ws.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }
}
