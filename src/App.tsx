import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ChatMessage,
  GameConfig,
  GamePhase,
  Player,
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
  drawAiCartoon,
  evaluateGuessSemantically,
  generateRoundRoast,
  planAiRounds,
} from './utils/api';
import { soundEngine } from './utils/sound';
import { BrandEmblem } from './components/BrandEmblem';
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
  const [phase, setPhase] = useState<GamePhase>('title');
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  // Lobby & Config State
  const [players, setPlayers] = useState<Player[]>(() => createInitialPlayers());
  const [config, setConfig] = useState<GameConfig>({
    themePack: 'random',
    totalRounds: 5,
    roundDurationSec: 60,
  });

  // Pre-Generated Rounds Queue
  const [preparedRounds, setPreparedRounds] = useState<RoundItem[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState(0);
  const [generationStepLabel, setGenerationStepLabel] = useState('');
  const [generationError, setGenerationError] = useState<string | null>(null);

  // Active Gameplay State
  const [currentRoundIdx, setCurrentRoundIdx] = useState(0);
  const [timeLeft, setTimeLeft] = useState<number>(60);
  const [revealedIndices, setRevealedIndices] = useState<number[]>([]);
  const [activePlayerId, setActivePlayerId] = useState<string>('player-1');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isCheckingGuess, setIsCheckingGuess] = useState(false);
  const [roundSummary, setRoundSummary] = useState<RoundSummary | null>(null);

  // Mutable refs for clean timer & round-end coordination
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

  // Sync game state machine to document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Toggle sound mute
  const handleToggleMute = useCallback(() => {
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
  }, []);

  // Lobby player handlers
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
    // Clear previously prepared rounds when theme or count changes so user knows to re-prepare
    if (next.themePack !== undefined || next.totalRounds !== undefined) {
      setPreparedRounds([]);
      setGenerationProgress(0);
      setGenerationStepLabel('');
      setGenerationError(null);
    }
  }, []);

  // Start a specific round cleanly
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

  // Instant studio starter deck loader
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

  // Live Gemini AI Pre-Generate Rounds with real step-by-step progress bar
  const handlePreGenerateAi = useCallback(async () => {
    const total = configRef.current.totalRounds;
    const theme = configRef.current.themePack;

    setIsGenerating(true);
    setGenerationError(null);
    setPreparedRounds([]);
    setGenerationProgress(8);
    setGenerationStepLabel('AI sedang merancang daftar frasa paling nyeleneh...');

    try {
      // Blend up to 2 theme-matched studio raster illustrations + fresh live Gemini-drawn cartoon SVGs
      const studioCount = total >= 5 ? 2 : 1;
      const studioRounds = getCuratedRoundsForTheme(theme, studioCount);
      const aiNeeded = Math.max(1, total - studioRounds.length);

      const planned = await planAiRounds(
        theme,
        aiNeeded,
        studioRounds.map((r) => r.phrase)
      );

      if (planned.length === 0) {
        throw new Error('AI tidak mengembalikan daftar frasa. Silakan coba lagi.');
      }

      const assembled: RoundItem[] = [...studioRounds];
      setGenerationProgress(25);
      setGenerationStepLabel(
        `AI sedang melukis ${planned.length} kartun nyeleneh secara paralel...`
      );

      let completedAi = 0;
      const drawnAiItems = await Promise.all(
        planned.map(async (item, i) => {
          const drawn = await drawAiCartoon(item.phrase, item.visualScene);
          completedAi += 1;
          const pct = 25 + Math.round((completedAi / planned.length) * 75);
          setGenerationProgress(pct);
          setGenerationStepLabel(
            `Kartun AI selesai ${studioRounds.length + completedAi} dari ${total}...`
          );
          return {
            id: `ai-round-${Date.now()}-${i}`,
            phrase: item.phrase,
            synonyms: item.synonyms,
            themePack: theme,
            imageUrl: drawn.imageUrl,
            imageSource: drawn.imageSource,
            visualScene: item.visualScene,
          } satisfies RoundItem;
        })
      );

      assembled.push(...drawnAiItems);

      // Shuffle order slightly so studio and AI drawings mix naturally
      const mixed = [...assembled].sort(() => Math.random() - 0.5);
      setPreparedRounds(mixed);
      setGenerationProgress(100);
      setGenerationStepLabel(`Semua ${mixed.length} ronde AI siap tanpa loading!`);
      soundEngine.playCorrectDing();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Gagal menghubungi server Gemini AI.';
      setGenerationError(msg);
      setGenerationProgress(0);
      setGenerationStepLabel('');
    } finally {
      setIsGenerating(false);
    }
  }, []);

  // Start Game from Lobby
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
    beginRound(0, preparedRoundsRef.current, configRef.current.roundDurationSec);
  }, [beginRound]);

  // Support ?autostart=1 for immediate gameplay boot & automated browser testing
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const curated = getCuratedRoundsForTheme('random', 3);
      preparedRoundsRef.current = curated;
      setPreparedRounds(curated);
      setConfig((prev) => ({ ...prev, totalRounds: 3, roundDurationSec: 60 }));
      setGenerationProgress(100);
      setGenerationStepLabel('Paket Studio Instan siap!');
      beginRound(0, curated, 60);
    }
  }, [beginRound]);

  // End the current round, trigger buzzer, compute summary & request witty Gemini roast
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

    const initialSummary: RoundSummary = {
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
      roastComment: '',
      roastLoading: true,
    };

    setRoundSummary(initialSummary);
    setPhase('round_reveal');

    // Fetch live 1-sentence Indonesian AI roast asynchronously
    generateRoundRoast({
      answer: roundItem.phrase,
      wrongGuesses: wrongRecords.map((w) => ({
        playerName: w.playerName,
        guessText: w.guessText,
      })),
      fastestPlayerName: fastestPlayerObj?.name ?? null,
    })
      .then((roast) => {
        setRoundSummary((prev) =>
          prev && prev.roundNumber === initialSummary.roundNumber
            ? { ...prev, roastComment: roast, roastLoading: false }
            : prev
        );
      })
      .catch((err) => {
        setRoundSummary((prev) =>
          prev && prev.roundNumber === initialSummary.roundNumber
            ? {
                ...prev,
                roastLoading: false,
                roastError: err instanceof Error ? err.message : 'Gagal memuat roasting.',
              }
            : prev
        );
      });
  }, []);

  // Advance from Round Reveal to next round or Podium finale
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

  // Progressive reveal helper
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

  // Countdown timer & 15-second progressive hint scheduler during 'playing'
  useEffect(() => {
    if (phase !== 'playing') return;

    const interval = window.setInterval(() => {
      setTimeLeft((prev) => {
        const next = prev - 1;
        const elapsed = configRef.current.roundDurationSec - next;

        if (next <= 0) {
          window.setTimeout(() => finishCurrentRound(), 0);
          return 0;
        }

        // Subtle ticking during final 10 seconds
        if (next <= 10) {
          soundEngine.playTick(next <= 5);
        }

        // Progressive auto-hint every 15 seconds (1-2 random letters)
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
  }, [phase, finishCurrentRound, revealLetters]);

  // Keyboard shortcuts: Escape pauses during play; Enter starts from Lobby if ready
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (phase === 'playing') {
          setPhase('paused');
        } else if (phase === 'paused') {
          setPhase('playing');
        }
      } else if (
        e.key === 'Enter' &&
        phase === 'title' &&
        preparedRoundsRef.current.length > 0 &&
        !isGenerating &&
        !(document.activeElement instanceof HTMLInputElement) &&
        !(document.activeElement instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        handleStartGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, isGenerating, handleStartGame]);

  // Apply evaluated guess outcome (EXACT, CLOSE, WRONG)
  const applyGuessVerdict = useCallback(
    (player: Player, guessText: string, verdict: 'EXACT' | 'CLOSE' | 'WRONG') => {
      // Guard against stale async reply after round already ended or player already guessed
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

        // Hide the actual secret word in the chat feed!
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

        // Auto-select next player who hasn't guessed yet for smooth hot-seat play
        const nextRemaining = updatedPlayers.find((p) => !p.guessedCurrentRound);
        if (nextRemaining) {
          setActivePlayerId(nextRemaining.id);
        } else {
          // Every player has guessed correctly -> end round automatically!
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

      // WRONG / absurd guess: show openly in feed so everyone can laugh!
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

  // Submit guess handler: fast fuzzy check first, then Gemini semantic check when UNSURE
  const handleSubmitGuess = useCallback(
    async (rawInput: string) => {
      if (phase !== 'playing' || !currentRound || roundEndingRef.current) return;

      const parsed = parsePlayerGuessInput(rawInput, playersRef.current, activePlayerId);
      if (!parsed.player || !parsed.guessText) return;

      if (parsed.usedPrefix) {
        setActivePlayerId(parsed.player.id);
      }

      if (parsed.player.guessedCurrentRound) {
        setMessages((prev) => [
          ...prev,
          {
            id: makeMessageId(),
            timestamp: Date.now(),
            type: 'system',
            text: `${parsed.player?.name} sudah berhasil menebak ronde ini!`,
          },
        ]);
        return;
      }

      const localVerdict = evaluateGuessLocally(
        parsed.guessText,
        currentRound.phrase,
        currentRound.synonyms
      );

      if (localVerdict === 'EXACT' || localVerdict === 'CLOSE' || localVerdict === 'WRONG') {
        applyGuessVerdict(parsed.player, parsed.guessText, localVerdict);
        return;
      }

      // UNSURE: run fast non-blocking Gemini semantic check guarded by round ID
      const targetRoundId = currentRound.id;
      const targetPlayer = parsed.player;
      const targetGuess = parsed.guessText;
      setIsCheckingGuess(true);
      evaluateGuessSemantically(
        targetGuess,
        currentRound.phrase,
        currentRound.synonyms
      )
        .then((semanticVerdict) => {
          if (
            preparedRoundsRef.current[currentRoundIdxRef.current]?.id !== targetRoundId
          ) {
            return;
          }
          applyGuessVerdict(targetPlayer, targetGuess, semanticVerdict);
        })
        .catch(() => {
          if (
            preparedRoundsRef.current[currentRoundIdxRef.current]?.id !== targetRoundId
          ) {
            return;
          }
          applyGuessVerdict(targetPlayer, targetGuess, 'WRONG');
        })
        .finally(() => {
          setIsCheckingGuess(false);
        });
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
    beginRound(0, reshuffled, configRef.current.roundDurationSec);
  }, [beginRound]);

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
          preparedRounds={preparedRounds}
          isGenerating={isGenerating}
          generationProgress={generationProgress}
          generationStepLabel={generationStepLabel}
          generationError={generationError}
          onAddPlayer={handleAddPlayer}
          onRemovePlayer={handleRemovePlayer}
          onCycleAvatar={handleCycleAvatar}
          onChangeConfig={handleChangeConfig}
          onPreGenerateAi={handlePreGenerateAi}
          onLoadStudioPack={handleLoadStudioPack}
          onStartGame={handleStartGame}
        />
      )}

      {(phase === 'playing' || phase === 'paused' || phase === 'round_reveal') &&
        currentRound && (
          <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 pb-5 pt-1 flex flex-col min-h-0">
            {/* Classic 3-Column Gartic Layout (Mobile: Canvas -> Chat -> Leaderboard) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 min-h-0 lg:h-[calc(100vh-84px)]">
              {/* LEFT PANEL: Leaderboard */}
              <div className="lg:col-span-3 order-3 lg:order-1 min-h-0">
                <LeaderboardPanel
                  players={players}
                  activePlayerId={activePlayerId}
                  onSelectPlayer={setActivePlayerId}
                />
              </div>

              {/* CENTER PANEL: AI Canvas & Progressive Hints */}
              <div className="lg:col-span-6 order-1 lg:order-2 min-h-0">
                <CanvasPanel
                  roundIndex={currentRoundIdx}
                  totalRounds={preparedRounds.length}
                  roundItem={currentRound}
                  timeLeft={timeLeft}
                  totalDuration={config.roundDurationSec}
                  letterSlots={letterSlots}
                  canRevealMoreHints={canRevealMoreHints}
                  onManualRevealHint={() => revealLetters(1, 'manual')}
                  onSkipRound={finishCurrentRound}
                />
              </div>

              {/* RIGHT PANEL: Live Guess & Chat Feed */}
              <div className="lg:col-span-3 order-2 lg:order-3 min-h-0">
                <GuessFeedPanel
                  players={players}
                  activePlayerId={activePlayerId}
                  messages={messages}
                  isCheckingGuess={isCheckingGuess}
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
