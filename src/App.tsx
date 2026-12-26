import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Eye, WifiOff } from 'lucide-react';
import type {
  ChatMessage,
  GameConfig,
  GamePhase,
  Player,
  RoomStateSnapshot,
  RoundGuessRecord,
  RoundItem,
  RoundSummary,
} from './game/types';
import {
  buildLetterBlanks,
  calculateSpeedScore,
  evaluateGuessLocally,
  parsePlayerGuessInput,
  pickNextRevealIndices,
} from './game/rules';
import {
  DEFAULT_PLAYERS_SEED,
  PLAYER_AVATARS,
  getCuratedRoundsForTheme,
} from './game/curatedRounds';
import {
  type OnlineSession,
  buildInviteUrl,
  buildWebSocketUrl,
  clearOnlineSession,
  createOnlineRoom,
  getRoomCodeFromUrl,
  joinOnlineRoom,
  loadOnlineSession,
  saveOnlineSession,
} from './utils/multiplayer';
import { reportPlay } from './game/hub';
import { soundEngine } from './utils/sound';
import { BrandEmblem } from './components/BrandEmblem';
import { EntryScreen } from './components/EntryScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { CanvasPanel } from './components/CanvasPanel';
import { GuessFeedPanel } from './components/GuessFeedPanel';
import { RoundRevealModal } from './components/RoundRevealModal';
import { PodiumScreen } from './components/PodiumScreen';
import { PauseModal } from './components/PauseModal';

function createInitialPlayers(): Player[] {
  return DEFAULT_PLAYERS_SEED.map((seed, idx) => ({
    id: `player-${idx + 1}`,
    number: idx + 1,
    name: seed.name,
    avatar: seed.avatar,
    score: 0,
    guessedCurrentRound: false,
    lastRoundPoints: 0,
    correctCount: 0,
  }));
}

function makeMessageId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const urlRoomCode = useMemo(() => getRoomCodeFromUrl(), []);
  const isAutostart = useMemo(
    () => new URLSearchParams(window.location.search).get('autostart') === '1',
    []
  );

  const [mode, setMode] = useState<'online' | 'local'>(() =>
    isAutostart ? 'local' : 'online'
  );
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  // =========================================================================
  // ONLINE MULTIPLAYER STATE
  // =========================================================================
  const [onlineSession, setOnlineSession] = useState<OnlineSession | null>(() => {
    const saved = loadOnlineSession();
    if (!saved) return null;
    if (urlRoomCode && saved.roomCode !== urlRoomCode) {
      return null;
    }
    return saved;
  });
  const [roomState, setRoomState] = useState<RoomStateSnapshot | null>(null);
  const [wsStatus, setWsStatus] = useState<'connected' | 'reconnecting' | 'offline'>('offline');
  const [onlineBannerError, setOnlineBannerError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const prevRoomPhaseRef = useRef<GamePhase | null>(null);
  const prevMsgCountRef = useRef<number>(0);
  const prevTimeLeftRef = useRef<number>(999);

  // =========================================================================
  // LOCAL HOT-SEAT STATE (Secondary mode)
  // =========================================================================
  const [phase, setPhase] = useState<GamePhase>('title');
  const [players, setPlayers] = useState<Player[]>(() => createInitialPlayers());
  const [config, setConfig] = useState<GameConfig>({
    themePack: 'random',
    totalRounds: 5,
    roundDurationSec: 60,
  });
  const [preparedRounds, setPreparedRounds] = useState<RoundItem[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState(0);
  const [generationStepLabel, setGenerationStepLabel] = useState('');
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [currentRoundIdx, setCurrentRoundIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number>(60);
  const [revealedIndices, setRevealedIndices] = useState<number[]>([]);
  const [activePlayerId, setActivePlayerId] = useState<string>('player-1');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [roundSummary, setRoundSummary] = useState<RoundSummary | null>(null);

  const roundRecordsRef = useRef<RoundGuessRecord[]>([]);
  const roundEndingRef = useRef<boolean>(false);
  const playersRef = useRef<Player[]>(players);
  const preparedRoundsRef = useRef<RoundItem[]>(preparedRounds);
  const currentRoundIdxRef = useRef<number>(currentRoundIdx);
  const configRef = useRef<GameConfig>(config);
  const timeLeftRef = useRef<number>(timeLeft);
  const revealedIndicesRef = useRef<number[]>(revealedIndices);

  playersRef.current = players;
  preparedRoundsRef.current = preparedRounds;
  currentRoundIdxRef.current = currentRoundIdx;
  configRef.current = config;
  timeLeftRef.current = timeLeft;
  revealedIndicesRef.current = revealedIndices;

  const currentRound = preparedRounds[currentRoundIdx] ?? null;

  // Sync active game state machine to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state =
      mode === 'online' ? (roomState?.phase ?? 'entry') : phase;
  }, [mode, roomState?.phase, phase]);

  const handleToggleMute = useCallback(() => {
    setMuted(soundEngine.toggleMute());
  }, []);

  // =========================================================================
  // ONLINE WEBSOCKET CONNECTION & RECONNECT
  // =========================================================================
  useEffect(() => {
    if (mode !== 'online' || !onlineSession) {
      wsRef.current?.close();
      wsRef.current = null;
      setWsStatus('offline');
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      setWsStatus('reconnecting');
      const ws = new WebSocket(
        buildWebSocketUrl(onlineSession.roomCode, onlineSession.playerToken)
      );
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        attempt = 0;
        setWsStatus('connected');
        setOnlineBannerError(null);
      };

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(String(event.data));
          if (payload.type === 'room_state' && payload.state) {
            const nextState = payload.state as RoomStateSnapshot;
            setRoomState(nextState);

            // Sound cues on phase & message transitions
            const prevPhase = prevRoomPhaseRef.current;
            if (prevPhase !== nextState.phase) {
              if (nextState.phase === 'round_reveal') {
                soundEngine.playRoundEndBuzzer();
              } else if (nextState.phase === 'gameover') {
                soundEngine.playVictoryFanfare();
              } else if (nextState.phase === 'playing') {
                soundEngine.playHintPop();
                if (
                  (prevPhase === 'title' || prevPhase === 'gameover') &&
                  !nextState.you.isSpectator
                ) {
                  reportPlay();
                }
              }
              prevRoomPhaseRef.current = nextState.phase;
            }

            if (nextState.messages.length > prevMsgCountRef.current) {
              const newMsgs = nextState.messages.slice(prevMsgCountRef.current);
              for (const m of newMsgs) {
                if (m.type === 'correct') soundEngine.playCorrectDing();
                else if (m.type === 'close') soundEngine.playCloseBlip();
              }
            }
            prevMsgCountRef.current = nextState.messages.length;

            if (
              nextState.phase === 'playing' &&
              nextState.timeLeft !== prevTimeLeftRef.current &&
              nextState.timeLeft > 0 &&
              nextState.timeLeft <= 10
            ) {
              soundEngine.playTick(nextState.timeLeft <= 5);
            }
            prevTimeLeftRef.current = nextState.timeLeft;
          } else if (payload.type === 'error' && typeof payload.message === 'string') {
            setOnlineBannerError(payload.message);
            window.setTimeout(() => setOnlineBannerError(null), 5000);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = (ev) => {
        if (cancelled) return;
        if (ev.code === 4004 || ev.code === 4001) {
          clearOnlineSession();
          setOnlineSession(null);
          setRoomState(null);
          setOnlineBannerError(
            ev.code === 4004
              ? 'Room sudah tidak aktif atau kedaluwarsa.'
              : 'Sesi room tidak valid, silakan masuk ulang.'
          );
          return;
        }
        setWsStatus('reconnecting');
        const delayMs = Math.min(8000, 800 * Math.pow(1.6, attempt));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [mode, onlineSession]);

  const sendWsAction = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const handleCreateRoom = useCallback(async (name: string, avatar: string) => {
    const created = await createOnlineRoom(name, avatar);
    const session: OnlineSession = {
      roomCode: created.roomCode,
      playerId: created.playerId,
      playerToken: created.playerToken,
      playerName: name,
      avatar,
    };
    saveOnlineSession(session);
    setOnlineSession(session);
    window.history.replaceState(null, '', `/?room=${encodeURIComponent(created.roomCode)}`);
  }, []);

  const handleJoinRoom = useCallback(async (code: string, name: string, avatar: string) => {
    const joined = await joinOnlineRoom(code, name, avatar);
    const session: OnlineSession = {
      roomCode: joined.roomCode,
      playerId: joined.playerId,
      playerToken: joined.playerToken,
      playerName: name,
      avatar,
    };
    saveOnlineSession(session);
    setOnlineSession(session);
    window.history.replaceState(null, '', `/?room=${encodeURIComponent(joined.roomCode)}`);
  }, []);

  const handleLeaveRoom = useCallback(() => {
    clearOnlineSession();
    wsRef.current?.close();
    wsRef.current = null;
    setOnlineSession(null);
    setRoomState(null);
    prevRoomPhaseRef.current = null;
    prevMsgCountRef.current = 0;
    window.history.replaceState(null, '', '/');
  }, []);

  // =========================================================================
  // LOCAL HOT-SEAT HANDLERS
  // =========================================================================
  const handleAddPlayer = useCallback((rawName: string): string | null => {
    const trimmed = rawName.trim();
    if (!trimmed) return 'Nama pemain tidak boleh kosong.';
    if (playersRef.current.length >= 12) return 'Maksimal 12 pemain dalam satu ruangan.';
    const exists = playersRef.current.some(
      (p) => p.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) return `Nama "${trimmed}" sudah ada di daftar pemain.`;

    setPlayers((prev) => {
      const nextNum = prev.length + 1;
      const avatar = PLAYER_AVATARS[(nextNum - 1) % PLAYER_AVATARS.length];
      return [
        ...prev,
        {
          id: `player-${Date.now()}-${nextNum}`,
          number: nextNum,
          name: trimmed,
          avatar,
          score: 0,
          guessedCurrentRound: false,
          lastRoundPoints: 0,
          correctCount: 0,
        },
      ];
    });
    return null;
  }, []);

  const handleRemovePlayer = useCallback((id: string) => {
    setPlayers((prev) => {
      if (prev.length <= 1) return prev;
      const filtered = prev.filter((p) => p.id !== id);
      return filtered.map((p, idx) => ({ ...p, number: idx + 1 }));
    });
  }, []);

  const handleCycleAvatar = useCallback((id: string) => {
    setPlayers((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const currIdx = PLAYER_AVATARS.indexOf(p.avatar);
        const nextAvatar = PLAYER_AVATARS[(currIdx + 1) % PLAYER_AVATARS.length];
        return { ...p, avatar: nextAvatar };
      })
    );
  }, []);

  const handleChangeConfig = useCallback((next: Partial<GameConfig>) => {
    setConfig((prev) => ({ ...prev, ...next }));
    if (next.themePack !== undefined || next.totalRounds !== undefined) {
      setPreparedRounds([]);
      setGenerationProgress(0);
      setGenerationStepLabel('');
      setGenerationError(null);
    }
  }, []);

  const beginRound = useCallback(
    (roundIndex: number, roundsList: RoundItem[], durationSec: number) => {
      roundEndingRef.current = false;
      roundRecordsRef.current = [];
      setCurrentRoundIdx(roundIndex);
      setTimeLeft(durationSec);
      setRevealedIndices([]);
      setRoundSummary(null);
      setPlayers((prev) =>
        prev.map((p) => ({
          ...p,
          guessedCurrentRound: false,
          lastRoundPoints: 0,
        }))
      );
      setActivePlayerId(playersRef.current[0]?.id ?? 'player-1');
      setMessages([
        {
          id: makeMessageId(),
          timestamp: Date.now(),
          type: 'system',
          text: `Ronde ${roundIndex + 1} dari ${roundsList.length} dimulai! Tebak gambar secepatnya!`,
        },
      ]);
      setPhase('playing');
    },
    []
  );

  const handleLoadStudioPack = useCallback(() => {
    const curated = getCuratedRoundsForTheme(
      configRef.current.themePack,
      Math.min(configRef.current.totalRounds, 6)
    );
    setGenerationError(null);
    setIsGenerating(false);
    setPreparedRounds(curated);
    setGenerationProgress(100);
    setGenerationStepLabel(
      `Paket Studio Instan siap (${curated.length} ilustrasi kartun)!`
    );
    soundEngine.playHintPop();
  }, []);

  const handleStartGame = useCallback(() => {
    if (preparedRoundsRef.current.length === 0 || playersRef.current.length === 0) return;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const resetPlayers = playersRef.current.map((p) => ({
      ...p,
      score: 0,
      guessedCurrentRound: false,
      lastRoundPoints: 0,
      correctCount: 0,
    }));
    playersRef.current = resetPlayers;
    setPlayers(resetPlayers);
    reportPlay();
    beginRound(0, preparedRoundsRef.current, configRef.current.roundDurationSec);
  }, [beginRound]);

  useEffect(() => {
    if (isAutostart) {
      const curated = getCuratedRoundsForTheme('random', 3);
      preparedRoundsRef.current = curated;
      setPreparedRounds(curated);
      setConfig((prev) => ({ ...prev, totalRounds: 3, roundDurationSec: 60 }));
      setGenerationProgress(100);
      setGenerationStepLabel('Paket Studio Instan siap!');
      beginRound(0, curated, 60);
    }
  }, [isAutostart, beginRound]);

  const finishCurrentRound = useCallback(() => {
    if (roundEndingRef.current) return;
    roundEndingRef.current = true;

    const roundItem = preparedRoundsRef.current[currentRoundIdxRef.current];
    if (!roundItem) return;

    soundEngine.playRoundEndBuzzer();

    const records = roundRecordsRef.current;
    const correctRecords = records.filter((r) => r.verdict === 'EXACT');
    const wrongRecords = records.filter((r) => r.verdict === 'WRONG');
    const fastestRec = correctRecords[0] ?? null;
    const fastestPlayerObj = fastestRec
      ? playersRef.current.find((p) => p.id === fastestRec.playerId)
      : null;

    const elapsedSec = Math.max(
      1,
      Math.round(configRef.current.roundDurationSec - timeLeftRef.current)
    );

    const funniestWrong =
      wrongRecords.length > 0
        ? {
            playerName: wrongRecords[wrongRecords.length - 1].playerName,
            guessText: wrongRecords[wrongRecords.length - 1].guessText,
          }
        : null;

    setRoundSummary({
      roundNumber: currentRoundIdxRef.current + 1,
      totalRounds: preparedRoundsRef.current.length,
      phrase: roundItem.phrase,
      imageUrl: roundItem.imageUrl,
      fastestPlayer:
        fastestRec && fastestPlayerObj
          ? {
              name: fastestPlayerObj.name,
              number: fastestPlayerObj.number,
              avatar: fastestPlayerObj.avatar,
              points: fastestRec.pointsAwarded,
              timeTakenSec: Math.min(configRef.current.roundDurationSec, elapsedSec),
            }
          : null,
      correctPlayers: correctRecords.map((cr) => {
        const pl = playersRef.current.find((p) => p.id === cr.playerId);
        return {
          name: cr.playerName,
          number: cr.playerNumber,
          avatar: pl?.avatar ?? '🙂',
          points: cr.pointsAwarded,
        };
      }),
      funniestWrongGuess: funniestWrong,
      roastComment: funniestWrong
        ? `Tebakan "${funniestWrong.guessText}" dari ${funniestWrong.playerName} benar-benar bikin ngakak!`
        : fastestPlayerObj
          ? `Mantap ${fastestPlayerObj.name}, refleksnya cepat banget!`
          : 'Wah semua kompak bengong di ronde ini!',
      roastLoading: false,
    });
    setPhase('round_reveal');
  }, []);

  const handleContinueAfterReveal = useCallback(() => {
    const nextIdx = currentRoundIdxRef.current + 1;
    if (nextIdx >= preparedRoundsRef.current.length) {
      setRoundSummary(null);
      setPhase('gameover');
      soundEngine.playVictoryFanfare();
    } else {
      beginRound(nextIdx, preparedRoundsRef.current, configRef.current.roundDurationSec);
    }
  }, [beginRound]);

  const revealLetters = useCallback((count: number, reason: 'auto' | 'manual') => {
    const roundItem = preparedRoundsRef.current[currentRoundIdxRef.current];
    if (!roundItem) return;

    const nextPicked = pickNextRevealIndices(
      roundItem.phrase,
      revealedIndicesRef.current,
      count
    );
    if (nextPicked.length === 0) return;

    const merged = [...revealedIndicesRef.current, ...nextPicked];
    revealedIndicesRef.current = merged;
    setRevealedIndices(merged);
    soundEngine.playHintPop();

    setMessages((prev) => [
      ...prev,
      {
        id: makeMessageId(),
        timestamp: Date.now(),
        type: 'system',
        text:
          reason === 'auto'
            ? `💡 Petunjuk otomatis: ${nextPicked.length} huruf dibuka!`
            : `💡 ${nextPicked.length} huruf petunjuk dibuka manual!`,
      },
    ]);
  }, []);

  useEffect(() => {
    if (mode !== 'local' || phase !== 'playing') return;

    const interval = window.setInterval(() => {
      setTimeLeft((prev) => {
        const next = prev - 1;
        const elapsed = configRef.current.roundDurationSec - next;

        if (next <= 0) {
          window.setTimeout(() => finishCurrentRound(), 0);
          return 0;
        }

        if (next <= 10) {
          soundEngine.playTick(next <= 5);
        }

        if (elapsed > 0 && elapsed % 15 === 0) {
          const phrase = preparedRoundsRef.current[currentRoundIdxRef.current]?.phrase ?? '';
          const letterCount = phrase.replace(/[^a-zA-Z0-9]/g, '').length;
          const revealAmount = letterCount > 11 ? 2 : 1;
          window.setTimeout(() => revealLetters(revealAmount, 'auto'), 0);
        }

        return next;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [mode, phase, finishCurrentRound, revealLetters]);

  const applyGuessVerdict = useCallback(
    (player: Player, guessText: string, verdict: 'EXACT' | 'CLOSE' | 'WRONG') => {
      if (roundEndingRef.current) return;
      const latestPlayer = playersRef.current.find((p) => p.id === player.id);
      if (!latestPlayer || latestPlayer.guessedCurrentRound) return;

      if (verdict === 'EXACT') {
        const correctSoFar = roundRecordsRef.current.filter(
          (r) => r.verdict === 'EXACT'
        ).length;
        const points = calculateSpeedScore(correctSoFar);

        roundRecordsRef.current.push({
          playerId: latestPlayer.id,
          playerName: latestPlayer.name,
          playerNumber: latestPlayer.number,
          guessText,
          verdict: 'EXACT',
          pointsAwarded: points,
          timestamp: Date.now(),
        });

        soundEngine.playCorrectDing();

        setMessages((prev) => [
          ...prev,
          {
            id: makeMessageId(),
            timestamp: Date.now(),
            type: 'correct',
            playerId: latestPlayer.id,
            playerNumber: latestPlayer.number,
            playerName: latestPlayer.name,
            playerAvatar: latestPlayer.avatar,
            text: `${latestPlayer.name} berhasil menebak!`,
            pointsAwarded: points,
          },
        ]);

        const updatedPlayers = playersRef.current.map((p) =>
          p.id === latestPlayer.id
            ? {
                ...p,
                score: p.score + points,
                guessedCurrentRound: true,
                lastRoundPoints: points,
                correctCount: p.correctCount + 1,
              }
            : p
        );
        playersRef.current = updatedPlayers;
        setPlayers(updatedPlayers);

        const nextRemaining = updatedPlayers.find((p) => !p.guessedCurrentRound);
        if (nextRemaining) {
          setActivePlayerId(nextRemaining.id);
        } else {
          window.setTimeout(() => finishCurrentRound(), 650);
        }
        return;
      }

      if (verdict === 'CLOSE') {
        roundRecordsRef.current.push({
          playerId: latestPlayer.id,
          playerName: latestPlayer.name,
          playerNumber: latestPlayer.number,
          guessText,
          verdict: 'CLOSE',
          pointsAwarded: 0,
          timestamp: Date.now(),
        });
        soundEngine.playCloseBlip();
        setMessages((prev) => [
          ...prev,
          {
            id: makeMessageId(),
            timestamp: Date.now(),
            type: 'close',
            playerId: latestPlayer.id,
            playerNumber: latestPlayer.number,
            playerName: latestPlayer.name,
            playerAvatar: latestPlayer.avatar,
            text: `${latestPlayer.name} hampir benar!`,
          },
        ]);
        return;
      }

      roundRecordsRef.current.push({
        playerId: latestPlayer.id,
        playerName: latestPlayer.name,
        playerNumber: latestPlayer.number,
        guessText,
        verdict: 'WRONG',
        pointsAwarded: 0,
        timestamp: Date.now(),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: makeMessageId(),
          timestamp: Date.now(),
          type: 'wrong',
          playerId: latestPlayer.id,
          playerNumber: latestPlayer.number,
          playerName: latestPlayer.name,
          playerAvatar: latestPlayer.avatar,
          text: guessText,
        },
      ]);
    },
    [finishCurrentRound]
  );

  const handleSubmitGuess = useCallback(
    (rawInput: string) => {
      if (phase !== 'playing' || !currentRound || roundEndingRef.current) return;
      const parsed = parsePlayerGuessInput(rawInput, playersRef.current, activePlayerId);
      if (!parsed.player || !parsed.guessText) return;
      if (parsed.usedPrefix) setActivePlayerId(parsed.player.id);
      if (parsed.player.guessedCurrentRound) return;

      const localVerdict = evaluateGuessLocally(
        parsed.guessText,
        currentRound.phrase,
        currentRound.synonyms
      );
      applyGuessVerdict(
        parsed.player,
        parsed.guessText,
        localVerdict === 'UNSURE' ? 'WRONG' : localVerdict
      );
    },
    [phase, currentRound, activePlayerId, applyGuessVerdict]
  );

  const letterSlots = useMemo(() => {
    if (!currentRound) return [];
    return buildLetterBlanks(currentRound.phrase, revealedIndices);
  }, [currentRound, revealedIndices]);

  const canRevealMoreHints = useMemo(() => {
    if (!currentRound) return false;
    return pickNextRevealIndices(currentRound.phrase, revealedIndices, 1).length > 0;
  }, [currentRound, revealedIndices]);

  const handleReturnLobby = useCallback(() => {
    roundEndingRef.current = true;
    setRoundSummary(null);
    setPhase('title');
  }, []);

  const handlePlayAgainSameDeck = useCallback(() => {
    if (preparedRoundsRef.current.length === 0) {
      setPhase('title');
      return;
    }
    const resetPlayers = playersRef.current.map((p) => ({
      ...p,
      score: 0,
      guessedCurrentRound: false,
      lastRoundPoints: 0,
      correctCount: 0,
    }));
    playersRef.current = resetPlayers;
    setPlayers(resetPlayers);
    const reshuffled = [...preparedRoundsRef.current].sort(() => Math.random() - 0.5);
    preparedRoundsRef.current = reshuffled;
    setPreparedRounds(reshuffled);
    reportPlay();
    beginRound(0, reshuffled, configRef.current.roundDurationSec);
  }, [beginRound]);

  // =========================================================================
  // ONLINE VIEW RENDER
  // =========================================================================
  if (mode === 'online') {
    if (!onlineSession || !roomState) {
      return (
        <div className="min-h-screen flex flex-col">
          <BrandEmblem muted={muted} onToggleMute={handleToggleMute} />
          {onlineBannerError && (
            <div className="max-w-2xl mx-auto px-4 w-full mb-2">
              <div className="rounded-xl bg-red-50 border-2 border-[#DC2626] px-4 py-2.5 text-sm font-semibold text-[#B91C1C] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{onlineBannerError}</span>
              </div>
            </div>
          )}
          <EntryScreen
            initialRoomCode={urlRoomCode}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onSwitchToLocal={() => setMode('local')}
          />
        </div>
      );
    }

    const onlinePhase = roomState.phase;
    const isHost = roomState.you.isHost;
    const onlineCanRevealMore = Boolean(
      roomState.currentRound &&
        roomState.currentRound.letterSlots.filter((s) => !s.isSpace && !s.isRevealed).length > 1
    );

    return (
      <div className="min-h-screen flex flex-col">
        <BrandEmblem
          compact={onlinePhase !== 'title'}
          muted={muted}
          onToggleMute={handleToggleMute}
          showGameActions={onlinePhase === 'playing' || onlinePhase === 'paused'}
          canControlGame={isHost}
          onPause={() =>
            sendWsAction({ type: onlinePhase === 'paused' ? 'resume_game' : 'pause_game' })
          }
          onReturnLobby={() => sendWsAction({ type: 'return_lobby' })}
          roomCode={roomState.roomCode}
          connectionStatus={wsStatus}
          onLeaveRoom={handleLeaveRoom}
        />

        {wsStatus !== 'connected' && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 w-full mb-2">
            <div className="rounded-xl bg-[#FEF3C7] border border-[#F59E0B] px-3.5 py-2 text-xs font-bold text-[#92400E] flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Koneksi terputus, sedang menyambung ulang ke room {roomState.roomCode}...</span>
            </div>
          </div>
        )}

        {onlineBannerError && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 w-full mb-2">
            <div className="rounded-xl bg-red-50 border border-[#DC2626] px-3.5 py-2 text-xs font-bold text-[#B91C1C] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{onlineBannerError}</span>
            </div>
          </div>
        )}

        {roomState.you.isSpectator && onlinePhase !== 'title' && (
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 w-full mb-2">
            <div className="rounded-xl bg-[#EFF6FF] border border-[#2563EB] px-3.5 py-2 text-xs sm:text-sm font-bold text-[#1D4ED8] flex items-center gap-2">
              <Eye className="w-4 h-4 shrink-0" />
              <span>
                Mode Penonton: Game sedang berjalan, kamu otomatis ikut bermain di ronde berikutnya!
              </span>
            </div>
          </div>
        )}

        {onlinePhase === 'title' && (
          <LobbyScreen
            players={roomState.players}
            config={roomState.config}
            roundsReadyCount={roomState.roundsReadyCount}
            isGenerating={roomState.isGenerating}
            generationProgress={roomState.generationProgress}
            generationStepLabel={roomState.generationStepLabel}
            generationError={roomState.generationError}
            onAddPlayer={() => null}
            onRemovePlayer={() => {}}
            onCycleAvatar={() => sendWsAction({ type: 'cycle_avatar' })}
            onChangeConfig={(next) => sendWsAction({ type: 'update_config', ...next })}
            onPreGenerateAi={() => sendWsAction({ type: 'prepare_ai' })}
            onLoadStudioPack={() => sendWsAction({ type: 'prepare_studio' })}
            onStartGame={() => sendWsAction({ type: 'start_game' })}
            isOnline
            isHost={isHost}
            myPlayerId={roomState.you.playerId}
            roomCode={roomState.roomCode}
            inviteUrl={buildInviteUrl(roomState.roomCode)}
          />
        )}

        {(onlinePhase === 'playing' || onlinePhase === 'paused' || onlinePhase === 'round_reveal') &&
          roomState.currentRound && (
            <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 pb-5 pt-1 flex flex-col min-h-0">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0 lg:h-[calc(100vh-84px)]">
                <div className="lg:col-span-3 order-3 lg:order-1 min-h-0">
                  <LeaderboardPanel
                    players={roomState.players}
                    activePlayerId={roomState.you.playerId}
                    onSelectPlayer={() => {}}
                    isOnline
                    myPlayerId={roomState.you.playerId}
                  />
                </div>

                <div className="lg:col-span-6 order-1 lg:order-2 min-h-0">
                  <CanvasPanel
                    roundIndex={roomState.currentRound.roundIndex}
                    totalRounds={roomState.currentRound.totalRounds}
                    imageUrl={roomState.currentRound.imageUrl}
                    roundKey={`${roomState.roomCode}-${roomState.currentRound.roundIndex}`}
                    timeLeft={roomState.timeLeft}
                    totalDuration={roomState.config.roundDurationSec}
                    letterSlots={roomState.currentRound.letterSlots}
                    canRevealMoreHints={onlineCanRevealMore}
                    canControlRound={isHost}
                    onManualRevealHint={() => sendWsAction({ type: 'reveal_hint' })}
                    onSkipRound={() => sendWsAction({ type: 'skip_round' })}
                  />
                </div>

                <div className="lg:col-span-3 order-2 lg:order-3 min-h-0">
                  <GuessFeedPanel
                    players={roomState.players}
                    activePlayerId={roomState.you.playerId}
                    messages={roomState.messages}
                    isCheckingGuess={false}
                    onSelectPlayer={() => {}}
                    onSubmitGuess={(text) => sendWsAction({ type: 'submit_guess', text })}
                    isOnline
                    isSpectator={roomState.you.isSpectator}
                    myGuessedCurrentRound={roomState.you.guessedCurrentRound}
                  />
                </div>
              </div>
            </main>
          )}

        {onlinePhase === 'round_reveal' && roomState.roundSummary && (
          <RoundRevealModal
            summary={roomState.roundSummary}
            isFinalRound={
              roomState.roundSummary.roundNumber >= roomState.roundSummary.totalRounds
            }
            onContinue={() => sendWsAction({ type: 'continue_reveal' })}
            isOnline
            isHost={isHost}
            serverCountdown={roomState.revealCountdown}
          />
        )}

        {onlinePhase === 'paused' && isHost && (
          <PauseModal
            onResume={() => sendWsAction({ type: 'resume_game' })}
            onReturnLobby={() => sendWsAction({ type: 'return_lobby' })}
          />
        )}

        {onlinePhase === 'gameover' && (
          <PodiumScreen
            players={roomState.players}
            totalRoundsPlayed={roomState.roundsReadyCount}
            onPlayAgain={() => sendWsAction({ type: 'play_again' })}
            onReturnLobby={() => sendWsAction({ type: 'return_lobby' })}
            isOnline
            isHost={isHost}
            myPlayerId={roomState.you.playerId}
            onLeaveRoom={handleLeaveRoom}
          />
        )}
      </div>
    );
  }

  // =========================================================================
  // LOCAL HOT-SEAT VIEW RENDER
  // =========================================================================
  return (
    <div className="min-h-screen flex flex-col">
      <BrandEmblem
        compact={phase !== 'title'}
        muted={muted}
        onToggleMute={handleToggleMute}
        showGameActions={phase === 'playing' || phase === 'paused'}
        onPause={() => setPhase((prev) => (prev === 'paused' ? 'playing' : 'paused'))}
        onReturnLobby={handleReturnLobby}
      />

      {phase === 'title' && (
        <LobbyScreen
          players={players}
          config={config}
          roundsReadyCount={preparedRounds.length}
          isGenerating={isGenerating}
          generationProgress={generationProgress}
          generationStepLabel={generationStepLabel}
          generationError={generationError}
          onAddPlayer={handleAddPlayer}
          onRemovePlayer={handleRemovePlayer}
          onCycleAvatar={handleCycleAvatar}
          onChangeConfig={handleChangeConfig}
          onPreGenerateAi={handleLoadStudioPack}
          onLoadStudioPack={handleLoadStudioPack}
          onStartGame={handleStartGame}
          onSwitchToOnline={() => setMode('online')}
        />
      )}

      {(phase === 'playing' || phase === 'paused' || phase === 'round_reveal') &&
        currentRound && (
          <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 pb-5 pt-1 flex flex-col min-h-0">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0 lg:h-[calc(100vh-84px)]">
              <div className="lg:col-span-3 order-3 lg:order-1 min-h-0">
                <LeaderboardPanel
                  players={players}
                  activePlayerId={activePlayerId}
                  onSelectPlayer={setActivePlayerId}
                />
              </div>

              <div className="lg:col-span-6 order-1 lg:order-2 min-h-0">
                <CanvasPanel
                  roundIndex={currentRoundIdx}
                  totalRounds={preparedRounds.length}
                  imageUrl={currentRound.imageUrl}
                  roundKey={currentRound.id}
                  timeLeft={timeLeft}
                  totalDuration={config.roundDurationSec}
                  letterSlots={letterSlots}
                  canRevealMoreHints={canRevealMoreHints}
                  onManualRevealHint={() => revealLetters(1, 'manual')}
                  onSkipRound={finishCurrentRound}
                />
              </div>

              <div className="lg:col-span-3 order-2 lg:order-3 min-h-0">
                <GuessFeedPanel
                  players={players}
                  activePlayerId={activePlayerId}
                  messages={messages}
                  isCheckingGuess={false}
                  onSelectPlayer={setActivePlayerId}
                  onSubmitGuess={handleSubmitGuess}
                />
              </div>
            </div>
          </main>
        )}

      {phase === 'round_reveal' && roundSummary && (
        <RoundRevealModal
          summary={roundSummary}
          isFinalRound={currentRoundIdx + 1 >= preparedRounds.length}
          onContinue={handleContinueAfterReveal}
        />
      )}

      {phase === 'paused' && (
        <PauseModal
          onResume={() => setPhase('playing')}
          onReturnLobby={handleReturnLobby}
        />
      )}

      {phase === 'gameover' && (
        <PodiumScreen
          players={players}
          totalRoundsPlayed={preparedRounds.length}
          onPlayAgain={handlePlayAgainSameDeck}
          onReturnLobby={handleReturnLobby}
        />
      )}
    </div>
  );
}
