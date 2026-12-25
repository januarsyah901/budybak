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
} from 'lucide-react';
import type { GameConfig, Player, RoundItem, ThemePackId } from '../game/types';
import { THEME_PACKS } from '../game/curatedRounds';

interface LobbyScreenProps {
  players: Player[];
  config: GameConfig;
  preparedRounds: RoundItem[];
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
}

const ROUND_OPTIONS: Array<3 | 5 | 8> = [3, 5, 8];
const TIMER_OPTIONS: Array<45 | 60 | 90> = [45, 60, 90];

export function LobbyScreen({
  players,
  config,
  preparedRounds,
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
}: LobbyScreenProps) {
  const [newPlayerName, setNewPlayerName] = useState('');
  const [playerError, setPlayerError] = useState<string | null>(null);

  const roundsReady =
    preparedRounds.length > 0 && !isGenerating;
  const canStart = players.length >= 1 && roundsReady;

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
      {/* Compact Hero Strip */}
      <section className="mb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-[#0F172A] leading-[1.08]">
            AI yang Menggambar, Kalian yang Rebutan Tebak!
          </h1>
          <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
            Tanpa ribet gambar manual. Siapkan semua ilustrasi nyeleneh khas Indonesia sebelum mulai
            supaya permainan mulus tanpa jeda loading.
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

      {/* Main 2-Column Studio Setup Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* LEFT COLUMN: Players Roster */}
        <section className="lg:col-span-5 comic-card rounded-2xl p-5 sm:p-6 flex flex-col">
          <div className="flex items-baseline justify-between gap-2 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">Daftar Pemain</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Klik emoji avatar untuk mengganti karakter · Gunakan #nomor saat menebak
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums whitespace-nowrap">
              {players.length}/12
            </span>
          </div>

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

          {playerError && (
            <p role="alert" className="mt-2 text-xs font-medium text-[#DC2626] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{playerError}</span>
            </p>
          )}

          {/* Player List */}
          <ul className="mt-4 space-y-2.5 flex-1 overflow-y-auto max-h-[380px] pr-1">
            {players.map((player) => (
              <li
                key={player.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-xs font-bold text-[#2563EB] w-7 tabular-nums shrink-0">
                    #{player.number}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCycleAvatar(player.id)}
                    aria-label={`Ganti avatar ${player.name}`}
                    title="Klik untuk ganti avatar"
                    className="w-9 h-9 rounded-lg bg-white border border-slate-300 hover:border-[#2563EB] flex items-center justify-center text-xl shrink-0 cursor-pointer transition-transform active:scale-95"
                  >
                    {player.avatar}
                  </button>
                  <span className="font-semibold text-sm text-[#0F172A] truncate">
                    {player.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRemovePlayer(player.id)}
                  disabled={players.length <= 1}
                  aria-label={`Hapus pemain ${player.name}`}
                  className="w-9 h-9 rounded-lg text-slate-400 hover:text-[#DC2626] hover:bg-red-50 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>

          <p className="mt-4 pt-3 border-t border-slate-200 text-xs text-slate-500">
            Tips main bareng: Cukup ketik <span className="font-mono font-semibold text-[#0F172A]">#1 tebakan</span> atau klik tombol nama pemain di panel chat.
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
                return (
                  <button
                    key={pack.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onChangeConfig({ themePack: pack.id as ThemePackId })}
                    className={`text-left p-3.5 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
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
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => onChangeConfig({ totalRounds: num })}
                        className={`h-10 rounded-xl font-bold text-sm tabular-nums border-2 cursor-pointer transition-colors whitespace-nowrap ${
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
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => onChangeConfig({ roundDurationSec: sec })}
                        className={`h-10 rounded-xl font-bold text-sm tabular-nums border-2 cursor-pointer transition-colors whitespace-nowrap ${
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
                          {preparedRounds.length} ronde rahasia terkunci dan siap dimainkan
                        </span>
                        <span className="font-semibold text-[#059669]">Siap Tanding ✓</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Primary Start CTA */}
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
                {canStart
                  ? `Mulai Main! (${preparedRounds.length} Ronde)`
                  : 'Pre-Generate Ronde Dulu untuk Mulai'}
              </span>
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
