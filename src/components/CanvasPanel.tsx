import { useState, useEffect } from 'react';
import { Clock, Lightbulb, SkipForward, ImageOff } from 'lucide-react';
import type { LetterSlot } from '../game/types';

interface CanvasPanelProps {
  roundIndex: number;
  totalRounds: number;
  imageUrl: string;
  roundKey: string;
  timeLeft: number;
  totalDuration: number;
  letterSlots: LetterSlot[];
  canRevealMoreHints: boolean;
  canControlRound?: boolean;
  onManualRevealHint: () => void;
  onSkipRound: () => void;
}

export function CanvasPanel({
  roundIndex,
  totalRounds,
  imageUrl,
  roundKey,
  timeLeft,
  totalDuration,
  letterSlots,
  canRevealMoreHints,
  canControlRound = true,
  onManualRevealHint,
  onSkipRound,
}: CanvasPanelProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [roundKey, imageUrl]);

  const progressPct = Math.max(0, Math.min(100, (timeLeft / totalDuration) * 100));
  const isUrgent = timeLeft <= 10;
  const isWarning = timeLeft <= 20 && timeLeft > 10;

  const timerBarColor = isUrgent
    ? 'bg-[#EF4444]'
    : isWarning
      ? 'bg-[#F59E0B]'
      : 'bg-[#2563EB]';

  const timerTextColor = isUrgent
    ? 'text-[#DC2626]'
    : isWarning
      ? 'text-[#B45309]'
      : 'text-[#0F172A]';

  // Group letter slots into words so words never break awkwardly mid-word on narrow widths
  const words: LetterSlot[][] = [];
  let currentWord: LetterSlot[] = [];
  for (const slot of letterSlots) {
    if (slot.isSpace) {
      if (currentWord.length > 0) {
        words.push(currentWord);
        currentWord = [];
      }
    } else {
      currentWord.push(slot);
    }
  }
  if (currentWord.length > 0) {
    words.push(currentWord);
  }

  return (
    <section
      aria-label="Kanvas Gambar AI dan Petunjuk"
      className="comic-card rounded-2xl p-4 sm:p-5 flex flex-col gap-4 h-full min-h-0"
    >
      {/* Top HUD: Round Indicator + Timer Bar + Manual Hint Action */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="font-extrabold text-sm sm:text-base text-[#0F172A] tabular-nums whitespace-nowrap">
              Ronde {roundIndex + 1} / {totalRounds}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span
              className={`font-mono font-bold text-base sm:text-lg tabular-nums flex items-center gap-1.5 whitespace-nowrap ${timerTextColor}`}
              data-testid="countdown-timer"
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>{Math.max(0, Math.round(timeLeft))}d</span>
            </span>
          </div>

          {canControlRound && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onManualRevealHint}
                disabled={!canRevealMoreHints}
                className="comic-btn h-9 px-3 rounded-xl bg-[#FEF3C7] hover:bg-[#FDE68A] disabled:opacity-45 disabled:cursor-not-allowed text-[#0F172A] font-bold text-xs sm:text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Lightbulb className="w-4 h-4 text-[#B45309]" />
                <span>Buka 1 Huruf</span>
              </button>
              <button
                type="button"
                onClick={onSkipRound}
                aria-label="Akhiri ronde ini sekarang"
                title="Akhiri ronde & lihat jawaban"
                className="comic-btn h-9 px-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Buka Jawaban</span>
              </button>
            </div>
          )}
        </div>

        {/* Animated Countdown Progress Bar */}
        <div className="w-full h-3 rounded-full bg-slate-200 overflow-hidden border border-[#0F172A]">
          <div
            className={`h-full transition-all duration-300 ease-linear ${timerBarColor}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Gartic-Style Letter Blanks */}
        <div
          className="py-2.5 px-3 rounded-xl bg-[#F8FAFC] border border-slate-200 flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5"
          aria-label="Petunjuk jumlah huruf"
          data-testid="letter-blanks"
        >
          {words.map((word, wIdx) => (
            <div key={wIdx} className="flex items-center gap-1.5">
              {word.map((slot) => (
                <span
                  key={slot.index}
                  className={`w-6 sm:w-7 h-8 sm:h-9 flex items-center justify-center font-mono font-bold text-base sm:text-lg border-b-[3px] select-none ${
                    slot.isRevealed
                      ? 'border-[#2563EB] text-[#0F172A] animate-letter-pop'
                      : 'border-slate-400 text-transparent'
                  }`}
                >
                  {slot.isRevealed ? slot.char : '_'}
                </span>
              ))}
            </div>
          ))}
          <span className="text-xs font-semibold text-slate-500 tabular-nums ml-1">
            ({words.map((w) => w.length).join(' + ')} huruf)
          </span>
        </div>
      </div>

      {/* Main Framed AI Cartoon Canvas */}
      <div className="flex-1 min-h-0 flex items-center justify-center">
        <div className="relative w-full aspect-[4/3] max-h-full rounded-2xl bg-[#FFFDF7] border-2 border-[#0F172A] overflow-hidden flex items-center justify-center">
          {!imgError ? (
            <img
              src={imageUrl}
              alt="Ilustrasi kartun nyeleneh buatan AI untuk ditebak"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              data-testid="ai-canvas-image"
              className="w-full h-full object-cover select-none"
            />
          ) : (
            <div className="flex flex-col items-center justify-center p-8 text-center text-slate-500">
              <ImageOff className="w-10 h-10 mb-2 text-slate-400" />
              <p className="text-sm font-semibold text-slate-700">
                Ilustrasi gagal dimuat
              </p>
              <p className="text-xs mt-1 max-w-xs">
                Gunakan petunjuk huruf di atas atau tekan Buka Jawaban untuk lanjut ke ronde berikutnya.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
