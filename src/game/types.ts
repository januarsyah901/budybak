export type ThemePackId = 'random' | 'anak_kos' | 'plesetan_benda';

export interface ThemePackMeta {
  id: ThemePackId;
  title: string;
  subtitle: string;
  examples: string;
  accentBg: string;
  accentText: string;
}

export interface Player {
  id: string;
  number: number; // #1, #2, #3...
  name: string;
  avatar: string;
  score: number;
  guessedCurrentRound: boolean;
  lastRoundPoints: number;
  correctCount: number;
  online?: boolean;
  isHost?: boolean;
  isSpectator?: boolean;
}

export interface RoundItem {
  id: string;
  phrase: string; // e.g., "Powerbank Tidur"
  synonyms: string[];
  themePack: ThemePackId;
  imageUrl: string; // Either /src/assets/images/...jpg or data:image/svg+xml;base64,...
  imageSource: 'studio' | 'ai-svg';
  visualScene: string;
}

export type GuessVerdict = 'EXACT' | 'CLOSE' | 'WRONG';

export interface ChatMessage {
  id: string;
  timestamp: number;
  type: 'correct' | 'close' | 'wrong' | 'system';
  playerId?: string;
  playerNumber?: number;
  playerName?: string;
  playerAvatar?: string;
  text: string;
  pointsAwarded?: number;
}

export interface RoundGuessRecord {
  playerId: string;
  playerName: string;
  playerNumber: number;
  guessText: string;
  verdict: GuessVerdict;
  pointsAwarded: number;
  timestamp: number;
}

export interface RoundSummary {
  roundNumber: number;
  totalRounds: number;
  phrase: string;
  imageUrl: string;
  fastestPlayer: {
    name: string;
    number: number;
    avatar: string;
    points: number;
    timeTakenSec: number;
  } | null;
  correctPlayers: Array<{
    name: string;
    number: number;
    avatar: string;
    points: number;
  }>;
  funniestWrongGuess: {
    playerName: string;
    guessText: string;
  } | null;
  roastComment: string;
  roastLoading: boolean;
  roastError?: string;
}

export type GamePhase = 'title' | 'playing' | 'round_reveal' | 'paused' | 'gameover';

export interface GameConfig {
  themePack: ThemePackId;
  totalRounds: 3 | 5 | 8;
  roundDurationSec: 45 | 60 | 90;
}

export interface LetterSlot {
  index: number;
  char: string;
  isSpace: boolean;
  isRevealed: boolean;
}

export interface PublicRoundView {
  roundIndex: number;
  totalRounds: number;
  imageUrl: string;
  letterSlots: LetterSlot[];
  wordLengths: number[];
}

export interface RoomStateSnapshot {
  roomCode: string;
  phase: GamePhase;
  hostPlayerId: string;
  players: Player[];
  spectators: Player[];
  config: GameConfig;
  roundsReadyCount: number;
  isGenerating: boolean;
  generationProgress: number;
  generationStepLabel: string;
  generationError: string | null;
  currentRound: PublicRoundView | null;
  timeLeft: number;
  revealCountdown: number;
  messages: ChatMessage[];
  roundSummary: RoundSummary | null;
  you: {
    playerId: string;
    isHost: boolean;
    isSpectator: boolean;
    guessedCurrentRound: boolean;
  };
}
