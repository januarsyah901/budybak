import { useEffect, useState } from 'react';
import { ArrowRight, Trophy, MessageCircleWarning, RefreshCw } from 'lucide-react';
import type { RoundSummary } from '../game/types';

interface RoundRevealModalProps {
  summary: RoundSummary;
  isFinalRound: boolean;
  onContinue: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  serverCountdown?: number;
}

export function RoundRevealModal({
  summary,
  isFinalRound,
  onContinue,
  isOnline = false,
  isHost = true,
  serverCountdown,
}: RoundRevealModalProps) {
  const [countdown, setCountdown] = useState(5);

  useEffect(() => {
    if (!isOnline) {
      setCountdown(5);
    }
  }, [summary.roundNumber, isOnline]);

  useEffect(() => {
    if (isOnline) return;
    if (countdown <= 0) {
      onContinue();
      return;
    }
    const timer = window.setTimeout(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdown, onContinue, isOnline]);

  const displayedCountdown = isOnline ? (serverCountdown ?? 0) : countdown;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="round-reveal-heading"
      data-testid="round-reveal-modal"
      className="fixed inset-0 z-50 bg-[#0F172A]/60 flex items-center justify-center p-4"
    >
      <div className="comic-card w-full max-w-2xl rounded-2xl p-5 sm:p-6 bg-white max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <span className="text-xs font-bold text-slate-500 tabular-nums">
            Hasil Ronde {summary.roundNumber} dari {summary.totalRounds}
          </span>
          <span className="font-mono text-xs font-bold text-[#2563EB] tabular-nums">
            Otomatis lanjut dalam {displayedCountdown}d
          </span>
        </div>

        {/* Secret Answer + Thumbnail */}
        <div className="mt-4 flex flex-col sm:flex-row items-center gap-5">
          <div className="w-44 h-32 rounded-xl border-2 border-[#0F172A] bg-[#FFFDF7] overflow-hidden shrink-0 flex items-center justify-center">
            <img
              src={summary.imageUrl}
              alt={`Ilustrasi ${summary.phrase}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>

          <div className="text-center sm:text-left flex-1 min-w-0">
            <p className="text-xs font-bold text-slate-500">Jawaban Rahasianya adalah:</p>
            <h2
              id="round-reveal-heading"
              className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight"
              data-testid="revealed-answer"
            >
              {summary.phrase}
            </h2>

            {summary.fastestPlayer ? (
              <div className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#ECFDF5] border border-[#10B981] text-sm font-bold text-[#065F46]">
                <Trophy className="w-4 h-4 text-[#059669] shrink-0" />
                <span>
                  Tercepat: {summary.fastestPlayer.avatar} #{summary.fastestPlayer.number}{' '}
                  {summary.fastestPlayer.name} (+{summary.fastestPlayer.points} poin ·{' '}
                  {summary.fastestPlayer.timeTakenSec}d)
                </span>
              </div>
            ) : (
              <p className="mt-2.5 text-sm font-semibold text-slate-600">
                Belum ada yang berhasil menebak di ronde ini!
              </p>
            )}
          </div>
        </div>

        {/* Correct Players List */}
        {summary.correctPlayers.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-200 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-700">
            <span className="font-bold text-slate-500">Berhasil menebak:</span>
            {summary.correctPlayers.map((cp) => (
              <span key={`${cp.number}-${cp.name}`} className="font-semibold tabular-nums">
                {cp.avatar} {cp.name} (+{cp.points})
              </span>
            ))}
          </div>
        )}

        {/* Witty Indonesian AI Roast */}
        <div className="mt-4 rounded-xl bg-[#FEF3C7] border-2 border-[#0F172A] p-4">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#92400E] mb-1">
            <MessageCircleWarning className="w-4 h-4 shrink-0" />
            <span>Komentar Pedas AI Game Master</span>
          </div>

          {summary.roastLoading ? (
            <p className="text-sm text-[#78350F] flex items-center gap-2">
              <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>Sedang meracik roasting buat tebakan kalian...</span>
            </p>
          ) : summary.roastError ? (
            <p className="text-sm text-[#78350F]">
              {summary.funniestWrongGuess
                ? `Tebakan "${summary.funniestWrongGuess.guessText}" dari ${summary.funniestWrongGuess.playerName} benar-benar bikin AI ikutan buffering!`
                : 'Komentar AI sedang istirahat sebentar, tapi tebakan kalian tetap kocak!'}
            </p>
          ) : (
            <p className="text-sm sm:text-base font-bold text-[#0F172A] leading-snug">
              “{summary.roastComment}”
            </p>
          )}
        </div>

        {/* Continue CTA */}
        <div className="mt-5 flex justify-end">
          {!isOnline || isHost ? (
            <button
              type="button"
              onClick={onContinue}
              className="comic-btn h-11 px-6 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm sm:text-base flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <span>{isFinalRound ? 'Lihat Podium Juara' : 'Lanjut Ronde'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <span className="text-xs font-semibold text-slate-500">
              Menunggu Host atau lanjut otomatis dalam {displayedCountdown}d...
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
