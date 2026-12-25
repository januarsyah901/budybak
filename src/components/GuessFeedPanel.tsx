import { useEffect, useRef, useState } from 'react';
import { Send, MessageSquare, CheckCircle2, Flame } from 'lucide-react';
import type { ChatMessage, Player } from '../game/types';
import { parsePlayerGuessInput } from '../game/rules';

interface GuessFeedPanelProps {
  players: Player[];
  activePlayerId: string;
  messages: ChatMessage[];
  isCheckingGuess: boolean;
  onSelectPlayer: (playerId: string) => void;
  onSubmitGuess: (rawInput: string) => void;
  isOnline?: boolean;
  isSpectator?: boolean;
  myGuessedCurrentRound?: boolean;
}

export function GuessFeedPanel({
  players,
  activePlayerId,
  messages,
  isCheckingGuess,
  onSelectPlayer,
  onSubmitGuess,
  isOnline = false,
  isSpectator = false,
  myGuessedCurrentRound = false,
}: GuessFeedPanelProps) {
  const [inputValue, setInputValue] = useState('');
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const previewTarget = parsePlayerGuessInput(inputValue, players, activePlayerId);
  const inputLocked = isOnline && (isSpectator || myGuessedCurrentRound);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputLocked) return;
    const trimmed = inputValue.trim();
    if (!trimmed) return;
    onSubmitGuess(trimmed);
    setInputValue('');
    inputRef.current?.focus();
  };

  return (
    <section
      aria-label="Kolom Tebakan dan Obrolan Langsung"
      className="comic-card rounded-2xl p-4 flex flex-col h-full min-h-0"
    >
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#2563EB] shrink-0" />
          <h2 className="text-base font-bold text-[#0F172A] whitespace-nowrap">
            Tebakan Langsung
          </h2>
        </div>
        <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
          {isOnline ? (isCheckingGuess ? 'Mengecek...' : 'Tebak langsung') : 'Format #1 tebakan'}
        </span>
      </div>

      {/* Scrolling Live Feed */}
      <div
        className="mt-3 flex-1 overflow-y-auto space-y-2 pr-1 min-h-[220px]"
        data-testid="guess-feed"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 text-slate-400">
            <p className="text-sm font-semibold text-slate-600">
              Belum ada tebakan masuk!
            </p>
            <p className="text-xs mt-1 leading-relaxed">
              Ketik <span className="font-mono font-semibold text-[#0F172A]">#1 jawabanmu</span> atau klik nama pemain di bawah lalu kirim tebakan tercepatmu.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.type === 'correct') {
              return (
                <div
                  key={msg.id}
                  className="px-3 py-2.5 rounded-xl bg-[#ECFDF5] border border-[#10B981] text-[#065F46] text-sm font-bold flex items-center justify-between gap-2"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                    <span className="truncate">
                      ✅ {msg.playerName} berhasil menebak!
                    </span>
                  </span>
                  {msg.pointsAwarded ? (
                    <span className="font-mono text-xs font-extrabold text-[#059669] tabular-nums shrink-0">
                      +{msg.pointsAwarded}
                    </span>
                  ) : null}
                </div>
              );
            }

            if (msg.type === 'close') {
              return (
                <div
                  key={msg.id}
                  className="px-3 py-2 rounded-xl bg-[#FEF3C7] border border-[#F59E0B] text-[#92400E] text-sm font-semibold flex items-center gap-2"
                >
                  <Flame className="w-4 h-4 text-[#D97706] shrink-0" />
                  <span>🔥 {msg.playerName} hampir benar!</span>
                </div>
              );
            }

            if (msg.type === 'system') {
              return (
                <div
                  key={msg.id}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-500 text-center"
                >
                  {msg.text}
                </div>
              );
            }

            return (
              <div
                key={msg.id}
                className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-slate-200 text-sm text-[#0F172A]"
              >
                <span className="font-mono text-xs font-bold text-[#2563EB] mr-1.5">
                  #{msg.playerNumber}
                </span>
                <span className="font-bold mr-1.5">{msg.playerName}:</span>
                <span className="text-slate-700 break-words">{msg.text}</span>
              </div>
            );
          })
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Quick-Click Player Selector Buttons (Local Hot-Seat only) */}
      <div className="mt-3 pt-3 border-t border-slate-200">
        {!isOnline && (
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-2"
            role="group"
            aria-label="Pilih pemain penebak"
          >
            {players.map((p) => {
              const selected =
                previewTarget.player?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onSelectPlayer(p.id);
                    inputRef.current?.focus();
                  }}
                  disabled={p.guessedCurrentRound}
                  className={`h-8 px-2.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    selected && !p.guessedCurrentRound
                      ? 'bg-[#2563EB] text-white border-[#0F172A]'
                      : 'bg-[#F8FAFC] text-[#0F172A] border-slate-300 hover:border-[#0F172A]'
                  }`}
                >
                  <span className="font-mono">#{p.number}</span>
                  <span>{p.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Fast Guess Input Bar (16px font on mobile prevents iOS Safari zoom) */}
        <form onSubmit={handleSubmit} className="flex gap-2 mt-1">
          <label htmlFor="guess-chat-input" className="sr-only">
            Ketik tebakan pemain
          </label>
          <input
            ref={inputRef}
            id="guess-chat-input"
            type="text"
            value={inputValue}
            disabled={inputLocked}
            onChange={(e) => setInputValue(e.target.value)}
            maxLength={80}
            placeholder={
              isOnline
                ? isSpectator
                  ? 'Mode Penonton, ikut main ronde berikutnya...'
                  : myGuessedCurrentRound
                    ? 'Kamu sudah benar! Tunggu pemain lain...'
                    : 'Ketik tebakanmu di sini...'
                : previewTarget.player
                  ? `Tebak sbg #${previewTarget.player.number} ${previewTarget.player.name}...`
                  : 'Ketik #1 tebakan...'
            }
            autoComplete="off"
            className="flex-1 min-w-0 h-12 px-3.5 rounded-xl bg-[#F8FAFC] border-2 border-[#0F172A] text-base font-medium text-[#0F172A] placeholder:text-slate-400 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
          />
          <button
            type="submit"
            disabled={inputLocked || !inputValue.trim()}
            aria-label="Kirim tebakan"
            className="comic-btn h-12 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white font-bold text-sm sm:text-base flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>Kirim</span>
          </button>
        </form>
      </div>
    </section>
  );
}
