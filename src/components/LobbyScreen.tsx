import { useState } from 'react';
import {
  UserPlus,
  Trash2,
  Wand2,
  Play,
  CheckCircle2,
  AlertCircle,
  Zap,
  RefreshCw,
  Copy,
  Check,
  Crown,
  Link2,
  ArrowLeft,
  Heart,
} from 'lucide-react';
import type { GameConfig, Player, ThemePackId } from '../game/types';
import { THEME_PACKS } from '../game/curatedRounds';
import { HUB_BASE_URL, HUB_VOTE_URL } from '../game/hub';

interface LobbyScreenProps {
  players: Player[];
  config: GameConfig;
  roundsReadyCount: number;
  isGenerating: boolean;
  generationProgress: number; // 0..100
  generationStepLabel: string;
  generationError: string | null;
  onAddPlayer: (name: string) => string | null;
  onRemovePlayer: (id: string) => void;
  onCycleAvatar: (id: string) => void;
  onChangeConfig: (next: Partial<GameConfig>) => void;
  onPreGenerateAi: () => void;
  onLoadStudioPack: () => void;
  onStartGame: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  myPlayerId?: string;
  roomCode?: string;
  inviteUrl?: string;
  onSwitchToOnline?: () => void;
}

const ROUND_OPTIONS: Array<3 | 5 | 8> = [3, 5, 8];
const TIMER_OPTIONS: Array<45 | 60 | 90> = [45, 60, 90];

export function LobbyScreen({
  players,
  config,
  roundsReadyCount,
  isGenerating,
  generationProgress,
  generationStepLabel,
  generationError,
  onAddPlayer,
  onRemovePlayer,
  onCycleAvatar,
  onChangeConfig,
  onPreGenerateAi,
  onLoadStudioPack,
  onStartGame,
  isOnline = false,
  isHost = true,
  myPlayerId,
  roomCode,
  inviteUrl,
  onSwitchToOnline,
}: LobbyScreenProps) {
  const [newPlayerName, setNewPlayerName] = useState('');
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'link' | 'code' | null>(null);

  const roundsReady = roundsReadyCount > 0 && !isGenerating;
  const minPlayers = isOnline ? 2 : 1;
  const hasEnoughPlayers = players.length >= minPlayers;
  const canStart = hasEnoughPlayers && roundsReady && (!isOnline || isHost);

  const copyText = async (text: string, type: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedType(type);
    window.setTimeout(() => setCopiedType(null), 2000);
  };

  const handleSubmitPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onAddPlayer(newPlayerName);
    if (err) {
      setPlayerError(err);
    } else {
      setPlayerError(null);
      setNewPlayerName('');
    }
  };

  return (
    <main className="w-full max-w-[1320px] mx-auto px-4 sm:px-6 pb-10 pt-2">
      {/* Online Room Invite Banner OR Local Mode Header */}
      {isOnline && roomCode && inviteUrl ? (
        <section className="mb-6 comic-card rounded-2xl p-4 sm:p-5 bg-[#EFF6FF] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#1D4ED8]">
                Room Multiplayer Aktif
              </span>
              <span className="font-mono text-lg sm:text-xl font-extrabold text-[#0F172A] bg-white px-2.5 py-0.5 rounded-lg border-2 border-[#0F172A] tracking-widest">
                {roomCode}
              </span>
            </div>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-700 truncate">
              Link undangan: <span className="font-mono font-semibold text-[#0F172A]">{inviteUrl}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => copyText(inviteUrl, 'link')}
              className="comic-btn h-11 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-bold text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              {copiedType === 'link' ? <Check className="w-4 h-4" /> : <Link2 className="w-4 h-4" />}
              <span>{copiedType === 'link' ? 'Link Tersalin!' : 'Salin Link Undangan'}</span>
            </button>
            <button
              type="button"
              onClick={() => copyText(roomCode, 'code')}
              className="comic-btn h-11 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] font-bold text-sm flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedType === 'code' ? <Check className="w-4 h-4 text-[#059669]" /> : <Copy className="w-4 h-4" />}
              <span>{copiedType === 'code' ? 'Tersalin!' : 'Salin Kode'}</span>
            </button>
          </div>
        </section>
      ) : (
        <section className="mb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-[#0F172A] leading-[1.08]">
              AI yang Menggambar, Kalian yang Rebutan Tebak!
            </h1>
            <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
              Mode Lokal 1 Perangkat (Hot-Seat). Ingin main bareng dari HP masing-masing?{' '}
              {onSwitchToOnline && (
                <button
                  type="button"
                  onClick={onSwitchToOnline}
                  className="font-bold text-[#2563EB] underline cursor-pointer"
                >
                  Pindah ke Mode Online Multiplayer
                </button>
              )}
            </p>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-600 shrink-0">
            <span className="font-semibold text-[#0F172A] tabular-nums">
              {players.length} Pemain
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{config.totalRounds} Ronde</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{config.roundDurationSec} Detik / Ronde</span>
          </div>
        </section>
      )}

      {/* Main 2-Column Studio Setup Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* LEFT COLUMN: Players Roster */}
        <section className="lg:col-span-5 comic-card rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-baseline justify-between gap-2 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">Daftar Pemain</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isOnline
                  ? 'Klik avatarmu sendiri untuk ganti karakter · Minimal 2 pemain untuk mulai'
                  : 'Klik emoji avatar untuk mengganti karakter · Gunakan #nomor saat menebak'}
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums whitespace-nowrap">
              {players.length}/12
            </span>
          </div>

          {!isOnline && (
            <form onSubmit={handleSubmitPlayer} className="mt-4 flex gap-2">
              <label htmlFor="new-player-input" className="sr-only">
                Nama pemain baru
              </label>
              <input
                id="new-player-input"
                type="text"
                value={newPlayerName}
                onChange={(e) => {
                  setNewPlayerName(e.target.value);
                  if (playerError) setPlayerError(null);
                }}
                placeholder="Tambah nama pemain (misal: Tono)"
                maxLength={18}
                className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#F8FAFC] border-2 border-[#0F172A] text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
              <button
                type="submit"
                className="comic-btn h-11 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold text-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </form>
          )}

          {playerError && (
            <p role="alert" className="mt-2 text-xs font-medium text-[#DC2626] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{playerError}</span>
            </p>
          )}

          {/* Player List */}
          <ul className="mt-4 space-y-2.5 flex-1 overflow-y-auto max-h-[380px] pr-1">
            {players.map((player) => {
              const canCycle = !isOnline || player.id === myPlayerId;
              const isMe = isOnline && player.id === myPlayerId;
              return (
                <li
                  key={player.id}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border ${
                    isMe ? 'bg-[#EFF6FF] border-[#2563EB]' : 'bg-[#F8FAFC] border-slate-200'
                  } ${isOnline && player.online === false ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs font-bold text-[#2563EB] w-7 tabular-nums shrink-0">
                      #{player.number}
                    </span>
                    <button
                      type="button"
                      disabled={!canCycle}
                      onClick={() => canCycle && onCycleAvatar(player.id)}
                      aria-label={`Ganti avatar ${player.name}`}
                      title={canCycle ? 'Klik untuk ganti avatar' : player.name}
                      className={`w-9 h-9 rounded-lg bg-white border border-slate-300 flex items-center justify-center text-xl shrink-0 ${
                        canCycle ? 'hover:border-[#2563EB] cursor-pointer active:scale-95 transition-transform' : 'cursor-default'
                      }`}
                    >
                      {player.avatar}
                    </button>
                    <div className="min-w-0 flex items-center gap-1.5">
                      <span className="font-semibold text-sm text-[#0F172A] truncate">
                        {player.name}
                      </span>
                      {player.isHost && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#FEF3C7] border border-[#F59E0B] text-[10px] font-bold text-[#92400E] shrink-0">
                          <Crown className="w-3 h-3" />
                          Host
                        </span>
                      )}
                      {isMe && (
                        <span className="px-1.5 py-0.5 rounded bg-[#2563EB] text-[10px] font-bold text-white shrink-0">
                          Kamu
                        </span>
                      )}
                    </div>
                  </div>
                  {isOnline ? (
                    <span
                      className={`text-[11px] font-bold shrink-0 ${
                        player.online === false ? 'text-slate-400' : 'text-[#059669]'
                      }`}
                    >
                      {player.online === false ? 'Terputus' : '● Online'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRemovePlayer(player.id)}
                      disabled={players.length <= 1}
                      aria-label={`Hapus pemain ${player.name}`}
                      className="w-9 h-9 rounded-lg text-slate-400 hover:text-[#DC2626] hover:bg-red-50 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>

          <p className="mt-4 pt-3 border-t border-slate-200 text-xs text-slate-500">
            {isOnline
              ? 'Teman yang masuk belakangan saat game jalan otomatis jadi Penonton dulu, lalu ikut main di ronde berikutnya.'
              : 'Tips main bareng: Cukup ketik #1 tebakan atau klik tombol nama pemain di panel chat.'}
          </p>
        </section>

        {/* RIGHT COLUMN: Theme Pack, Settings & Pre-Generation */}
        <section className="lg:col-span-7 comic-card rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div>
            <h2 className="text-xl font-bold text-[#0F172A] pb-3 border-b border-slate-200">
              Paket Tema & Pengaturan Ronde
            </h2>

            {/* Theme Pack Radio Cards */}
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Pilih paket tema">
              {THEME_PACKS.map((pack) => {
                const selected = config.themePack === pack.id;
                const disabled = isOnline && !isHost;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={disabled}
                    onClick={() => !disabled && onChangeConfig({ themePack: pack.id as ThemePackId })}
                    className={`text-left p-3.5 rounded-xl border-2 transition-all flex flex-col justify-between ${
                      disabled ? 'cursor-default opacity-85' : 'cursor-pointer'
                    } ${
                      selected
                        ? 'border-[#2563EB] bg-[#EFF6FF] shadow-[0_3px_0_#2563EB]'
                        : 'border-slate-200 bg-[#F8FAFC] hover:border-slate-400'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-[#0F172A] leading-snug">
                          {pack.title}
                        </span>
                        {selected && (
                          <CheckCircle2 className="w-4 h-4 text-[#2563EB] shrink-0" />
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
                        {pack.subtitle}
                      </p>
                    </div>
                    <p className="mt-2.5 pt-2 border-t border-slate-200/80 text-[11px] font-medium text-slate-500">
                      {pack.examples}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Rounds & Timer Segmented Controls */}
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <span className="block text-xs font-bold text-slate-600 mb-2">
                  Jumlah Ronde
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {ROUND_OPTIONS.map((num) => {
                    const active = config.totalRounds === num;
                    const disabled = isOnline && !isHost;
                    return (
                      <button
                        key={num}
                        type="button"
                        disabled={disabled}
                        onClick={() => !disabled && onChangeConfig({ totalRounds: num })}
                        className={`h-10 rounded-xl font-bold text-sm tabular-nums border-2 transition-colors whitespace-nowrap ${
                          disabled ? 'cursor-default opacity-85' : 'cursor-pointer'
                        } ${
                          active
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : 'bg-white text-[#0F172A] border-slate-300 hover:border-[#0F172A]'
                        }`}
                      >
                        {num} Ronde
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="block text-xs font-bold text-slate-600 mb-2">
                  Durasi Timer
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {TIMER_OPTIONS.map((sec) => {
                    const active = config.roundDurationSec === sec;
                    const disabled = isOnline && !isHost;
                    return (
                      <button
                        key={sec}
                        type="button"
                        disabled={disabled}
                        onClick={() => !disabled && onChangeConfig({ roundDurationSec: sec })}
                        className={`h-10 rounded-xl font-bold text-sm tabular-nums border-2 transition-colors whitespace-nowrap ${
                          disabled ? 'cursor-default opacity-85' : 'cursor-pointer'
                        } ${
                          active
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : 'bg-white text-[#0F172A] border-slate-300 hover:border-[#0F172A]'
                        }`}
                      >
                        {sec} Detik
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Pre-Generation Engine Box */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">
                  Persiapan Gambar AI (Tanpa Delay!)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Pre-generate semua ronde dulu sebelum tanding agar live game super ngebut.
                </p>
              </div>
              {(!isOnline || isHost) && (
                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={onPreGenerateAi}
                    disabled={isGenerating}
                    className="comic-btn h-11 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-60 text-[#0F172A] font-bold text-sm flex items-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    {isGenerating ? (
                      <RefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <Wand2 className="w-4 h-4" />
                    )}
                    <span>
                      {isGenerating
                        ? 'Menggambar...'
                        : roundsReady
                          ? 'Generate Ulang AI'
                          : 'Pre-Generate Ronde AI'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onLoadStudioPack}
                    disabled={isGenerating}
                    className="comic-btn h-11 px-3.5 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-50 text-[#0F172A] font-semibold text-sm flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Zap className="w-4 h-4 text-[#2563EB]" />
                    <span>Paket Studio Instan</span>
                  </button>
                </div>
              )}
            </div>

            {/* Progress Bar & Status */}
            {(isGenerating || roundsReady || generationError) && (
              <div className="rounded-xl bg-[#F8FAFC] border border-slate-200 p-3.5">
                {generationError ? (
                  <div role="alert" className="flex items-start gap-2.5 text-sm text-[#B91C1C]">
                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold">Gagal membuat ronde AI</p>
                      <p className="text-xs mt-0.5 text-red-700">{generationError}</p>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold mb-2">
                      <span className="text-[#0F172A] flex items-center gap-1.5">
                        {roundsReady && (
                          <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                        )}
                        {generationStepLabel}
                      </span>
                      <span className="font-mono tabular-nums text-[#2563EB]">
                        {Math.round(generationProgress)}%
                      </span>
                    </div>
                    <div
                      className="w-full h-3 rounded-full bg-slate-200 overflow-hidden border border-slate-300"
                      role="progressbar"
                      aria-valuenow={Math.round(generationProgress)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className={`h-full transition-all duration-300 ${
                          roundsReady ? 'bg-[#10B981]' : 'bg-[#2563EB]'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, generationProgress))}%` }}
                      />
                    </div>
                    {roundsReady && (
                      <div className="mt-2.5 flex items-center justify-between text-xs text-slate-600">
                        <span>
                          {roundsReadyCount} ronde rahasia terkunci dan siap dimainkan
                        </span>
                        <span className="font-semibold text-[#059669]">Siap Tanding ✓</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Primary Start CTA */}
            {!isOnline || isHost ? (
              <button
                type="button"
                data-start="true"
                disabled={!canStart}
                onClick={onStartGame}
                className={`comic-btn w-full h-13 rounded-xl font-extrabold text-base sm:text-lg flex items-center justify-center gap-2.5 cursor-pointer ${
                  canStart
                    ? 'bg-[#10B981] hover:bg-[#059669] text-[#0F172A]'
                    : 'bg-slate-200 text-slate-500 border-slate-400 shadow-none cursor-not-allowed'
                }`}
              >
                <Play className="w-5 h-5 fill-current" />
                <span>
                  {!roundsReady
                    ? 'Pre-Generate Ronde Dulu untuk Mulai'
                    : !hasEnoughPlayers
                      ? `Menunggu Minimal ${minPlayers} Pemain (${players.length}/${minPlayers})`
                      : `Mulai Main! (${roundsReadyCount} Ronde)`}
                </span>
              </button>
            ) : (
              <div className="w-full h-13 rounded-xl bg-[#F8FAFC] border-2 border-slate-300 text-slate-600 font-bold text-sm flex items-center justify-center text-center px-4">
                Menunggu Host menyiapkan ronde dan menekan Mulai Main...
              </div>
            )}
          </div>
        </section>
      </div>

      <footer className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <a
          href={HUB_BASE_URL}
          className="comic-btn h-10 px-4 rounded-xl bg-white hover:bg-slate-50 text-[#0F172A] font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Buddybud</span>
        </a>
        <a
          href={HUB_VOTE_URL}
          className="comic-btn h-10 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] font-extrabold text-xs sm:text-sm inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Heart className="w-4 h-4 fill-current" />
          <span>Vote Game Ini</span>
        </a>
      </footer>
    </main>
  );
}
