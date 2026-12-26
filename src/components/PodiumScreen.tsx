import { useMemo, useState } from 'react';
import { Crown, RotateCcw, Home, Trophy, ArrowLeft, Heart, Send, Check } from 'lucide-react';
import type { Player } from '../game/types';
import { getSortedLeaderboard } from '../game/rules';
import {
  HUB_BASE_URL,
  HUB_VOTE_URL,
  getSavedHubPlayerName,
  normalizeHubScore,
  submitHubScore,
} from '../game/hub';

interface PodiumScreenProps {
  players: Player[];
  totalRoundsPlayed: number;
  onPlayAgain: () => void;
  onReturnLobby: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  myPlayerId?: string;
  onLeaveRoom?: () => void;
}

const CONFETTI_COLORS = ['#2563EB', '#F59E0B', '#10B981', '#EF4444', '#8B5CF6', '#EC4899'];

export function PodiumScreen({
  players,
  totalRoundsPlayed,
  onPlayAgain,
  onReturnLobby,
  isOnline = false,
  isHost = true,
  myPlayerId,
  onLeaveRoom,
}: PodiumScreenProps) {
  const ranked = getSortedLeaderboard(players);
  const first = ranked[0] ?? null;
  const second = ranked[1] ?? null;
  const third = ranked[2] ?? null;
  const others = ranked.slice(3);

  const scoreCandidate = useMemo(() => {
    if (isOnline) {
      const me = players.find((p) => p.id === myPlayerId) ?? null;
      if (!me || normalizeHubScore(me.score) === null) return null;
      return { name: me.name, score: Math.round(me.score) };
    }
    if (!first || normalizeHubScore(first.score) === null) return null;
    return { name: first.name, score: Math.round(first.score) };
  }, [isOnline, players, myPlayerId, first]);

  const [hubName, setHubName] = useState<string>(
    () => getSavedHubPlayerName() || scoreCandidate?.name || ''
  );
  const [submitState, setSubmitState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scoreCandidate || submitState === 'sending' || submitState === 'sent') return;
    setSubmitState('sending');
    const ok = await submitHubScore(hubName, scoreCandidate.score);
    setSubmitState(ok ? 'sent' : 'failed');
  };

  const confettiPieces = useMemo(() => {
    return Array.from({ length: 34 }, (_, idx) => ({
      id: idx,
      left: `${(idx * 29 + 5) % 96}%`,
      color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
      width: idx % 3 === 0 ? 10 : 8,
      height: idx % 2 === 0 ? 14 : 9,
      duration: `${2.8 + (idx % 5) * 0.55}s`,
      delay: `${(idx % 7) * 0.25}s`,
    }));
  }, []);

  return (
    <main className="relative w-full max-w-[1040px] mx-auto px-4 sm:px-6 pb-12 pt-4">
      {/* Confetti Celebration */}
      <div aria-hidden="true">
        {confettiPieces.map((c) => (
          <span
            key={c.id}
            className="confetti-piece rounded-xs"
            style={
              {
                left: c.left,
                width: `${c.width}px`,
                height: `${c.height}px`,
                backgroundColor: c.color,
                '--fall-duration': c.duration,
                '--fall-delay': c.delay,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      <section className="comic-card rounded-3xl p-6 sm:p-8 bg-white relative z-10">
        <div className="text-center max-w-xl mx-auto">
          <div className="inline-flex items-center gap-2 text-sm font-bold text-[#B45309]">
            <Trophy className="w-4 h-4" />
            <span>Permainan Selesai · {totalRoundsPlayed} Ronde</span>
          </div>
          <h1 className="mt-2 text-3xl sm:text-4xl font-extrabold text-[#0F172A] tracking-tight">
            Podium Juara Tebak Gambar!
          </h1>
          {first && (
            <p className="mt-1.5 text-sm sm:text-base text-slate-600">
              Selamat kepada <span className="font-bold text-[#0F172A]">{first.name}</span> sebagai raja tebak gambar paling nyeleneh hari ini!
            </p>
          )}
        </div>

        {/* Classic 3-Step Gartic Podium */}
        <div
          className="mt-8 grid grid-cols-3 gap-3 sm:gap-5 items-end max-w-2xl mx-auto"
          data-testid="podium-stage"
        >
          {/* 2nd Place (Left) */}
          <div className="flex flex-col items-center">
            {second ? (
              <>
                <div className="text-4xl sm:text-5xl mb-1" aria-hidden="true">
                  {second.avatar}
                </div>
                <p className="font-extrabold text-sm sm:text-base text-[#0F172A] truncate max-w-full">
                  {second.name}
                </p>
                <p className="font-mono text-xs sm:text-sm font-bold text-slate-600 tabular-nums mb-2">
                  {second.score} poin
                </p>
                <div className="w-full h-28 sm:h-32 rounded-t-2xl bg-[#E2E8F0] border-2 border-b-0 border-[#0F172A] flex flex-col items-center justify-center">
                  <span className="font-extrabold text-3xl text-slate-700 tabular-nums">2</span>
                  <span className="text-xs font-bold text-slate-600">Perak</span>
                </div>
              </>
            ) : (
              <div className="w-full h-24 rounded-t-2xl bg-slate-100 border-2 border-dashed border-slate-300" />
            )}
          </div>

          {/* 1st Place (Center Elevated) */}
          <div className="flex flex-col items-center">
            {first && (
              <>
                <Crown className="w-8 h-8 text-[#D97706] fill-[#F59E0B] mb-1" />
                <div className="text-5xl sm:text-6xl mb-1" aria-hidden="true">
                  {first.avatar}
                </div>
                <p className="font-extrabold text-base sm:text-lg text-[#0F172A] truncate max-w-full">
                  {first.name}
                </p>
                <p className="font-mono text-sm sm:text-base font-extrabold text-[#B45309] tabular-nums mb-2">
                  {first.score} poin
                </p>
                <div className="w-full h-36 sm:h-44 rounded-t-2xl bg-[#FDE68A] border-2 border-b-0 border-[#0F172A] flex flex-col items-center justify-center">
                  <span className="font-extrabold text-4xl text-[#0F172A] tabular-nums">1</span>
                  <span className="text-xs font-extrabold text-[#92400E]">Juara Utama</span>
                </div>
              </>
            )}
          </div>

          {/* 3rd Place (Right) */}
          <div className="flex flex-col items-center">
            {third ? (
              <>
                <div className="text-4xl sm:text-5xl mb-1" aria-hidden="true">
                  {third.avatar}
                </div>
                <p className="font-extrabold text-sm sm:text-base text-[#0F172A] truncate max-w-full">
                  {third.name}
                </p>
                <p className="font-mono text-xs sm:text-sm font-bold text-slate-600 tabular-nums mb-2">
                  {third.score} poin
                </p>
                <div className="w-full h-20 sm:h-24 rounded-t-2xl bg-[#FED7AA] border-2 border-b-0 border-[#0F172A] flex flex-col items-center justify-center">
                  <span className="font-extrabold text-3xl text-[#9A3412] tabular-nums">3</span>
                  <span className="text-xs font-bold text-[#9A3412]">Perunggu</span>
                </div>
              </>
            ) : (
              <div className="w-full h-16 rounded-t-2xl bg-slate-100 border-2 border-dashed border-slate-300" />
            )}
          </div>
        </div>

        {/* Podium Floor Line */}
        <div className="h-2 max-w-2xl mx-auto bg-[#0F172A] rounded-full" />

        {/* Remaining Standings */}
        {others.length > 0 && (
          <div className="mt-6 max-w-2xl mx-auto">
            <h2 className="text-sm font-bold text-slate-500 mb-2">Klasemen Lainnya</h2>
            <ul className="space-y-2">
              {others.map((p, idx) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-slate-500 w-6 tabular-nums">
                      #{idx + 4}
                    </span>
                    <span className="text-xl" aria-hidden="true">
                      {p.avatar}
                    </span>
                    <span className="font-bold text-[#0F172A]">{p.name}</span>
                  </div>
                  <span className="font-mono font-bold text-slate-700 tabular-nums">
                    {p.score} poin
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Optional Hub Leaderboard Submission (only when there is a meaningful positive score) */}
        {scoreCandidate && (
          <section className="mt-8 max-w-xl mx-auto rounded-2xl bg-[#F8FAFC] border-2 border-[#0F172A] p-4 sm:p-5">
            <h2 className="text-base font-extrabold text-[#0F172A]">
              Catat Skor ke Leaderboard Buddybud (Opsional)
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Kirim {isOnline ? 'skor akhirmu' : 'skor juara'} ({scoreCandidate.score} poin) ke papan peringkat global di buddybud.hallojanu.me.
            </p>
            <form onSubmit={handleSubmitScore} className="mt-3 flex flex-col sm:flex-row gap-2.5">
              <label htmlFor="hub-score-name" className="sr-only">
                Nama di Leaderboard Buddybud
              </label>
              <input
                id="hub-score-name"
                type="text"
                maxLength={24}
                value={hubName}
                onChange={(e) => {
                  setHubName(e.target.value);
                  if (submitState === 'failed') setSubmitState('idle');
                }}
                placeholder="Nama kamu..."
                disabled={submitState === 'sent'}
                className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-white border-2 border-[#0F172A] text-sm font-semibold text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#2563EB] disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!hubName.trim() || submitState === 'sending' || submitState === 'sent'}
                className={`comic-btn h-11 px-5 rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                  submitState === 'sent'
                    ? 'bg-[#10B981] text-[#0F172A]'
                    : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                }`}
              >
                {submitState === 'sent' ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Terkirim!</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>{submitState === 'sending' ? 'Mengirim...' : 'Kirim Skor'}</span>
                  </>
                )}
              </button>
            </form>
            {submitState === 'failed' && (
              <p className="mt-2 text-xs font-semibold text-slate-600" role="status">
                Hub sedang belum terjangkau. Skor permainanmu tetap aman di layar ini.
              </p>
            )}
          </section>
        )}

        {/* Actions */}
        <div className="mt-8 flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3">
          {!isOnline || isHost ? (
            <>
              <button
                type="button"
                data-start="true"
                onClick={onPlayAgain}
                className="comic-btn w-full sm:w-auto h-12 px-7 rounded-xl bg-[#10B981] hover:bg-[#059669] text-[#0F172A] font-extrabold text-base flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-5 h-5" />
                <span>Main Lagi</span>
              </button>

              <button
                type="button"
                onClick={onReturnLobby}
                className="comic-btn w-full sm:w-auto h-12 px-6 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] font-bold text-base flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                <Home className="w-5 h-5" />
                <span>Atur Lobi & Tema Baru</span>
              </button>
            </>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <span className="text-sm font-semibold text-slate-600">
                Menunggu Host memulai permainan berikutnya...
              </span>
              {onLeaveRoom && (
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="comic-btn h-11 px-5 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] font-bold text-sm cursor-pointer"
                >
                  Keluar Room
                </button>
              )}
            </div>
          )}
        </div>

        {/* Buddybud Hub Navigation */}
        <div className="mt-5 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-center gap-3">
          <a
            href={HUB_VOTE_URL}
            className="comic-btn h-11 px-5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] font-extrabold text-sm inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Heart className="w-4 h-4 fill-current" />
            <span>Vote Game Ini</span>
          </a>
          <a
            href={HUB_BASE_URL}
            className="comic-btn h-11 px-5 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] font-bold text-sm inline-flex items-center gap-2 whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Buddybud</span>
          </a>
        </div>
      </section>
    </main>
  );
}
